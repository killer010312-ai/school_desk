import { Router, type Response } from 'express';
import { isAdminRoleKey, isSuperOrSchoolAdmin } from '../../shared/rbac.ts';
import type { UserSession, WardenAssignmentRecord, WardenScopePermissions } from '../../shared/types.ts';
import {
  calculateOccupancyRate,
  getDateRangeForPeriod,
  isLeaveOverdue,
  roomMatchesWardenAssignments,
  summarizeHostelAttendance,
} from '../../shared/warden.ts';
import { type AuthRequest, requireAuth, requirePermission } from '../auth.ts';
import {
  broadcastNotificationToRole,
  createNotification,
  getDb,
  recordAuditLog,
} from '../db.ts';

function getWardenScope(user: UserSession): WardenScopePermissions {
  const isAdmin = isAdminRoleKey(user.roleKey);
  if (isAdmin) {
    return {
      isAdmin: true,
      canAssignRooms: true,
      canApproveLeave: true,
      canViewMedical: true,
      canViewConfidentialIncidents: true,
      assignments: [],
    };
  }
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT wa.*, h.name AS hostel_name, h.gender_type AS hostel_gender_type
       FROM warden_assignments wa
       JOIN hostels h ON h.id = wa.hostel_id
       WHERE wa.warden_user_id = ?
       ORDER BY h.name ASC`,
    )
    .all(user.id) as Array<Record<string, unknown>>;

  const assignments: WardenAssignmentRecord[] = rows.map((r) => ({
    id: Number(r['id']),
    wardenUserId: Number(r['warden_user_id']),
    hostelId: Number(r['hostel_id']),
    hostelName: String(r['hostel_name'] || ''),
    hostelGenderType: String(r['hostel_gender_type'] || 'boys') as 'boys' | 'girls' | 'coed',
    blockName: String(r['block_name'] || ''),
    floorLabel: String(r['floor_label'] || ''),
    canAssignRooms: Number(r['can_assign_rooms']) === 1,
    canApproveLeave: Number(r['can_approve_leave']) === 1,
    canViewMedical: Number(r['can_view_medical']) === 1,
    canViewConfidentialIncidents: Number(r['can_view_confidential_incidents']) === 1,
    createdAt: String(r['created_at'] || ''),
  }));

  return {
    isAdmin: false,
    canAssignRooms: assignments.some((a) => a.canAssignRooms),
    canApproveLeave: assignments.some((a) => a.canApproveLeave),
    canViewMedical: assignments.some((a) => a.canViewMedical),
    canViewConfidentialIncidents: assignments.some((a) => a.canViewConfidentialIncidents),
    assignments,
  };
}

function getScopedRoomIds(scope: WardenScopePermissions): number[] | null {
  if (scope.isAdmin) return null; // unrestricted
  if (scope.assignments.length === 0) return [];
  const db = getDb();
  const allRooms = db
    .prepare('SELECT id, hostel_id, block_name, floor_label FROM hostel_rooms')
    .all() as Array<{ id: number; hostel_id: number; block_name: string; floor_label: string }>;
  return allRooms
    .filter((r) =>
      roomMatchesWardenAssignments(
        { hostelId: r.hostel_id, blockName: r.block_name, floorLabel: r.floor_label },
        scope.assignments,
      ),
    )
    .map((r) => r.id);
}

function getScopedHostelIds(scope: WardenScopePermissions): number[] | null {
  if (scope.isAdmin) return null;
  return Array.from(new Set(scope.assignments.map((a) => a.hostelId)));
}

function canAccessHostel(scope: WardenScopePermissions, hostelId: number): boolean {
  if (scope.isAdmin) return true;
  return scope.assignments.some((a) => a.hostelId === hostelId);
}

function canAccessRoom(scope: WardenScopePermissions, roomId: number): boolean {
  if (scope.isAdmin) return true;
  const db = getDb();
  const room = db
    .prepare('SELECT hostel_id, block_name, floor_label FROM hostel_rooms WHERE id = ?')
    .get(roomId) as { hostel_id: number; block_name: string; floor_label: string } | undefined;
  if (!room) return false;
  return roomMatchesWardenAssignments(
    { hostelId: room.hostel_id, blockName: room.block_name, floorLabel: room.floor_label },
    scope.assignments,
  );
}

function canAccessStudent(scope: WardenScopePermissions, studentId: number): boolean {
  if (scope.isAdmin) return true;
  const db = getDb();
  const alloc = db
    .prepare(
      `SELECT ha.hostel_id, hr.block_name, hr.floor_label
       FROM hostel_allocations ha
       JOIN hostel_rooms hr ON hr.id = ha.room_id
       WHERE ha.student_id = ? AND ha.status = 'active'`,
    )
    .get(studentId) as { hostel_id: number; block_name: string; floor_label: string } | undefined;
  if (!alloc) return false;
  return roomMatchesWardenAssignments(
    { hostelId: alloc.hostel_id, blockName: alloc.block_name, floorLabel: alloc.floor_label },
    scope.assignments,
  );
}

function getStudentHostelAllocation(studentId: number): { hostelId: number; roomId: number } | null {
  const row = getDb()
    .prepare("SELECT hostel_id, room_id FROM hostel_allocations WHERE student_id = ? AND status = 'active'")
    .get(studentId) as { hostel_id: number; room_id: number } | undefined;
  if (!row) return null;
  return { hostelId: Number(row.hostel_id), roomId: Number(row.room_id) };
}

function requireAdminOnly(req: AuthRequest, res: Response): boolean {
  if (!req.authUser || !isSuperOrSchoolAdmin(req.authUser.roleKey)) {
    res.status(403).json({ error: 'Only school administrators can perform this action.' });
    return false;
  }
  return true;
}

function alertLeadership(title: string, message: string, category = 'hostel_alert'): void {
  broadcastNotificationToRole('principal', title, message, category);
  broadcastNotificationToRole('super_admin', title, message, category);
  broadcastNotificationToRole('school_admin', title, message, category);
}

function notifyHostelWardens(hostelId: number, title: string, message: string, category = 'hostel_alert'): void {
  const rows = getDb()
    .prepare('SELECT DISTINCT warden_user_id FROM warden_assignments WHERE hostel_id = ?')
    .all(hostelId) as Array<{ warden_user_id: number }>;
  for (const row of rows) {
    createNotification({ userId: row.warden_user_id, title, message, category });
  }
}

export function buildWardenDashboardPayload(user: UserSession): Record<string, unknown> {
  const db = getDb();
  const scope = getWardenScope(user);
  const hostelIds = getScopedHostelIds(scope);
  const roomIds = getScopedRoomIds(scope);
  const today = new Date().toISOString().slice(0, 10);

  if (!scope.isAdmin && (!hostelIds || hostelIds.length === 0)) {
    return {
      portal: 'warden',
      scope,
      hasAssignments: false,
      stats: {
        totalStudents: 0,
        boysCount: 0,
        girlsCount: 0,
        hostelCount: 0,
        totalRooms: 0,
        totalBeds: 0,
        occupiedBeds: 0,
        occupancyRate: 0,
        todayPresent: 0,
        todayTotalMarked: 0,
        todayAttendanceRate: null,
        absentToday: 0,
        onApprovedLeave: 0,
        pendingLeaves: 0,
        overdueLeaves: 0,
        pendingComplaints: 0,
        pendingMaintenance: 0,
        recentIncidentsCount: 0,
      },
      alerts: [],
      recentIncidents: [],
      pendingLeaveList: [],
      hostelBreakdown: [],
    };
  }

  const roomFilter = roomIds === null ? '' : `AND hr.id IN (${roomIds.length ? roomIds.map(() => '?').join(',') : '-1'})`;
  const roomParams = roomIds === null ? [] : roomIds;
  const hostelFilter = (col: string) =>
    hostelIds === null ? '' : `AND ${col} IN (${hostelIds.length ? hostelIds.map(() => '?').join(',') : '-1'})`;
  const hostelParams = hostelIds === null ? [] : hostelIds;

  const studentRows = db
    .prepare(
      `SELECT s.id, s.gender, ha.hostel_id, ha.room_id
       FROM hostel_allocations ha
       JOIN students s ON s.id = ha.student_id AND s.deleted_at IS NULL
       JOIN hostel_rooms hr ON hr.id = ha.room_id
       WHERE ha.status = 'active' ${roomFilter}`,
    )
    .all(...roomParams) as Array<{ id: number; gender: string; hostel_id: number; room_id: number }>;

  const totalStudents = studentRows.length;
  let boysCount = 0;
  let girlsCount = 0;
  for (const st of studentRows) {
    const g = String(st.gender || '').toLowerCase();
    if (g === 'male' || g === 'boy') boysCount += 1;
    else if (g === 'female' || g === 'girl') girlsCount += 1;
  }

  const roomStats = db
    .prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(hr.capacity), 0) AS total_beds FROM hostel_rooms hr WHERE 1=1 ${roomFilter}`)
    .get(...roomParams) as { cnt: number; total_beds: number };

  const totalBeds = Number(roomStats.total_beds || 0);
  const occupancyRate = calculateOccupancyRate(totalStudents, totalBeds);

  const todayAttRows = db
    .prepare(
      `SELECT status FROM hostel_attendance
       WHERE att_date = ? ${hostelFilter('hostel_id')}
         ${roomIds === null ? '' : `AND (room_id IN (${roomIds.length ? roomIds.map(() => '?').join(',') : '-1'}))`}`,
    )
    .all(today, ...hostelParams, ...(roomIds === null ? [] : roomIds)) as Array<{ status: string }>;

  const attSummary = summarizeHostelAttendance(todayAttRows);

  // Deduplicated today's students absent/present using latest status per student
  const latestToday = db
    .prepare(
      `SELECT ha.student_id, ha.status
       FROM hostel_attendance ha
       WHERE ha.att_date = ? ${hostelFilter('ha.hostel_id')}
       ORDER BY ha.id DESC`,
    )
    .all(today, ...hostelParams) as Array<{ student_id: number; status: string }>;
  const latestMap = new Map<number, string>();
  for (const r of latestToday) {
    if (!latestMap.has(r.student_id)) latestMap.set(r.student_id, r.status);
  }
  const latestList = Array.from(latestMap.values());
  const todayTotalMarked = latestList.length;
  const todayPresent = latestList.filter((st) => st === 'present' || st === 'late').length;
  const absentToday = latestList.filter((st) => st === 'absent').length;

  const leaveRows = db
    .prepare(
      `SELECT hl.*, s.full_name AS student_name, s.admission_no, h.name AS hostel_name, hr.room_number
       FROM hostel_leave_requests hl
       JOIN students s ON s.id = hl.student_id
       JOIN hostels h ON h.id = hl.hostel_id
       LEFT JOIN hostel_rooms hr ON hr.id = hl.room_id
       WHERE 1=1 ${hostelFilter('hl.hostel_id')}
       ORDER BY hl.created_at DESC`,
    )
    .all(...hostelParams) as Array<Record<string, unknown>>;

  const pendingLeaves = leaveRows.filter((l) => l['status'] === 'pending');
  const approvedLeaves = leaveRows.filter((l) => l['status'] === 'approved' && !l['actual_return']);
  const overdueLeaves = approvedLeaves.filter((l) =>
    isLeaveOverdue(String(l['status']), String(l['return_planned'] || ''), l['actual_return'] as string | null),
  );

  // Emit overdue alert notifications once
  for (const ov of overdueLeaves) {
    if (Number(ov['overdue_alert_sent']) === 0) {
      db.prepare('UPDATE hostel_leave_requests SET overdue_alert_sent = 1 WHERE id = ?').run(Number(ov['id']));
      const msg = `${String(ov['student_name'])} has not returned from ${String(ov['leave_type'])} by ${String(ov['return_planned'])}.`;
      notifyHostelWardens(Number(ov['hostel_id']), 'Overdue Return Alert', msg, 'hostel_alert');
      alertLeadership('Overdue Hostel Return', msg, 'hostel_alert');
    }
  }

  const pendingComplaints = Number(
    (
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM hostel_complaints WHERE status IN ('pending','under_review') ${hostelFilter('hostel_id')}`)
        .get(...hostelParams) as { cnt: number }
    ).cnt || 0,
  );

  const pendingMaintenance = Number(
    (
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM hostel_maintenance WHERE status IN ('open','in_progress') ${hostelFilter('hostel_id')}`)
        .get(...hostelParams) as { cnt: number }
    ).cnt || 0,
  );

  const incidentCond = scope.isAdmin || scope.canViewConfidentialIncidents
    ? ''
    : 'AND (hi.is_confidential = 0 OR hi.reported_by_user_id = ?)';
  const incidentParams = scope.isAdmin || scope.canViewConfidentialIncidents ? [...hostelParams] : [...hostelParams, user.id];

  const recentIncidents = db
    .prepare(
      `SELECT hi.id, hi.title, hi.severity, hi.incident_date, hi.is_confidential, hi.escalated_to_principal,
              h.name AS hostel_name, s.full_name AS student_name
       FROM hostel_incidents hi
       JOIN hostels h ON h.id = hi.hostel_id
       LEFT JOIN students s ON s.id = hi.student_id
       WHERE 1=1 ${hostelFilter('hi.hostel_id')} ${incidentCond}
       ORDER BY hi.incident_date DESC, hi.id DESC LIMIT 6`,
    )
    .all(...incidentParams) as Array<Record<string, unknown>>;

  const hostelBreakdown = db
    .prepare(
      `SELECT h.id, h.name, h.code, h.gender_type,
              (SELECT COUNT(*) FROM hostel_rooms hr2 WHERE hr2.hostel_id = h.id) AS room_count,
              (SELECT COALESCE(SUM(hr3.capacity), 0) FROM hostel_rooms hr3 WHERE hr3.hostel_id = h.id) AS total_beds,
              (SELECT COUNT(*) FROM hostel_allocations ha2 JOIN students st2 ON st2.id = ha2.student_id AND st2.deleted_at IS NULL WHERE ha2.hostel_id = h.id AND ha2.status = 'active') AS occupied_beds
       FROM hostels h
       WHERE 1=1 ${hostelFilter('h.id')}
       ORDER BY h.name ASC`,
    )
    .all(...hostelParams) as Array<Record<string, unknown>>;

  const alerts: Array<{ level: 'critical' | 'warning' | 'info'; title: string; detail: string; module: string }> = [];
  if (overdueLeaves.length > 0) {
    alerts.push({
      level: 'critical',
      title: `${overdueLeaves.length} overdue student return(s)`,
      detail: overdueLeaves.map((l) => String(l['student_name'])).slice(0, 3).join(', '),
      module: 'hostel_leave',
    });
  }
  if (absentToday > 0) {
    alerts.push({
      level: 'warning',
      title: `${absentToday} student(s) absent from hostel today`,
      detail: 'Review roll call and contact guardians if unexplained.',
      module: 'hostel_attendance',
    });
  }
  const escalatedCount = recentIncidents.filter((i) => Number(i['escalated_to_principal']) === 1).length;
  if (escalatedCount > 0) {
    alerts.push({
      level: 'critical',
      title: `${escalatedCount} escalated disciplinary incident(s)`,
      detail: 'Forwarded to Principal / Administration for urgent review.',
      module: 'hostel_complaints',
    });
  }
  if (pendingLeaves.length > 0) {
    alerts.push({
      level: 'info',
      title: `${pendingLeaves.length} pending leave / outpass request(s)`,
      detail: 'Awaiting review and approval.',
      module: 'hostel_leave',
    });
  }

  return {
    portal: 'warden',
    scope,
    hasAssignments: true,
    stats: {
      totalStudents,
      boysCount,
      girlsCount,
      hostelCount: hostelBreakdown.length,
      totalRooms: Number(roomStats.cnt || 0),
      totalBeds,
      occupiedBeds: totalStudents,
      occupancyRate,
      todayPresent,
      todayTotalMarked,
      todayAttendanceRate: todayTotalMarked > 0 ? Math.round((todayPresent / todayTotalMarked) * 1000) / 10 : null,
      totalSessionMarksToday: attSummary.total,
      absentToday,
      onApprovedLeave: approvedLeaves.length,
      pendingLeaves: pendingLeaves.length,
      overdueLeaves: overdueLeaves.length,
      pendingComplaints,
      pendingMaintenance,
      recentIncidentsCount: recentIncidents.length,
    },
    alerts,
    recentIncidents: recentIncidents.map((i) => ({
      id: i['id'],
      title: i['title'],
      severity: i['severity'],
      incidentDate: i['incident_date'],
      isConfidential: Number(i['is_confidential']) === 1,
      escalatedToPrincipal: Number(i['escalated_to_principal']) === 1,
      hostelName: i['hostel_name'],
      studentName: i['student_name'] || '',
    })),
    pendingLeaveList: pendingLeaves.slice(0, 6).map((l) => ({
      id: l['id'],
      studentName: l['student_name'],
      admissionNo: l['admission_no'],
      hostelName: l['hostel_name'],
      roomNumber: l['room_number'] || '',
      leaveType: l['leave_type'],
      destination: l['destination'],
      departurePlanned: l['departure_planned'],
      returnPlanned: l['return_planned'],
    })),
    hostelBreakdown: hostelBreakdown.map((h) => ({
      id: h['id'],
      name: h['name'],
      code: h['code'],
      genderType: h['gender_type'],
      roomCount: Number(h['room_count'] || 0),
      totalBeds: Number(h['total_beds'] || 0),
      occupiedBeds: Number(h['occupied_beds'] || 0),
      occupancyRate: calculateOccupancyRate(Number(h['occupied_beds'] || 0), Number(h['total_beds'] || 0)),
    })),
  };
}

