import { Router } from 'express';
import { ALL_MODULES, DEFAULT_GRADING_SCALE, hasPermission } from '../../shared/rbac.ts';
import type { PortalKey } from '../../shared/types.ts';
import { validatePasswordStrength } from '../../shared/validators.ts';
import { type AuthRequest, requireAuth, requirePermission } from '../auth.ts';
import {
  exportDatabaseSnapshot,
  listServerCheckpoints,
  restoreDatabaseSnapshot,
  restoreFromCheckpointFile,
  saveServerCheckpoint,
  type BackupSnapshot,
} from '../backup.ts';
import { getDb, recordAuditLog } from '../db.ts';
import {
  computeLoginLookupHash,
  hashPassword,
  isCredentialVaultPersistent,
  isPasswordUniqueForRole,
  saveUserCredential,
} from '../security.ts';

export function createAdminRouter(): Router {
  const router = Router();

  // ---------------- SCHOOL SETTINGS ----------------
  router.get('/settings', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const row = db.prepare('SELECT * FROM school_settings WHERE id = 1').get() as Record<string, unknown>;
    res.json({
      id: row['id'],
      schoolName: row['school_name'],
      tagline: row['tagline'],
      logoUrl: row['logo_url'] ?? null,
      address: row['address'],
      phone: row['phone'],
      email: row['email'],
      website: row['website'],
      currency: row['currency'],
      workingDays: JSON.parse(String(row['working_days_json'] || '[]')),
      schoolStartTime: row['school_start_time'],
      schoolEndTime: row['school_end_time'],
      periodsPerDay: row['periods_per_day'],
      periodDurationMinutes: row['period_duration_minutes'],
      lowAttendanceThreshold: row['low_attendance_threshold'],
      gradingScale: JSON.parse(String(row['grading_scale_json'] || JSON.stringify(DEFAULT_GRADING_SCALE))),
      activeAcademicYearId: row['active_academic_year_id'] ?? null,
      smtpConfigured: Boolean(process.env['SMTP_HOST'] && process.env['SMTP_USER']),
      smsConfigured: Boolean(process.env['SMS_PROVIDER_KEY']),
      credentialVaultPersistent: isCredentialVaultPersistent(),
    });
  });

  router.put('/settings', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    db.prepare(
      `UPDATE school_settings SET
        school_name = ?,
        tagline = ?,
        logo_url = ?,
        address = ?,
        phone = ?,
        email = ?,
        website = ?,
        currency = ?,
        working_days_json = ?,
        school_start_time = ?,
        school_end_time = ?,
        periods_per_day = ?,
        period_duration_minutes = ?,
        low_attendance_threshold = ?,
        grading_scale_json = ?,
        active_academic_year_id = ?,
        updated_at = datetime('now')
       WHERE id = 1`,
    ).run(
      String(b['schoolName'] || 'SCHOOLDESK').trim(),
      String(b['tagline'] || 'One School. One Connected System.').trim(),
      b['logoUrl'] ? String(b['logoUrl']) : null,
      String(b['address'] || '').trim(),
      String(b['phone'] || '').trim(),
      String(b['email'] || '').trim(),
      String(b['website'] || '').trim(),
      String(b['currency'] || 'USD').trim(),
      JSON.stringify(Array.isArray(b['workingDays']) ? b['workingDays'] : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']),
      String(b['schoolStartTime'] || '08:00'),
      String(b['schoolEndTime'] || '15:00'),
      Number(b['periodsPerDay'] || 7),
      Number(b['periodDurationMinutes'] || 45),
      Number(b['lowAttendanceThreshold'] || 75),
      JSON.stringify(Array.isArray(b['gradingScale']) ? b['gradingScale'] : DEFAULT_GRADING_SCALE),
      b['activeAcademicYearId'] ? Number(b['activeAcademicYearId']) : null,
    );

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'SETTINGS_UPDATED',
      entityType: 'settings',
      details: 'Updated school settings configuration',
    });

    res.json({ ok: true });
  });

  // ---------------- ACADEMIC YEARS ----------------
  router.get('/academic-years', requireAuth, (_req, res) => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM academic_years ORDER BY is_current DESC, start_date DESC').all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        name: r['name'],
        startDate: r['start_date'],
        endDate: r['end_date'],
        isCurrent: r['is_current'] === 1,
      })),
    );
  });

  router.post('/academic-years', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const { name, startDate, endDate, isCurrent } = req.body as {
      name?: string;
      startDate?: string;
      endDate?: string;
      isCurrent?: boolean;
    };
    if (!name?.trim() || !startDate || !endDate) {
      res.status(400).json({ error: 'Name, start date, and end date are required.' });
      return;
    }
    try {
      if (isCurrent) {
        db.exec('UPDATE academic_years SET is_current = 0;');
      }
      const r = db
        .prepare('INSERT INTO academic_years (name, start_date, end_date, is_current) VALUES (?, ?, ?, ?)')
        .run(name.trim(), startDate, endDate, isCurrent ? 1 : 0);
      const id = Number(r.lastInsertRowid);
      if (isCurrent) {
        db.prepare('UPDATE school_settings SET active_academic_year_id = ? WHERE id = 1').run(id);
      }
      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'ACADEMIC_YEAR_CREATED',
        entityType: 'academic_years',
        entityId: id,
        details: `Created academic year ${name.trim()}`,
      });
      res.status(201).json({ id });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Academic year already exists.' });
    }
  });

  router.post('/academic-years/:id/activate', requireAuth, requirePermission('settings', 'write'), (req, res) => {
    const id = Number(req.params['id']);
    const db = getDb();
    db.exec('UPDATE academic_years SET is_current = 0;');
    db.prepare('UPDATE academic_years SET is_current = 1 WHERE id = ?').run(id);
    db.prepare('UPDATE school_settings SET active_academic_year_id = ? WHERE id = 1').run(id);
    res.json({ ok: true });
  });

  router.delete('/academic-years/:id', requireAuth, requirePermission('settings', 'write'), (req, res) => {
    const id = Number(req.params['id']);
    const db = getDb();
    db.prepare('DELETE FROM academic_years WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ---------------- ROLES & CUSTOM PERMISSIONS ----------------
  router.get('/roles', requireAuth, (_req, res) => {
    const db = getDb();
    const roles = db.prepare('SELECT * FROM roles ORDER BY is_system DESC, label ASC').all() as Array<Record<string, unknown>>;
    const perms = db.prepare('SELECT * FROM role_permissions').all() as Array<{
      role_id: number;
      module_key: string;
      can_read: number;
      can_write: number;
    }>;

    res.json(
      roles.map((r) => {
        const map: Record<string, { read: boolean; write: boolean }> = {};
        for (const m of ALL_MODULES) {
          map[m.key] = { read: false, write: false };
        }
        for (const p of perms) {
          if (p.role_id === r['id']) {
            map[p.module_key] = { read: p.can_read === 1, write: p.can_write === 1 };
          }
        }
        return {
          id: r['id'],
          roleKey: r['role_key'],
          label: r['label'],
          portal: r['portal'],
          description: r['description'],
          isSystem: r['is_system'] === 1,
          permissions: map,
        };
      }),
    );
  });

  router.post('/roles', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const { label, portal, description, permissions } = req.body as {
      label?: string;
      portal?: PortalKey;
      description?: string;
      permissions?: Record<string, { read: boolean; write: boolean }>;
    };
    if (!label?.trim()) {
      res.status(400).json({ error: 'Role name is required.' });
      return;
    }
    const roleKey = label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    if (!roleKey || roleKey.length < 2) {
      res.status(400).json({ error: 'Please enter a valid role name.' });
      return;
    }

    const allowedPortals: PortalKey[] = ['office', 'teacher', 'student', 'staff', 'parent'];
    const safePortal = allowedPortals.includes(portal || 'staff') ? portal || 'staff' : 'staff';

    try {
      const r = db
        .prepare(
          'INSERT INTO roles (role_key, label, portal, description, is_system) VALUES (?, ?, ?, ?, 0)',
        )
        .run(roleKey, label.trim(), safePortal, (description || '').trim());
      const roleId = Number(r.lastInsertRowid);

      const stmt = db.prepare(
        'INSERT INTO role_permissions (role_id, module_key, can_read, can_write) VALUES (?, ?, ?, ?)',
      );
      const perms = permissions || {};
      for (const m of ALL_MODULES) {
        const entry = perms[m.key];
        stmt.run(roleId, m.key, entry?.read || entry?.write ? 1 : 0, entry?.write ? 1 : 0);
      }

      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'ROLE_CREATED',
        entityType: 'roles',
        entityId: roleId,
        details: `Created custom role "${label.trim()}"`,
      });
      res.status(201).json({ id: roleId, roleKey });
    } catch {
      res.status(409).json({ error: 'A role with that name already exists.' });
    }
  });

  router.put('/roles/:id/permissions', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const roleId = Number(req.params['id']);
    const db = getDb();
    const role = db.prepare('SELECT id, role_key, label FROM roles WHERE id = ?').get(roleId) as
      | { id: number; role_key: string; label: string }
      | undefined;

    if (!role) {
      res.status(404).json({ error: 'Role not found.' });
      return;
    }
    if (role.role_key === 'super_admin') {
      res.status(400).json({ error: 'Super Administrator permissions cannot be removed.' });
      return;
    }

    const perms = (req.body?.permissions || {}) as Record<string, { read: boolean; write: boolean }>;
    const upsert = db.prepare(
      `INSERT INTO role_permissions (role_id, module_key, can_read, can_write)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(role_id, module_key) DO UPDATE SET
         can_read = excluded.can_read,
         can_write = excluded.can_write`,
    );
    for (const m of ALL_MODULES) {
      const p = perms[m.key];
      upsert.run(roleId, m.key, p?.read || p?.write ? 1 : 0, p?.write ? 1 : 0);
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'roles',
      entityId: roleId,
      details: `Updated permissions for ${role.label}`,
    });
    res.json({ ok: true });
  });

  router.delete('/roles/:id', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const roleId = Number(req.params['id']);
    const db = getDb();
    const role = db.prepare('SELECT role_key, is_system, label FROM roles WHERE id = ?').get(roleId) as
      | { role_key: string; is_system: number; label: string }
      | undefined;
    if (!role) {
      res.status(404).json({ error: 'Role not found.' });
      return;
    }
    if (role.is_system === 1) {
      res.status(400).json({ error: 'Built-in system roles cannot be deleted.' });
      return;
    }
    const inUse = db.prepare('SELECT COUNT(*) AS cnt FROM users WHERE role_key = ? AND deleted_at IS NULL').get(role.role_key) as { cnt: number };
    if (inUse.cnt > 0) {
      res.status(409).json({ error: 'Reassign or remove employees using this role before deleting it.' });
      return;
    }
    db.prepare('DELETE FROM roles WHERE id = ?').run(roleId);
    res.json({ ok: true });
  });

  // ---------------- STUDENTS ----------------
  router.get('/students', requireAuth, requirePermission('students', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const includeArchived = req.query['includeArchived'] === 'true';
    const classId = req.query['classId'] ? Number(req.query['classId']) : null;
    const sectionId = req.query['sectionId'] ? Number(req.query['sectionId']) : null;

    let sql = `
      SELECT s.*, c.name AS class_name, sec.name AS section_name, ay.name AS academic_year_name,
             CASE WHEN ac.user_id IS NOT NULL THEN 1 ELSE 0 END AS has_credential
      FROM students s
      LEFT JOIN classes c ON c.id = s.class_id
      LEFT JOIN sections sec ON sec.id = s.section_id
      LEFT JOIN academic_years ay ON ay.id = s.academic_year_id
      LEFT JOIN account_credentials ac ON ac.user_id = s.user_id
      WHERE 1=1
    `;
    const params: Array<string | number> = [];

    if (!includeArchived) {
      sql += ' AND s.deleted_at IS NULL';
    }
    if (classId) {
      sql += ' AND s.class_id = ?';
      params.push(classId);
    }
    if (sectionId) {
      sql += ' AND s.section_id = ?';
      params.push(sectionId);
    }

    // Teacher sees only students in assigned classes
    if (user.roleKey === 'teacher' && user.linkedTeacherId) {
      sql += ` AND s.class_id IN (
        SELECT DISTINCT class_id FROM teacher_assignments WHERE teacher_id = ?
      )`;
      params.push(user.linkedTeacherId);
    }

    sql += ' ORDER BY s.created_at DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    // Restrict guardian contact details for receptionist/library basic lookups if needed
    const canSeeSensitive =
      user.roleKey !== 'student' &&
      (hasPermission(user.permissions, 'students', 'write') ||
        ['principal', 'vice_principal', 'teacher', 'accountant'].includes(user.roleKey));

    res.json(
      rows.map((r) => ({
        id: r['id'],
        userId: r['user_id'],
        admissionNo: r['admission_no'],
        rollNo: r['roll_no'],
        fullName: r['full_name'],
        gender: r['gender'],
        dob: r['dob'],
        email: canSeeSensitive ? r['email'] : '',
        phone: canSeeSensitive ? r['phone'] : '',
        address: canSeeSensitive ? r['address'] : '',
        bloodGroup: r['blood_group'],
        photoUrl: r['photo_url'] ?? null,
        classId: r['class_id'],
        className: r['class_name'] ?? null,
        sectionId: r['section_id'],
        sectionName: r['section_name'] ?? null,
        academicYearId: r['academic_year_id'],
        academicYearName: r['academic_year_name'] ?? null,
        guardianName: r['guardian_name'],
        guardianRelation: r['guardian_relation'],
        guardianPhone: canSeeSensitive ? r['guardian_phone'] : '',
        guardianEmail: canSeeSensitive ? r['guardian_email'] : '',
        emergencyContact: canSeeSensitive ? r['emergency_contact'] : '',
        previousSchool: r['previous_school'],
        admissionDate: r['admission_date'],
        status: r['status'],
        hasCredential: r['has_credential'] === 1,
        createdAt: r['created_at'],
      })),
    );
  });

  router.post('/students', requireAuth, requirePermission('students', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const fullName = String(b['fullName'] || '').trim();
    const admissionNo = String(b['admissionNo'] || '').trim();
    const password = String(b['password'] || '');
    const confirmPassword = String(b['confirmPassword'] || '');

    if (!fullName || !admissionNo) {
      res.status(400).json({ error: 'Student full name and admission number are required.' });
      return;
    }
    const pwCheck = validatePasswordStrength(password, 8);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }
    if (!isPasswordUniqueForRole(password, 'student')) {
      res.status(409).json({
        error: 'This password is already assigned to another active student. Choose a unique password.',
      });
      return;
    }

    const email = String(b['email'] || '').trim().toLowerCase() || null;
    const hash = hashPassword(password);
    const lookupHash = computeLoginLookupHash(password, 'student');

    db.exec('BEGIN IMMEDIATE;');
    try {
      const userRes = db
        .prepare(
          `INSERT INTO users (full_name, email, identifier, role_key, password_hash, login_lookup_hash, is_active, photo_url)
           VALUES (?, ?, ?, 'student', ?, ?, 1, ?)`,
        )
        .run(fullName, email, admissionNo, hash, lookupHash, b['photoUrl'] ? String(b['photoUrl']) : null);
      const userId = Number(userRes.lastInsertRowid);

      saveUserCredential(userId, password, req.authUser!.id);

      const studRes = db
        .prepare(
          `INSERT INTO students (
            user_id, admission_no, roll_no, full_name, gender, dob, email, phone, address, blood_group,
            photo_url, class_id, section_id, academic_year_id,
            guardian_name, guardian_relation, guardian_phone, guardian_email, emergency_contact,
            previous_school, admission_date, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
        )
        .run(
          userId,
          admissionNo,
          String(b['rollNo'] || '').trim(),
          fullName,
          String(b['gender'] || ''),
          String(b['dob'] || ''),
          email || '',
          String(b['phone'] || '').trim(),
          String(b['address'] || '').trim(),
          String(b['bloodGroup'] || '').trim(),
          b['photoUrl'] ? String(b['photoUrl']) : null,
          b['classId'] ? Number(b['classId']) : null,
          b['sectionId'] ? Number(b['sectionId']) : null,
          b['academicYearId'] ? Number(b['academicYearId']) : null,
          String(b['guardianName'] || '').trim(),
          String(b['guardianRelation'] || '').trim(),
          String(b['guardianPhone'] || '').trim(),
          String(b['guardianEmail'] || '').trim(),
          String(b['emergencyContact'] || '').trim(),
          String(b['previousSchool'] || '').trim(),
          String(b['admissionDate'] || new Date().toISOString().slice(0, 10)),
        );

      const studentId = Number(studRes.lastInsertRowid);
      if (b['guardianName']) {
        db.prepare(
          'INSERT INTO guardians (student_id, full_name, relation, phone, email) VALUES (?, ?, ?, ?, ?)',
        ).run(
          studentId,
          String(b['guardianName']).trim(),
          String(b['guardianRelation'] || '').trim(),
          String(b['guardianPhone'] || '').trim(),
          String(b['guardianEmail'] || '').trim(),
        );
      }
      db.exec('COMMIT;');

      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'STUDENT_CREATED',
        entityType: 'students',
        entityId: studentId,
        details: `Created student ${fullName} (${admissionNo})`,
      });

      res.status(201).json({ id: studentId, userId });
    } catch (err) {
      db.exec('ROLLBACK;');
      const msg = err instanceof Error ? err.message : 'Unable to create student.';
      res.status(msg.includes('UNIQUE') ? 409 : 500).json({
        error: msg.includes('UNIQUE') ? 'Admission number or email already exists.' : msg,
      });
    }
  });

  // Bulk student import (each row must supply an explicit manual password!)
  router.post('/students/import', requireAuth, requirePermission('students', 'write'), (req: AuthRequest, res) => {
    const rows = Array.isArray(req.body?.rows) ? (req.body.rows as Array<Record<string, unknown>>) : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'No rows provided for import.' });
      return;
    }
    const db = getDb();
    let imported = 0;
    const errors: string[] = [];

    for (let idx = 0; idx < rows.length; idx += 1) {
      const r = rows[idx];
      const fullName = String(r['fullName'] || r['name'] || '').trim();
      const admissionNo = String(r['admissionNo'] || r['admission_no'] || '').trim();
      const password = String(r['password'] || '');

      if (!fullName || !admissionNo || !password) {
        errors.push(`Row ${idx + 1}: Name, admission number, and password are required.`);
        continue;
      }
      const pwCheck = validatePasswordStrength(password, 8);
      if (!pwCheck.valid) {
        errors.push(`Row ${idx + 1} (${admissionNo}): ${pwCheck.error}`);
        continue;
      }
      if (!isPasswordUniqueForRole(password, 'student')) {
        errors.push(`Row ${idx + 1} (${admissionNo}): Password duplicates another student.`);
        continue;
      }

      try {
        db.exec('BEGIN IMMEDIATE;');
        const userRes = db
          .prepare(
            `INSERT INTO users (full_name, identifier, role_key, password_hash, login_lookup_hash, is_active)
             VALUES (?, ?, 'student', ?, ?, 1)`,
          )
          .run(fullName, admissionNo, hashPassword(password), computeLoginLookupHash(password, 'student'));
        const userId = Number(userRes.lastInsertRowid);
        saveUserCredential(userId, password, req.authUser!.id);
        db.prepare(
          `INSERT INTO students (
            user_id, admission_no, roll_no, full_name, guardian_name, guardian_phone, admission_date, status
          ) VALUES (?, ?, ?, ?, ?, ?, date('now'), 'active')`,
        ).run(
          userId,
          admissionNo,
          String(r['rollNo'] || '').trim(),
          fullName,
          String(r['guardianName'] || '').trim(),
          String(r['guardianPhone'] || '').trim(),
        );
        db.exec('COMMIT;');
        imported += 1;
      } catch (err) {
        db.exec('ROLLBACK;');
        errors.push(`Row ${idx + 1} (${admissionNo}): ${err instanceof Error ? err.message : 'Insert failed'}`);
      }
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'STUDENTS_IMPORTED',
      entityType: 'students',
      details: `Imported ${imported} students (${errors.length} skipped)`,
    });

    res.json({ imported, errors });
  });

  router.put('/students/:id', requireAuth, requirePermission('students', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const b = req.body as Record<string, unknown>;
    const db = getDb();
    const existing = db.prepare('SELECT user_id FROM students WHERE id = ?').get(id) as { user_id: number | null } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    db.prepare(
      `UPDATE students SET
        admission_no = ?, roll_no = ?, full_name = ?, gender = ?, dob = ?, email = ?, phone = ?,
        address = ?, blood_group = ?, photo_url = ?, class_id = ?, section_id = ?, academic_year_id = ?,
        guardian_name = ?, guardian_relation = ?, guardian_phone = ?, guardian_email = ?,
        emergency_contact = ?, previous_school = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      String(b['admissionNo'] || '').trim(),
      String(b['rollNo'] || '').trim(),
      String(b['fullName'] || '').trim(),
      String(b['gender'] || ''),
      String(b['dob'] || ''),
      String(b['email'] || '').trim().toLowerCase(),
      String(b['phone'] || '').trim(),
      String(b['address'] || '').trim(),
      String(b['bloodGroup'] || '').trim(),
      b['photoUrl'] ? String(b['photoUrl']) : null,
      b['classId'] ? Number(b['classId']) : null,
      b['sectionId'] ? Number(b['sectionId']) : null,
      b['academicYearId'] ? Number(b['academicYearId']) : null,
      String(b['guardianName'] || '').trim(),
      String(b['guardianRelation'] || '').trim(),
      String(b['guardianPhone'] || '').trim(),
      String(b['guardianEmail'] || '').trim(),
      String(b['emergencyContact'] || '').trim(),
      String(b['previousSchool'] || '').trim(),
      String(b['status'] || 'active'),
      id,
    );

    if (existing.user_id) {
      const activeFlag = b['status'] === 'inactive' || b['status'] === 'withdrawn' || b['status'] === 'archived' ? 0 : 1;
      db.prepare(
        `UPDATE users SET full_name = ?, photo_url = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`,
      ).run(String(b['fullName'] || '').trim(), b['photoUrl'] ? String(b['photoUrl']) : null, activeFlag, existing.user_id);
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'STUDENT_UPDATED',
      entityType: 'students',
      entityId: id,
      details: `Updated student ${String(b['fullName'] || '')}`,
    });
    res.json({ ok: true });
  });

  router.post('/students/bulk-action', requireAuth, requirePermission('students', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const { ids, action, classId, sectionId } = req.body as {
      ids?: number[];
      action?: 'promote' | 'activate' | 'deactivate';
      classId?: number;
      sectionId?: number;
    };
    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ error: 'Select at least one student.' });
      return;
    }

    for (const sid of ids) {
      if (action === 'promote' && classId) {
        db.prepare('UPDATE students SET class_id = ?, section_id = ?, status = \'active\' WHERE id = ?').run(
          classId,
          sectionId ?? null,
          sid,
        );
      } else if (action === 'activate') {
        db.prepare("UPDATE students SET status = 'active' WHERE id = ?").run(sid);
        db.prepare('UPDATE users SET is_active = 1 WHERE id = (SELECT user_id FROM students WHERE id = ?)').run(sid);
      } else if (action === 'deactivate') {
        db.prepare("UPDATE students SET status = 'inactive' WHERE id = ?").run(sid);
        db.prepare(
          'UPDATE users SET is_active = 0, session_version = session_version + 1 WHERE id = (SELECT user_id FROM students WHERE id = ?)',
        ).run(sid);
      }
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'STUDENTS_BULK_ACTION',
      entityType: 'students',
      details: `Applied ${action} to ${ids.length} students`,
    });
    res.json({ ok: true, count: ids.length });
  });

  router.patch('/students/:id/status', requireAuth, requirePermission('students', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const status = String(req.body?.status || 'active');
    const db = getDb();
    db.prepare('UPDATE students SET status = ?, updated_at = datetime(\'now\') WHERE id = ?').run(status, id);
    const active = status === 'active' ? 1 : 0;
    db.prepare(
      `UPDATE users SET is_active = ?, session_version = session_version + ? WHERE id = (SELECT user_id FROM students WHERE id = ?)`,
    ).run(active, active === 0 ? 1 : 0, id);
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'STUDENT_STATUS_CHANGED',
      entityType: 'students',
      entityId: id,
      details: `Changed student status to ${status}`,
    });
    res.json({ ok: true });
  });

  router.delete('/students/:id', requireAuth, requirePermission('students', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const db = getDb();
    const row = db
      .prepare('SELECT id, user_id, full_name, admission_no FROM students WHERE id = ?')
      .get(id) as { id: number; user_id: number | null; full_name: string; admission_no: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `UPDATE students SET status = 'archived', deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
      ).run(id);
      if (row.user_id) {
        db.prepare(
          `UPDATE users SET is_active = 0, deleted_at = datetime('now'), session_version = session_version + 1, login_lookup_hash = NULL WHERE id = ?`,
        ).run(row.user_id);
        db.prepare('DELETE FROM account_credentials WHERE user_id = ?').run(row.user_id);
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to delete student.' });
      return;
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'STUDENT_DELETED',
      entityType: 'students',
      entityId: id,
      details: `Archived/deleted student ${row.full_name} (${row.admission_no}); revoked sessions & preserved historical records`,
    });
    res.json({ ok: true });
  });

  // ---------------- TEACHERS ----------------
  router.get('/teachers', requireAuth, requirePermission('teachers', 'read'), (req, res) => {
    const db = getDb();
    const includeArchived = req.query['includeArchived'] === 'true';
    const rows = db
      .prepare(
        `SELECT t.*,
                CASE WHEN ac.user_id IS NOT NULL THEN 1 ELSE 0 END AS has_credential,
                (SELECT COALESCE(SUM(ta.weekly_periods), 0) FROM teacher_assignments ta WHERE ta.teacher_id = t.id) AS workload
         FROM teachers t
         LEFT JOIN account_credentials ac ON ac.user_id = t.user_id
         ${includeArchived ? '' : 'WHERE t.deleted_at IS NULL'}
         ORDER BY t.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    const assignRows = db
      .prepare(
        `SELECT ta.teacher_id, c.name AS class_name, sub.name AS subject_name
         FROM teacher_assignments ta
         JOIN classes c ON c.id = ta.class_id
         JOIN subjects sub ON sub.id = ta.subject_id`,
      )
      .all() as Array<{ teacher_id: number; class_name: string; subject_name: string }>;

    res.json(
      rows.map((r) => {
        const tid = Number(r['id']);
        const mine = assignRows.filter((a) => a.teacher_id === tid);
        return {
          id: tid,
          userId: r['user_id'],
          employeeId: r['employee_id'],
          fullName: r['full_name'],
          email: r['email'],
          phone: r['phone'],
          photoUrl: r['photo_url'] ?? null,
          qualification: r['qualification'],
          specialization: r['specialization'],
          experienceYears: r['experience_years'],
          joinDate: r['join_date'],
          address: r['address'],
          status: r['status'],
          weeklyWorkload: Number(r['workload'] || 0),
          assignedClasses: Array.from(new Set(mine.map((a) => a.class_name))),
          assignedSubjects: Array.from(new Set(mine.map((a) => a.subject_name))),
          hasCredential: r['has_credential'] === 1,
          createdAt: r['created_at'],
        };
      }),
    );
  });

  router.post('/teachers', requireAuth, requirePermission('teachers', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const fullName = String(b['fullName'] || '').trim();
    const employeeId = String(b['employeeId'] || '').trim();
    const password = String(b['password'] || '');
    const confirmPassword = String(b['confirmPassword'] || '');

    if (!fullName || !employeeId) {
      res.status(400).json({ error: 'Teacher name and Employee ID are required.' });
      return;
    }
    const pwCheck = validatePasswordStrength(password, 8);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }
    if (!isPasswordUniqueForRole(password, 'teacher')) {
      res.status(409).json({
        error: 'This password is already assigned to another active teacher. Please choose a unique password.',
      });
      return;
    }

    const email = String(b['email'] || '').trim().toLowerCase() || null;
    db.exec('BEGIN IMMEDIATE;');
    try {
      const userRes = db
        .prepare(
          `INSERT INTO users (full_name, email, identifier, role_key, password_hash, login_lookup_hash, is_active, photo_url)
           VALUES (?, ?, ?, 'teacher', ?, ?, 1, ?)`,
        )
        .run(
          fullName,
          email,
          employeeId,
          hashPassword(password),
          computeLoginLookupHash(password, 'teacher'),
          b['photoUrl'] ? String(b['photoUrl']) : null,
        );
      const userId = Number(userRes.lastInsertRowid);
      saveUserCredential(userId, password, req.authUser!.id);

      const tRes = db
        .prepare(
          `INSERT INTO teachers (
            user_id, employee_id, full_name, email, phone, photo_url, qualification, specialization,
            experience_years, join_date, address, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
        )
        .run(
          userId,
          employeeId,
          fullName,
          email || '',
          String(b['phone'] || '').trim(),
          b['photoUrl'] ? String(b['photoUrl']) : null,
          String(b['qualification'] || '').trim(),
          String(b['specialization'] || '').trim(),
          Number(b['experienceYears'] || 0),
          String(b['joinDate'] || new Date().toISOString().slice(0, 10)),
          String(b['address'] || '').trim(),
        );
      const teacherId = Number(tRes.lastInsertRowid);
      db.exec('COMMIT;');

      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'TEACHER_CREATED',
        entityType: 'teachers',
        entityId: teacherId,
        details: `Created teacher ${fullName} (${employeeId})`,
      });
      res.status(201).json({ id: teacherId, userId });
    } catch (err) {
      db.exec('ROLLBACK;');
      const msg = err instanceof Error ? err.message : 'Unable to create teacher.';
      res.status(msg.includes('UNIQUE') ? 409 : 500).json({
        error: msg.includes('UNIQUE') ? 'Employee ID or email already exists.' : msg,
      });
    }
  });

  router.put('/teachers/:id', requireAuth, requirePermission('teachers', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const b = req.body as Record<string, unknown>;
    const db = getDb();
    const row = db.prepare('SELECT user_id FROM teachers WHERE id = ?').get(id) as { user_id: number | null } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }

    db.prepare(
      `UPDATE teachers SET
        employee_id = ?, full_name = ?, email = ?, phone = ?, photo_url = ?, qualification = ?,
        specialization = ?, experience_years = ?, join_date = ?, address = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      String(b['employeeId'] || '').trim(),
      String(b['fullName'] || '').trim(),
      String(b['email'] || '').trim().toLowerCase(),
      String(b['phone'] || '').trim(),
      b['photoUrl'] ? String(b['photoUrl']) : null,
      String(b['qualification'] || '').trim(),
      String(b['specialization'] || '').trim(),
      Number(b['experienceYears'] || 0),
      String(b['joinDate'] || ''),
      String(b['address'] || '').trim(),
      String(b['status'] || 'active'),
      id,
    );
    if (row.user_id) {
      const isActive = b['status'] === 'active' ? 1 : 0;
      db.prepare('UPDATE users SET full_name = ?, photo_url = ?, is_active = ? WHERE id = ?').run(
        String(b['fullName'] || '').trim(),
        b['photoUrl'] ? String(b['photoUrl']) : null,
        isActive,
        row.user_id,
      );
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'TEACHER_UPDATED',
      entityType: 'teachers',
      entityId: id,
      details: `Updated teacher ${String(b['fullName'] || '')}`,
    });
    res.json({ ok: true });
  });

  router.patch('/teachers/:id/status', requireAuth, requirePermission('teachers', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const status = String(req.body?.status || 'active');
    const db = getDb();
    db.prepare("UPDATE teachers SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
    const active = status === 'active' ? 1 : 0;
    db.prepare(
      `UPDATE users SET is_active = ?, session_version = session_version + ? WHERE id = (SELECT user_id FROM teachers WHERE id = ?)`,
    ).run(active, active === 0 ? 1 : 0, id);
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'TEACHER_STATUS_CHANGED',
      entityType: 'teachers',
      entityId: id,
      details: `Changed teacher status to ${status}`,
    });
    res.json({ ok: true });
  });

  // WORKING DELETE (soft delete/archive + session revoke + clear active assignments + preserve history + audit log)
  router.delete('/teachers/:id', requireAuth, requirePermission('teachers', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const db = getDb();
    const row = db
      .prepare('SELECT id, user_id, full_name, employee_id FROM teachers WHERE id = ?')
      .get(id) as { id: number; user_id: number | null; full_name: string; employee_id: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare("UPDATE teachers SET status = 'archived', deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(id);
      db.prepare('DELETE FROM teacher_assignments WHERE teacher_id = ?').run(id);
      db.prepare('UPDATE sections SET class_teacher_id = NULL WHERE class_teacher_id = ?').run(id);
      db.prepare('UPDATE timetables SET teacher_id = NULL WHERE teacher_id = ?').run(id);
      if (row.user_id) {
        db.prepare(
          `UPDATE users SET is_active = 0, deleted_at = datetime('now'), session_version = session_version + 1, login_lookup_hash = NULL WHERE id = ?`,
        ).run(row.user_id);
        db.prepare('DELETE FROM account_credentials WHERE user_id = ?').run(row.user_id);
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to delete teacher.' });
      return;
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'TEACHER_DELETED',
      entityType: 'teachers',
      entityId: id,
      details: `Deleted/archived teacher ${row.full_name} (${row.employee_id}); revoked sessions, cleared active assignments, preserved historical records`,
    });
    res.json({ ok: true });
  });

  // ---------------- STAFF ----------------
  router.get('/staff', requireAuth, requirePermission('staff', 'read'), (req, res) => {
    const db = getDb();
    const includeArchived = req.query['includeArchived'] === 'true';
    const rows = db
      .prepare(
        `SELECT st.*, r.label AS role_label,
                CASE WHEN ac.user_id IS NOT NULL THEN 1 ELSE 0 END AS has_credential
         FROM staff st
         LEFT JOIN roles r ON r.role_key = st.role_key
         LEFT JOIN account_credentials ac ON ac.user_id = st.user_id
         ${includeArchived ? '' : 'WHERE st.deleted_at IS NULL'}
         ORDER BY st.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: r['id'],
        userId: r['user_id'],
        employeeId: r['employee_id'],
        fullName: r['full_name'],
        email: r['email'],
        phone: r['phone'],
        photoUrl: r['photo_url'] ?? null,
        roleKey: r['role_key'],
        roleLabel: r['role_label'] ?? r['role_key'],
        department: r['department'],
        category: r['category'],
        shift: r['shift'],
        joinDate: r['join_date'],
        status: r['status'],
        hasCredential: r['has_credential'] === 1,
        createdAt: r['created_at'],
      })),
    );
  });

  router.post('/staff', requireAuth, requirePermission('staff', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const fullName = String(b['fullName'] || '').trim();
    const employeeId = String(b['employeeId'] || '').trim();
    const roleKey = String(b['roleKey'] || '').trim();
    const password = String(b['password'] || '');
    const confirmPassword = String(b['confirmPassword'] || '');

    if (!fullName || !employeeId || !roleKey) {
      res.status(400).json({ error: 'Employee name, ID, and role are required.' });
      return;
    }
    if (roleKey === 'super_admin' && req.authUser!.roleKey !== 'super_admin') {
      res.status(403).json({ error: 'Only a Super Administrator can assign the Super Administrator role.' });
      return;
    }
    const pwCheck = validatePasswordStrength(password, 8);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const email = String(b['email'] || '').trim().toLowerCase() || null;
    db.exec('BEGIN IMMEDIATE;');
    try {
      const userRes = db
        .prepare(
          `INSERT INTO users (full_name, email, identifier, role_key, password_hash, is_active, photo_url)
           VALUES (?, ?, ?, ?, ?, 1, ?)`,
        )
        .run(
          fullName,
          email,
          employeeId,
          roleKey,
          hashPassword(password),
          b['photoUrl'] ? String(b['photoUrl']) : null,
        );
      const userId = Number(userRes.lastInsertRowid);
      saveUserCredential(userId, password, req.authUser!.id);

      const stRes = db
        .prepare(
          `INSERT INTO staff (
            user_id, employee_id, full_name, email, phone, photo_url, role_key, department, category, shift, join_date, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
        )
        .run(
          userId,
          employeeId,
          fullName,
          email || '',
          String(b['phone'] || '').trim(),
          b['photoUrl'] ? String(b['photoUrl']) : null,
          roleKey,
          String(b['department'] || '').trim(),
          String(b['category'] || 'Operations').trim(),
          String(b['shift'] || 'Day').trim(),
          String(b['joinDate'] || new Date().toISOString().slice(0, 10)),
        );
      const staffId = Number(stRes.lastInsertRowid);
      db.exec('COMMIT;');

      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'STAFF_CREATED',
        entityType: 'staff',
        entityId: staffId,
        details: `Created staff member ${fullName} (${employeeId}) with role ${roleKey}`,
      });
      res.status(201).json({ id: staffId, userId });
    } catch (err) {
      db.exec('ROLLBACK;');
      const msg = err instanceof Error ? err.message : 'Unable to create employee.';
      res.status(msg.includes('UNIQUE') ? 409 : 500).json({
        error: msg.includes('UNIQUE') ? 'Employee ID or email already exists.' : msg,
      });
    }
  });

  router.put('/staff/:id', requireAuth, requirePermission('staff', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const b = req.body as Record<string, unknown>;
    const db = getDb();
    const row = db.prepare('SELECT user_id FROM staff WHERE id = ?').get(id) as { user_id: number | null } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const roleKey = String(b['roleKey'] || '').trim();
    if (roleKey === 'super_admin' && req.authUser!.roleKey !== 'super_admin') {
      res.status(403).json({ error: 'Only a Super Administrator can assign this role.' });
      return;
    }

    db.prepare(
      `UPDATE staff SET
        employee_id = ?, full_name = ?, email = ?, phone = ?, photo_url = ?, role_key = ?,
        department = ?, category = ?, shift = ?, join_date = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      String(b['employeeId'] || '').trim(),
      String(b['fullName'] || '').trim(),
      String(b['email'] || '').trim().toLowerCase(),
      String(b['phone'] || '').trim(),
      b['photoUrl'] ? String(b['photoUrl']) : null,
      roleKey,
      String(b['department'] || '').trim(),
      String(b['category'] || 'Operations').trim(),
      String(b['shift'] || 'Day').trim(),
      String(b['joinDate'] || ''),
      String(b['status'] || 'active'),
      id,
    );
    if (row.user_id) {
      const active = b['status'] === 'active' ? 1 : 0;
      db.prepare('UPDATE users SET full_name = ?, role_key = ?, photo_url = ?, is_active = ? WHERE id = ?').run(
        String(b['fullName'] || '').trim(),
        roleKey,
        b['photoUrl'] ? String(b['photoUrl']) : null,
        active,
        row.user_id,
      );
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'STAFF_UPDATED',
      entityType: 'staff',
      entityId: id,
      details: `Updated staff member ${String(b['fullName'] || '')}`,
    });
    res.json({ ok: true });
  });

  router.patch('/staff/:id/status', requireAuth, requirePermission('staff', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const status = String(req.body?.status || 'active');
    const db = getDb();
    db.prepare("UPDATE staff SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
    const active = status === 'active' ? 1 : 0;
    db.prepare(
      `UPDATE users SET is_active = ?, session_version = session_version + ? WHERE id = (SELECT user_id FROM staff WHERE id = ?)`,
    ).run(active, active === 0 ? 1 : 0, id);
    res.json({ ok: true });
  });

  // WORKING DELETE for Staff Directory
  router.delete('/staff/:id', requireAuth, requirePermission('staff', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const db = getDb();
    const row = db
      .prepare('SELECT id, user_id, full_name, employee_id, role_key FROM staff WHERE id = ?')
      .get(id) as { id: number; user_id: number | null; full_name: string; employee_id: string; role_key: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare("UPDATE staff SET status = 'archived', deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(id);
      if (row.user_id) {
        db.prepare(
          `UPDATE users SET is_active = 0, deleted_at = datetime('now'), session_version = session_version + 1 WHERE id = ?`,
        ).run(row.user_id);
        db.prepare('DELETE FROM account_credentials WHERE user_id = ?').run(row.user_id);
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to delete employee.' });
      return;
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'STAFF_DELETED',
      entityType: 'staff',
      entityId: id,
      details: `Deleted/archived staff ${row.full_name} (${row.employee_id}, ${row.role_key}); revoked sessions & preserved historical records`,
    });
    res.json({ ok: true });
  });

  // ---------------- USERS LIST (for Task assignment) ----------------
  router.get('/users/assignable', requireAuth, (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT u.id, u.full_name, u.role_key, r.label AS role_label
         FROM users u
         JOIN roles r ON r.role_key = u.role_key
         WHERE u.is_active = 1 AND u.deleted_at IS NULL AND u.role_key != 'student'
         ORDER BY u.full_name ASC`,
      )
      .all() as Array<{ id: number; full_name: string; role_key: string; role_label: string }>;
    res.json(
      rows.map((r) => ({ id: r.id, fullName: r.full_name, roleKey: r.role_key, roleLabel: r.role_label })),
    );
  });

  // ---------------- AUDIT LOGS ----------------
  router.get('/audit-logs', requireAuth, requirePermission('settings', 'read'), (req, res) => {
    const db = getDb();
    const limit = Math.min(200, Math.max(20, Number(req.query['limit'] || 100)));
    const rows = db
      .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        userId: r['user_id'],
        userName: r['user_name'],
        userRole: r['user_role'],
        action: r['action'],
        entityType: r['entity_type'],
        entityId: r['entity_id'],
        details: r['details'],
        createdAt: r['created_at'],
      })),
    );
  });

  // ---------------- BACKUPS & RECOVERY ----------------
  router.get('/backups', requireAuth, requirePermission('settings', 'write'), (_req, res) => {
    res.json(listServerCheckpoints());
  });

  router.post('/backups/checkpoint', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const info = saveServerCheckpoint({
      id: req.authUser!.id,
      fullName: req.authUser!.fullName,
      roleKey: req.authUser!.roleKey,
    });
    res.status(201).json(info);
  });

  router.get('/backups/download', requireAuth, requirePermission('settings', 'write'), (_req, res) => {
    const snapshot = exportDatabaseSnapshot(getDb());
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="schooldesk-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  });

  router.post('/backups/restore-file', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    try {
      const result = restoreFromCheckpointFile(String(req.body?.filename || ''), {
        id: req.authUser!.id,
        fullName: req.authUser!.fullName,
        roleKey: req.authUser!.roleKey,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to restore backup.' });
    }
  });

  router.post('/backups/restore', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    try {
      const result = restoreDatabaseSnapshot(req.body?.snapshot as BackupSnapshot, {
        id: req.authUser!.id,
        fullName: req.authUser!.fullName,
        roleKey: req.authUser!.roleKey,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid backup snapshot.' });
    }
  });

  // ---------------- NOTIFICATIONS ----------------
  router.get('/notifications', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC LIMIT 50`,
      )
      .all(req.authUser!.id) as Array<Record<string, unknown>>;
    const unread = rows.filter((r) => r['is_read'] === 0).length;
    res.json({
      unreadCount: unread,
      items: rows.map((r) => ({
        id: r['id'],
        title: r['title'],
        message: r['message'],
        category: r['category'],
        isRead: r['is_read'] === 1,
        createdAt: r['created_at'],
      })),
    });
  });

  router.patch('/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
    getDb()
      .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
      .run(Number(req.params['id']), req.authUser!.id);
    res.json({ ok: true });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthRequest, res) => {
    getDb().prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
    res.json({ ok: true });
  });

  // ---------------- GLOBAL SEARCH (permission-scoped!) ----------------
  router.get('/search', requireAuth, (req: AuthRequest, res) => {
    const q = String(req.query['q'] || '').trim();
    if (!q || q.length < 2) {
      res.json({ results: [] });
      return;
    }
    const like = `%${q}%`;
    const db = getDb();
    const user = req.authUser!;
    const results: Array<{ type: string; id: number; title: string; subtitle: string; module: string }> = [];

    if (hasPermission(user.permissions, 'students', 'read') && user.roleKey !== 'student') {
      const rows = db
        .prepare('SELECT id, full_name, admission_no FROM students WHERE deleted_at IS NULL AND (full_name LIKE ? OR admission_no LIKE ?) LIMIT 5')
        .all(like, like) as Array<{ id: number; full_name: string; admission_no: string }>;
      for (const r of rows) {
        results.push({ type: 'Student', id: r.id, title: r.full_name, subtitle: r.admission_no, module: 'students' });
      }
    }
    if (hasPermission(user.permissions, 'teachers', 'read')) {
      const rows = db
        .prepare('SELECT id, full_name, employee_id FROM teachers WHERE deleted_at IS NULL AND (full_name LIKE ? OR employee_id LIKE ?) LIMIT 5')
        .all(like, like) as Array<{ id: number; full_name: string; employee_id: string }>;
      for (const r of rows) {
        results.push({ type: 'Teacher', id: r.id, title: r.full_name, subtitle: r.employee_id, module: 'teachers' });
      }
    }
    if (hasPermission(user.permissions, 'staff', 'read')) {
      const rows = db
        .prepare('SELECT id, full_name, employee_id FROM staff WHERE deleted_at IS NULL AND (full_name LIKE ? OR employee_id LIKE ?) LIMIT 5')
        .all(like, like) as Array<{ id: number; full_name: string; employee_id: string }>;
      for (const r of rows) {
        results.push({ type: 'Staff', id: r.id, title: r.full_name, subtitle: r.employee_id, module: 'staff' });
      }
    }
    if (hasPermission(user.permissions, 'academics', 'read')) {
      const rows = db
        .prepare('SELECT id, name FROM classes WHERE is_archived = 0 AND name LIKE ? LIMIT 5')
        .all(like) as Array<{ id: number; name: string }>;
      for (const r of rows) {
        results.push({ type: 'Class', id: r.id, title: r.name, subtitle: 'Academic Class', module: 'academics' });
      }
      const subs = db
        .prepare('SELECT id, name, code FROM subjects WHERE is_archived = 0 AND (name LIKE ? OR code LIKE ?) LIMIT 5')
        .all(like, like) as Array<{ id: number; name: string; code: string }>;
      for (const s of subs) {
        results.push({ type: 'Subject', id: s.id, title: s.name, subtitle: s.code, module: 'academics' });
      }
    }
    if (hasPermission(user.permissions, 'library', 'read')) {
      const rows = db
        .prepare('SELECT id, title, author FROM library_books WHERE title LIKE ? OR author LIKE ? LIMIT 5')
        .all(like, like) as Array<{ id: number; title: string; author: string }>;
      for (const r of rows) {
        results.push({ type: 'Book', id: r.id, title: r.title, subtitle: r.author, module: 'library' });
      }
    }
    if (hasPermission(user.permissions, 'announcements', 'read')) {
      const rows = db
        .prepare('SELECT id, title, priority FROM announcements WHERE title LIKE ? OR body LIKE ? LIMIT 5')
        .all(like, like) as Array<{ id: number; title: string; priority: string }>;
      for (const r of rows) {
        results.push({ type: 'Announcement', id: r.id, title: r.title, subtitle: r.priority, module: 'announcements' });
      }
    }
    if (hasPermission(user.permissions, 'tasks', 'read')) {
      const rows = db
        .prepare('SELECT id, title, status FROM administrative_tasks WHERE title LIKE ? LIMIT 5')
        .all(like) as Array<{ id: number; title: string; status: string }>;
      for (const r of rows) {
        results.push({ type: 'Task', id: r.id, title: r.title, subtitle: r.status, module: 'tasks' });
      }
    }

    res.json({ results });
  });

  return router;
}
