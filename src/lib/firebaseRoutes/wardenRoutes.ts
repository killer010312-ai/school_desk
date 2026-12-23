import { isAdminRoleKey } from '../../shared/rbac.ts';
import {
  calculateOccupancyRate,
  getDateRangeForPeriod,
  isLeaveOverdue,
  summarizeHostelAttendance,
} from '../../shared/warden.ts';
import {
  type AnyRecord,
  broadcastNotificationToRole,
  createDocWithId,
  listDocs,
  patchDoc,
  removeDoc,
  syncPublicStats,
  upsertDoc,
} from '../firebaseDb.ts';
import { type RouteContext, matchPattern, num, requireUser, str } from './routerTypes.ts';

export async function handleWardenRoutes(ctx: RouteContext): Promise<{ matched: true; data: unknown } | { matched: false }> {
  const { method, path, body, query } = ctx;
  if (!path.startsWith('/warden/')) return { matched: false };

  const user = requireUser(ctx);
  const isAdmin = isAdminRoleKey(user.roleKey);

  // /warden/scope
  if (method === 'GET' && path === '/warden/scope') {
    const [assignments, hostels, users] = await Promise.all([
      listDocs<AnyRecord>('warden_assignments', [], 100).catch(() => []),
      listDocs<AnyRecord>('hostels', [], 100).catch(() => []),
      listDocs<AnyRecord>('users', [], 200).catch(() => []),
    ]);
    const hMap = new Map(hostels.map((h) => [num(h['id']), h]));
    const uMap = new Map(users.map((u) => [num(u['id']), u]));
    const mine = assignments
      .filter((a) => isAdmin || num(a['wardenUserId']) === user.id)
      .map((a) => ({
        ...a,
        wardenName: uMap.get(num(a['wardenUserId']))?.['fullName'] ?? '',
        hostelName: hMap.get(num(a['hostelId']))?.['name'] ?? '',
        hostelGenderType: hMap.get(num(a['hostelId']))?.['genderType'] ?? 'boys',
      }));
    return {
      matched: true,
      data: {
        isAdmin,
        canAssignRooms: isAdmin || mine.some((a) => Boolean((a as AnyRecord)['canAssignRooms'])),
        canApproveLeave: isAdmin || mine.length === 0 || mine.some((a) => Boolean((a as AnyRecord)['canApproveLeave'])),
        canViewMedical: isAdmin || mine.some((a) => Boolean((a as AnyRecord)['canViewMedical'])),
        canViewConfidentialIncidents: isAdmin || mine.some((a) => Boolean((a as AnyRecord)['canViewConfidentialIncidents'])),
        assignments: mine,
      },
    };
  }

  // /warden/dashboard
  if (method === 'GET' && path === '/warden/dashboard') {
    const today = new Date().toISOString().slice(0, 10);
    const nowMs = Date.now();
    const [assignments, users, hostels, rooms, allocs, students, att, leaves, complaints, maintenance, incidents] = await Promise.all([
      listDocs<AnyRecord>('warden_assignments', [], 100).catch(() => []),
      listDocs<AnyRecord>('users', [], 200).catch(() => []),
      listDocs<AnyRecord>('hostels', [], 100).catch(() => []),
      listDocs<AnyRecord>('hostel_rooms', [], 300).catch(() => []),
      listDocs<AnyRecord>('hostel_allocations', [], 500).catch(() => []),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostel_attendance', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostel_leave_requests', [], 200).catch(() => []),
      listDocs<AnyRecord>('hostel_complaints', [], 200).catch(() => []),
      listDocs<AnyRecord>('hostel_maintenance', [], 200).catch(() => []),
      listDocs<AnyRecord>('hostel_incidents', [], 100).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const hMap = new Map(hostels.map((h) => [num(h['id']), h]));
    const rMap = new Map(rooms.map((r) => [num(r['id']), r]));
    const uMap = new Map(users.map((u) => [num(u['id']), u]));

    const mine = assignments
      .filter((a) => isAdmin || num(a['wardenUserId']) === user.id)
      .map((a) => ({
        ...a,
        wardenName: uMap.get(num(a['wardenUserId']))?.['fullName'] ?? '',
        hostelName: hMap.get(num(a['hostelId']))?.['name'] ?? '',
        hostelGenderType: hMap.get(num(a['hostelId']))?.['genderType'] ?? 'boys',
      }));
    const scope = {
      isAdmin,
      canAssignRooms: isAdmin || mine.some((a) => Boolean((a as AnyRecord)['canAssignRooms'])),
      canApproveLeave: isAdmin || mine.length === 0 || mine.some((a) => Boolean((a as AnyRecord)['canApproveLeave'])),
      canViewMedical: isAdmin || mine.some((a) => Boolean((a as AnyRecord)['canViewMedical'])),
      canViewConfidentialIncidents: isAdmin || mine.some((a) => Boolean((a as AnyRecord)['canViewConfidentialIncidents'])),
      assignments: mine,
    };

    const activeAllocs = allocs.filter((a) => a['status'] !== 'released');
    const boysCount = activeAllocs.filter((a) => String(stMap.get(num(a['studentId']))?.['gender'] ?? '').toLowerCase() === 'male').length;
    const girlsCount = activeAllocs.filter((a) => String(stMap.get(num(a['studentId']))?.['gender'] ?? '').toLowerCase() === 'female').length;
    const totalBeds = rooms.reduce((s, r) => s + num(r['capacity']), 0);
    const occupiedBeds = activeAllocs.length;
    const todayAtt = att.filter((a) => a['attDate'] === today);
    const approvedLeaveStudentIds = new Set(
      leaves.filter((l) => l['status'] === 'approved').map((l) => num(l['studentId'])),
    );
    const todaySummary = summarizeHostelAttendance(
      todayAtt.map((a) => ({
        status: String(a['status'] ?? ''),
        hasApprovedLeave: approvedLeaveStudentIds.has(num(a['studentId'])),
      })),
    );
    const overdueLeaves = leaves.filter((l) =>
      isLeaveOverdue(String(l['status'] ?? ''), String(l['returnPlanned'] ?? ''), l['actualReturn'] as string | null | undefined, nowMs),
    );
    const pendingLeaves = leaves.filter((l) => l['status'] === 'pending');
    const pendingComplaints = complaints.filter((c) => c['status'] !== 'resolved');
    const pendingMaintenance = maintenance.filter((m) => m['status'] !== 'completed');

    const alerts: Array<{ level: 'critical' | 'warning' | 'info'; title: string; detail: string; module: string }> = [];
    if (todaySummary.unexplainedAbsences > 0) {
      alerts.push({
        level: 'critical',
        title: `${todaySummary.unexplainedAbsences} unexplained hostel absence(s) today`,
        detail: 'Follow up with affected students and notify guardians if needed.',
        module: 'hostel_attendance',
      });
    }
    if (overdueLeaves.length > 0) {
      alerts.push({
        level: 'warning',
        title: `${overdueLeaves.length} overdue leave return(s)`,
        detail: 'Approved leave or outpass return time has passed without check-in.',
        module: 'hostel_leave',
      });
    }
    if (pendingComplaints.length > 0) {
      alerts.push({
        level: 'info',
        title: `${pendingComplaints.length} open hostel complaint(s)`,
        detail: 'Review and update resolution status in Complaints & Discipline.',
        module: 'hostel_complaints',
      });
    }

    const hostelBreakdown = hostels.map((h) => {
      const hRooms = rooms.filter((r) => num(r['hostelId']) === num(h['id']));
      const hBeds = hRooms.reduce((sum, r) => sum + num(r['capacity']), 0);
      const hOccupied = activeAllocs.filter((a) => num(a['hostelId']) === num(h['id'])).length;
      return {
        id: num(h['id']),
        name: String(h['name'] ?? ''),
        code: String(h['code'] ?? ''),
        genderType: String(h['genderType'] ?? 'boys'),
        roomCount: hRooms.length,
        totalBeds: hBeds,
        occupiedBeds: hOccupied,
        occupancyRate: calculateOccupancyRate(hOccupied, hBeds),
      };
    });

    return {
      matched: true,
      data: {
        portal: 'warden',
        scope,
        hasAssignments: isAdmin || mine.length > 0,
        stats: {
          totalStudents: activeAllocs.length,
          boysCount,
          girlsCount,
          hostelCount: hostels.length,
          totalRooms: rooms.length,
          totalBeds,
          occupiedBeds,
          occupancyRate: calculateOccupancyRate(occupiedBeds, totalBeds),
          todayPresent: todaySummary.present + todaySummary.late,
          todayTotalMarked: todaySummary.total,
          todayAttendanceRate: todaySummary.total > 0 ? todaySummary.attendanceRate : null,
          absentToday: todaySummary.absent,
          onApprovedLeave: approvedLeaveStudentIds.size,
          pendingLeaves: pendingLeaves.length,
          overdueLeaves: overdueLeaves.length,
          pendingComplaints: pendingComplaints.length,
          pendingMaintenance: pendingMaintenance.length,
          recentIncidentsCount: incidents.length,
        },
        alerts,
        recentIncidents: incidents.slice(0, 6).map((inc) => ({
          id: num(inc['id']),
          title: String(inc['title'] ?? ''),
          severity: String(inc['severity'] ?? 'medium'),
          incidentDate: String(inc['incidentDate'] ?? ''),
          isConfidential: Boolean(inc['isConfidential']),
          escalatedToPrincipal: Boolean(inc['escalatedToPrincipal']),
          hostelName: String(hMap.get(num(inc['hostelId']))?.['name'] ?? ''),
          studentName: String(stMap.get(num(inc['studentId']))?.['fullName'] ?? ''),
        })),
        pendingLeaveList: pendingLeaves.slice(0, 6).map((l) => ({
          id: num(l['id']),
          studentName: String(stMap.get(num(l['studentId']))?.['fullName'] ?? ''),
          admissionNo: String(stMap.get(num(l['studentId']))?.['admissionNo'] ?? ''),
          hostelName: String(hMap.get(num(l['hostelId']))?.['name'] ?? ''),
          roomNumber: String(rMap.get(num(l['roomId']))?.['roomNumber'] ?? ''),
          leaveType: String(l['leaveType'] ?? 'leave'),
          destination: String(l['destination'] ?? ''),
          departurePlanned: String(l['departurePlanned'] ?? ''),
          returnPlanned: String(l['returnPlanned'] ?? ''),
        })),
        hostelBreakdown,
      },
    };
  }

  // Hostels CRUD
  if (method === 'GET' && path === '/warden/hostels') {
    const [hostels, rooms, allocs, assigns] = await Promise.all([
      listDocs<AnyRecord>('hostels', [], 100),
      listDocs<AnyRecord>('hostel_rooms', [], 300).catch(() => []),
      listDocs<AnyRecord>('hostel_allocations', [], 500).catch(() => []),
      listDocs<AnyRecord>('warden_assignments', [], 100).catch(() => []),
    ]);
    return {
      matched: true,
      data: hostels.map((h) => {
        const hRooms = rooms.filter((r) => num(r['hostelId']) === num(h['id']));
        return {
          ...h,
          roomCount: hRooms.length,
          totalBeds: hRooms.reduce((s, r) => s + num(r['capacity']), 0),
          occupiedBeds: allocs.filter((a) => num(a['hostelId']) === num(h['id']) && a['status'] !== 'released').length,
          wardenCount: assigns.filter((a) => num(a['hostelId']) === num(h['id'])).length,
        };
      }),
    };
  }
  if (method === 'POST' && path === '/warden/hostels') {
    const created = await createDocWithId('hostels', {
      name: str(body['name'], 120),
      code: str(body['code'] || `HST-${Date.now().toString().slice(-4)}`, 30),
      genderType: str(body['genderType'] || 'boys', 16),
      address: str(body['address'], 240),
      capacity: num(body['capacity']),
      status: str(body['status'] || 'active', 20),
    });
    await syncPublicStats();
    return { matched: true, data: { id: created.id } };
  }
  const hMatch = matchPattern('/warden/hostels/:id', path);
  if (hMatch && method === 'PUT') {
    await patchDoc('hostels', hMatch['id'], {
      name: str(body['name'], 120),
      code: str(body['code'], 30),
      genderType: str(body['genderType'] || 'boys', 16),
      address: str(body['address'], 240),
      capacity: num(body['capacity']),
      status: str(body['status'] || 'active', 20),
    });
    return { matched: true, data: { ok: true } };
  }
  if (hMatch && method === 'DELETE') {
    await removeDoc('hostels', hMatch['id']);
    await syncPublicStats();
    return { matched: true, data: { ok: true } };
  }

  // Rooms
  if (method === 'GET' && path === '/warden/rooms') {
    const [rooms, hostels, allocs, students] = await Promise.all([
      listDocs<AnyRecord>('hostel_rooms', [], 300),
      listDocs<AnyRecord>('hostels', [], 100).catch(() => []),
      listDocs<AnyRecord>('hostel_allocations', [], 500).catch(() => []),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
    ]);
    const hMap = new Map(hostels.map((h) => [num(h['id']), String(h['name'])]));
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const hostelId = query.get('hostelId');
    return {
      matched: true,
      data: rooms
        .filter((r) => !hostelId || num(r['hostelId']) === num(hostelId))
        .map((r) => {
          const occ = allocs
            .filter((a) => num(a['roomId']) === num(r['id']) && a['status'] !== 'released')
            .map((a) => ({
              studentId: num(a['studentId']),
              fullName: String(stMap.get(num(a['studentId']))?.['fullName'] ?? ''),
              admissionNo: String(stMap.get(num(a['studentId']))?.['admissionNo'] ?? ''),
              bedLabel: String(a['bedLabel'] ?? ''),
            }));
          const cap = num(r['capacity'], 4);
          return {
            ...r,
            hostelName: hMap.get(num(r['hostelId'])) ?? '',
            occupiedBeds: occ.length,
            availableBeds: Math.max(0, cap - occ.length),
            occupants: occ,
          };
        }),
    };
  }
  if (method === 'POST' && path === '/warden/rooms') {
    const created = await createDocWithId('hostel_rooms', {
      hostelId: num(body['hostelId']),
      blockName: str(body['blockName'] || 'Main', 60),
      floorLabel: str(body['floorLabel'] || 'Ground', 40),
      roomNumber: str(body['roomNumber'], 30),
      capacity: num(body['capacity'], 4),
      roomType: str(body['roomType'] || 'Dormitory', 40),
      status: str(body['status'] || 'available', 20),
    });
    return { matched: true, data: { id: created.id } };
  }
  const rDel = matchPattern('/warden/rooms/:id', path);
  if (rDel && method === 'DELETE') {
    await removeDoc('hostel_rooms', rDel['id']);
    return { matched: true, data: { ok: true } };
  }

  // Warden Assignments
  if (method === 'GET' && path === '/warden/available-wardens') {
    const users = await listDocs<AnyRecord>('users', [], 200);
    return {
      matched: true,
      data: users
        .filter((u) => !u['deletedAt'] && u['isActive'] === true)
        .map((u) => ({
          id: num(u['id']),
          fullName: String(u['fullName']),
          email: String(u['email'] ?? ''),
          identifier: String(u['identifier'] ?? ''),
        })),
    };
  }
  if (method === 'GET' && path === '/warden/assignments') {
    const [assigns, users, hostels] = await Promise.all([
      listDocs<AnyRecord>('warden_assignments', [], 100),
      listDocs<AnyRecord>('users', [], 200).catch(() => []),
      listDocs<AnyRecord>('hostels', [], 100).catch(() => []),
    ]);
    const uMap = new Map(users.map((u) => [num(u['id']), u]));
    const hMap = new Map(hostels.map((h) => [num(h['id']), h]));
    return {
      matched: true,
      data: assigns.map((a) => ({
        ...a,
        wardenName: uMap.get(num(a['wardenUserId']))?.['fullName'] ?? '',
        wardenEmail: uMap.get(num(a['wardenUserId']))?.['email'] ?? '',
        hostelName: hMap.get(num(a['hostelId']))?.['name'] ?? '',
      })),
    };
  }
  if (method === 'POST' && path === '/warden/assignments') {
    const created = await createDocWithId('warden_assignments', {
      wardenUserId: num(body['wardenUserId']),
      hostelId: num(body['hostelId']),
      blockName: str(body['blockName'], 60),
      floorLabel: str(body['floorLabel'], 40),
      canAssignRooms: Boolean(body['canAssignRooms']),
      canApproveLeave: body['canApproveLeave'] !== false,
      canViewMedical: body['canViewMedical'] !== false,
      canViewConfidentialIncidents: Boolean(body['canViewConfidentialIncidents']),
    });
    return { matched: true, data: { id: created.id } };
  }
  const waDel = matchPattern('/warden/assignments/:id', path);
  if (waDel && method === 'DELETE') {
    await removeDoc('warden_assignments', waDel['id']);
    return { matched: true, data: { ok: true } };
  }

  // Students & Allocations & Medical
  if (method === 'GET' && path === '/warden/students') {
    const today = new Date().toISOString().slice(0, 10);
    const hostelId = query.get('hostelId');
    const [allocs, students, hostels, rooms, classes, sections, att, leaves, med] = await Promise.all([
      listDocs<AnyRecord>('hostel_allocations', [], 500),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostels', [], 100).catch(() => []),
      listDocs<AnyRecord>('hostel_rooms', [], 300).catch(() => []),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('sections', [], 300).catch(() => []),
      listDocs<AnyRecord>('hostel_attendance', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostel_leave_requests', [], 200).catch(() => []),
      listDocs<AnyRecord>('student_medical_info', [], 300).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const hMap = new Map(hostels.map((h) => [num(h['id']), String(h['name'])]));
    const rMap = new Map(rooms.map((r) => [num(r['id']), r]));
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    const secMap = new Map(sections.map((s) => [num(s['id']), String(s['name'])]));
    const medMap = new Map(med.map((m) => [num(m['studentId']), m]));

    return {
      matched: true,
      data: allocs
        .filter((a) => a['status'] !== 'released' && (!hostelId || num(a['hostelId']) === num(hostelId)))
        .map((a) => {
          const s = stMap.get(num(a['studentId'])) ?? {};
          const r = rMap.get(num(a['roomId'])) ?? {};
          const todayA = att.find((x) => num(x['studentId']) === num(a['studentId']) && x['attDate'] === today);
          return {
            id: num(a['studentId']),
            userId: s['userId'] ? num(s['userId']) : null,
            admissionNo: String(s['admissionNo'] ?? ''),
            fullName: String(s['fullName'] ?? ''),
            gender: String(s['gender'] ?? ''),
            photoUrl: s['photoUrl'] ? String(s['photoUrl']) : null,
            classId: s['classId'] ? num(s['classId']) : null,
            className: s['classId'] ? cMap.get(num(s['classId'])) ?? '' : '',
            sectionName: s['sectionId'] ? secMap.get(num(s['sectionId'])) ?? '' : '',
            guardianName: String(s['guardianName'] ?? ''),
            guardianPhone: String(s['guardianPhone'] ?? ''),
            emergencyContact: String(s['emergencyContact'] ?? ''),
            hostelId: num(a['hostelId']),
            hostelName: hMap.get(num(a['hostelId'])) ?? '',
            roomId: num(a['roomId']),
            blockName: String(r['blockName'] ?? ''),
            floorLabel: String(r['floorLabel'] ?? ''),
            roomNumber: String(r['roomNumber'] ?? ''),
            bedLabel: String(a['bedLabel'] ?? ''),
            todayAttendanceStatus: todayA?.['status'] ?? null,
            onApprovedLeave: leaves.some((l) => num(l['studentId']) === num(a['studentId']) && l['status'] === 'approved'),
            medicalInfo: medMap.get(num(a['studentId'])) ?? null,
          };
        }),
    };
  }
  if (method === 'GET' && path === '/warden/unassigned-students') {
    const [students, allocs, classes] = await Promise.all([
      listDocs<AnyRecord>('students', [], 500),
      listDocs<AnyRecord>('hostel_allocations', [], 500).catch(() => []),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
    ]);
    const assigned = new Set(allocs.filter((a) => a['status'] !== 'released').map((a) => num(a['studentId'])));
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    return {
      matched: true,
      data: students
        .filter((s) => !s['deletedAt'] && !assigned.has(num(s['id'])))
        .map((s) => ({
          id: num(s['id']),
          fullName: String(s['fullName']),
          admissionNo: String(s['admissionNo']),
          className: s['classId'] ? cMap.get(num(s['classId'])) ?? '' : '',
          gender: String(s['gender'] ?? ''),
        })),
    };
  }
  if (method === 'POST' && path === '/warden/allocations') {
    const studentId = num(body['studentId']);
    await upsertDoc('hostel_allocations', studentId, {
      id: studentId,
      studentId,
      hostelId: num(body['hostelId']),
      roomId: num(body['roomId']),
      bedLabel: str(body['bedLabel'], 30),
      status: 'active',
    });
    return { matched: true, data: { id: studentId } };
  }
  const allocDel = matchPattern('/warden/allocations/:studentId', path);
  if (allocDel && method === 'DELETE') {
    await removeDoc('hostel_allocations', allocDel['studentId']);
    return { matched: true, data: { ok: true } };
  }
  const medPut = matchPattern('/warden/students/:studentId/medical', path);
  if (medPut && method === 'PUT') {
    const sid = num(medPut['studentId']);
    await upsertDoc('student_medical_info', sid, {
      id: sid,
      studentId: sid,
      bloodGroup: str(body['bloodGroup'], 16),
      allergies: str(body['allergies'], 500),
      medicalConditions: str(body['medicalConditions'], 500),
      medications: str(body['medications'], 500),
      doctorName: str(body['doctorName'], 120),
      doctorPhone: str(body['doctorPhone'], 40),
      emergencyInstructions: str(body['emergencyInstructions'], 1000),
    });
    return { matched: true, data: { ok: true } };
  }

  // Attendance
  if (method === 'GET' && path === '/warden/attendance') {
    const [rows, students, hostels, rooms] = await Promise.all([
      listDocs<AnyRecord>('hostel_attendance', [], 500),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostels', [], 100).catch(() => []),
      listDocs<AnyRecord>('hostel_rooms', [], 300).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const hMap = new Map(hostels.map((h) => [num(h['id']), String(h['name'])]));
    const rMap = new Map(rooms.map((r) => [num(r['id']), String(r['roomNumber'] ?? '')]));
    const hostelId = query.get('hostelId');
    const date = query.get('date');
    const session = query.get('session');
    const filtered = rows
      .filter(
        (r) =>
          (!hostelId || num(r['hostelId']) === num(hostelId)) &&
          (!date || r['attDate'] === date) &&
          (!session || r['session'] === session),
      )
      .map((r) => ({
        ...r,
        studentName: String(stMap.get(num(r['studentId']))?.['fullName'] ?? ''),
        admissionNo: String(stMap.get(num(r['studentId']))?.['admissionNo'] ?? ''),
        hostelName: hMap.get(num(r['hostelId'])) ?? '',
        roomNumber: r['roomId'] ? rMap.get(num(r['roomId'])) ?? '' : '',
      }));
    filtered.sort((a, b) => String((b as AnyRecord)['attDate'] ?? '').localeCompare(String((a as AnyRecord)['attDate'] ?? '')));
    return {
      matched: true,
      data: filtered,
    };
  }
  if (method === 'POST' && path === '/warden/attendance') {
    const entries = Array.isArray(body['entries']) ? (body['entries'] as AnyRecord[]) : [];
    const hostelId = num(body['hostelId']);
    const attDate = str(body['date'] || body['attDate'], 20) || new Date().toISOString().slice(0, 10);
    const session = str(body['session'] || 'night', 20);
    const [existingRows, students, allocs, leaves] = await Promise.all([
      listDocs<AnyRecord>('hostel_attendance', [], 500).catch(() => []),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostel_allocations', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostel_leave_requests', [], 300).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const allocMap = new Map(allocs.filter((a) => a['status'] !== 'released').map((a) => [num(a['studentId']), a]));
    const approvedLeaveIds = new Set(
      leaves.filter((l) => l['status'] === 'approved').map((l) => num(l['studentId'])),
    );
    const existingByStudent = new Map<number, number>();
    for (const r of existingRows) {
      if (num(r['hostelId']) === hostelId && r['attDate'] === attDate && r['session'] === session) {
        existingByStudent.set(num(r['studentId']), num(r['id']));
      }
    }

    const unexplainedAbsentees: string[] = [];
    for (const e of entries) {
      const studentId = num(e['studentId']);
      const entryHostelId = num(body['hostelId'] ?? e['hostelId']);
      const status = str(e['status'] || 'present', 20);
      const roomId = e['roomId'] ? num(e['roomId']) : allocMap.get(studentId)?.['roomId'] ? num(allocMap.get(studentId)?.['roomId']) : null;
      const payload = {
        hostelId: entryHostelId,
        roomId,
        studentId,
        attDate,
        session,
        status,
        remarks: str(e['remarks'], 200),
        markedByName: user.fullName,
      };
      const existingId = existingByStudent.get(studentId);
      if (existingId) {
        await patchDoc('hostel_attendance', existingId, payload);
      } else {
        await createDocWithId('hostel_attendance', payload);
      }
      if (status === 'absent' && !approvedLeaveIds.has(studentId)) {
        const studentName = String(stMap.get(studentId)?.['fullName'] ?? `Student #${studentId}`);
        unexplainedAbsentees.push(studentName);
      }
    }

    if (unexplainedAbsentees.length > 0) {
      const msg = `${unexplainedAbsentees.length} unexplained hostel absence(s) on ${attDate} (${session.replace('_', ' ')}): ${unexplainedAbsentees.join(', ')}.`;
      await Promise.all([
        broadcastNotificationToRole('principal', 'Unexplained Hostel Absence', msg, 'hostel'),
        broadcastNotificationToRole('school_admin', 'Unexplained Hostel Absence', msg, 'hostel'),
        broadcastNotificationToRole('super_admin', 'Unexplained Hostel Absence', msg, 'hostel'),
      ]);
    }

    return { matched: true, data: { ok: true, markedCount: entries.length, unexplainedAbsentees } };
  }
  if (method === 'GET' && path === '/warden/attendance/summary') {
    const period = query.get('period') === 'monthly' ? 'monthly' : 'weekly';
    const hostelId = query.get('hostelId');
    const { from, to } = getDateRangeForPeriod(period);
    const [rows, students, allocs, rooms, leaves] = await Promise.all([
      listDocs<AnyRecord>('hostel_attendance', [], 500),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostel_allocations', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostel_rooms', [], 300).catch(() => []),
      listDocs<AnyRecord>('hostel_leave_requests', [], 300).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const rMap = new Map(rooms.map((r) => [num(r['id']), String(r['roomNumber'] ?? '')]));
    const allocRoomMap = new Map(
      allocs
        .filter((a) => a['status'] !== 'released')
        .map((a) => [num(a['studentId']), rMap.get(num(a['roomId'])) ?? '']),
    );
    const approvedLeaveIds = new Set(
      leaves.filter((l) => l['status'] === 'approved').map((l) => num(l['studentId'])),
    );

    const filtered = rows.filter((r) => {
      const dateStr = String(r['attDate'] ?? '');
      if (hostelId && num(r['hostelId']) !== num(hostelId)) return false;
      return dateStr >= from && dateStr <= to;
    });

    const overall = summarizeHostelAttendance(
      filtered.map((r) => ({
        status: String(r['status'] ?? ''),
        hasApprovedLeave: approvedLeaveIds.has(num(r['studentId'])),
      })),
    );

    const grouped = new Map<number, AnyRecord[]>();
    for (const r of filtered) {
      const sid = num(r['studentId']);
      const list = grouped.get(sid) ?? [];
      list.push(r);
      grouped.set(sid, list);
    }

    const byStudent = Array.from(grouped.entries())
      .map(([studentId, entries]) => {
        const stu = stMap.get(studentId);
        const counts = summarizeHostelAttendance(
          entries.map((r) => ({
            status: String(r['status'] ?? ''),
            hasApprovedLeave: approvedLeaveIds.has(studentId),
          })),
        );
        const entryRoomId = entries.find((e) => e['roomId'])?.['roomId'];
        const roomNumber = entryRoomId ? rMap.get(num(entryRoomId)) ?? allocRoomMap.get(studentId) ?? '' : allocRoomMap.get(studentId) ?? '';
        return {
          studentId,
          fullName: String(stu?.['fullName'] ?? `Student #${studentId}`),
          admissionNo: String(stu?.['admissionNo'] ?? ''),
          roomNumber,
          total: counts.total,
          present: counts.present,
          absent: counts.absent,
          onLeave: counts.onLeave,
          late: counts.late,
          attendanceRate: counts.attendanceRate,
        };
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));

    return {
      matched: true,
      data: {
        period,
        from,
        to,
        overall,
        byStudent,
      },
    };
  }

  // Leaves
  if (method === 'GET' && path === '/warden/leaves') {
    const [rows, students, hostels] = await Promise.all([
      listDocs<AnyRecord>('hostel_leave_requests', [], 300),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('hostels', [], 100).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const hMap = new Map(hostels.map((h) => [num(h['id']), String(h['name'])]));
    return {
      matched: true,
      data: rows.map((r) => ({
        ...r,
        studentName: stMap.get(num(r['studentId']))?.['fullName'] ?? '',
        admissionNo: stMap.get(num(r['studentId']))?.['admissionNo'] ?? '',
        hostelName: hMap.get(num(r['hostelId'])) ?? '',
      })),
    };
  }
  if (method === 'POST' && path === '/warden/leaves') {
    const created = await createDocWithId('hostel_leave_requests', {
      studentId: num(body['studentId']),
      hostelId: num(body['hostelId']),
      roomId: body['roomId'] ? num(body['roomId']) : null,
      leaveType: str(body['leaveType'] || 'leave', 20),
      reason: str(body['reason'], 500),
      destination: str(body['destination'], 200),
      departurePlanned: str(body['departurePlanned'], 40),
      returnPlanned: str(body['returnPlanned'], 40),
      actualDeparture: null,
      actualReturn: null,
      status: 'pending',
      reviewedByName: '',
      reviewNotes: '',
    });
    return { matched: true, data: { id: created.id } };
  }
  const lvReview = matchPattern('/warden/leaves/:id/review', path);
  if (lvReview && method === 'PATCH') {
    await patchDoc('hostel_leave_requests', lvReview['id'], {
      status: str(body['status'] || 'approved', 20),
      reviewedByName: user.fullName,
      reviewNotes: str(body['reviewNotes'], 400),
    });
    return { matched: true, data: { ok: true } };
  }
  const lvMove = matchPattern('/warden/leaves/:id/movement', path);
  if (lvMove && method === 'PATCH') {
    const isReturn = body['action'] === 'return' || body['status'] === 'returned';
    await patchDoc('hostel_leave_requests', lvMove['id'], isReturn
      ? { actualReturn: new Date().toISOString(), status: 'returned' }
      : { actualDeparture: new Date().toISOString() });
    return { matched: true, data: { ok: true } };
  }

  // Visitors
  if (method === 'GET' && path === '/warden/visitors') {
    return { matched: true, data: await listDocs<AnyRecord>('hostel_visitors', [], 200) };
  }
  if (method === 'POST' && path === '/warden/visitors') {
    const created = await createDocWithId('hostel_visitors', {
      hostelId: num(body['hostelId']),
      studentId: num(body['studentId']),
      visitorName: str(body['visitorName'], 120),
      phone: str(body['phone'], 40),
      relation: str(body['relation'], 60),
      purpose: str(body['purpose'], 200),
      badgeNo: str(body['badgeNo'], 40),
      status: 'pending',
      approvedByName: '',
      checkInAt: null,
      checkOutAt: null,
      notes: str(body['notes'], 300),
    });
    return { matched: true, data: { id: created.id } };
  }
  const hvPatch = matchPattern('/warden/visitors/:id', path);
  if (hvPatch && method === 'PATCH') {
    await patchDoc('hostel_visitors', hvPatch['id'], {
      status: str(body['status'], 20),
      approvedByName: user.fullName,
      ...(body['status'] === 'checked_in' ? { checkInAt: new Date().toISOString() } : {}),
      ...(body['status'] === 'checked_out' ? { checkOutAt: new Date().toISOString() } : {}),
    });
    return { matched: true, data: { ok: true } };
  }

  // Complaints & Incidents
  if (method === 'GET' && path === '/warden/complaints') {
    return { matched: true, data: await listDocs<AnyRecord>('hostel_complaints', [], 200) };
  }
  if (method === 'POST' && path === '/warden/complaints') {
    const created = await createDocWithId('hostel_complaints', {
      hostelId: num(body['hostelId']),
      roomId: body['roomId'] ? num(body['roomId']) : null,
      studentId: body['studentId'] ? num(body['studentId']) : null,
      category: str(body['category'] || 'other', 30),
      title: str(body['title'], 160),
      description: str(body['description'], 1500),
      priority: str(body['priority'] || 'medium', 20),
      status: 'pending',
      resolution: '',
      escalatedToAdmin: Boolean(body['escalatedToAdmin']),
    });
    return { matched: true, data: { id: created.id } };
  }
  const compPatch = matchPattern('/warden/complaints/:id', path);
  if (compPatch && method === 'PATCH') {
    await patchDoc('hostel_complaints', compPatch['id'], {
      status: str(body['status'] || 'resolved', 20),
      resolution: str(body['resolution'], 1000),
      escalatedToAdmin: Boolean(body['escalatedToAdmin']),
    });
    return { matched: true, data: { ok: true } };
  }
  if (method === 'GET' && path === '/warden/incidents') {
    const rows = await listDocs<AnyRecord>('hostel_incidents', [], 200);
    return { matched: true, data: rows.map((r) => ({ ...r, attachments: [] })) };
  }
  if (method === 'POST' && path === '/warden/incidents') {
    const created = await createDocWithId('hostel_incidents', {
      hostelId: num(body['hostelId']),
      roomId: body['roomId'] ? num(body['roomId']) : null,
      studentId: body['studentId'] ? num(body['studentId']) : null,
      title: str(body['title'], 160),
      description: str(body['description'], 2000),
      incidentDate: str(body['incidentDate'], 20) || new Date().toISOString().slice(0, 10),
      severity: str(body['severity'] || 'medium', 20),
      isConfidential: Boolean(body['isConfidential']),
      escalatedToPrincipal: Boolean(body['escalatedToPrincipal']),
      actionTaken: str(body['actionTaken'], 1000),
      reportedByName: user.fullName,
    });
    return { matched: true, data: { id: created.id } };
  }

  // Maintenance & Inspections
  if (method === 'GET' && path === '/warden/maintenance') {
    return { matched: true, data: await listDocs<AnyRecord>('hostel_maintenance', [], 200) };
  }
  if (method === 'POST' && path === '/warden/maintenance') {
    const created = await createDocWithId('hostel_maintenance', {
      hostelId: num(body['hostelId']),
      roomId: body['roomId'] ? num(body['roomId']) : null,
      area: str(body['area'] || 'room', 30),
      title: str(body['title'], 160),
      description: str(body['description'], 1500),
      isPropertyDamage: Boolean(body['isPropertyDamage']),
      priority: str(body['priority'] || 'medium', 20),
      status: 'open',
      reportedByName: user.fullName,
      resolutionNotes: '',
    });
    return { matched: true, data: { id: created.id } };
  }
  const mtPatch = matchPattern('/warden/maintenance/:id', path);
  if (mtPatch && method === 'PATCH') {
    await patchDoc('hostel_maintenance', mtPatch['id'], {
      status: str(body['status'] || 'in_progress', 20),
      resolutionNotes: str(body['resolutionNotes'], 1000),
    });
    return { matched: true, data: { ok: true } };
  }
  if (method === 'GET' && path === '/warden/inspections') {
    return { matched: true, data: await listDocs<AnyRecord>('hostel_inspections', [], 200) };
  }
  if (method === 'POST' && path === '/warden/inspections') {
    const created = await createDocWithId('hostel_inspections', {
      hostelId: num(body['hostelId']),
      roomId: body['roomId'] ? num(body['roomId']) : null,
      inspectionType: str(body['inspectionType'] || 'cleanliness', 30),
      inspectionDate: str(body['inspectionDate'], 20) || new Date().toISOString().slice(0, 10),
      rating: str(body['rating'] || 'good', 20),
      score: num(body['score'], 80),
      notes: str(body['notes'], 1000),
      inspectedByName: user.fullName,
    });
    return { matched: true, data: { id: created.id } };
  }

  // Mess
  if (method === 'GET' && path === '/warden/mess/menus') {
    const date = query.get('date');
    const rows = await listDocs<AnyRecord>('mess_menus', [], 200);
    return { matched: true, data: rows.filter((m) => !date || m['menuDate'] === date) };
  }
  if (method === 'POST' && path === '/warden/mess/menus') {
    const created = await createDocWithId('mess_menus', {
      hostelId: num(body['hostelId']),
      menuDate: str(body['menuDate'], 20),
      mealType: str(body['mealType'] || 'breakfast', 20),
      itemsText: str(body['itemsText'], 1000),
      notes: str(body['notes'], 400),
    });
    return { matched: true, data: { id: created.id } };
  }
  if (method === 'GET' && path === '/warden/mess/feedback') {
    return { matched: true, data: await listDocs<AnyRecord>('mess_feedback', [], 200) };
  }
  if (method === 'POST' && path === '/warden/mess/feedback') {
    const created = await createDocWithId('mess_feedback', {
      hostelId: num(body['hostelId']),
      menuDate: str(body['menuDate'], 20) || new Date().toISOString().slice(0, 10),
      mealType: str(body['mealType'] || 'lunch', 20),
      entryType: str(body['entryType'] || 'feedback', 30),
      rating: body['rating'] ? num(body['rating']) : null,
      description: str(body['description'], 1000),
      status: 'open',
      reportedByName: user.fullName,
    });
    return { matched: true, data: { id: created.id } };
  }
  if (method === 'POST' && path === '/warden/mess/attendance') {
    const entries = Array.isArray(body['entries']) ? (body['entries'] as AnyRecord[]) : [];
    for (const e of entries) {
      await createDocWithId('mess_attendance', {
        hostelId: num(body['hostelId']),
        studentId: num(e['studentId']),
        mealDate: str(body['mealDate'], 20) || new Date().toISOString().slice(0, 10),
        mealType: str(body['mealType'] || 'lunch', 20),
        status: str(e['status'] || 'present', 20),
      });
    }
    return { matched: true, data: { ok: true } };
  }

  // Daily Reports & Messages
  if (method === 'GET' && path === '/warden/reports') {
    return { matched: true, data: await listDocs<AnyRecord>('warden_daily_reports', [], 100) };
  }
  if (method === 'POST' && path === '/warden/reports') {
    const created = await createDocWithId('warden_daily_reports', {
      hostelId: num(body['hostelId']),
      reportDate: str(body['reportDate'], 20) || new Date().toISOString().slice(0, 10),
      morningSummary: str(body['morningSummary'], 500),
      eveningSummary: str(body['eveningSummary'], 500),
      nightRollCallSummary: str(body['nightRollCallSummary'], 500),
      studentsOnLeaveCount: num(body['studentsOnLeaveCount']),
      absentCount: num(body['absentCount']),
      incidentsSummary: str(body['incidentsSummary'], 1000),
      healthConcerns: str(body['healthConcerns'], 1000),
      cleanlinessStatus: str(body['cleanlinessStatus'], 200),
      maintenanceIssues: str(body['maintenanceIssues'], 1000),
      observations: str(body['observations'], 1000),
      status: 'draft',
      submittedByName: user.fullName,
      reviewedByName: '',
      reviewedAt: null,
    });
    return { matched: true, data: { id: created.id } };
  }
  const repSub = matchPattern('/warden/reports/:id/submit', path);
  if (repSub && method === 'PATCH') {
    await patchDoc('warden_daily_reports', repSub['id'], { status: 'submitted' });
    return { matched: true, data: { ok: true } };
  }
  const repRev = matchPattern('/warden/reports/:id/review', path);
  if (repRev && method === 'PATCH') {
    await patchDoc('warden_daily_reports', repRev['id'], {
      status: 'reviewed',
      reviewedByName: user.fullName,
      reviewedAt: new Date().toISOString(),
    });
    return { matched: true, data: { ok: true } };
  }
  if (method === 'GET' && path === '/warden/messages') {
    return { matched: true, data: await listDocs<AnyRecord>('hostel_messages', [], 200) };
  }
  if (method === 'POST' && path === '/warden/messages') {
    const created = await createDocWithId('hostel_messages', {
      hostelId: body['hostelId'] ? num(body['hostelId']) : null,
      recipientType: str(body['recipientType'] || 'student_group', 30),
      studentId: body['studentId'] ? num(body['studentId']) : null,
      recipientUserId: body['recipientUserId'] ? num(body['recipientUserId']) : null,
      channel: 'in_app',
      subject: str(body['subject'], 160),
      body: str(body['body'], 2000),
      isEmergency: Boolean(body['isEmergency']),
      senderName: user.fullName,
      senderRole: user.roleKey,
    });
    return { matched: true, data: { id: created.id } };
  }

  return { matched: false };
}