export function createWardenRouter(): Router {
  const router = Router();

  // ---------------- SCOPE & DASHBOARD ----------------
  router.get('/warden/scope', requireAuth, (req: AuthRequest, res) => {
    res.json(getWardenScope(req.authUser!));
  });

  router.get('/warden/dashboard', requireAuth, requirePermission('hostel', 'read'), (req: AuthRequest, res) => {
    res.json(buildWardenDashboardPayload(req.authUser!));
  });

  // ---------------- HOSTELS & ROOMS ----------------
  router.get('/warden/hostels', requireAuth, requirePermission('hostel', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const scope = getWardenScope(req.authUser!);
    const hostelIds = getScopedHostelIds(scope);
    if (hostelIds !== null && hostelIds.length === 0) {
      res.json([]);
      return;
    }
    const filter = hostelIds === null ? '' : `WHERE h.id IN (${hostelIds.map(() => '?').join(',')})`;
    const rows = db
      .prepare(
        `SELECT h.*,
                (SELECT COUNT(*) FROM hostel_rooms hr WHERE hr.hostel_id = h.id) AS room_count,
                (SELECT COALESCE(SUM(hr.capacity), 0) FROM hostel_rooms hr WHERE hr.hostel_id = h.id) AS total_beds,
                (SELECT COUNT(*) FROM hostel_allocations ha JOIN students s ON s.id = ha.student_id AND s.deleted_at IS NULL WHERE ha.hostel_id = h.id AND ha.status = 'active') AS occupied_beds,
                (SELECT COUNT(DISTINCT wa.warden_user_id) FROM warden_assignments wa WHERE wa.hostel_id = h.id) AS warden_count
         FROM hostels h ${filter} ORDER BY h.name ASC`,
      )
      .all(...(hostelIds ?? [])) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        name: String(r['name']),
        code: String(r['code']),
        genderType: String(r['gender_type']),
        address: String(r['address'] || ''),
        capacity: Number(r['capacity'] || 0),
        status: String(r['status']),
        roomCount: Number(r['room_count'] || 0),
        totalBeds: Number(r['total_beds'] || 0),
        occupiedBeds: Number(r['occupied_beds'] || 0),
        wardenCount: Number(r['warden_count'] || 0),
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/hostels', requireAuth, (req: AuthRequest, res) => {
    if (!requireAdminOnly(req, res)) return;
    const b = req.body as Record<string, unknown>;
    const name = String(b['name'] || '').trim();
    const code = String(b['code'] || '').trim().toUpperCase();
    if (!name || !code) {
      res.status(400).json({ error: 'Hostel name and unique code are required.' });
      return;
    }
    const genderType = ['boys', 'girls', 'coed'].includes(String(b['genderType'])) ? String(b['genderType']) : 'boys';
    try {
      const r = getDb()
        .prepare('INSERT INTO hostels (name, code, gender_type, address, capacity, status) VALUES (?, ?, ?, ?, ?, ?)')
        .run(name, code, genderType, String(b['address'] || '').trim(), Math.max(0, Number(b['capacity'] || 0)), String(b['status'] || 'active'));
      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'HOSTEL_CREATED',
        entityType: 'hostel',
        entityId: Number(r.lastInsertRowid),
        details: `Created hostel "${name}" (${code})`,
      });
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'A hostel with this code already exists.' });
    }
  });

  router.put('/warden/hostels/:id', requireAuth, (req: AuthRequest, res) => {
    if (!requireAdminOnly(req, res)) return;
    const id = Number(req.params['id']);
    const b = req.body as Record<string, unknown>;
    const name = String(b['name'] || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Hostel name is required.' });
      return;
    }
    getDb()
      .prepare(
        `UPDATE hostels SET name = ?, gender_type = ?, address = ?, capacity = ?, status = ?, updated_at = datetime('now') WHERE id = ?`,
      )
      .run(name, String(b['genderType'] || 'boys'), String(b['address'] || '').trim(), Math.max(0, Number(b['capacity'] || 0)), String(b['status'] || 'active'), id);
    res.json({ ok: true });
  });

  router.delete('/warden/hostels/:id', requireAuth, (req: AuthRequest, res) => {
    if (!requireAdminOnly(req, res)) return;
    const id = Number(req.params['id']);
    getDb().prepare('DELETE FROM hostels WHERE id = ?').run(id);
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'HOSTEL_DELETED',
      entityType: 'hostel',
      entityId: id,
      details: `Deleted hostel #${id}`,
    });
    res.json({ ok: true });
  });

  router.get('/warden/rooms', requireAuth, requirePermission('hostel', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const scope = getWardenScope(req.authUser!);
    const roomIds = getScopedRoomIds(scope);
    const hostelFilterId = req.query['hostelId'] ? Number(req.query['hostelId']) : null;

    if (hostelFilterId && !canAccessHostel(scope, hostelFilterId)) {
      res.status(403).json({ error: 'You are not assigned to this hostel.' });
      return;
    }
    if (roomIds !== null && roomIds.length === 0) {
      res.json([]);
      return;
    }

    const clauses: string[] = ['1=1'];
    const params: number[] = [];
    if (roomIds !== null) {
      clauses.push(`hr.id IN (${roomIds.map(() => '?').join(',')})`);
      params.push(...roomIds);
    }
    if (hostelFilterId) {
      clauses.push('hr.hostel_id = ?');
      params.push(hostelFilterId);
    }

    const rows = db
      .prepare(
        `SELECT hr.*, h.name AS hostel_name
         FROM hostel_rooms hr JOIN hostels h ON h.id = hr.hostel_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY h.name ASC, hr.block_name ASC, hr.floor_label ASC, hr.room_number ASC`,
      )
      .all(...params) as Array<Record<string, unknown>>;

    const occRows = db
      .prepare(
        `SELECT ha.room_id, ha.student_id, ha.bed_label, s.full_name, s.admission_no
         FROM hostel_allocations ha
         JOIN students s ON s.id = ha.student_id AND s.deleted_at IS NULL
         WHERE ha.status = 'active'`,
      )
      .all() as Array<{ room_id: number; student_id: number; bed_label: string; full_name: string; admission_no: string }>;

    const occByRoom = new Map<number, Array<{ studentId: number; fullName: string; admissionNo: string; bedLabel: string }>>();
    for (const o of occRows) {
      const list = occByRoom.get(o.room_id) ?? [];
      list.push({ studentId: o.student_id, fullName: o.full_name, admissionNo: o.admission_no, bedLabel: o.bed_label });
      occByRoom.set(o.room_id, list);
    }

    res.json(
      rows.map((r) => {
        const id = Number(r['id']);
        const cap = Number(r['capacity'] || 0);
        const occupants = occByRoom.get(id) ?? [];
        const occupiedBeds = occupants.length;
        return {
          id,
          hostelId: Number(r['hostel_id']),
          hostelName: String(r['hostel_name']),
          blockName: String(r['block_name']),
          floorLabel: String(r['floor_label']),
          roomNumber: String(r['room_number']),
          capacity: cap,
          roomType: String(r['room_type']),
          status: r['status'] === 'maintenance' ? 'maintenance' : occupiedBeds >= cap ? 'full' : 'available',
          occupiedBeds,
          availableBeds: Math.max(0, cap - occupiedBeds),
          occupants,
        };
      }),
    );
  });

  router.post('/warden/rooms', requireAuth, (req: AuthRequest, res) => {
    if (!requireAdminOnly(req, res)) return;
    const b = req.body as Record<string, unknown>;
    const hostelId = Number(b['hostelId']);
    const roomNumber = String(b['roomNumber'] || '').trim();
    if (!hostelId || !roomNumber) {
      res.status(400).json({ error: 'Hostel and room number are required.' });
      return;
    }
    try {
      const r = getDb()
        .prepare(
          'INSERT INTO hostel_rooms (hostel_id, block_name, floor_label, room_number, capacity, room_type, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          hostelId,
          String(b['blockName'] || 'Main').trim(),
          String(b['floorLabel'] || 'Ground').trim(),
          roomNumber,
          Math.max(1, Number(b['capacity'] || 4)),
          String(b['roomType'] || 'Dormitory').trim(),
          String(b['status'] || 'available'),
        );
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'This room number already exists in the selected hostel block.' });
    }
  });

  router.delete('/warden/rooms/:id', requireAuth, (req: AuthRequest, res) => {
    if (!requireAdminOnly(req, res)) return;
    getDb().prepare('DELETE FROM hostel_rooms WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- WARDEN ASSIGNMENTS (ADMIN ONLY) ----------------
  router.get('/warden/available-wardens', requireAuth, (req: AuthRequest, res) => {
    if (!requireAdminOnly(req, res)) return;
    const rows = getDb()
      .prepare(
        `SELECT id, full_name, email, identifier, role_key
         FROM users
         WHERE role_key = 'hostel_warden' AND deleted_at IS NULL AND is_active = 1
         ORDER BY full_name ASC`,
      )
      .all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        fullName: String(r['full_name']),
        email: String(r['email'] || ''),
        identifier: String(r['identifier'] || ''),
      })),
    );
  });

  router.get('/warden/assignments', requireAuth, (req: AuthRequest, res) => {
    if (!requireAdminOnly(req, res)) return;
    const rows = getDb()
      .prepare(
        `SELECT wa.*, u.full_name AS warden_name, u.identifier AS warden_identifier, u.email AS warden_email,
                h.name AS hostel_name, h.gender_type AS hostel_gender_type
         FROM warden_assignments wa
         JOIN users u ON u.id = wa.warden_user_id
         JOIN hostels h ON h.id = wa.hostel_id
         ORDER BY u.full_name ASC, h.name ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        wardenUserId: Number(r['warden_user_id']),
        wardenName: String(r['warden_name']),
        wardenIdentifier: String(r['warden_identifier'] || ''),
        wardenEmail: String(r['warden_email'] || ''),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        hostelGenderType: String(r['hostel_gender_type']),
        blockName: String(r['block_name'] || ''),
        floorLabel: String(r['floor_label'] || ''),
        canAssignRooms: Number(r['can_assign_rooms']) === 1,
        canApproveLeave: Number(r['can_approve_leave']) === 1,
        canViewMedical: Number(r['can_view_medical']) === 1,
        canViewConfidentialIncidents: Number(r['can_view_confidential_incidents']) === 1,
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/assignments', requireAuth, (req: AuthRequest, res) => {
    if (!requireAdminOnly(req, res)) return;
    const b = req.body as Record<string, unknown>;
    const wardenUserId = Number(b['wardenUserId']);
    const hostelId = Number(b['hostelId']);
    if (!wardenUserId || !hostelId) {
      res.status(400).json({ error: 'Warden user and hostel are required.' });
      return;
    }
    const r = getDb()
      .prepare(
        `INSERT INTO warden_assignments
         (warden_user_id, hostel_id, block_name, floor_label, can_assign_rooms, can_approve_leave, can_view_medical, can_view_confidential_incidents, assigned_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        wardenUserId,
        hostelId,
        String(b['blockName'] || '').trim(),
        String(b['floorLabel'] || '').trim(),
        b['canAssignRooms'] ? 1 : 0,
        b['canApproveLeave'] === false ? 0 : 1,
        b['canViewMedical'] === false ? 0 : 1,
        b['canViewConfidentialIncidents'] ? 1 : 0,
        req.authUser!.id,
      );
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'WARDEN_ASSIGNED',
      entityType: 'warden_assignment',
      entityId: Number(r.lastInsertRowid),
      details: `Assigned warden #${wardenUserId} to hostel #${hostelId}`,
    });
    createNotification({
      userId: wardenUserId,
      title: 'Hostel Responsibility Assigned',
      message: 'An administrator has assigned your hostel supervision scope.',
      category: 'hostel',
    });
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.delete('/warden/assignments/:id', requireAuth, (req: AuthRequest, res) => {
    if (!requireAdminOnly(req, res)) return;
    getDb().prepare('DELETE FROM warden_assignments WHERE id = ?').run(Number(req.params['id']));
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'WARDEN_ASSIGNMENT_REMOVED',
      entityType: 'warden_assignment',
      entityId: Number(req.params['id']),
      details: `Removed warden assignment #${req.params['id']}`,
    });
    res.json({ ok: true });
  });

  // ---------------- SCOPED STUDENTS, ALLOCATIONS & MEDICAL INFO ----------------
  router.get('/warden/students', requireAuth, requirePermission('hostel', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const scope = getWardenScope(req.authUser!);
    const roomIds = getScopedRoomIds(scope);
    if (roomIds !== null && roomIds.length === 0) {
      res.json([]);
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const clauses = ["ha.status = 'active'", 's.deleted_at IS NULL'];
    const params: Array<string | number> = [];

    if (roomIds !== null) {
      clauses.push(`ha.room_id IN (${roomIds.map(() => '?').join(',')})`);
      params.push(...roomIds);
    }
    if (req.query['hostelId']) {
      const hId = Number(req.query['hostelId']);
      if (!canAccessHostel(scope, hId)) {
        res.status(403).json({ error: 'Not authorized for this hostel.' });
        return;
      }
      clauses.push('ha.hostel_id = ?');
      params.push(hId);
    }
    if (req.query['roomId']) {
      clauses.push('ha.room_id = ?');
      params.push(Number(req.query['roomId']));
    }
    if (req.query['classId']) {
      clauses.push('s.class_id = ?');
      params.push(Number(req.query['classId']));
    }

    const rows = db
      .prepare(
        `SELECT s.id, s.user_id, s.admission_no, s.full_name, s.gender, s.photo_url, s.class_id,
                s.guardian_name, s.guardian_phone, s.emergency_contact, s.blood_group,
                c.name AS class_name, sec.name AS section_name,
                ha.hostel_id, h.name AS hostel_name, ha.room_id, hr.block_name, hr.floor_label, hr.room_number, ha.bed_label,
                (SELECT hat.status FROM hostel_attendance hat WHERE hat.student_id = s.id AND hat.att_date = ? ORDER BY hat.id DESC LIMIT 1) AS today_status,
                (SELECT COUNT(*) FROM hostel_leave_requests hlr WHERE hlr.student_id = s.id AND hlr.status = 'approved' AND hlr.actual_return IS NULL) AS active_leave_cnt,
                sm.blood_group AS med_blood, sm.allergies, sm.medical_conditions, sm.medications, sm.doctor_name, sm.doctor_phone, sm.emergency_instructions, sm.updated_at AS med_updated
         FROM hostel_allocations ha
         JOIN students s ON s.id = ha.student_id
         JOIN hostels h ON h.id = ha.hostel_id
         JOIN hostel_rooms hr ON hr.id = ha.room_id
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN sections sec ON sec.id = s.section_id
         LEFT JOIN student_medical_info sm ON sm.student_id = s.id
         WHERE ${clauses.join(' AND ')}
         ORDER BY h.name ASC, hr.room_number ASC, s.full_name ASC`,
      )
      .all(today, ...params) as Array<Record<string, unknown>>;

    const search = String(req.query['q'] || '').trim().toLowerCase();
    const attFilter = String(req.query['attendanceStatus'] || '').trim().toLowerCase();

    const mapped = rows
      .map((r) => {
        const allowMedical = scope.isAdmin || scope.canViewMedical;
        const item = {
          id: Number(r['id']),
          userId: r['user_id'] ? Number(r['user_id']) : null,
          admissionNo: String(r['admission_no']),
          fullName: String(r['full_name']),
          gender: String(r['gender'] || ''),
          photoUrl: (r['photo_url'] as string | null) ?? null,
          classId: r['class_id'] ? Number(r['class_id']) : null,
          className: String(r['class_name'] || ''),
          sectionName: String(r['section_name'] || ''),
          guardianName: String(r['guardian_name'] || ''),
          guardianPhone: String(r['guardian_phone'] || ''),
          emergencyContact: String(r['emergency_contact'] || ''),
          hostelId: Number(r['hostel_id']),
          hostelName: String(r['hostel_name']),
          roomId: Number(r['room_id']),
          blockName: String(r['block_name']),
          floorLabel: String(r['floor_label']),
          roomNumber: String(r['room_number']),
          bedLabel: String(r['bed_label'] || ''),
          todayAttendanceStatus: (r['today_status'] as string | null) ?? null,
          onApprovedLeave: Number(r['active_leave_cnt'] || 0) > 0,
          medicalInfo: allowMedical
            ? {
                studentId: Number(r['id']),
                bloodGroup: String(r['med_blood'] || r['blood_group'] || ''),
                allergies: String(r['allergies'] || ''),
                medicalConditions: String(r['medical_conditions'] || ''),
                medications: String(r['medications'] || ''),
                doctorName: String(r['doctor_name'] || ''),
                doctorPhone: String(r['doctor_phone'] || ''),
                emergencyInstructions: String(r['emergency_instructions'] || ''),
                updatedAt: String(r['med_updated'] || ''),
              }
            : undefined,
        };
        return item;
      })
      .filter((st) => {
        if (search) {
          const hit =
            st.fullName.toLowerCase().includes(search) ||
            st.admissionNo.toLowerCase().includes(search) ||
            st.roomNumber.toLowerCase().includes(search) ||
            st.className.toLowerCase().includes(search);
          if (!hit) return false;
        }
        if (attFilter && attFilter !== 'all') {
          if (attFilter === 'unmarked' && st.todayAttendanceStatus !== null) return false;
          else if (attFilter === 'on_leave' && !st.onApprovedLeave && st.todayAttendanceStatus !== 'on_leave') return false;
          else if (attFilter !== 'unmarked' && attFilter !== 'on_leave' && st.todayAttendanceStatus !== attFilter) return false;
        }
        return true;
      });

    res.json(mapped);
  });

  router.get('/warden/unassigned-students', requireAuth, requirePermission('hostel', 'read'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    if (!scope.isAdmin && !scope.canAssignRooms) {
      res.status(403).json({ error: 'You do not have permission to assign students to rooms.' });
      return;
    }
    const rows = getDb()
      .prepare(
        `SELECT s.id, s.full_name, s.admission_no, s.gender, c.name AS class_name, sec.name AS section_name
         FROM students s
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN sections sec ON sec.id = s.section_id
         LEFT JOIN hostel_allocations ha ON ha.student_id = s.id AND ha.status = 'active'
         WHERE s.deleted_at IS NULL AND s.status = 'active' AND ha.id IS NULL
         ORDER BY s.full_name ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        fullName: String(r['full_name']),
        admissionNo: String(r['admission_no']),
        gender: String(r['gender'] || ''),
        className: String(r['class_name'] || ''),
        sectionName: String(r['section_name'] || ''),
      })),
    );
  });

  router.post('/warden/allocations', requireAuth, requirePermission('hostel', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    if (!scope.isAdmin && !scope.canAssignRooms) {
      res.status(403).json({ error: 'Room assignment requires administrator permission.' });
      return;
    }
    const { studentId, roomId, bedLabel = '' } = req.body as { studentId?: number; roomId?: number; bedLabel?: string };
    const sId = Number(studentId);
    const rId = Number(roomId);
    if (!sId || !rId) {
      res.status(400).json({ error: 'Student and room are required.' });
      return;
    }
    if (!canAccessRoom(scope, rId)) {
      res.status(403).json({ error: 'You cannot assign students outside your assigned hostel scope.' });
      return;
    }

    const db = getDb();
    const room = db.prepare('SELECT id, hostel_id, room_number, capacity, status FROM hostel_rooms WHERE id = ?').get(rId) as
      | { id: number; hostel_id: number; room_number: string; capacity: number; status: string }
      | undefined;
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    const currentOcc = Number(
      (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM hostel_allocations WHERE room_id = ? AND status = 'active' AND student_id != ?")
          .get(rId, sId) as { cnt: number }
      ).cnt || 0,
    );
    if (currentOcc >= room.capacity) {
      res.status(409).json({ error: `Room ${room.room_number} is already at full capacity (${room.capacity} beds).` });
      return;
    }

    db.prepare(
      `INSERT INTO hostel_allocations (student_id, hostel_id, room_id, bed_label, status, allocated_by_user_id, allocated_at)
       VALUES (?, ?, ?, ?, 'active', ?, datetime('now'))
       ON CONFLICT(student_id) DO UPDATE SET
         hostel_id = excluded.hostel_id,
         room_id = excluded.room_id,
         bed_label = excluded.bed_label,
         status = 'active',
         allocated_by_user_id = excluded.allocated_by_user_id,
         allocated_at = datetime('now')`,
    ).run(sId, room.hostel_id, rId, bedLabel.trim(), req.authUser!.id);

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'HOSTEL_ROOM_ASSIGNED',
      entityType: 'hostel_allocation',
      entityId: sId,
      details: `Allocated student #${sId} to room ${room.room_number}${bedLabel ? ` (Bed ${bedLabel})` : ''}`,
    });
    res.json({ ok: true });
  });

  router.delete('/warden/allocations/:studentId', requireAuth, requirePermission('hostel', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const studentId = Number(req.params['studentId']);
    if (!scope.isAdmin && !scope.canAssignRooms) {
      res.status(403).json({ error: 'Room removal requires administrator permission.' });
      return;
    }
    if (!canAccessStudent(scope, studentId)) {
      res.status(403).json({ error: 'Student is outside your assigned hostel scope.' });
      return;
    }
    getDb().prepare('DELETE FROM hostel_allocations WHERE student_id = ?').run(studentId);
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'HOSTEL_ROOM_VACATED',
      entityType: 'hostel_allocation',
      entityId: studentId,
      details: `Removed hostel room allocation for student #${studentId}`,
    });
    res.json({ ok: true });
  });

  router.put('/warden/students/:studentId/medical', requireAuth, requirePermission('hostel', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const studentId = Number(req.params['studentId']);
    if (!scope.isAdmin && !scope.canViewMedical) {
      res.status(403).json({ error: 'You do not have permission to access or update student medical records.' });
      return;
    }
    if (!canAccessStudent(scope, studentId)) {
      res.status(403).json({ error: 'Student is outside your assigned hostel scope.' });
      return;
    }
    const b = req.body as Record<string, string>;
    getDb()
      .prepare(
        `INSERT INTO student_medical_info
         (student_id, blood_group, allergies, medical_conditions, medications, doctor_name, doctor_phone, emergency_instructions, updated_by_user_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(student_id) DO UPDATE SET
           blood_group = excluded.blood_group,
           allergies = excluded.allergies,
           medical_conditions = excluded.medical_conditions,
           medications = excluded.medications,
           doctor_name = excluded.doctor_name,
           doctor_phone = excluded.doctor_phone,
           emergency_instructions = excluded.emergency_instructions,
           updated_by_user_id = excluded.updated_by_user_id,
           updated_at = datetime('now')`,
      )
      .run(
        studentId,
        String(b['bloodGroup'] || '').trim(),
        String(b['allergies'] || '').trim(),
        String(b['medicalConditions'] || '').trim(),
        String(b['medications'] || '').trim(),
        String(b['doctorName'] || '').trim(),
        String(b['doctorPhone'] || '').trim(),
        String(b['emergencyInstructions'] || '').trim(),
        req.authUser!.id,
      );
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'MEDICAL_INFO_UPDATED',
      entityType: 'student_medical_info',
      entityId: studentId,
      details: `Updated medical/emergency info for student #${studentId}`,
    });
    res.json({ ok: true });
  });

  // ---------------- HOSTEL ATTENDANCE & ROLL CALL ----------------
  router.get('/warden/attendance', requireAuth, requirePermission('hostel_attendance', 'read'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const hostelIds = getScopedHostelIds(scope);
    if (hostelIds !== null && hostelIds.length === 0) {
      res.json([]);
      return;
    }
    const clauses: string[] = ['1=1'];
    const params: Array<string | number> = [];
    if (hostelIds !== null) {
      clauses.push(`hat.hostel_id IN (${hostelIds.map(() => '?').join(',')})`);
      params.push(...hostelIds);
    }
    if (req.query['hostelId']) {
      const hId = Number(req.query['hostelId']);
      if (!canAccessHostel(scope, hId)) {
        res.status(403).json({ error: 'Not authorized for this hostel.' });
        return;
      }
      clauses.push('hat.hostel_id = ?');
      params.push(hId);
    }
    if (req.query['date']) {
      clauses.push('hat.att_date = ?');
      params.push(String(req.query['date']));
    }
    if (req.query['session']) {
      clauses.push('hat.session = ?');
      params.push(String(req.query['session']));
    }

    const rows = getDb()
      .prepare(
        `SELECT hat.*, h.name AS hostel_name, hr.room_number, s.full_name AS student_name, s.admission_no, c.name AS class_name
         FROM hostel_attendance hat
         JOIN hostels h ON h.id = hat.hostel_id
         JOIN students s ON s.id = hat.student_id
         LEFT JOIN hostel_rooms hr ON hr.id = hat.room_id
         LEFT JOIN classes c ON c.id = s.class_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY hat.att_date DESC, hr.room_number ASC, s.full_name ASC
         LIMIT 500`,
      )
      .all(...params) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        roomId: r['room_id'] ? Number(r['room_id']) : null,
        roomNumber: String(r['room_number'] || ''),
        studentId: Number(r['student_id']),
        studentName: String(r['student_name']),
        admissionNo: String(r['admission_no']),
        className: String(r['class_name'] || ''),
        attDate: String(r['att_date']),
        session: String(r['session']),
        status: String(r['status']),
        remarks: String(r['remarks'] || ''),
        markedByName: String(r['marked_by_name'] || ''),
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/attendance', requireAuth, requirePermission('hostel_attendance', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const { hostelId, attDate, session, entries } = req.body as {
      hostelId?: number;
      attDate?: string;
      session?: string;
      entries?: Array<{ studentId: number; status: string; remarks?: string }>;
    };
    const hId = Number(hostelId);
    const cleanSession = String(session || 'morning');
    if (!hId || !attDate || !['morning', 'evening', 'night', 'roll_call'].includes(cleanSession) || !Array.isArray(entries)) {
      res.status(400).json({ error: 'Hostel, date, valid session, and attendance entries are required.' });
      return;
    }
    if (!canAccessHostel(scope, hId)) {
      res.status(403).json({ error: 'You are not assigned to this hostel.' });
      return;
    }

    const db = getDb();
    const stmt = db.prepare(
      `INSERT INTO hostel_attendance (hostel_id, room_id, student_id, att_date, session, status, remarks, marked_by_user_id, marked_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, att_date, session) DO UPDATE SET
         status = excluded.status,
         remarks = excluded.remarks,
         marked_by_user_id = excluded.marked_by_user_id,
         marked_by_name = excluded.marked_by_name`,
    );

    const unexplainedAbsentees: string[] = [];
    for (const entry of entries) {
      const sId = Number(entry.studentId);
      const st = ['present', 'absent', 'on_leave', 'medical', 'late'].includes(entry.status) ? entry.status : 'present';
      if (!canAccessStudent(scope, sId)) continue;
      const alloc = getStudentHostelAllocation(sId);
      if (!alloc || alloc.hostelId !== hId) continue;

      stmt.run(hId, alloc.roomId, sId, attDate, cleanSession, st, String(entry.remarks || '').trim(), req.authUser!.id, req.authUser!.fullName);

      if (st === 'absent') {
        const leave = db
          .prepare(
            "SELECT id FROM hostel_leave_requests WHERE student_id = ? AND status = 'approved' AND actual_return IS NULL",
          )
          .get(sId);
        if (!leave) {
          const stu = db.prepare('SELECT full_name FROM students WHERE id = ?').get(sId) as { full_name: string } | undefined;
          if (stu) unexplainedAbsentees.push(stu.full_name);
        }
      }
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'HOSTEL_ATTENDANCE_MARKED',
      entityType: 'hostel_attendance',
      entityId: hId,
      details: `Marked ${cleanSession} attendance on ${attDate} (${entries.length} students, ${unexplainedAbsentees.length} unexplained absent)`,
    });

    if (unexplainedAbsentees.length > 0) {
      alertLeadership(
        'Unexplained Hostel Absence Alert',
        `${unexplainedAbsentees.length} student(s) absent during ${cleanSession.replace('_', ' ')} on ${attDate} without approved leave: ${unexplainedAbsentees.slice(0, 5).join(', ')}`,
        'hostel_alert',
      );
    }

    res.json({ ok: true, markedCount: entries.length, unexplainedAbsentees });
  });

  router.get('/warden/attendance/summary', requireAuth, requirePermission('hostel_attendance', 'read'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const hostelIds = getScopedHostelIds(scope);
    const period = req.query['period'] === 'monthly' ? 'monthly' : 'weekly';
    const { from, to } = getDateRangeForPeriod(period);

    if (hostelIds !== null && hostelIds.length === 0) {
      res.json({ period, from, to, overall: summarizeHostelAttendance([]), byStudent: [] });
      return;
    }

    const clauses = ['hat.att_date >= ?', 'hat.att_date <= ?'];
    const params: Array<string | number> = [from, to];
    if (hostelIds !== null) {
      clauses.push(`hat.hostel_id IN (${hostelIds.map(() => '?').join(',')})`);
      params.push(...hostelIds);
    }
    if (req.query['hostelId']) {
      const hId = Number(req.query['hostelId']);
      if (!canAccessHostel(scope, hId)) {
        res.status(403).json({ error: 'Not authorized for this hostel.' });
        return;
      }
      clauses.push('hat.hostel_id = ?');
      params.push(hId);
    }

    const rows = getDb()
      .prepare(
        `SELECT hat.student_id, hat.status, s.full_name, s.admission_no, hr.room_number
         FROM hostel_attendance hat
         JOIN students s ON s.id = hat.student_id
         LEFT JOIN hostel_rooms hr ON hr.id = hat.room_id
         WHERE ${clauses.join(' AND ')}`,
      )
      .all(...params) as Array<{ student_id: number; status: string; full_name: string; admission_no: string; room_number: string }>;

    const byStudentMap = new Map<number, { studentId: number; fullName: string; admissionNo: string; roomNumber: string; statuses: Array<{ status: string }> }>();
    for (const r of rows) {
      const entry = byStudentMap.get(r.student_id) ?? {
        studentId: r.student_id,
        fullName: r.full_name,
        admissionNo: r.admission_no,
        roomNumber: r.room_number || '',
        statuses: [],
      };
      entry.statuses.push({ status: r.status });
      byStudentMap.set(r.student_id, entry);
    }

    const byStudent = Array.from(byStudentMap.values()).map((st) => ({
      studentId: st.studentId,
      fullName: st.fullName,
      admissionNo: st.admissionNo,
      roomNumber: st.roomNumber,
      ...summarizeHostelAttendance(st.statuses),
    }));

    res.json({
      period,
      from,
      to,
      overall: summarizeHostelAttendance(rows.map((r) => ({ status: r.status }))),
      byStudent,
    });
  });

  // ---------------- LEAVE & OUTPASS MANAGEMENT ----------------
  router.get('/warden/leaves', requireAuth, requirePermission('hostel_leave', 'read'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    let sql = `
      SELECT hl.*, s.full_name AS student_name, s.admission_no, s.guardian_phone, c.name AS class_name,
             h.name AS hostel_name, hr.room_number
      FROM hostel_leave_requests hl
      JOIN students s ON s.id = hl.student_id
      JOIN hostels h ON h.id = hl.hostel_id
      LEFT JOIN classes c ON c.id = s.class_id
      LEFT JOIN hostel_rooms hr ON hr.id = hl.room_id
      WHERE 1=1
    `;
    const params: number[] = [];

    if (user.roleKey === 'student' && user.linkedStudentId) {
      sql += ' AND hl.student_id = ?';
      params.push(user.linkedStudentId);
    } else {
      const scope = getWardenScope(user);
      const hostelIds = getScopedHostelIds(scope);
      if (hostelIds !== null && hostelIds.length === 0) {
        res.json([]);
        return;
      }
      if (hostelIds !== null) {
        sql += ` AND hl.hostel_id IN (${hostelIds.map(() => '?').join(',')})`;
        params.push(...hostelIds);
      }
    }
    sql += ' ORDER BY hl.created_at DESC';

    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        studentId: Number(r['student_id']),
        studentName: String(r['student_name']),
        admissionNo: String(r['admission_no']),
        className: String(r['class_name'] || ''),
        guardianPhone: String(r['guardian_phone'] || ''),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        roomNumber: String(r['room_number'] || ''),
        leaveType: String(r['leave_type']),
        reason: String(r['reason']),
        destination: String(r['destination']),
        departurePlanned: String(r['departure_planned']),
        returnPlanned: String(r['return_planned']),
        actualDeparture: (r['actual_departure'] as string | null) ?? null,
        actualReturn: (r['actual_return'] as string | null) ?? null,
        status: String(r['status']),
        reviewedByName: String(r['reviewed_by_name'] || ''),
        reviewNotes: String(r['review_notes'] || ''),
        parentNotifiedAt: (r['parent_notified_at'] as string | null) ?? null,
        overdueAlertSent: Number(r['overdue_alert_sent']) === 1,
        isOverdue: isLeaveOverdue(String(r['status']), String(r['return_planned']), r['actual_return'] as string | null),
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/leaves', requireAuth, requirePermission('hostel_leave', 'write'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    const b = req.body as Record<string, unknown>;
    const isStudent = user.roleKey === 'student';
    const studentId = isStudent ? Number(user.linkedStudentId || 0) : Number(b['studentId'] || 0);
    if (!studentId) {
      res.status(400).json({ error: 'Student is required.' });
      return;
    }
    const alloc = getStudentHostelAllocation(studentId);
    if (!alloc) {
      res.status(400).json({ error: 'This student is not currently assigned to a hostel room.' });
      return;
    }
    if (!isStudent) {
      const scope = getWardenScope(user);
      if (!canAccessStudent(scope, studentId)) {
        res.status(403).json({ error: 'Student is outside your assigned hostel scope.' });
        return;
      }
    }
    const reason = String(b['reason'] || '').trim();
    const destination = String(b['destination'] || '').trim();
    const departurePlanned = String(b['departurePlanned'] || '').trim();
    const returnPlanned = String(b['returnPlanned'] || '').trim();
    if (!reason || !destination || !departurePlanned || !returnPlanned) {
      res.status(400).json({ error: 'Reason, destination, departure time, and expected return time are required.' });
      return;
    }
    const leaveType = b['leaveType'] === 'outpass' ? 'outpass' : 'leave';
    const r = getDb()
      .prepare(
        `INSERT INTO hostel_leave_requests (student_id, hostel_id, room_id, leave_type, reason, destination, departure_planned, return_planned, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      )
      .run(studentId, alloc.hostelId, alloc.roomId, leaveType, reason, destination, departurePlanned, returnPlanned);

    notifyHostelWardens(alloc.hostelId, 'New Leave/Outpass Request', `New ${leaveType} request submitted to ${destination}.`, 'hostel_leave');
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/warden/leaves/:id/review', requireAuth, requirePermission('hostel_leave', 'write'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.roleKey === 'student') {
      res.status(403).json({ error: 'Students cannot approve leave requests.' });
      return;
    }
    const scope = getWardenScope(user);
    if (!scope.isAdmin && !scope.canApproveLeave) {
      res.status(403).json({ error: 'You do not have permission to approve or reject leave requests.' });
      return;
    }
    const id = Number(req.params['id']);
    const db = getDb();
    const leave = db
      .prepare(
        `SELECT hl.*, s.full_name, s.user_id AS student_user_id, s.guardian_name
         FROM hostel_leave_requests hl JOIN students s ON s.id = hl.student_id WHERE hl.id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!leave) {
      res.status(404).json({ error: 'Leave request not found.' });
      return;
    }
    if (!canAccessHostel(scope, Number(leave['hostel_id']))) {
      res.status(403).json({ error: 'Leave request is outside your assigned hostel scope.' });
      return;
    }
    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    const reviewNotes = String(req.body?.reviewNotes || '').trim();
    const notifyParent = decision === 'approved';

    db.prepare(
      `UPDATE hostel_leave_requests
       SET status = ?, reviewed_by_user_id = ?, reviewed_by_name = ?, review_notes = ?,
           parent_notified_at = CASE WHEN ? = 1 THEN datetime('now') ELSE parent_notified_at END,
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(decision, user.id, user.fullName, reviewNotes, notifyParent ? 1 : 0, id);

    if (leave['student_user_id']) {
      createNotification({
        userId: Number(leave['student_user_id']),
        title: `Leave Request ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
        message: `Your ${String(leave['leave_type'])} to ${String(leave['destination'])} was ${decision}.`,
        category: 'hostel_leave',
      });
    }

    if (notifyParent) {
      db.prepare(
        `INSERT INTO hostel_messages (hostel_id, recipient_type, student_id, channel, subject, body, sender_user_id, sender_name, sender_role)
         VALUES (?, 'parent', ?, 'email_queued', ?, ?, ?, ?, ?)`,
      ).run(
        Number(leave['hostel_id']),
        Number(leave['student_id']),
        `Approved ${String(leave['leave_type']).toUpperCase()} Notice`,
        `Dear ${String(leave['guardian_name'] || 'Guardian')}, ${String(leave['full_name'])}'s ${String(leave['leave_type'])} to ${String(leave['destination'])} (${String(leave['departure_planned'])} to ${String(leave['return_planned'])}) has been approved.`,
        user.id,
        user.fullName,
        user.roleKey,
      );
      alertLeadership(
        'Approved Hostel Leave Notice',
        `${String(leave['full_name'])} approved for ${String(leave['leave_type'])} to ${String(leave['destination'])} by ${user.fullName}.`,
        'hostel_leave',
      );
    }

    recordAuditLog({
      userId: user.id,
      userName: user.fullName,
      userRole: user.roleKey,
      action: `LEAVE_${decision.toUpperCase()}`,
      entityType: 'hostel_leave',
      entityId: id,
      details: `${decision} ${String(leave['leave_type'])} for ${String(leave['full_name'])}`,
    });
    res.json({ ok: true });
  });

  router.patch('/warden/leaves/:id/movement', requireAuth, requirePermission('hostel_leave', 'write'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.roleKey === 'student') {
      res.status(403).json({ error: 'Only hostel staff can log departure and return times.' });
      return;
    }
    const scope = getWardenScope(user);
    const id = Number(req.params['id']);
    const db = getDb();
    const leave = db.prepare('SELECT hostel_id, status FROM hostel_leave_requests WHERE id = ?').get(id) as
      | { hostel_id: number; status: string }
      | undefined;
    if (!leave) {
      res.status(404).json({ error: 'Leave request not found.' });
      return;
    }
    if (!canAccessHostel(scope, leave.hostel_id)) {
      res.status(403).json({ error: 'Leave request is outside your assigned hostel scope.' });
      return;
    }
    const action = req.body?.action === 'return' ? 'return' : 'depart';
    const ts = req.body?.timestamp ? String(req.body.timestamp) : new Date().toISOString().slice(0, 16);
    if (action === 'depart') {
      db.prepare("UPDATE hostel_leave_requests SET actual_departure = ?, updated_at = datetime('now') WHERE id = ?").run(ts, id);
    } else {
      db.prepare("UPDATE hostel_leave_requests SET actual_return = ?, status = 'returned', updated_at = datetime('now') WHERE id = ?").run(ts, id);
    }
    recordAuditLog({
      userId: user.id,
      userName: user.fullName,
      userRole: user.roleKey,
      action: action === 'depart' ? 'LEAVE_DEPARTURE_LOGGED' : 'LEAVE_RETURN_LOGGED',
      entityType: 'hostel_leave',
      entityId: id,
      details: `Recorded ${action} at ${ts}`,
    });
    res.json({ ok: true });
  });

  // ---------------- HOSTEL VISITORS ----------------
  router.get('/warden/visitors', requireAuth, requirePermission('hostel_visitors', 'read'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const hostelIds = getScopedHostelIds(scope);
    if (hostelIds !== null && hostelIds.length === 0) {
      res.json([]);
      return;
    }
    const filter = hostelIds === null ? '' : `WHERE hv.hostel_id IN (${hostelIds.map(() => '?').join(',')})`;
    const rows = getDb()
      .prepare(
        `SELECT hv.*, h.name AS hostel_name, s.full_name AS student_name, s.admission_no, hr.room_number
         FROM hostel_visitors hv
         JOIN hostels h ON h.id = hv.hostel_id
         JOIN students s ON s.id = hv.student_id
         LEFT JOIN hostel_allocations ha ON ha.student_id = s.id AND ha.status = 'active'
         LEFT JOIN hostel_rooms hr ON hr.id = ha.room_id
         ${filter}
         ORDER BY hv.created_at DESC LIMIT 200`,
      )
      .all(...(hostelIds ?? [])) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        studentId: Number(r['student_id']),
        studentName: String(r['student_name']),
        admissionNo: String(r['admission_no']),
        roomNumber: String(r['room_number'] || ''),
        visitorName: String(r['visitor_name']),
        phone: String(r['phone'] || ''),
        relation: String(r['relation'] || ''),
        purpose: String(r['purpose'] || ''),
        badgeNo: String(r['badge_no'] || ''),
        status: String(r['status']),
        approvedByName: String(r['approved_by_name'] || ''),
        checkInAt: (r['check_in_at'] as string | null) ?? null,
        checkOutAt: (r['check_out_at'] as string | null) ?? null,
        notes: String(r['notes'] || ''),
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/visitors', requireAuth, requirePermission('hostel_visitors', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const b = req.body as Record<string, unknown>;
    const studentId = Number(b['studentId']);
    const visitorName = String(b['visitorName'] || '').trim();
    if (!studentId || !visitorName) {
      res.status(400).json({ error: 'Student and visitor name are required.' });
      return;
    }
    const alloc = getStudentHostelAllocation(studentId);
    if (!alloc) {
      res.status(400).json({ error: 'Selected student is not allocated to a hostel room.' });
      return;
    }
    if (!canAccessHostel(scope, alloc.hostelId)) {
      res.status(403).json({ error: 'Student is outside your assigned hostel scope.' });
      return;
    }
    const r = getDb()
      .prepare(
        `INSERT INTO hostel_visitors (hostel_id, student_id, visitor_name, phone, relation, purpose, badge_no, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(
        alloc.hostelId,
        studentId,
        visitorName,
        String(b['phone'] || '').trim(),
        String(b['relation'] || '').trim(),
        String(b['purpose'] || '').trim(),
        String(b['badgeNo'] || '').trim(),
        String(b['notes'] || '').trim(),
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/warden/visitors/:id', requireAuth, requirePermission('hostel_visitors', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const id = Number(req.params['id']);
    const db = getDb();
    const existing = db.prepare('SELECT hostel_id FROM hostel_visitors WHERE id = ?').get(id) as { hostel_id: number } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Visitor record not found.' });
      return;
    }
    if (!canAccessHostel(scope, existing.hostel_id)) {
      res.status(403).json({ error: 'Visitor record is outside your assigned hostel scope.' });
      return;
    }
    const action = String(req.body?.status || '');
    if (action === 'approved') {
      db.prepare("UPDATE hostel_visitors SET status = 'approved', approved_by_user_id = ?, approved_by_name = ? WHERE id = ?").run(
        req.authUser!.id,
        req.authUser!.fullName,
        id,
      );
    } else if (action === 'rejected') {
      db.prepare("UPDATE hostel_visitors SET status = 'rejected', approved_by_user_id = ?, approved_by_name = ? WHERE id = ?").run(
        req.authUser!.id,
        req.authUser!.fullName,
        id,
      );
    } else if (action === 'checked_in') {
      db.prepare("UPDATE hostel_visitors SET status = 'checked_in', check_in_at = datetime('now') WHERE id = ?").run(id);
    } else if (action === 'checked_out') {
      db.prepare("UPDATE hostel_visitors SET status = 'checked_out', check_out_at = datetime('now') WHERE id = ?").run(id);
    }
    res.json({ ok: true });
  });

  // ---------------- COMPLAINTS & CONFIDENTIAL INCIDENTS ----------------
  router.get('/warden/complaints', requireAuth, requirePermission('hostel_complaints', 'read'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    let sql = `
      SELECT hc.*, h.name AS hostel_name, hr.room_number, s.full_name AS student_name
      FROM hostel_complaints hc
      JOIN hostels h ON h.id = hc.hostel_id
      LEFT JOIN hostel_rooms hr ON hr.id = hc.room_id
      LEFT JOIN students s ON s.id = hc.student_id
      WHERE 1=1
    `;
    const params: number[] = [];
    if (user.roleKey === 'student' && user.linkedStudentId) {
      sql += ' AND hc.student_id = ?';
      params.push(user.linkedStudentId);
    } else {
      const scope = getWardenScope(user);
      const hostelIds = getScopedHostelIds(scope);
      if (hostelIds !== null && hostelIds.length === 0) {
        res.json([]);
        return;
      }
      if (hostelIds !== null) {
        sql += ` AND hc.hostel_id IN (${hostelIds.map(() => '?').join(',')})`;
        params.push(...hostelIds);
      }
    }
    sql += ' ORDER BY hc.created_at DESC';
    const rows = getDb().prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        roomId: r['room_id'] ? Number(r['room_id']) : null,
        roomNumber: String(r['room_number'] || ''),
        studentId: r['student_id'] ? Number(r['student_id']) : null,
        studentName: String(r['student_name'] || ''),
        category: String(r['category']),
        title: String(r['title']),
        description: String(r['description'] || ''),
        priority: String(r['priority']),
        status: String(r['status']),
        resolution: String(r['resolution'] || ''),
        escalatedToAdmin: Number(r['escalated_to_admin']) === 1,
        createdAt: String(r['created_at']),
        updatedAt: String(r['updated_at']),
      })),
    );
  });

  router.post('/warden/complaints', requireAuth, requirePermission('hostel_complaints', 'write'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    const b = req.body as Record<string, unknown>;
    const title = String(b['title'] || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Complaint title is required.' });
      return;
    }
    const isStudent = user.roleKey === 'student';
    const studentId = isStudent ? Number(user.linkedStudentId || 0) : b['studentId'] ? Number(b['studentId']) : null;
    let hostelId = b['hostelId'] ? Number(b['hostelId']) : 0;
    let roomId: number | null = b['roomId'] ? Number(b['roomId']) : null;
    if (studentId) {
      const alloc = getStudentHostelAllocation(studentId);
      if (alloc) {
        hostelId = alloc.hostelId;
        roomId = alloc.roomId;
      }
    }
    if (!hostelId) {
      res.status(400).json({ error: 'Hostel is required to file a complaint.' });
      return;
    }
    if (!isStudent && !canAccessHostel(getWardenScope(user), hostelId)) {
      res.status(403).json({ error: 'Hostel is outside your assigned scope.' });
      return;
    }
    const category = ['food', 'room', 'sanitation', 'health', 'bullying', 'safety', 'other'].includes(String(b['category']))
      ? String(b['category'])
      : 'other';
    const r = getDb()
      .prepare(
        `INSERT INTO hostel_complaints (hostel_id, room_id, student_id, category, title, description, priority, status, created_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(hostelId, roomId, studentId, category, title, String(b['description'] || '').trim(), String(b['priority'] || 'medium'), user.id);

    if (category === 'bullying' || category === 'safety') {
      alertLeadership('Urgent Hostel Safety Complaint', `${category.toUpperCase()}: ${title}`, 'hostel_alert');
    }
    notifyHostelWardens(hostelId, 'New Hostel Complaint', `${category}: ${title}`, 'hostel_complaint');
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/warden/complaints/:id', requireAuth, requirePermission('hostel_complaints', 'write'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.roleKey === 'student') {
      res.status(403).json({ error: 'Students cannot update complaint status.' });
      return;
    }
    const id = Number(req.params['id']);
    const db = getDb();
    const existing = db.prepare('SELECT hostel_id, title FROM hostel_complaints WHERE id = ?').get(id) as
      | { hostel_id: number; title: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    if (!canAccessHostel(getWardenScope(user), existing.hostel_id)) {
      res.status(403).json({ error: 'Complaint is outside your assigned scope.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const status = ['pending', 'under_review', 'resolved'].includes(String(b['status'])) ? String(b['status']) : 'under_review';
    const escalate = b['escalatedToAdmin'] ? 1 : 0;
    db.prepare(
      `UPDATE hostel_complaints
       SET status = ?, resolution = ?, escalated_to_admin = MAX(escalated_to_admin, ?),
           resolved_by_user_id = CASE WHEN ? = 'resolved' THEN ? ELSE resolved_by_user_id END,
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(status, String(b['resolution'] || '').trim(), escalate, status, user.id, id);

    if (escalate === 1) {
      alertLeadership('Escalated Hostel Complaint', `Complaint "${existing.title}" escalated by ${user.fullName}.`, 'hostel_alert');
    }
    res.json({ ok: true });
  });

  router.get('/warden/incidents', requireAuth, requirePermission('hostel_complaints', 'read'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.roleKey === 'student') {
      res.status(403).json({ error: 'Students cannot access disciplinary incident records.' });
      return;
    }
    const scope = getWardenScope(user);
    const hostelIds = getScopedHostelIds(scope);
    if (hostelIds !== null && hostelIds.length === 0) {
      res.json([]);
      return;
    }
    const clauses: string[] = ['1=1'];
    const params: Array<string | number> = [];
    if (hostelIds !== null) {
      clauses.push(`hi.hostel_id IN (${hostelIds.map(() => '?').join(',')})`);
      params.push(...hostelIds);
    }
    if (!scope.isAdmin && !scope.canViewConfidentialIncidents) {
      clauses.push('(hi.is_confidential = 0 OR hi.reported_by_user_id = ?)');
      params.push(user.id);
    }
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT hi.*, h.name AS hostel_name, hr.room_number, s.full_name AS student_name
         FROM hostel_incidents hi
         JOIN hostels h ON h.id = hi.hostel_id
         LEFT JOIN hostel_rooms hr ON hr.id = hi.room_id
         LEFT JOIN students s ON s.id = hi.student_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY hi.incident_date DESC, hi.id DESC`,
      )
      .all(...params) as Array<Record<string, unknown>>;

    const docs = db
      .prepare("SELECT id, original_name, mime_type, size_bytes, entity_type, entity_id, created_at FROM documents WHERE entity_type = 'hostel_incident'")
      .all() as Array<Record<string, unknown>>;
    const docsByInc = new Map<number, Array<Record<string, unknown>>>();
    for (const d of docs) {
      const eid = Number(d['entity_id']);
      const list = docsByInc.get(eid) ?? [];
      list.push({
        id: Number(d['id']),
        originalName: String(d['original_name']),
        mimeType: String(d['mime_type']),
        sizeBytes: Number(d['size_bytes']),
        entityType: String(d['entity_type']),
        entityId: eid,
        createdAt: String(d['created_at']),
      });
      docsByInc.set(eid, list);
    }

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        roomId: r['room_id'] ? Number(r['room_id']) : null,
        roomNumber: String(r['room_number'] || ''),
        studentId: r['student_id'] ? Number(r['student_id']) : null,
        studentName: String(r['student_name'] || ''),
        title: String(r['title']),
        description: String(r['description']),
        incidentDate: String(r['incident_date']),
        severity: String(r['severity']),
        isConfidential: Number(r['is_confidential']) === 1,
        escalatedToPrincipal: Number(r['escalated_to_principal']) === 1,
        actionTaken: String(r['action_taken'] || ''),
        reportedByName: String(r['reported_by_name'] || ''),
        attachments: docsByInc.get(Number(r['id'])) ?? [],
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/incidents', requireAuth, requirePermission('hostel_complaints', 'write'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.roleKey === 'student') {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }
    const scope = getWardenScope(user);
    const b = req.body as Record<string, unknown>;
    const hostelId = Number(b['hostelId']);
    const title = String(b['title'] || '').trim();
    const description = String(b['description'] || '').trim();
    if (!hostelId || !title || !description) {
      res.status(400).json({ error: 'Hostel, title, and description are required.' });
      return;
    }
    if (!canAccessHostel(scope, hostelId)) {
      res.status(403).json({ error: 'Hostel is outside your assigned scope.' });
      return;
    }
    const escalate = b['escalatedToPrincipal'] ? 1 : 0;
    const isConfidential = b['isConfidential'] ? 1 : 0;
    const studentId = b['studentId'] ? Number(b['studentId']) : null;
    const alloc = studentId ? getStudentHostelAllocation(studentId) : null;
    const r = getDb()
      .prepare(
        `INSERT INTO hostel_incidents
         (hostel_id, room_id, student_id, title, description, incident_date, severity, is_confidential, escalated_to_principal, action_taken, reported_by_user_id, reported_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        hostelId,
        alloc?.roomId ?? (b['roomId'] ? Number(b['roomId']) : null),
        studentId,
        title,
        description,
        String(b['incidentDate'] || new Date().toISOString().slice(0, 10)),
        String(b['severity'] || 'medium'),
        isConfidential,
        escalate,
        String(b['actionTaken'] || '').trim(),
        user.id,
        user.fullName,
      );

    if (escalate === 1 || b['severity'] === 'critical') {
      alertLeadership('Hostel Incident Escalated', `${String(b['severity'] || 'HIGH').toUpperCase()}: ${title} (reported by ${user.fullName})`, 'hostel_alert');
    }
    recordAuditLog({
      userId: user.id,
      userName: user.fullName,
      userRole: user.roleKey,
      action: 'HOSTEL_INCIDENT_LOGGED',
      entityType: 'hostel_incident',
      entityId: Number(r.lastInsertRowid),
      details: `Logged incident "${title}"${isConfidential ? ' [CONFIDENTIAL]' : ''}`,
    });
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  // ---------------- MAINTENANCE & CLEANLINESS ----------------
  router.get('/warden/maintenance', requireAuth, requirePermission('hostel_maintenance', 'read'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const hostelIds = getScopedHostelIds(scope);
    if (hostelIds !== null && hostelIds.length === 0) {
      res.json([]);
      return;
    }
    const filter = hostelIds === null ? '' : `WHERE hm.hostel_id IN (${hostelIds.map(() => '?').join(',')})`;
    const rows = getDb()
      .prepare(
        `SELECT hm.*, h.name AS hostel_name, hr.room_number
         FROM hostel_maintenance hm
         JOIN hostels h ON h.id = hm.hostel_id
         LEFT JOIN hostel_rooms hr ON hr.id = hm.room_id
         ${filter}
         ORDER BY hm.created_at DESC`,
      )
      .all(...(hostelIds ?? [])) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        roomId: r['room_id'] ? Number(r['room_id']) : null,
        roomNumber: String(r['room_number'] || ''),
        area: String(r['area']),
        title: String(r['title']),
        description: String(r['description'] || ''),
        isPropertyDamage: Number(r['is_property_damage']) === 1,
        priority: String(r['priority']),
        status: String(r['status']),
        reportedByName: String(r['reported_by_name'] || ''),
        resolutionNotes: String(r['resolution_notes'] || ''),
        createdAt: String(r['created_at']),
        updatedAt: String(r['updated_at']),
      })),
    );
  });

  router.post('/warden/maintenance', requireAuth, requirePermission('hostel_maintenance', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const b = req.body as Record<string, unknown>;
    const hostelId = Number(b['hostelId']);
    const title = String(b['title'] || '').trim();
    if (!hostelId || !title) {
      res.status(400).json({ error: 'Hostel and maintenance title are required.' });
      return;
    }
    if (!canAccessHostel(scope, hostelId)) {
      res.status(403).json({ error: 'Hostel is outside your assigned scope.' });
      return;
    }
    const r = getDb()
      .prepare(
        `INSERT INTO hostel_maintenance (hostel_id, room_id, area, title, description, is_property_damage, priority, status, reported_by_user_id, reported_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      )
      .run(
        hostelId,
        b['roomId'] ? Number(b['roomId']) : null,
        String(b['area'] || 'room'),
        title,
        String(b['description'] || '').trim(),
        b['isPropertyDamage'] ? 1 : 0,
        String(b['priority'] || 'medium'),
        req.authUser!.id,
        req.authUser!.fullName,
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/warden/maintenance/:id', requireAuth, requirePermission('hostel_maintenance', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const id = Number(req.params['id']);
    const db = getDb();
    const existing = db.prepare('SELECT hostel_id FROM hostel_maintenance WHERE id = ?').get(id) as { hostel_id: number } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }
    if (!canAccessHostel(scope, existing.hostel_id)) {
      res.status(403).json({ error: 'Outside your assigned hostel scope.' });
      return;
    }
    const status = ['open', 'in_progress', 'completed'].includes(String(req.body?.status)) ? String(req.body.status) : 'in_progress';
    db.prepare(
      "UPDATE hostel_maintenance SET status = ?, resolution_notes = ?, updated_at = datetime('now') WHERE id = ?",
    ).run(status, String(req.body?.resolutionNotes || '').trim(), id);
    res.json({ ok: true });
  });

  router.get('/warden/inspections', requireAuth, requirePermission('hostel_maintenance', 'read'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const hostelIds = getScopedHostelIds(scope);
    if (hostelIds !== null && hostelIds.length === 0) {
      res.json([]);
      return;
    }
    const filter = hostelIds === null ? '' : `WHERE hi.hostel_id IN (${hostelIds.map(() => '?').join(',')})`;
    const rows = getDb()
      .prepare(
        `SELECT hi.*, h.name AS hostel_name, hr.room_number
         FROM hostel_inspections hi
         JOIN hostels h ON h.id = hi.hostel_id
         LEFT JOIN hostel_rooms hr ON hr.id = hi.room_id
         ${filter}
         ORDER BY hi.inspection_date DESC, hi.id DESC LIMIT 200`,
      )
      .all(...(hostelIds ?? [])) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        roomId: r['room_id'] ? Number(r['room_id']) : null,
        roomNumber: String(r['room_number'] || ''),
        inspectionType: String(r['inspection_type']),
        inspectionDate: String(r['inspection_date']),
        rating: String(r['rating']),
        score: Number(r['score'] || 0),
        notes: String(r['notes'] || ''),
        inspectedByName: String(r['inspected_by_name'] || ''),
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/inspections', requireAuth, requirePermission('hostel_maintenance', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const b = req.body as Record<string, unknown>;
    const hostelId = Number(b['hostelId']);
    if (!hostelId) {
      res.status(400).json({ error: 'Hostel is required.' });
      return;
    }
    if (!canAccessHostel(scope, hostelId)) {
      res.status(403).json({ error: 'Outside your assigned hostel scope.' });
      return;
    }
    const r = getDb()
      .prepare(
        `INSERT INTO hostel_inspections (hostel_id, room_id, inspection_type, inspection_date, rating, score, notes, inspected_by_user_id, inspected_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        hostelId,
        b['roomId'] ? Number(b['roomId']) : null,
        b['inspectionType'] === 'sanitation' ? 'sanitation' : 'cleanliness',
        String(b['inspectionDate'] || new Date().toISOString().slice(0, 10)),
        String(b['rating'] || 'good'),
        Math.max(0, Math.min(100, Number(b['score'] ?? 80))),
        String(b['notes'] || '').trim(),
        req.authUser!.id,
        req.authUser!.fullName,
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  // ---------------- FOOD & MESS MANAGEMENT ----------------
  router.get('/warden/mess/menus', requireAuth, requirePermission('hostel_mess', 'read'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    let hostelIds: number[] | null = null;
    if (user.roleKey === 'student' && user.linkedStudentId) {
      const alloc = getStudentHostelAllocation(user.linkedStudentId);
      hostelIds = alloc ? [alloc.hostelId] : [];
    } else {
      hostelIds = getScopedHostelIds(getWardenScope(user));
    }
    if (hostelIds !== null && hostelIds.length === 0) {
      res.json([]);
      return;
    }
    const clauses: string[] = ['1=1'];
    const params: Array<string | number> = [];
    if (hostelIds !== null) {
      clauses.push(`mm.hostel_id IN (${hostelIds.map(() => '?').join(',')})`);
      params.push(...hostelIds);
    }
    if (req.query['date']) {
      clauses.push('mm.menu_date = ?');
      params.push(String(req.query['date']));
    }
    const rows = getDb()
      .prepare(
        `SELECT mm.*, h.name AS hostel_name
         FROM mess_menus mm JOIN hostels h ON h.id = mm.hostel_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY mm.menu_date DESC, mm.meal_type ASC`,
      )
      .all(...params) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        menuDate: String(r['menu_date']),
        mealType: String(r['meal_type']),
        itemsText: String(r['items_text']),
        notes: String(r['notes'] || ''),
      })),
    );
  });

  router.post('/warden/mess/menus', requireAuth, requirePermission('hostel_mess', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const b = req.body as Record<string, unknown>;
    const hostelId = Number(b['hostelId']);
    const menuDate = String(b['menuDate'] || '');
    const mealType = String(b['mealType'] || '');
    if (!hostelId || !menuDate || !['breakfast', 'lunch', 'snacks', 'dinner'].includes(mealType)) {
      res.status(400).json({ error: 'Hostel, date, and valid meal type are required.' });
      return;
    }
    if (!canAccessHostel(scope, hostelId)) {
      res.status(403).json({ error: 'Outside your assigned hostel scope.' });
      return;
    }
    getDb()
      .prepare(
        `INSERT INTO mess_menus (hostel_id, menu_date, meal_type, items_text, notes, updated_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(hostel_id, menu_date, meal_type) DO UPDATE SET
           items_text = excluded.items_text,
           notes = excluded.notes,
           updated_by_user_id = excluded.updated_by_user_id`,
      )
      .run(hostelId, menuDate, mealType, String(b['itemsText'] || '').trim(), String(b['notes'] || '').trim(), req.authUser!.id);
    res.json({ ok: true });
  });

  router.get('/warden/mess/feedback', requireAuth, requirePermission('hostel_mess', 'read'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const hostelIds = getScopedHostelIds(scope);
    if (hostelIds !== null && hostelIds.length === 0) {
      res.json([]);
      return;
    }
    const filter = hostelIds === null ? '' : `WHERE mf.hostel_id IN (${hostelIds.map(() => '?').join(',')})`;
    const rows = getDb()
      .prepare(
        `SELECT mf.*, h.name AS hostel_name
         FROM mess_feedback mf JOIN hostels h ON h.id = mf.hostel_id
         ${filter} ORDER BY mf.created_at DESC LIMIT 150`,
      )
      .all(...(hostelIds ?? [])) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        menuDate: String(r['menu_date']),
        mealType: String(r['meal_type']),
        entryType: String(r['entry_type']),
        rating: r['rating'] === null ? null : Number(r['rating']),
        description: String(r['description']),
        status: String(r['status']),
        reportedByName: String(r['reported_by_name'] || ''),
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/mess/feedback', requireAuth, requirePermission('hostel_mess', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const b = req.body as Record<string, unknown>;
    const hostelId = Number(b['hostelId']);
    const description = String(b['description'] || '').trim();
    if (!hostelId || !description) {
      res.status(400).json({ error: 'Hostel and description are required.' });
      return;
    }
    if (!canAccessHostel(scope, hostelId)) {
      res.status(403).json({ error: 'Outside your assigned hostel scope.' });
      return;
    }
    const r = getDb()
      .prepare(
        `INSERT INTO mess_feedback (hostel_id, menu_date, meal_type, entry_type, rating, description, status, reported_by_user_id, reported_by_name)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      )
      .run(
        hostelId,
        String(b['menuDate'] || new Date().toISOString().slice(0, 10)),
        String(b['mealType'] || 'lunch'),
        String(b['entryType'] || 'feedback'),
        b['rating'] ? Number(b['rating']) : null,
        description,
        req.authUser!.id,
        req.authUser!.fullName,
      );
    if (b['entryType'] === 'shortage' || b['entryType'] === 'kitchen_issue') {
      alertLeadership('Mess / Kitchen Issue Reported', `${String(b['entryType']).replace('_', ' ').toUpperCase()}: ${description}`, 'hostel_alert');
    }
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.post('/warden/mess/attendance', requireAuth, requirePermission('hostel_mess', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const { hostelId, mealDate, mealType, entries } = req.body as {
      hostelId?: number;
      mealDate?: string;
      mealType?: string;
      entries?: Array<{ studentId: number; status: string }>;
    };
    const hId = Number(hostelId);
    if (!hId || !mealDate || !mealType || !Array.isArray(entries)) {
      res.status(400).json({ error: 'Hostel, meal date, meal type, and entries are required.' });
      return;
    }
    if (!canAccessHostel(scope, hId)) {
      res.status(403).json({ error: 'Outside your assigned hostel scope.' });
      return;
    }
    const stmt = getDb().prepare(
      `INSERT INTO mess_attendance (hostel_id, student_id, meal_date, meal_type, status, marked_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, meal_date, meal_type) DO UPDATE SET status = excluded.status`,
    );
    for (const e of entries) {
      if (!canAccessStudent(scope, Number(e.studentId))) continue;
      stmt.run(hId, Number(e.studentId), mealDate, mealType, e.status || 'present', req.authUser!.id);
    }
    res.json({ ok: true });
  });

  // ---------------- DAILY WARDEN REPORTS ----------------
  router.get('/warden/reports', requireAuth, requirePermission('hostel_reports', 'read'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const hostelIds = getScopedHostelIds(scope);
    if (hostelIds !== null && hostelIds.length === 0) {
      res.json([]);
      return;
    }
    const filter = hostelIds === null ? '' : `WHERE wr.hostel_id IN (${hostelIds.map(() => '?').join(',')})`;
    const rows = getDb()
      .prepare(
        `SELECT wr.*, h.name AS hostel_name
         FROM warden_daily_reports wr JOIN hostels h ON h.id = wr.hostel_id
         ${filter} ORDER BY wr.report_date DESC, wr.id DESC LIMIT 100`,
      )
      .all(...(hostelIds ?? [])) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: Number(r['hostel_id']),
        hostelName: String(r['hostel_name']),
        reportDate: String(r['report_date']),
        morningSummary: String(r['morning_summary'] || ''),
        eveningSummary: String(r['evening_summary'] || ''),
        nightRollCallSummary: String(r['night_roll_call_summary'] || ''),
        studentsOnLeaveCount: Number(r['students_on_leave_count'] || 0),
        absentCount: Number(r['absent_count'] || 0),
        incidentsSummary: String(r['incidents_summary'] || ''),
        healthConcerns: String(r['health_concerns'] || ''),
        cleanlinessStatus: String(r['cleanliness_status'] || ''),
        maintenanceIssues: String(r['maintenance_issues'] || ''),
        observations: String(r['observations'] || ''),
        status: String(r['status']),
        submittedByName: String(r['submitted_by_name'] || ''),
        reviewedByName: String(r['reviewed_by_name'] || ''),
        reviewedAt: (r['reviewed_at'] as string | null) ?? null,
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/reports', requireAuth, requirePermission('hostel_reports', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const b = req.body as Record<string, unknown>;
    const hostelId = Number(b['hostelId']);
    if (!hostelId) {
      res.status(400).json({ error: 'Hostel is required.' });
      return;
    }
    if (!canAccessHostel(scope, hostelId)) {
      res.status(403).json({ error: 'Outside your assigned hostel scope.' });
      return;
    }
    const status = b['submitNow'] ? 'submitted' : 'draft';
    const r = getDb()
      .prepare(
        `INSERT INTO warden_daily_reports
         (hostel_id, report_date, morning_summary, evening_summary, night_roll_call_summary,
          students_on_leave_count, absent_count, incidents_summary, health_concerns,
          cleanliness_status, maintenance_issues, observations, status, submitted_by_user_id, submitted_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        hostelId,
        String(b['reportDate'] || new Date().toISOString().slice(0, 10)),
        String(b['morningSummary'] || '').trim(),
        String(b['eveningSummary'] || '').trim(),
        String(b['nightRollCallSummary'] || '').trim(),
        Math.max(0, Number(b['studentsOnLeaveCount'] || 0)),
        Math.max(0, Number(b['absentCount'] || 0)),
        String(b['incidentsSummary'] || '').trim(),
        String(b['healthConcerns'] || '').trim(),
        String(b['cleanlinessStatus'] || '').trim(),
        String(b['maintenanceIssues'] || '').trim(),
        String(b['observations'] || '').trim(),
        status,
        req.authUser!.id,
        req.authUser!.fullName,
      );
    if (status === 'submitted') {
      alertLeadership('Daily Warden Report Submitted', `${req.authUser!.fullName} submitted a daily hostel report for ${String(b['reportDate'] || '')}.`, 'hostel_report');
    }
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/warden/reports/:id/submit', requireAuth, requirePermission('hostel_reports', 'write'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const id = Number(req.params['id']);
    const existing = getDb().prepare('SELECT hostel_id, report_date FROM warden_daily_reports WHERE id = ?').get(id) as
      | { hostel_id: number; report_date: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    if (!canAccessHostel(scope, existing.hostel_id)) {
      res.status(403).json({ error: 'Outside your assigned hostel scope.' });
      return;
    }
    getDb().prepare("UPDATE warden_daily_reports SET status = 'submitted' WHERE id = ?").run(id);
    alertLeadership('Daily Warden Report Submitted', `${req.authUser!.fullName} submitted daily report for ${existing.report_date}.`, 'hostel_report');
    res.json({ ok: true });
  });

  router.patch('/warden/reports/:id/review', requireAuth, (req: AuthRequest, res) => {
    if (!isAdminRoleKey(req.authUser!.roleKey)) {
      res.status(403).json({ error: 'Only Principal or Administrators can mark daily reports as reviewed.' });
      return;
    }
    const id = Number(req.params['id']);
    getDb()
      .prepare("UPDATE warden_daily_reports SET status = 'reviewed', reviewed_by_name = ?, reviewed_at = datetime('now') WHERE id = ?")
      .run(req.authUser!.fullName, id);
    res.json({ ok: true });
  });

  // ---------------- COMMUNICATION & EMERGENCY ALERTS ----------------
  router.get('/warden/messages', requireAuth, requirePermission('hostel_reports', 'read'), (req: AuthRequest, res) => {
    const scope = getWardenScope(req.authUser!);
    const hostelIds = getScopedHostelIds(scope);
    const clauses: string[] = ['1=1'];
    const params: number[] = [];
    if (hostelIds !== null) {
      clauses.push(
        `(hm.recipient_user_id = ? OR hm.sender_user_id = ? ${hostelIds.length ? `OR hm.hostel_id IN (${hostelIds.map(() => '?').join(',')})` : ''})`,
      );
      params.push(req.authUser!.id, req.authUser!.id, ...hostelIds);
    }
    const rows = getDb()
      .prepare(
        `SELECT hm.*, h.name AS hostel_name, s.full_name AS student_name
         FROM hostel_messages hm
         LEFT JOIN hostels h ON h.id = hm.hostel_id
         LEFT JOIN students s ON s.id = hm.student_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY hm.created_at DESC LIMIT 120`,
      )
      .all(...params) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: Number(r['id']),
        hostelId: r['hostel_id'] ? Number(r['hostel_id']) : null,
        hostelName: String(r['hostel_name'] || ''),
        recipientType: String(r['recipient_type']),
        studentId: r['student_id'] ? Number(r['student_id']) : null,
        studentName: String(r['student_name'] || ''),
        recipientUserId: r['recipient_user_id'] ? Number(r['recipient_user_id']) : null,
        channel: String(r['channel']),
        subject: String(r['subject']),
        body: String(r['body']),
        isEmergency: Number(r['is_emergency']) === 1,
        senderName: String(r['sender_name'] || ''),
        senderRole: String(r['sender_role'] || ''),
        createdAt: String(r['created_at']),
      })),
    );
  });

  router.post('/warden/messages', requireAuth, requirePermission('hostel_reports', 'write'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    const scope = getWardenScope(user);
    const b = req.body as Record<string, unknown>;
    const subject = String(b['subject'] || '').trim();
    const body = String(b['body'] || '').trim();
    const recipientType = ['student_group', 'parent', 'admin', 'principal', 'warden'].includes(String(b['recipientType']))
      ? String(b['recipientType'])
      : 'admin';
    const hostelId = b['hostelId'] ? Number(b['hostelId']) : null;
    if (!subject || !body) {
      res.status(400).json({ error: 'Subject and message body are required.' });
      return;
    }
    if (hostelId && !canAccessHostel(scope, hostelId)) {
      res.status(403).json({ error: 'Outside your assigned hostel scope.' });
      return;
    }
    const isEmergency = b['isEmergency'] ? 1 : 0;
    const channel = recipientType === 'parent' ? 'email_queued' : 'in_app';
    const studentId = b['studentId'] ? Number(b['studentId']) : null;
    const recipientUserId = b['recipientUserId'] ? Number(b['recipientUserId']) : null;

    const r = getDb()
      .prepare(
        `INSERT INTO hostel_messages (hostel_id, recipient_type, student_id, recipient_user_id, channel, subject, body, is_emergency, sender_user_id, sender_name, sender_role)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(hostelId, recipientType, studentId, recipientUserId, channel, subject, body, isEmergency, user.id, user.fullName, user.roleKey);

    if (isEmergency === 1) {
      alertLeadership(`EMERGENCY: ${subject}`, `${user.fullName}: ${body}`, 'emergency');
    } else if (recipientType === 'principal' || recipientType === 'admin') {
      alertLeadership(`Hostel Message: ${subject}`, `${user.fullName}: ${body}`, 'hostel_message');
    } else if (recipientType === 'student_group' && hostelId) {
      const stuRows = getDb()
        .prepare(
          `SELECT s.user_id FROM hostel_allocations ha
           JOIN students s ON s.id = ha.student_id
           WHERE ha.hostel_id = ? AND ha.status = 'active' AND s.user_id IS NOT NULL`,
        )
        .all(hostelId) as Array<{ user_id: number }>;
      for (const st of stuRows) {
        createNotification({ userId: st.user_id, title: subject, message: body, category: 'hostel_announcement' });
      }
    } else if (recipientType === 'warden' && hostelId) {
      notifyHostelWardens(hostelId, subject, body, 'hostel_message');
    }

    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  return router;
}
