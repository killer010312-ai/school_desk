import { Router } from 'express';
import type { GradeBand } from '../../shared/types.ts';
import { calculateGrade, findTimetableConflicts } from '../../shared/validators.ts';
import { type AuthRequest, requireAuth, requirePermission } from '../auth.ts';
import { broadcastNotificationToClass, getDb, recordAuditLog } from '../db.ts';

function getGradingScale(): GradeBand[] {
  const row = getDb()
    .prepare('SELECT grading_scale_json FROM school_settings WHERE id = 1')
    .get() as { grading_scale_json: string } | undefined;
  try {
    return row ? (JSON.parse(row.grading_scale_json) as GradeBand[]) : [];
  } catch {
    return [];
  }
}

export function createAcademicRouter(): Router {
  const router = Router();

  // ---------------- CLASSES ----------------
  router.get('/classes', requireAuth, (req, res) => {
    const db = getDb();
    const includeArchived = req.query['includeArchived'] === 'true';
    const rows = db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM sections s WHERE s.class_id = c.id AND s.is_archived = 0) AS section_count,
                (SELECT COUNT(*) FROM students st WHERE st.class_id = c.id AND st.deleted_at IS NULL) AS student_count
         FROM classes c
         ${includeArchived ? '' : 'WHERE c.is_archived = 0'}
         ORDER BY c.numeric_order ASC, c.name ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: r['id'],
        name: r['name'],
        numericOrder: r['numeric_order'],
        academicYearId: r['academic_year_id'],
        isArchived: r['is_archived'] === 1,
        sectionCount: Number(r['section_count'] || 0),
        studentCount: Number(r['student_count'] || 0),
      })),
    );
  });

  router.post('/classes', requireAuth, requirePermission('academics', 'write'), (req: AuthRequest, res) => {
    const { name, numericOrder, academicYearId } = req.body as {
      name?: string;
      numericOrder?: number;
      academicYearId?: number | null;
    };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Class name is required.' });
      return;
    }
    const r = getDb()
      .prepare('INSERT INTO classes (name, numeric_order, academic_year_id) VALUES (?, ?, ?)')
      .run(name.trim(), Number(numericOrder || 0), academicYearId ?? null);
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'CLASS_CREATED',
      entityType: 'classes',
      entityId: Number(r.lastInsertRowid),
      details: `Created class ${name.trim()}`,
    });
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.put('/classes/:id', requireAuth, requirePermission('academics', 'write'), (req, res) => {
    const id = Number(req.params['id']);
    const { name, numericOrder, isArchived } = req.body as {
      name?: string;
      numericOrder?: number;
      isArchived?: boolean;
    };
    getDb()
      .prepare('UPDATE classes SET name = ?, numeric_order = ?, is_archived = ? WHERE id = ?')
      .run(String(name || '').trim(), Number(numericOrder || 0), isArchived ? 1 : 0, id);
    res.json({ ok: true });
  });

  router.delete('/classes/:id', requireAuth, requirePermission('academics', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM classes WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- SECTIONS ----------------
  router.get('/sections', requireAuth, (req, res) => {
    const db = getDb();
    const classId = req.query['classId'] ? Number(req.query['classId']) : null;
    const rows = db
      .prepare(
        `SELECT s.*, c.name AS class_name, t.full_name AS class_teacher_name,
                (SELECT COUNT(*) FROM students st WHERE st.section_id = s.id AND st.deleted_at IS NULL) AS student_count
         FROM sections s
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN teachers t ON t.id = s.class_teacher_id
         WHERE s.is_archived = 0 ${classId ? 'AND s.class_id = ?' : ''}
         ORDER BY c.numeric_order ASC, s.name ASC`,
      )
      .all(...(classId ? [classId] : [])) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: r['id'],
        classId: r['class_id'],
        className: r['class_name'],
        name: r['name'],
        roomLabel: r['room_label'],
        capacity: r['capacity'],
        classTeacherId: r['class_teacher_id'],
        classTeacherName: r['class_teacher_name'] ?? null,
        studentCount: Number(r['student_count'] || 0),
        isArchived: r['is_archived'] === 1,
      })),
    );
  });

  router.post('/sections', requireAuth, requirePermission('academics', 'write'), (req, res) => {
    const { classId, name, roomLabel, capacity, classTeacherId } = req.body as Record<string, unknown>;
    if (!classId || !String(name || '').trim()) {
      res.status(400).json({ error: 'Class and section name are required.' });
      return;
    }
    try {
      const r = getDb()
        .prepare(
          'INSERT INTO sections (class_id, name, room_label, capacity, class_teacher_id) VALUES (?, ?, ?, ?, ?)',
        )
        .run(
          Number(classId),
          String(name).trim(),
          String(roomLabel || '').trim(),
          Number(capacity || 40),
          classTeacherId ? Number(classTeacherId) : null,
        );
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'Section already exists for this class.' });
    }
  });

  router.put('/sections/:id', requireAuth, requirePermission('academics', 'write'), (req, res) => {
    const id = Number(req.params['id']);
    const b = req.body as Record<string, unknown>;
    getDb()
      .prepare('UPDATE sections SET name = ?, room_label = ?, capacity = ?, class_teacher_id = ? WHERE id = ?')
      .run(
        String(b['name'] || '').trim(),
        String(b['roomLabel'] || '').trim(),
        Number(b['capacity'] || 40),
        b['classTeacherId'] ? Number(b['classTeacherId']) : null,
        id,
      );
    res.json({ ok: true });
  });

  router.delete('/sections/:id', requireAuth, requirePermission('academics', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM sections WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- SUBJECTS ----------------
  router.get('/subjects', requireAuth, (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT s.*, c.name AS class_name
         FROM subjects s
         LEFT JOIN classes c ON c.id = s.class_id
         WHERE s.is_archived = 0
         ORDER BY s.name ASC`,
      )
      .all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        name: r['name'],
        code: r['code'],
        subjectType: r['subject_type'],
        classId: r['class_id'],
        className: r['class_name'] ?? null,
        maxMarks: r['max_marks'],
        passMarks: r['pass_marks'],
        isArchived: r['is_archived'] === 1,
      })),
    );
  });

  router.post('/subjects', requireAuth, requirePermission('academics', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b['name'] || '').trim() || !String(b['code'] || '').trim()) {
      res.status(400).json({ error: 'Subject name and code are required.' });
      return;
    }
    try {
      const r = getDb()
        .prepare(
          'INSERT INTO subjects (name, code, subject_type, class_id, max_marks, pass_marks) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          String(b['name']).trim(),
          String(b['code']).trim().toUpperCase(),
          String(b['subjectType'] || 'compulsory'),
          b['classId'] ? Number(b['classId']) : null,
          Number(b['maxMarks'] || 100),
          Number(b['passMarks'] || 40),
        );
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'Subject code already exists.' });
    }
  });

  router.put('/subjects/:id', requireAuth, requirePermission('academics', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        'UPDATE subjects SET name = ?, code = ?, subject_type = ?, class_id = ?, max_marks = ?, pass_marks = ? WHERE id = ?',
      )
      .run(
        String(b['name'] || '').trim(),
        String(b['code'] || '').trim().toUpperCase(),
        String(b['subjectType'] || 'compulsory'),
        b['classId'] ? Number(b['classId']) : null,
        Number(b['maxMarks'] || 100),
        Number(b['passMarks'] || 40),
        Number(req.params['id']),
      );
    res.json({ ok: true });
  });

  router.delete('/subjects/:id', requireAuth, requirePermission('academics', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM subjects WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- TEACHER ASSIGNMENTS ----------------
  router.get('/assignments', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    let sql = `
      SELECT ta.*, t.full_name AS teacher_name, t.employee_id,
             c.name AS class_name, sec.name AS section_name,
             sub.name AS subject_name, sub.code AS subject_code
      FROM teacher_assignments ta
      JOIN teachers t ON t.id = ta.teacher_id
      JOIN classes c ON c.id = ta.class_id
      LEFT JOIN sections sec ON sec.id = ta.section_id
      JOIN subjects sub ON sub.id = ta.subject_id
      WHERE t.deleted_at IS NULL
    `;
    const params: number[] = [];
    if (user.roleKey === 'teacher' && user.linkedTeacherId) {
      sql += ' AND ta.teacher_id = ?';
      params.push(user.linkedTeacherId);
    }
    sql += ' ORDER BY c.numeric_order ASC, sub.name ASC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        teacherId: r['teacher_id'],
        teacherName: r['teacher_name'],
        employeeId: r['employee_id'],
        classId: r['class_id'],
        className: r['class_name'],
        sectionId: r['section_id'],
        sectionName: r['section_name'] ?? null,
        subjectId: r['subject_id'],
        subjectName: r['subject_name'],
        subjectCode: r['subject_code'],
        isClassTeacher: r['is_class_teacher'] === 1,
        weeklyPeriods: r['weekly_periods'],
      })),
    );
  });

  router.post('/assignments', requireAuth, requirePermission('academics', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const teacherId = Number(b['teacherId']);
    const classId = Number(b['classId']);
    const sectionId = b['sectionId'] ? Number(b['sectionId']) : null;
    const subjectId = Number(b['subjectId']);
    const isClassTeacher = Boolean(b['isClassTeacher']);
    const weeklyPeriods = Number(b['weeklyPeriods'] || 5);

    if (!teacherId || !classId || !subjectId) {
      res.status(400).json({ error: 'Teacher, class, and subject are required.' });
      return;
    }

    // Warn on duplicate subject assignment in the same class+section
    const dup = db
      .prepare(
        `SELECT id FROM teacher_assignments
         WHERE class_id = ? AND COALESCE(section_id, 0) = COALESCE(?, 0) AND subject_id = ?`,
      )
      .get(classId, sectionId, subjectId);

    if (dup) {
      res.status(409).json({ error: 'This subject already has a teacher assigned for the selected class/section.' });
      return;
    }

    const r = db
      .prepare(
        `INSERT INTO teacher_assignments (teacher_id, class_id, section_id, subject_id, is_class_teacher, weekly_periods)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(teacherId, classId, sectionId, subjectId, isClassTeacher ? 1 : 0, weeklyPeriods);

    if (isClassTeacher && sectionId) {
      db.prepare('UPDATE sections SET class_teacher_id = ? WHERE id = ?').run(teacherId, sectionId);
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'TEACHER_ASSIGNED',
      entityType: 'teacher_assignments',
      entityId: Number(r.lastInsertRowid),
      details: `Assigned teacher #${teacherId} to class #${classId} subject #${subjectId}`,
    });
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.delete('/assignments/:id', requireAuth, requirePermission('academics', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM teacher_assignments WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- TIMETABLES (with conflict detection) ----------------
  router.get('/timetables', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const classId = req.query['classId'] ? Number(req.query['classId']) : null;
    const teacherId = req.query['teacherId'] ? Number(req.query['teacherId']) : null;

    let sql = `
      SELECT tt.*, c.name AS class_name, sec.name AS section_name,
             sub.name AS subject_name, t.full_name AS teacher_name
      FROM timetables tt
      JOIN classes c ON c.id = tt.class_id
      LEFT JOIN sections sec ON sec.id = tt.section_id
      LEFT JOIN subjects sub ON sub.id = tt.subject_id
      LEFT JOIN teachers t ON t.id = tt.teacher_id
      WHERE 1=1
    `;
    const params: number[] = [];

    if (user.roleKey === 'student' && user.linkedStudentId) {
      const stu = db.prepare('SELECT class_id FROM students WHERE id = ?').get(user.linkedStudentId) as
        | { class_id: number | null }
        | undefined;
      if (!stu?.class_id) {
        res.json([]);
        return;
      }
      sql += ' AND tt.class_id = ? AND tt.is_published = 1';
      params.push(stu.class_id);
    } else if (user.roleKey === 'teacher' && user.linkedTeacherId) {
      sql += ' AND (tt.teacher_id = ? OR tt.is_published = 1)';
      params.push(user.linkedTeacherId);
    } else {
      if (classId) {
        sql += ' AND tt.class_id = ?';
        params.push(classId);
      }
      if (teacherId) {
        sql += ' AND tt.teacher_id = ?';
        params.push(teacherId);
      }
    }

    sql += ' ORDER BY tt.period_no ASC, tt.day_of_week ASC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        academicYearId: r['academic_year_id'],
        classId: r['class_id'],
        className: r['class_name'],
        sectionId: r['section_id'],
        sectionName: r['section_name'] ?? null,
        dayOfWeek: r['day_of_week'],
        periodNo: r['period_no'],
        startTime: r['start_time'],
        endTime: r['end_time'],
        isBreak: r['is_break'] === 1,
        breakLabel: r['break_label'],
        subjectId: r['subject_id'],
        subjectName: r['subject_name'] ?? null,
        teacherId: r['teacher_id'],
        teacherName: r['teacher_name'] ?? null,
        roomLabel: r['room_label'],
        isPublished: r['is_published'] === 1,
      })),
    );
  });

  router.post('/timetables', requireAuth, requirePermission('timetable', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const classId = Number(b['classId']);
    const sectionId = b['sectionId'] ? Number(b['sectionId']) : null;
    const dayOfWeek = String(b['dayOfWeek'] || '').trim();
    const periodNo = Number(b['periodNo'] || 1);
    const isBreak = Boolean(b['isBreak']);
    const teacherId = b['teacherId'] ? Number(b['teacherId']) : null;
    const roomLabel = String(b['roomLabel'] || '').trim();

    if (!classId || !dayOfWeek) {
      res.status(400).json({ error: 'Class and day of week are required.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, day_of_week, period_no, teacher_id, room_label, class_id, section_id, is_break FROM timetables')
      .all() as Array<{
      id: number;
      day_of_week: string;
      period_no: number;
      teacher_id: number | null;
      room_label: string;
      class_id: number;
      section_id: number | null;
      is_break: number;
    }>;

    const conflicts = findTimetableConflicts(
      { dayOfWeek, periodNo, teacherId, roomLabel, classId, sectionId, isBreak },
      existing.map((e) => ({
        id: e.id,
        dayOfWeek: e.day_of_week,
        periodNo: e.period_no,
        teacherId: e.teacher_id,
        roomLabel: e.room_label,
        classId: e.class_id,
        sectionId: e.section_id,
        isBreak: e.is_break === 1,
      })),
    );

    if (conflicts.length > 0) {
      res.status(409).json({ error: conflicts[0], conflicts });
      return;
    }

    const r = db
      .prepare(
        `INSERT INTO timetables (
          academic_year_id, class_id, section_id, day_of_week, period_no, start_time, end_time,
          is_break, break_label, subject_id, teacher_id, room_label, is_published
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        b['academicYearId'] ? Number(b['academicYearId']) : null,
        classId,
        sectionId,
        dayOfWeek,
        periodNo,
        String(b['startTime'] || ''),
        String(b['endTime'] || ''),
        isBreak ? 1 : 0,
        String(b['breakLabel'] || ''),
        !isBreak && b['subjectId'] ? Number(b['subjectId']) : null,
        !isBreak ? teacherId : null,
        roomLabel,
        b['isPublished'] ? 1 : 0,
      );

    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.post('/timetables/publish', requireAuth, requirePermission('timetable', 'write'), (req: AuthRequest, res) => {
    const classId = Number(req.body?.classId);
    const db = getDb();
    if (classId) {
      db.prepare('UPDATE timetables SET is_published = 1 WHERE class_id = ?').run(classId);
      broadcastNotificationToClass(classId, 'Timetable Updated', 'Your class timetable has been published.', 'timetable');
    } else {
      db.exec('UPDATE timetables SET is_published = 1;');
    }
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'TIMETABLE_PUBLISHED',
      entityType: 'timetables',
      details: classId ? `Published timetable for class #${classId}` : 'Published school timetables',
    });
    res.json({ ok: true });
  });

  router.delete('/timetables/:id', requireAuth, requirePermission('timetable', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM timetables WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- ATTENDANCE ----------------
  router.get('/attendance', requireAuth, requirePermission('attendance', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const attDate = req.query['date'] ? String(req.query['date']) : null;
    const subjectType = req.query['subjectType'] ? String(req.query['subjectType']) : 'student';
    const classId = req.query['classId'] ? Number(req.query['classId']) : null;

    let sql = `SELECT a.* FROM attendance a WHERE a.subject_type = ?`;
    const params: Array<string | number> = [subjectType];

    if (user.roleKey === 'student' && user.linkedStudentId) {
      sql = `SELECT a.* FROM attendance a WHERE a.subject_type = 'student' AND a.subject_id = ?`;
      params.length = 0;
      params.push(user.linkedStudentId);
    } else {
      if (attDate) {
        sql += ' AND a.att_date = ?';
        params.push(attDate);
      }
      if (classId) {
        sql += ' AND a.class_id = ?';
        params.push(classId);
      }
    }

    sql += ' ORDER BY a.att_date DESC, a.id DESC LIMIT 300';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    const studentMap = new Map<number, { name: string; idLabel: string }>();
    const teacherMap = new Map<number, { name: string; idLabel: string }>();
    const staffMap = new Map<number, { name: string; idLabel: string }>();

    for (const s of db.prepare('SELECT id, full_name, admission_no FROM students').all() as Array<{ id: number; full_name: string; admission_no: string }>) {
      studentMap.set(s.id, { name: s.full_name, idLabel: s.admission_no });
    }
    for (const t of db.prepare('SELECT id, full_name, employee_id FROM teachers').all() as Array<{ id: number; full_name: string; employee_id: string }>) {
      teacherMap.set(t.id, { name: t.full_name, idLabel: t.employee_id });
    }
    for (const st of db.prepare('SELECT id, full_name, employee_id FROM staff').all() as Array<{ id: number; full_name: string; employee_id: string }>) {
      staffMap.set(st.id, { name: st.full_name, idLabel: st.employee_id });
    }

    res.json(
      rows.map((r) => {
        const sid = Number(r['subject_id']);
        const type = String(r['subject_type']);
        const info = type === 'student' ? studentMap.get(sid) : type === 'teacher' ? teacherMap.get(sid) : staffMap.get(sid);
        return {
          id: r['id'],
          subjectType: type,
          subjectId: sid,
          subjectName: info?.name ?? `#${sid}`,
          subjectIdentifier: info?.idLabel ?? '',
          classId: r['class_id'],
          sectionId: r['section_id'],
          attDate: r['att_date'],
          periodNo: r['period_no'],
          status: r['status'],
          remarks: r['remarks'],
          markedByName: r['marked_by_name'],
          updatedAt: r['updated_at'],
        };
      }),
    );
  });

  router.post('/attendance/mark', requireAuth, requirePermission('attendance', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const { subjectType = 'student', attDate, periodNo = null, entries } = req.body as {
      subjectType?: 'student' | 'teacher' | 'staff';
      attDate?: string;
      periodNo?: number | null;
      entries?: Array<{
        subjectId: number;
        classId?: number | null;
        sectionId?: number | null;
        status: 'present' | 'absent' | 'late' | 'excused';
        remarks?: string;
      }>;
    };

    if (!attDate || !Array.isArray(entries) || entries.length === 0) {
      res.status(400).json({ error: 'Date and at least one attendance entry are required.' });
      return;
    }

    const upsert = db.prepare(
      `INSERT INTO attendance (subject_type, subject_id, class_id, section_id, att_date, period_no, status, remarks, marked_by_user_id, marked_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(subject_type, subject_id, att_date, period_no) DO UPDATE SET
         status = excluded.status,
         remarks = excluded.remarks,
         marked_by_user_id = excluded.marked_by_user_id,
         marked_by_name = excluded.marked_by_name,
         updated_at = datetime('now')`,
    );

    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const e of entries) {
        upsert.run(
          subjectType,
          Number(e.subjectId),
          e.classId ?? null,
          e.sectionId ?? null,
          attDate,
          periodNo,
          e.status,
          String(e.remarks || '').trim(),
          req.authUser!.id,
          req.authUser!.fullName,
        );
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save attendance.' });
      return;
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'ATTENDANCE_MARKED',
      entityType: 'attendance',
      details: `Marked ${entries.length} ${subjectType} attendance entries for ${attDate}`,
    });
    res.json({ ok: true, count: entries.length });
  });

  // Low-attendance alerts
  router.get('/attendance/low-alerts', requireAuth, requirePermission('attendance', 'read'), (_req, res) => {
    const db = getDb();
    const settings = db.prepare('SELECT low_attendance_threshold FROM school_settings WHERE id = 1').get() as { low_attendance_threshold: number };
    const threshold = settings?.low_attendance_threshold ?? 75;
    const rows = db
      .prepare(
        `SELECT s.id, s.full_name, s.admission_no,
                COUNT(a.id) AS total_days,
                SUM(CASE WHEN a.status IN ('present', 'late') THEN 1 ELSE 0 END) AS present_days
         FROM students s
         JOIN attendance a ON a.subject_type = 'student' AND a.subject_id = s.id
         WHERE s.deleted_at IS NULL
         GROUP BY s.id
         HAVING total_days > 0 AND (present_days * 100.0 / total_days) < ?`,
      )
      .all(threshold) as Array<{ id: number; full_name: string; admission_no: string; total_days: number; present_days: number }>;

    res.json({
      threshold,
      alerts: rows.map((r) => ({
        studentId: r.id,
        fullName: r.full_name,
        admissionNo: r.admission_no,
        totalDays: r.total_days,
        presentDays: r.present_days,
        percentage: Math.round((r.present_days / r.total_days) * 1000) / 10,
      })),
    });
  });

  // ---------------- DIGITAL NOTEBOOKS (Unlimited pages, structured strokes, lazy page loading) ----------------
  router.get('/notebooks', requireAuth, requirePermission('notebooks', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const q = String(req.query['q'] || '').trim();
    const rows = db
      .prepare(
        `SELECT n.*, s.name AS subject_name,
                (SELECT COUNT(*) FROM notebook_pages p WHERE p.notebook_id = n.id) AS page_count
         FROM notebooks n
         LEFT JOIN subjects s ON s.id = n.subject_id
         WHERE n.owner_user_id = ?
         ${q ? 'AND (n.title LIKE ? OR EXISTS (SELECT 1 FROM notebook_pages p WHERE p.notebook_id = n.id AND (p.title LIKE ? OR p.content_text LIKE ?)))' : ''}
         ORDER BY n.updated_at DESC`,
      )
      .all(...(q ? [req.authUser!.id, `%${q}%`, `%${q}%`, `%${q}%`] : [req.authUser!.id])) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: r['id'],
        ownerUserId: r['owner_user_id'],
        title: r['title'],
        subjectId: r['subject_id'],
        subjectName: r['subject_name'] ?? null,
        coverColor: r['cover_color'],
        paperStyle: r['paper_style'],
        pageCount: Number(r['page_count'] || 0),
        updatedAt: r['updated_at'],
      })),
    );
  });

  router.post('/notebooks', requireAuth, requirePermission('notebooks', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const { title, subjectId, coverColor = '#1d4ed8', paperStyle = 'ruled' } = req.body as Record<string, unknown>;
    if (!String(title || '').trim()) {
      res.status(400).json({ error: 'Notebook title is required.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      const nb = db
        .prepare(
          'INSERT INTO notebooks (owner_user_id, title, subject_id, cover_color, paper_style) VALUES (?, ?, ?, ?, ?)',
        )
        .run(req.authUser!.id, String(title).trim(), subjectId ? Number(subjectId) : null, String(coverColor), String(paperStyle));
      const notebookId = Number(nb.lastInsertRowid);
      db.prepare(
        `INSERT INTO notebook_pages (notebook_id, page_number, title, paper_style, content_text, elements_json)
         VALUES (?, 1, 'Page 1', ?, '', '[]')`,
      ).run(notebookId, String(paperStyle));
      db.exec('COMMIT;');
      res.status(201).json({ id: notebookId });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to create notebook.' });
    }
  });

  router.delete('/notebooks/:id', requireAuth, requirePermission('notebooks', 'write'), (req: AuthRequest, res) => {
    getDb()
      .prepare('DELETE FROM notebooks WHERE id = ? AND owner_user_id = ?')
      .run(Number(req.params['id']), req.authUser!.id);
    res.json({ ok: true });
  });

  // Lightweight page index list (does not load strokes or bodies!)
  router.get('/notebooks/:id/pages', requireAuth, requirePermission('notebooks', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const nb = db
      .prepare('SELECT id FROM notebooks WHERE id = ? AND owner_user_id = ?')
      .get(Number(req.params['id']), req.authUser!.id);
    if (!nb) {
      res.status(404).json({ error: 'Notebook not found.' });
      return;
    }
    const pages = db
      .prepare('SELECT id, notebook_id, page_number, title, paper_style, updated_at FROM notebook_pages WHERE notebook_id = ? ORDER BY page_number ASC')
      .all(Number(req.params['id'])) as Array<Record<string, unknown>>;
    res.json(
      pages.map((p) => ({
        id: p['id'],
        notebookId: p['notebook_id'],
        pageNumber: p['page_number'],
        title: p['title'],
        paperStyle: p['paper_style'],
        updatedAt: p['updated_at'],
      })),
    );
  });

  // Lazy load single page with structured strokes & attachments
  router.get('/notebooks/:id/pages/:pageId', requireAuth, requirePermission('notebooks', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const page = db
      .prepare(
        `SELECT p.* FROM notebook_pages p
         JOIN notebooks n ON n.id = p.notebook_id
         WHERE p.id = ? AND p.notebook_id = ? AND n.owner_user_id = ?`,
      )
      .get(Number(req.params['pageId']), Number(req.params['id']), req.authUser!.id) as Record<string, unknown> | undefined;

    if (!page) {
      res.status(404).json({ error: 'Notebook page not found.' });
      return;
    }

    const strokeRows = db
      .prepare('SELECT id, tool, color, size, points_json FROM notebook_strokes WHERE page_id = ? ORDER BY stroke_order ASC')
      .all(Number(page['id'])) as Array<{ id: number; tool: string; color: string; size: number; points_json: string }>;

    const docRows = db
      .prepare("SELECT id, original_name, mime_type, size_bytes, entity_type, entity_id, created_at FROM documents WHERE entity_type = 'notebook_page' AND entity_id = ?")
      .all(Number(page['id'])) as Array<Record<string, unknown>>;

    res.json({
      id: page['id'],
      notebookId: page['notebook_id'],
      pageNumber: page['page_number'],
      title: page['title'],
      paperStyle: page['paper_style'],
      contentText: page['content_text'],
      elements: JSON.parse(String(page['elements_json'] || '[]')),
      strokes: strokeRows.map((s) => ({
        id: s.id,
        tool: s.tool,
        color: s.color,
        size: s.size,
        points: JSON.parse(s.points_json || '[]'),
      })),
      attachments: docRows.map((d) => ({
        id: d['id'],
        originalName: d['original_name'],
        mimeType: d['mime_type'],
        sizeBytes: d['size_bytes'],
        entityType: d['entity_type'],
        entityId: d['entity_id'],
        createdAt: d['created_at'],
      })),
      updatedAt: page['updated_at'],
    });
  });

  // Add unlimited new pages to a notebook
  router.post('/notebooks/:id/pages', requireAuth, requirePermission('notebooks', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const nb = db
      .prepare('SELECT id, paper_style FROM notebooks WHERE id = ? AND owner_user_id = ?')
      .get(Number(req.params['id']), req.authUser!.id) as { id: number; paper_style: string } | undefined;
    if (!nb) {
      res.status(404).json({ error: 'Notebook not found.' });
      return;
    }
    const maxRow = db
      .prepare('SELECT COALESCE(MAX(page_number), 0) AS max_no FROM notebook_pages WHERE notebook_id = ?')
      .get(nb.id) as { max_no: number };
    const nextNo = maxRow.max_no + 1;
    const title = String(req.body?.title || `Page ${nextNo}`).trim();
    const paperStyle = String(req.body?.paperStyle || nb.paper_style);
    const r = db
      .prepare('INSERT INTO notebook_pages (notebook_id, page_number, title, paper_style) VALUES (?, ?, ?, ?)')
      .run(nb.id, nextNo, title, paperStyle);
    db.prepare("UPDATE notebooks SET updated_at = datetime('now') WHERE id = ?").run(nb.id);
    res.status(201).json({ id: Number(r.lastInsertRowid), pageNumber: nextNo, title, paperStyle });
  });

  // Save page text, elements, paper style, AND structured handwriting strokes
  router.put('/notebooks/:id/pages/:pageId', requireAuth, requirePermission('notebooks', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const nbId = Number(req.params['id']);
    const pageId = Number(req.params['pageId']);
    const ownerCheck = db
      .prepare(
        `SELECT p.id FROM notebook_pages p
         JOIN notebooks n ON n.id = p.notebook_id
         WHERE p.id = ? AND p.notebook_id = ? AND n.owner_user_id = ?`,
      )
      .get(pageId, nbId, req.authUser!.id);

    if (!ownerCheck) {
      res.status(404).json({ error: 'Notebook page not found.' });
      return;
    }

    const { title, paperStyle, contentText, elements, strokes } = req.body as {
      title?: string;
      paperStyle?: string;
      contentText?: string;
      elements?: unknown[];
      strokes?: Array<{ tool: string; color: string; size: number; points: unknown[] }>;
    };

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `UPDATE notebook_pages SET
          title = COALESCE(?, title),
          paper_style = COALESCE(?, paper_style),
          content_text = COALESCE(?, content_text),
          elements_json = COALESCE(?, elements_json),
          updated_at = datetime('now')
         WHERE id = ?`,
      ).run(
        title ?? null,
        paperStyle ?? null,
        contentText ?? null,
        elements ? JSON.stringify(elements) : null,
        pageId,
      );

      if (Array.isArray(strokes)) {
        db.prepare('DELETE FROM notebook_strokes WHERE page_id = ?').run(pageId);
        const ins = db.prepare(
          'INSERT INTO notebook_strokes (page_id, stroke_order, tool, color, size, points_json) VALUES (?, ?, ?, ?, ?, ?)',
        );
        strokes.forEach((st, idx) => {
          ins.run(pageId, idx, String(st.tool || 'pen'), String(st.color || '#0f172a'), Number(st.size || 2), JSON.stringify(st.points || []));
        });
      }

      db.prepare("UPDATE notebooks SET updated_at = datetime('now') WHERE id = ?").run(nbId);
      db.exec('COMMIT;');
      res.json({ ok: true, savedAt: new Date().toISOString() });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save page.' });
    }
  });

  // Export all pages of a notebook (used for full-notebook PDF export)
  router.get('/notebooks/:id/export', requireAuth, requirePermission('notebooks', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const nb = db
      .prepare('SELECT n.*, s.name AS subject_name FROM notebooks n LEFT JOIN subjects s ON s.id = n.subject_id WHERE n.id = ? AND n.owner_user_id = ?')
      .get(Number(req.params['id']), req.authUser!.id) as Record<string, unknown> | undefined;
    if (!nb) {
      res.status(404).json({ error: 'Notebook not found.' });
      return;
    }
    const pages = db
      .prepare('SELECT * FROM notebook_pages WHERE notebook_id = ? ORDER BY page_number ASC')
      .all(Number(nb['id'])) as Array<Record<string, unknown>>;

    res.json({
      title: nb['title'],
      subjectName: nb['subject_name'] ?? 'General',
      pages: pages.map((p) => {
        const strokes = db
          .prepare('SELECT tool, color, size, points_json FROM notebook_strokes WHERE page_id = ? ORDER BY stroke_order ASC')
          .all(Number(p['id'])) as Array<{ tool: string; color: string; size: number; points_json: string }>;
        return {
          pageNumber: p['page_number'],
          title: p['title'],
          paperStyle: p['paper_style'],
          contentText: p['content_text'],
          elements: JSON.parse(String(p['elements_json'] || '[]')),
          strokes: strokes.map((s) => ({ tool: s.tool, color: s.color, size: s.size, points: JSON.parse(s.points_json || '[]') })),
        };
      }),
    });
  });

  // ---------------- CLASSWORK ----------------
  router.get('/classwork', requireAuth, requirePermission('learning', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    let sql = `
      SELECT cw.*, c.name AS class_name, sec.name AS section_name, sub.name AS subject_name
      FROM classwork cw
      JOIN classes c ON c.id = cw.class_id
      LEFT JOIN sections sec ON sec.id = cw.section_id
      LEFT JOIN subjects sub ON sub.id = cw.subject_id
      WHERE 1=1
    `;
    const params: number[] = [];
    if (user.roleKey === 'student' && user.linkedStudentId) {
      const stu = db.prepare('SELECT class_id FROM students WHERE id = ?').get(user.linkedStudentId) as { class_id: number | null } | undefined;
      if (!stu?.class_id) {
        res.json([]);
        return;
      }
      sql += ' AND cw.class_id = ?';
      params.push(stu.class_id);
    } else if (user.roleKey === 'teacher' && user.linkedTeacherId) {
      sql += ' AND (cw.created_by_user_id = ? OR cw.class_id IN (SELECT class_id FROM teacher_assignments WHERE teacher_id = ?))';
      params.push(user.id, user.linkedTeacherId);
    }
    sql += ' ORDER BY cw.published_at DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => {
        const docs = db
          .prepare("SELECT id, original_name, mime_type, size_bytes, entity_type, entity_id, created_at FROM documents WHERE entity_type = 'classwork' AND entity_id = ?")
          .all(Number(r['id'])) as Array<Record<string, unknown>>;
        const note = db
          .prepare('SELECT note_text FROM classwork_notes WHERE classwork_id = ? AND student_user_id = ?')
          .get(Number(r['id']), user.id) as { note_text: string } | undefined;
        return {
          id: r['id'],
          title: r['title'],
          instructions: r['instructions'],
          classId: r['class_id'],
          className: r['class_name'],
          sectionId: r['section_id'],
          sectionName: r['section_name'] ?? null,
          subjectId: r['subject_id'],
          subjectName: r['subject_name'] ?? null,
          teacherName: r['created_by_name'],
          publishedAt: r['published_at'],
          personalNote: note?.note_text ?? '',
          attachments: docs.map((d) => ({
            id: d['id'],
            originalName: d['original_name'],
            mimeType: d['mime_type'],
            sizeBytes: d['size_bytes'],
            entityType: d['entity_type'],
            entityId: d['entity_id'],
            createdAt: d['created_at'],
          })),
        };
      }),
    );
  });

  router.post('/classwork', requireAuth, requirePermission('learning', 'write'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b['title'] || '').trim() || !b['classId']) {
      res.status(400).json({ error: 'Title and class are required.' });
      return;
    }
    const r = getDb()
      .prepare(
        `INSERT INTO classwork (title, instructions, class_id, section_id, subject_id, created_by_user_id, created_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        String(b['title']).trim(),
        String(b['instructions'] || '').trim(),
        Number(b['classId']),
        b['sectionId'] ? Number(b['sectionId']) : null,
        b['subjectId'] ? Number(b['subjectId']) : null,
        req.authUser!.id,
        req.authUser!.fullName,
      );
    broadcastNotificationToClass(Number(b['classId']), 'New Classwork', String(b['title']).trim(), 'classwork');
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.post('/classwork/:id/note', requireAuth, (req: AuthRequest, res) => {
    getDb()
      .prepare(
        `INSERT INTO classwork_notes (classwork_id, student_user_id, note_text, updated_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(classwork_id, student_user_id) DO UPDATE SET
           note_text = excluded.note_text, updated_at = datetime('now')`,
      )
      .run(Number(req.params['id']), req.authUser!.id, String(req.body?.noteText || ''));
    res.json({ ok: true });
  });

  router.delete('/classwork/:id', requireAuth, requirePermission('learning', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM classwork WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- HOMEWORK & SUBMISSIONS ----------------
  router.get('/homework', requireAuth, requirePermission('learning', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    let sql = `
      SELECT h.*, c.name AS class_name, sec.name AS section_name, sub.name AS subject_name,
             (SELECT COUNT(*) FROM homework_submissions hs WHERE hs.homework_id = h.id) AS submission_count
      FROM homework h
      JOIN classes c ON c.id = h.class_id
      LEFT JOIN sections sec ON sec.id = h.section_id
      LEFT JOIN subjects sub ON sub.id = h.subject_id
      WHERE 1=1
    `;
    const params: number[] = [];
    if (user.roleKey === 'student' && user.linkedStudentId) {
      const stu = db.prepare('SELECT class_id FROM students WHERE id = ?').get(user.linkedStudentId) as { class_id: number | null } | undefined;
      if (!stu?.class_id) {
        res.json([]);
        return;
      }
      sql += ' AND h.class_id = ?';
      params.push(stu.class_id);
    } else if (user.roleKey === 'teacher' && user.linkedTeacherId) {
      sql += ' AND (h.created_by_user_id = ? OR h.class_id IN (SELECT class_id FROM teacher_assignments WHERE teacher_id = ?))';
      params.push(user.id, user.linkedTeacherId);
    }
    sql += ' ORDER BY h.due_date ASC, h.created_at DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => {
        const hwId = Number(r['id']);
        const docs = db
          .prepare("SELECT id, original_name, mime_type, size_bytes, entity_type, entity_id, created_at FROM documents WHERE entity_type = 'homework' AND entity_id = ?")
          .all(hwId) as Array<Record<string, unknown>>;
        let mySubmission: Record<string, unknown> | null = null;
        if (user.linkedStudentId) {
          const sub = db
            .prepare('SELECT * FROM homework_submissions WHERE homework_id = ? AND student_id = ?')
            .get(hwId, user.linkedStudentId) as Record<string, unknown> | undefined;
          if (sub) {
            const subDocs = db
              .prepare("SELECT id, original_name, mime_type, size_bytes, entity_type, entity_id, created_at FROM documents WHERE entity_type = 'submission' AND entity_id = ?")
              .all(Number(sub['id'])) as Array<Record<string, unknown>>;
            mySubmission = {
              id: sub['id'],
              homeworkId: hwId,
              studentId: user.linkedStudentId,
              answerText: sub['answer_text'],
              status: sub['status'],
              marks: sub['marks'],
              feedback: sub['feedback'],
              submittedAt: sub['submitted_at'],
              attachments: subDocs.map((d) => ({
                id: d['id'],
                originalName: d['original_name'],
                mimeType: d['mime_type'],
                sizeBytes: d['size_bytes'],
                entityType: d['entity_type'],
                entityId: d['entity_id'],
                createdAt: d['created_at'],
              })),
            };
          }
        }
        return {
          id: hwId,
          title: r['title'],
          instructions: r['instructions'],
          classId: r['class_id'],
          className: r['class_name'],
          sectionId: r['section_id'],
          sectionName: r['section_name'] ?? null,
          subjectId: r['subject_id'],
          subjectName: r['subject_name'] ?? null,
          teacherName: r['created_by_name'],
          dueDate: r['due_date'],
          maxMarks: r['max_marks'],
          createdAt: r['created_at'],
          submissionCount: Number(r['submission_count'] || 0),
          mySubmission,
          attachments: docs.map((d) => ({
            id: d['id'],
            originalName: d['original_name'],
            mimeType: d['mime_type'],
            sizeBytes: d['size_bytes'],
            entityType: d['entity_type'],
            entityId: d['entity_id'],
            createdAt: d['created_at'],
          })),
        };
      }),
    );
  });

  router.post('/homework', requireAuth, requirePermission('learning', 'write'), (req: AuthRequest, res) => {
    if (req.authUser!.roleKey === 'student') {
      res.status(403).json({ error: 'Students cannot assign homework.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    if (!String(b['title'] || '').trim() || !b['classId'] || !b['dueDate']) {
      res.status(400).json({ error: 'Title, class, and due date are required.' });
      return;
    }
    const r = getDb()
      .prepare(
        `INSERT INTO homework (title, instructions, class_id, section_id, subject_id, due_date, max_marks, created_by_user_id, created_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        String(b['title']).trim(),
        String(b['instructions'] || '').trim(),
        Number(b['classId']),
        b['sectionId'] ? Number(b['sectionId']) : null,
        b['subjectId'] ? Number(b['subjectId']) : null,
        String(b['dueDate']),
        Number(b['maxMarks'] || 10),
        req.authUser!.id,
        req.authUser!.fullName,
      );
    broadcastNotificationToClass(
      Number(b['classId']),
      'New Homework Assigned',
      `${String(b['title']).trim()} (due ${String(b['dueDate'])})`,
      'homework',
    );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.post('/homework/:id/submit', requireAuth, (req: AuthRequest, res) => {
    const studentId = req.authUser!.linkedStudentId;
    if (!studentId) {
      res.status(403).json({ error: 'Only student accounts can submit homework.' });
      return;
    }
    const homeworkId = Number(req.params['id']);
    const answerText = String(req.body?.answerText || '').trim();
    const db = getDb();
    const r = db
      .prepare(
        `INSERT INTO homework_submissions (homework_id, student_id, answer_text, status, submitted_at)
         VALUES (?, ?, ?, 'submitted', datetime('now'))
         ON CONFLICT(homework_id, student_id) DO UPDATE SET
           answer_text = excluded.answer_text, status = 'submitted', submitted_at = datetime('now')`,
      )
      .run(homeworkId, studentId, answerText);

    const existing = db
      .prepare('SELECT id FROM homework_submissions WHERE homework_id = ? AND student_id = ?')
      .get(homeworkId, studentId) as { id: number };
    res.status(201).json({ id: existing?.id || Number(r.lastInsertRowid) });
  });

  router.get('/homework/:id/submissions', requireAuth, requirePermission('learning', 'read'), (req: AuthRequest, res) => {
    if (req.authUser!.roleKey === 'student') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT hs.*, s.full_name AS student_name, s.admission_no, h.title AS homework_title
         FROM homework_submissions hs
         JOIN students s ON s.id = hs.student_id
         JOIN homework h ON h.id = hs.homework_id
         WHERE hs.homework_id = ?
         ORDER BY hs.submitted_at DESC`,
      )
      .all(Number(req.params['id'])) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => {
        const docs = db
          .prepare("SELECT id, original_name, mime_type, size_bytes, entity_type, entity_id, created_at FROM documents WHERE entity_type = 'submission' AND entity_id = ?")
          .all(Number(r['id'])) as Array<Record<string, unknown>>;
        return {
          id: r['id'],
          homeworkId: r['homework_id'],
          homeworkTitle: r['homework_title'],
          studentId: r['student_id'],
          studentName: r['student_name'],
          admissionNo: r['admission_no'],
          answerText: r['answer_text'],
          status: r['status'],
          marks: r['marks'],
          feedback: r['feedback'],
          submittedAt: r['submitted_at'],
          attachments: docs.map((d) => ({
            id: d['id'],
            originalName: d['original_name'],
            mimeType: d['mime_type'],
            sizeBytes: d['size_bytes'],
            entityType: d['entity_type'],
            entityId: d['entity_id'],
            createdAt: d['created_at'],
          })),
        };
      }),
    );
  });

  router.patch('/submissions/:id/grade', requireAuth, requirePermission('learning', 'write'), (req: AuthRequest, res) => {
    if (req.authUser!.roleKey === 'student') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const { marks, feedback, status = 'graded' } = req.body as {
      marks?: number;
      feedback?: string;
      status?: string;
    };
    getDb()
      .prepare(
        `UPDATE homework_submissions SET marks = ?, feedback = ?, status = ?, graded_at = datetime('now'), graded_by_user_id = ? WHERE id = ?`,
      )
      .run(marks ?? null, String(feedback || '').trim(), status, req.authUser!.id, Number(req.params['id']));
    res.json({ ok: true });
  });

  router.delete('/homework/:id', requireAuth, requirePermission('learning', 'write'), (req: AuthRequest, res) => {
    if (req.authUser!.roleKey === 'student') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    getDb().prepare('DELETE FROM homework WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- LEARNING RESOURCES ----------------
  router.get('/resources', requireAuth, requirePermission('learning', 'read'), (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT lr.*, c.name AS class_name, sub.name AS subject_name
         FROM learning_resources lr
         LEFT JOIN classes c ON c.id = lr.class_id
         LEFT JOIN subjects sub ON sub.id = lr.subject_id
         ORDER BY lr.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        title: r['title'],
        description: r['description'],
        resourceUrl: r['resource_url'],
        classId: r['class_id'],
        className: r['class_name'] ?? null,
        subjectId: r['subject_id'],
        subjectName: r['subject_name'] ?? null,
        createdByName: r['created_by_name'],
        createdAt: r['created_at'],
      })),
    );
  });

  router.post('/resources', requireAuth, requirePermission('learning', 'write'), (req: AuthRequest, res) => {
    if (req.authUser!.roleKey === 'student') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    if (!String(b['title'] || '').trim()) {
      res.status(400).json({ error: 'Title is required.' });
      return;
    }
    const r = getDb()
      .prepare(
        `INSERT INTO learning_resources (title, description, resource_url, class_id, subject_id, created_by_user_id, created_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        String(b['title']).trim(),
        String(b['description'] || '').trim(),
        String(b['resourceUrl'] || '').trim(),
        b['classId'] ? Number(b['classId']) : null,
        b['subjectId'] ? Number(b['subjectId']) : null,
        req.authUser!.id,
        req.authUser!.fullName,
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.delete('/resources/:id', requireAuth, requirePermission('learning', 'write'), (req: AuthRequest, res) => {
    if (req.authUser!.roleKey === 'student') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    getDb().prepare('DELETE FROM learning_resources WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- EXAMINATIONS, SCHEDULES, MARKS & RESULTS ----------------
  router.get('/exams', requireAuth, requirePermission('exams', 'read'), (_req, res) => {
    const db = getDb();
    const exams = db.prepare('SELECT * FROM examinations ORDER BY start_date DESC, id DESC').all() as Array<Record<string, unknown>>;
    const schedules = db
      .prepare(
        `SELECT es.*, c.name AS class_name, sub.name AS subject_name, t.full_name AS invigilator_name
         FROM examination_schedules es
         JOIN classes c ON c.id = es.class_id
         JOIN subjects sub ON sub.id = es.subject_id
         LEFT JOIN teachers t ON t.id = es.invigilator_id
         ORDER BY es.exam_date ASC, es.start_time ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    res.json(
      exams.map((e) => ({
        id: e['id'],
        title: e['title'],
        term: e['term'],
        academicYearId: e['academic_year_id'],
        startDate: e['start_date'],
        endDate: e['end_date'],
        status: e['status'],
        schedules: schedules
          .filter((s) => s['exam_id'] === e['id'])
          .map((s) => ({
            id: s['id'],
            examId: s['exam_id'],
            classId: s['class_id'],
            className: s['class_name'],
            subjectId: s['subject_id'],
            subjectName: s['subject_name'],
            examDate: s['exam_date'],
            startTime: s['start_time'],
            endTime: s['end_time'],
            roomLabel: s['room_label'],
            invigilatorId: s['invigilator_id'],
            invigilatorName: s['invigilator_name'] ?? null,
            maxMarks: s['max_marks'],
            passMarks: s['pass_marks'],
          })),
      })),
    );
  });

  router.post('/exams', requireAuth, requirePermission('exams', 'write'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b['title'] || '').trim()) {
      res.status(400).json({ error: 'Examination title is required.' });
      return;
    }
    const r = getDb()
      .prepare('INSERT INTO examinations (title, term, academic_year_id, start_date, end_date, status) VALUES (?, ?, ?, ?, ?, ?)')
      .run(
        String(b['title']).trim(),
        String(b['term'] || '').trim(),
        b['academicYearId'] ? Number(b['academicYearId']) : null,
        String(b['startDate'] || ''),
        String(b['endDate'] || ''),
        String(b['status'] || 'scheduled'),
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.post('/exams/:id/schedules', requireAuth, requirePermission('exams', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    const r = getDb()
      .prepare(
        `INSERT INTO examination_schedules (exam_id, class_id, subject_id, exam_date, start_time, end_time, room_label, invigilator_id, max_marks, pass_marks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        Number(req.params['id']),
        Number(b['classId']),
        Number(b['subjectId']),
        String(b['examDate'] || ''),
        String(b['startTime'] || '09:00'),
        String(b['endTime'] || '12:00'),
        String(b['roomLabel'] || '').trim(),
        b['invigilatorId'] ? Number(b['invigilatorId']) : null,
        Number(b['maxMarks'] || 100),
        Number(b['passMarks'] || 40),
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.get('/marks', requireAuth, requirePermission('exams', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const examId = req.query['examId'] ? Number(req.query['examId']) : null;
    let sql = `
      SELECT m.*, e.title AS exam_title, s.full_name AS student_name, s.admission_no, s.roll_no, sub.name AS subject_name
      FROM marks m
      JOIN examinations e ON e.id = m.exam_id
      JOIN students s ON s.id = m.student_id
      JOIN subjects sub ON sub.id = m.subject_id
      WHERE 1=1
    `;
    const params: number[] = [];
    if (user.roleKey === 'student' && user.linkedStudentId) {
      sql += " AND m.student_id = ? AND m.status = 'published'";
      params.push(user.linkedStudentId);
    } else if (examId) {
      sql += ' AND m.exam_id = ?';
      params.push(examId);
    }
    sql += ' ORDER BY s.full_name ASC, sub.name ASC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        examId: r['exam_id'],
        examTitle: r['exam_title'],
        studentId: r['student_id'],
        studentName: r['student_name'],
        admissionNo: r['admission_no'],
        rollNo: r['roll_no'],
        subjectId: r['subject_id'],
        subjectName: r['subject_name'],
        marksObtained: r['marks_obtained'],
        maxMarks: r['max_marks'],
        passMarks: r['pass_marks'],
        grade: r['grade'],
        status: r['status'],
        remarks: r['remarks'],
      })),
    );
  });

  router.post('/marks', requireAuth, requirePermission('exams', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const examId = Number(b['examId']);
    const studentId = Number(b['studentId']);
    const subjectId = Number(b['subjectId']);
    const marksObtained = Number(b['marksObtained']);
    const maxMarks = Number(b['maxMarks'] || 100);
    const passMarks = Number(b['passMarks'] || 40);

    if (!examId || !studentId || !subjectId || Number.isNaN(marksObtained)) {
      res.status(400).json({ error: 'Exam, student, subject, and numeric marks are required.' });
      return;
    }
    if (marksObtained < 0 || marksObtained > maxMarks) {
      res.status(400).json({ error: `Marks must be between 0 and ${maxMarks}.` });
      return;
    }
    const { grade } = calculateGrade(marksObtained, maxMarks, getGradingScale());

    db.prepare(
      `INSERT INTO marks (exam_id, student_id, subject_id, marks_obtained, max_marks, pass_marks, grade, status, remarks, entered_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
       ON CONFLICT(exam_id, student_id, subject_id) DO UPDATE SET
         marks_obtained = excluded.marks_obtained,
         max_marks = excluded.max_marks,
         pass_marks = excluded.pass_marks,
         grade = excluded.grade,
         remarks = excluded.remarks,
         updated_at = datetime('now')`,
    ).run(examId, studentId, subjectId, marksObtained, maxMarks, passMarks, grade, String(b['remarks'] || '').trim(), req.authUser!.id);

    res.json({ ok: true, grade });
  });

  router.post('/exams/:id/verify', requireAuth, requirePermission('exams', 'write'), (req: AuthRequest, res) => {
    const examId = Number(req.params['id']);
    const db = getDb();
    db.prepare("UPDATE marks SET status = 'verified' WHERE exam_id = ? AND status = 'draft'").run(examId);
    db.prepare("UPDATE examinations SET status = 'verified' WHERE id = ?").run(examId);
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'EXAM_VERIFIED',
      entityType: 'examinations',
      entityId: examId,
      details: `Verified marks for exam #${examId}`,
    });
    res.json({ ok: true });
  });

  router.post('/exams/:id/publish', requireAuth, requirePermission('exams', 'write'), (req: AuthRequest, res) => {
    const examId = Number(req.params['id']);
    const db = getDb();
    const scale = getGradingScale();

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare("UPDATE marks SET status = 'published' WHERE exam_id = ?").run(examId);
      db.prepare("UPDATE examinations SET status = 'published' WHERE id = ?").run(examId);

      const totals = db
        .prepare(
          `SELECT student_id, SUM(marks_obtained) AS total_obt, SUM(max_marks) AS total_max,
                  MIN(CASE WHEN marks_obtained >= pass_marks THEN 1 ELSE 0 END) AS all_passed
           FROM marks WHERE exam_id = ? GROUP BY student_id`,
        )
        .all(examId) as Array<{ student_id: number; total_obt: number; total_max: number; all_passed: number }>;

      const upsertRes = db.prepare(
        `INSERT INTO results (exam_id, student_id, total_obtained, total_max, percentage, overall_grade, passed, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(exam_id, student_id) DO UPDATE SET
           total_obtained = excluded.total_obtained,
           total_max = excluded.total_max,
           percentage = excluded.percentage,
           overall_grade = excluded.overall_grade,
           passed = excluded.passed,
           published_at = datetime('now')`,
      );

      for (const row of totals) {
        const g = calculateGrade(row.total_obt, row.total_max, scale);
        upsertRes.run(examId, row.student_id, row.total_obt, row.total_max, g.percent, g.grade, row.all_passed);
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to publish results.' });
      return;
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'RESULTS_PUBLISHED',
      entityType: 'examinations',
      entityId: examId,
      details: `Published results for examination #${examId}`,
    });
    res.json({ ok: true });
  });

  router.get('/results', requireAuth, requirePermission('exams', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    let sql = `
      SELECT r.*, e.title AS exam_title, e.term, s.full_name AS student_name, s.admission_no, s.roll_no, c.name AS class_name
      FROM results r
      JOIN examinations e ON e.id = r.exam_id
      JOIN students s ON s.id = r.student_id
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE 1=1
    `;
    const params: number[] = [];
    if (user.roleKey === 'student' && user.linkedStudentId) {
      sql += ' AND r.student_id = ?';
      params.push(user.linkedStudentId);
    }
    sql += ' ORDER BY r.published_at DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        examId: r['exam_id'],
        examTitle: r['exam_title'],
        term: r['term'],
        studentId: r['student_id'],
        studentName: r['student_name'],
        admissionNo: r['admission_no'],
        rollNo: r['roll_no'],
        className: r['class_name'] ?? '',
        totalObtained: r['total_obtained'],
        totalMax: r['total_max'],
        percentage: r['percentage'],
        overallGrade: r['overall_grade'],
        passed: r['passed'] === 1,
        publishedAt: r['published_at'],
      })),
    );
  });

  router.delete('/exams/:id', requireAuth, requirePermission('exams', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM examinations WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  return router;
}
