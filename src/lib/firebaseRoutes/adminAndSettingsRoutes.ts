import { doc, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { DEFAULT_GRADING_SCALE, hasPermission, isAdminRoleKey } from '../../shared/rbac.ts';
import { db } from '../firebase.ts';
import { getRoleMap } from '../firebaseAuth.ts';
import {
  type AnyRecord,
  createDocWithId,
  getDocData,
  listDocs,
  nextId,
  patchDoc,
  recordAudit,
  removeDoc,
  syncPublicStats,
  upsertDoc,
} from '../firebaseDb.ts';
import { HttpError, type RouteContext, matchPattern, num, requireUser, str } from './routerTypes.ts';

const BACKUP_COLLECTIONS = [
  'academic_years', 'classes', 'sections', 'subjects', 'teacher_assignments',
  'students', 'teachers', 'staff', 'timetables', 'attendance',
  'examinations', 'examination_schedules', 'marks', 'results',
  'fee_categories', 'fees', 'payments', 'library_books', 'library_transactions',
  'drivers', 'vehicles', 'transport_routes', 'transport_allocations',
  'visitors', 'enquiries', 'it_tickets', 'it_assets', 'announcements', 'school_events',
  'administrative_tasks', 'hostels', 'hostel_rooms', 'hostel_allocations',
  'hostel_attendance', 'hostel_leave_requests', 'hostel_visitors',
  'hostel_complaints', 'hostel_incidents', 'hostel_maintenance', 'hostel_inspections',
  'mess_menus', 'mess_feedback', 'warden_daily_reports', 'hostel_messages',
];

export async function handleAdminAndSettingsRoutes(ctx: RouteContext): Promise<{ matched: true; data: unknown } | { matched: false }> {
  const { method, path, body } = ctx;

  // /settings
  if (method === 'GET' && path === '/settings') {
    requireUser(ctx);
    const raw = (await getDocData<AnyRecord>('public_config', 'school_settings')) ?? {};
    return {
      matched: true,
      data: {
        id: 1,
        schoolName: String(raw['schoolName'] || 'SCHOOLDESK'),
        tagline: String(raw['tagline'] || 'One School. One Connected System.'),
        logoUrl: raw['logoUrl'] ? String(raw['logoUrl']) : null,
        address: String(raw['address'] ?? ''),
        phone: String(raw['phone'] ?? ''),
        email: String(raw['email'] ?? ''),
        website: String(raw['website'] ?? ''),
        currency: String(raw['currency'] || 'USD'),
        workingDays: Array.isArray(raw['workingDays']) ? raw['workingDays'] : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        schoolStartTime: String(raw['schoolStartTime'] || '08:00'),
        schoolEndTime: String(raw['schoolEndTime'] || '15:00'),
        periodsPerDay: num(raw['periodsPerDay'], 7),
        periodDurationMinutes: num(raw['periodDurationMinutes'], 45),
        lowAttendanceThreshold: num(raw['lowAttendanceThreshold'], 75),
        gradingScale: Array.isArray(raw['gradingScale']) ? raw['gradingScale'] : DEFAULT_GRADING_SCALE,
        smtpConfigured: false,
        smsConfigured: false,
        activeAcademicYearId: raw['activeAcademicYearId'] ? num(raw['activeAcademicYearId']) : null,
        credentialVaultPersistent: true,
      },
    };
  }
  if (method === 'PUT' && path === '/settings') {
    const user = requireUser(ctx);
    await upsertDoc('public_config', 'school_settings', {
      schoolName: str(body['schoolName'], 200) || 'SCHOOLDESK',
      tagline: str(body['tagline'], 300),
      logoUrl: body['logoUrl'] ? String(body['logoUrl']) : null,
      address: str(body['address'], 300),
      phone: str(body['phone'], 60),
      email: str(body['email'], 200),
      website: str(body['website'], 240),
      currency: str(body['currency'] || 'USD', 12).toUpperCase(),
      workingDays: Array.isArray(body['workingDays']) ? body['workingDays'].slice(0, 7) : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      schoolStartTime: str(body['schoolStartTime'] || '08:00', 10),
      schoolEndTime: str(body['schoolEndTime'] || '15:00', 10),
      periodsPerDay: num(body['periodsPerDay'], 7),
      periodDurationMinutes: num(body['periodDurationMinutes'], 45),
      lowAttendanceThreshold: num(body['lowAttendanceThreshold'], 75),
      gradingScale: Array.isArray(body['gradingScale']) ? body['gradingScale'].slice(0, 20) : DEFAULT_GRADING_SCALE,
    });
    await recordAudit(user, 'SETTINGS_UPDATED', 'school_settings', 1, 'Updated school profile & rules', ctx.authUid);
    return { matched: true, data: { ok: true } };
  }

  // /academic-years
  if (method === 'GET' && path === '/academic-years') {
    requireUser(ctx);
    const rows = await listDocs<AnyRecord>('academic_years', [], 100);
    rows.sort((a, b) => String(b['startDate'] ?? '').localeCompare(String(a['startDate'] ?? '')));
    return { matched: true, data: rows };
  }
  if (method === 'POST' && path === '/academic-years') {
    const user = requireUser(ctx);
    const name = str(body['name'], 80);
    if (!name) throw new HttpError('Academic year name is required.', 400);
    if (body['isCurrent']) {
      const existing = await listDocs<AnyRecord>('academic_years', [], 100);
      await Promise.all(existing.filter((y) => y['isCurrent']).map((y) => patchDoc('academic_years', num(y['id']), { isCurrent: false })));
    }
    const created = await createDocWithId('academic_years', {
      name,
      startDate: str(body['startDate'], 20),
      endDate: str(body['endDate'], 20),
      isCurrent: Boolean(body['isCurrent']),
    });
    if (body['isCurrent']) {
      await upsertDoc('public_config', 'school_settings', { activeAcademicYearId: created.id });
    }
    await recordAudit(user, 'ACADEMIC_YEAR_CREATED', 'academic_years', created.id, name, ctx.authUid);
    return { matched: true, data: { id: created.id } };
  }
  const yrActivate = matchPattern('/academic-years/:id/activate', path);
  if (yrActivate && method === 'POST') {
    requireUser(ctx);
    const id = num(yrActivate['id']);
    const all = await listDocs<AnyRecord>('academic_years', [], 100);
    await Promise.all(all.map((y) => patchDoc('academic_years', num(y['id']), { isCurrent: num(y['id']) === id })));
    await upsertDoc('public_config', 'school_settings', { activeAcademicYearId: id });
    return { matched: true, data: { ok: true } };
  }
  const yrMatch = matchPattern('/academic-years/:id', path);
  if (yrMatch && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('academic_years', yrMatch['id']);
    return { matched: true, data: { ok: true } };
  }

  // /roles
  if (method === 'GET' && path === '/roles') {
    requireUser(ctx);
    const rows = await listDocs<AnyRecord>('roles', [], 100);
    rows.sort((a, b) => num(a['id']) - num(b['id']));
    return { matched: true, data: rows };
  }
  if (method === 'POST' && path === '/roles') {
    const user = requireUser(ctx);
    const label = str(body['label'], 100);
    if (!label) throw new HttpError('Role label is required.', 400);
    const roleKey = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
    const id = await nextId('roles');
    await setDoc(doc(db, 'roles', roleKey), {
      id,
      roleKey,
      label,
      portal: str(body['portal'] || 'staff', 20),
      description: str(body['description'], 500),
      isSystem: false,
      permissions: { dashboard: { read: true, write: false }, profile: { read: true, write: true } },
      updatedAt: serverTimestamp(),
    });
    await recordAudit(user, 'ROLE_CREATED', 'roles', id, label, ctx.authUid);
    return { matched: true, data: { id, roleKey } };
  }
  const rolePermMatch = matchPattern('/roles/:id/permissions', path);
  if (rolePermMatch && method === 'PUT') {
    const user = requireUser(ctx);
    const roleId = num(rolePermMatch['id']);
    const roles = await listDocs<AnyRecord>('roles', [], 100);
    const target = roles.find((r) => num(r['id']) === roleId);
    if (!target) throw new HttpError('Role not found.', 404);
    await setDoc(
      doc(db, 'roles', String(target['roleKey'])),
      {
        id: num(target['id']),
        roleKey: String(target['roleKey']),
        label: String(target['label']),
        portal: String(target['portal']),
        description: String(target['description'] ?? ''),
        isSystem: Boolean(target['isSystem']),
        permissions: (body['permissions'] as Record<string, unknown>) ?? {},
        updatedAt: serverTimestamp(),
      },
    );
    await recordAudit(user, 'ROLE_PERMS_UPDATED', 'roles', roleId, String(target['roleKey']), ctx.authUid);
    return { matched: true, data: { ok: true } };
  }
  const roleDelMatch = matchPattern('/roles/:id', path);
  if (roleDelMatch && method === 'DELETE') {
    requireUser(ctx);
    const roleId = num(roleDelMatch['id']);
    const roles = await listDocs<AnyRecord>('roles', [], 100);
    const target = roles.find((r) => num(r['id']) === roleId);
    if (target && !target['isSystem']) {
      await removeDoc('roles', String(target['roleKey']));
    }
    return { matched: true, data: { ok: true } };
  }

  // /students
  if (method === 'GET' && path === '/students') {
    requireUser(ctx);
    const [students, classes, sections, years] = await Promise.all([
      listDocs<AnyRecord>('students', [], 500),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('sections', [], 300).catch(() => []),
      listDocs<AnyRecord>('academic_years', [], 100).catch(() => []),
    ]);
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    const sMap = new Map(sections.map((s) => [num(s['id']), String(s['name'])]));
    const yMap = new Map(years.map((y) => [num(y['id']), String(y['name'])]));
    const list: AnyRecord[] = students
      .filter((s) => !s['deletedAt'])
      .map((s): AnyRecord => ({
        ...s,
        className: s['classId'] ? cMap.get(num(s['classId'])) ?? null : null,
        sectionName: s['sectionId'] ? sMap.get(num(s['sectionId'])) ?? null : null,
        academicYearName: s['academicYearId'] ? yMap.get(num(s['academicYearId'])) ?? null : null,
        hasCredential: Boolean(s['email']),
      }));
    list.sort((a, b) => num(b['id']) - num(a['id']));
    return { matched: true, data: list };
  }
  if (method === 'POST' && path === '/students') {
    const user = requireUser(ctx);
    const fullName = str(body['fullName'], 160);
    const admissionNo = str(body['admissionNo'], 60);
    if (!fullName || !admissionNo) throw new HttpError('Full name and admission number are required.', 400);
    const email = str(body['email'], 200).toLowerCase();
    let userId: number | null = null;
    if (email) {
      const u = await createDocWithId('users', {
        fullName,
        email,
        identifier: admissionNo,
        roleKey: 'student',
        isActive: true,
        photoUrl: body['photoUrl'] ? String(body['photoUrl']) : null,
        sessionVersion: 1,
      });
      userId = u.id;
    }
    const created = await createDocWithId('students', {
      userId,
      admissionNo,
      rollNo: str(body['rollNo'], 40),
      fullName,
      gender: str(body['gender'], 24),
      dob: str(body['dob'], 20),
      email,
      phone: str(body['phone'], 40),
      address: str(body['address'], 300),
      bloodGroup: str(body['bloodGroup'], 16),
      photoUrl: body['photoUrl'] ? String(body['photoUrl']) : null,
      classId: body['classId'] ? num(body['classId']) : null,
      sectionId: body['sectionId'] ? num(body['sectionId']) : null,
      academicYearId: body['academicYearId'] ? num(body['academicYearId']) : null,
      guardianName: str(body['guardianName'], 160),
      guardianRelation: str(body['guardianRelation'], 60),
      guardianPhone: str(body['guardianPhone'], 40),
      guardianEmail: str(body['guardianEmail'], 200).toLowerCase(),
      emergencyContact: str(body['emergencyContact'], 60),
      previousSchool: str(body['previousSchool'], 160),
      admissionDate: str(body['admissionDate'], 20) || new Date().toISOString().slice(0, 10),
      status: str(body['status'] || 'active', 24),
      deletedAt: null,
    });
    await syncPublicStats();
    await recordAudit(user, 'STUDENT_CREATED', 'students', created.id, `${fullName} (${admissionNo})`, ctx.authUid);
    return { matched: true, data: { id: created.id } };
  }
  if (method === 'POST' && path === '/students/import') {
    const user = requireUser(ctx);
    const rows = Array.isArray(body['rows']) ? (body['rows'] as AnyRecord[]) : [];
    let imported = 0;
    const errors: string[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const fullName = str(r['fullName'] ?? r['name'], 160);
      const admissionNo = str(r['admissionNo'] ?? `ADM-${Date.now()}-${i}`, 60);
      if (!fullName) {
        errors.push(`Row ${i + 1}: missing fullName`);
        continue;
      }
      await createDocWithId('students', {
        userId: null,
        admissionNo,
        rollNo: str(r['rollNo'], 40),
        fullName,
        gender: str(r['gender'], 24),
        dob: str(r['dob'], 20),
        email: str(r['email'], 200).toLowerCase(),
        phone: str(r['phone'], 40),
        address: str(r['address'], 300),
        bloodGroup: str(r['bloodGroup'], 16),
        photoUrl: null,
        classId: r['classId'] ? num(r['classId']) : null,
        sectionId: r['sectionId'] ? num(r['sectionId']) : null,
        academicYearId: null,
        guardianName: str(r['guardianName'], 160),
        guardianRelation: str(r['guardianRelation'], 60),
        guardianPhone: str(r['guardianPhone'], 40),
        guardianEmail: str(r['guardianEmail'], 200).toLowerCase(),
        emergencyContact: str(r['emergencyContact'], 60),
        previousSchool: '',
        admissionDate: new Date().toISOString().slice(0, 10),
        status: 'active',
        deletedAt: null,
      });
      imported++;
    }
    await syncPublicStats();
    await recordAudit(user, 'STUDENTS_IMPORTED', 'students', imported, `Imported ${imported} students`, ctx.authUid);
    return { matched: true, data: { imported, errors } };
  }
  if (method === 'POST' && path === '/students/bulk-action') {
    requireUser(ctx);
    const ids = Array.isArray(body['studentIds']) ? body['studentIds'].map((x) => num(x)) : [];
    const action = str(body['action'], 40);
    await Promise.all(
      ids.map((id) => {
        if (action === 'archive') return patchDoc('students', id, { status: 'archived' });
        if (action === 'activate') return patchDoc('students', id, { status: 'active' });
        if (action === 'promote' && body['targetClassId']) {
          return patchDoc('students', id, {
            classId: num(body['targetClassId']),
            sectionId: body['targetSectionId'] ? num(body['targetSectionId']) : null,
            status: 'active',
          });
        }
        return Promise.resolve();
      }),
    );
    return { matched: true, data: { ok: true, count: ids.length } };
  }
  const stuStatus = matchPattern('/students/:id/status', path);
  if (stuStatus && method === 'PATCH') {
    requireUser(ctx);
    await patchDoc('students', stuStatus['id'], { status: str(body['status'] || 'active', 24) });
    return { matched: true, data: { ok: true } };
  }
  const stuMatch = matchPattern('/students/:id', path);
  if (stuMatch && method === 'PUT') {
    const user = requireUser(ctx);
    const id = num(stuMatch['id']);
    await patchDoc('students', id, {
      admissionNo: str(body['admissionNo'], 60),
      rollNo: str(body['rollNo'], 40),
      fullName: str(body['fullName'], 160),
      gender: str(body['gender'], 24),
      dob: str(body['dob'], 20),
      email: str(body['email'], 200).toLowerCase(),
      phone: str(body['phone'], 40),
      address: str(body['address'], 300),
      bloodGroup: str(body['bloodGroup'], 16),
      photoUrl: body['photoUrl'] !== undefined ? (body['photoUrl'] ? String(body['photoUrl']) : null) : undefined,
      classId: body['classId'] ? num(body['classId']) : null,
      sectionId: body['sectionId'] ? num(body['sectionId']) : null,
      academicYearId: body['academicYearId'] ? num(body['academicYearId']) : null,
      guardianName: str(body['guardianName'], 160),
      guardianRelation: str(body['guardianRelation'], 60),
      guardianPhone: str(body['guardianPhone'], 40),
      guardianEmail: str(body['guardianEmail'], 200).toLowerCase(),
      emergencyContact: str(body['emergencyContact'], 60),
      previousSchool: str(body['previousSchool'], 160),
      admissionDate: str(body['admissionDate'], 20),
      status: str(body['status'] || 'active', 24),
    });
    await recordAudit(user, 'STUDENT_UPDATED', 'students', id, str(body['fullName'], 160), ctx.authUid);
    return { matched: true, data: { ok: true } };
  }
  if (stuMatch && method === 'DELETE') {
    const user = requireUser(ctx);
    await patchDoc('students', stuMatch['id'], { deletedAt: new Date().toISOString(), status: 'archived' });
    await syncPublicStats();
    await recordAudit(user, 'STUDENT_DELETED', 'students', stuMatch['id'], 'Archived student record', ctx.authUid);
    return { matched: true, data: { ok: true } };
  }

  // /teachers
  if (method === 'GET' && path === '/teachers') {
    requireUser(ctx);
    const [teachers, assignments, classes, subjects] = await Promise.all([
      listDocs<AnyRecord>('teachers', [], 300),
      listDocs<AnyRecord>('teacher_assignments', [], 500).catch(() => []),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('subjects', [], 200).catch(() => []),
    ]);
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    const subMap = new Map(subjects.map((s) => [num(s['id']), String(s['name'])]));
    const data: AnyRecord[] = teachers
      .filter((t) => !t['deletedAt'])
      .map((t): AnyRecord => {
        const mine = assignments.filter((a) => num(a['teacherId']) === num(t['id']));
        return {
          ...t,
          weeklyWorkload: mine.reduce((acc, a) => acc + num(a['weeklyPeriods'], 0), 0),
          assignedClasses: [...new Set(mine.map((a) => cMap.get(num(a['classId']))).filter(Boolean))],
          assignedSubjects: [...new Set(mine.map((a) => subMap.get(num(a['subjectId']))).filter(Boolean))],
          hasCredential: Boolean(t['email']),
        };
      });
    data.sort((a, b) => num(b['id']) - num(a['id']));
    return { matched: true, data };
  }
  if (method === 'POST' && path === '/teachers') {
    const user = requireUser(ctx);
    const fullName = str(body['fullName'], 160);
    const employeeId = str(body['employeeId'], 60);
    if (!fullName || !employeeId) throw new HttpError('Full name and employee ID are required.', 400);
    const email = str(body['email'], 200).toLowerCase();
    let userId: number | null = null;
    if (email) {
      const u = await createDocWithId('users', {
        fullName,
        email,
        identifier: employeeId,
        roleKey: 'teacher',
        isActive: true,
        photoUrl: body['photoUrl'] ? String(body['photoUrl']) : null,
        sessionVersion: 1,
      });
      userId = u.id;
    }
    const created = await createDocWithId('teachers', {
      userId,
      employeeId,
      fullName,
      email,
      phone: str(body['phone'], 40),
      photoUrl: body['photoUrl'] ? String(body['photoUrl']) : null,
      qualification: str(body['qualification'], 160),
      specialization: str(body['specialization'], 160),
      experienceYears: num(body['experienceYears']),
      joinDate: str(body['joinDate'], 20) || new Date().toISOString().slice(0, 10),
      address: str(body['address'], 300),
      status: str(body['status'] || 'active', 24),
      deletedAt: null,
    });
    await syncPublicStats();
    await recordAudit(user, 'TEACHER_CREATED', 'teachers', created.id, `${fullName} (${employeeId})`, ctx.authUid);
    return { matched: true, data: { id: created.id } };
  }
  const tchStatus = matchPattern('/teachers/:id/status', path);
  if (tchStatus && method === 'PATCH') {
    requireUser(ctx);
    await patchDoc('teachers', tchStatus['id'], { status: str(body['status'] || 'active', 24) });
    return { matched: true, data: { ok: true } };
  }
  const tchMatch = matchPattern('/teachers/:id', path);
  if (tchMatch && method === 'PUT') {
    const user = requireUser(ctx);
    await patchDoc('teachers', tchMatch['id'], {
      employeeId: str(body['employeeId'], 60),
      fullName: str(body['fullName'], 160),
      email: str(body['email'], 200).toLowerCase(),
      phone: str(body['phone'], 40),
      photoUrl: body['photoUrl'] !== undefined ? (body['photoUrl'] ? String(body['photoUrl']) : null) : undefined,
      qualification: str(body['qualification'], 160),
      specialization: str(body['specialization'], 160),
      experienceYears: num(body['experienceYears']),
      joinDate: str(body['joinDate'], 20),
      address: str(body['address'], 300),
      status: str(body['status'] || 'active', 24),
    });
    await recordAudit(user, 'TEACHER_UPDATED', 'teachers', tchMatch['id'], str(body['fullName'], 160), ctx.authUid);
    return { matched: true, data: { ok: true } };
  }
  if (tchMatch && method === 'DELETE') {
    requireUser(ctx);
    await patchDoc('teachers', tchMatch['id'], { deletedAt: new Date().toISOString(), status: 'archived' });
    await syncPublicStats();
    return { matched: true, data: { ok: true } };
  }

  // /staff
  if (method === 'GET' && path === '/staff') {
    requireUser(ctx);
    const [staff, roleMap] = await Promise.all([listDocs<AnyRecord>('staff', [], 300), getRoleMap()]);
    const list: AnyRecord[] = staff
      .filter((s) => !s['deletedAt'])
      .map((s): AnyRecord => ({
        ...s,
        roleLabel: roleMap.get(String(s['roleKey']))?.label ?? String(s['roleKey']),
        hasCredential: Boolean(s['email']),
      }));
    list.sort((a, b) => num(b['id']) - num(a['id']));
    return { matched: true, data: list };
  }
  if (method === 'POST' && path === '/staff') {
    const user = requireUser(ctx);
    const fullName = str(body['fullName'], 160);
    const employeeId = str(body['employeeId'], 60);
    if (!fullName || !employeeId) throw new HttpError('Full name and employee ID are required.', 400);
    const email = str(body['email'], 200).toLowerCase();
    const roleKey = str(body['roleKey'] || 'receptionist', 64);
    let userId: number | null = null;
    if (email) {
      const u = await createDocWithId('users', {
        fullName,
        email,
        identifier: employeeId,
        roleKey,
        isActive: true,
        photoUrl: body['photoUrl'] ? String(body['photoUrl']) : null,
        sessionVersion: 1,
      });
      userId = u.id;
    }
    const created = await createDocWithId('staff', {
      userId,
      employeeId,
      fullName,
      email,
      phone: str(body['phone'], 40),
      photoUrl: body['photoUrl'] ? String(body['photoUrl']) : null,
      roleKey,
      department: str(body['department'], 80),
      category: str(body['category'] || 'Operations', 80),
      shift: str(body['shift'] || 'Day', 40),
      joinDate: str(body['joinDate'], 20) || new Date().toISOString().slice(0, 10),
      status: str(body['status'] || 'active', 24),
      deletedAt: null,
    });
    await syncPublicStats();
    await recordAudit(user, 'STAFF_CREATED', 'staff', created.id, `${fullName} (${roleKey})`, ctx.authUid);
    return { matched: true, data: { id: created.id } };
  }
  const stfStatus = matchPattern('/staff/:id/status', path);
  if (stfStatus && method === 'PATCH') {
    requireUser(ctx);
    await patchDoc('staff', stfStatus['id'], { status: str(body['status'] || 'active', 24) });
    return { matched: true, data: { ok: true } };
  }
  const stfMatch = matchPattern('/staff/:id', path);
  if (stfMatch && method === 'PUT') {
    requireUser(ctx);
    await patchDoc('staff', stfMatch['id'], {
      employeeId: str(body['employeeId'], 60),
      fullName: str(body['fullName'], 160),
      email: str(body['email'], 200).toLowerCase(),
      phone: str(body['phone'], 40),
      roleKey: str(body['roleKey'] || 'receptionist', 64),
      department: str(body['department'], 80),
      category: str(body['category'] || 'Operations', 80),
      shift: str(body['shift'] || 'Day', 40),
      joinDate: str(body['joinDate'], 20),
      status: str(body['status'] || 'active', 24),
    });
    return { matched: true, data: { ok: true } };
  }
  if (stfMatch && method === 'DELETE') {
    requireUser(ctx);
    await patchDoc('staff', stfMatch['id'], { deletedAt: new Date().toISOString(), status: 'archived' });
    await syncPublicStats();
    return { matched: true, data: { ok: true } };
  }

  // /users/assignable
  if (method === 'GET' && path === '/users/assignable') {
    requireUser(ctx);
    const [users, roleMap] = await Promise.all([listDocs<AnyRecord>('users', [], 300), getRoleMap()]);
    return {
      matched: true,
      data: users
        .filter((u) => u['isActive'] === true && !u['deletedAt'])
        .map((u) => ({
          id: num(u['id']),
          fullName: String(u['fullName']),
          roleKey: String(u['roleKey']),
          roleLabel: roleMap.get(String(u['roleKey']))?.label ?? String(u['roleKey']),
        })),
    };
  }

  // /audit-logs
  if (method === 'GET' && path === '/audit-logs') {
    requireUser(ctx);
    const maxItems = Math.min(num(ctx.query.get('limit'), 150), 300);
    const rows = await listDocs<AnyRecord>('audit_logs', [], maxItems);
    rows.sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')));
    return { matched: true, data: rows };
  }

  // /backups
  if (method === 'GET' && path === '/backups') {
    requireUser(ctx);
    const rows = await listDocs<AnyRecord>('backups', [], 50);
    rows.sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')));
    return {
      matched: true,
      data: rows.map((r) => ({
        filename: String(r['filename']),
        sizeBytes: num(r['sizeBytes']),
        createdAt: String(r['createdAt'] ?? new Date().toISOString()),
      })),
    };
  }
  if (method === 'POST' && path === '/backups/checkpoint') {
    const user = requireUser(ctx);
    const snapshot: Record<string, AnyRecord[]> = {};
    for (const col of BACKUP_COLLECTIONS) {
      snapshot[col] = await listDocs<AnyRecord>(col, [], 500).catch(() => []);
    }
    const serialized = JSON.stringify(snapshot);
    const filename = `firestore-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    const created = await createDocWithId('backups', {
      filename,
      sizeBytes: serialized.length,
      recordCount: Object.values(snapshot).reduce((s, arr) => s + arr.length, 0),
    });
    await recordAudit(user, 'BACKUP_CREATED', 'backups', created.id, filename, ctx.authUid);
    return { matched: true, data: { id: created.id, filename, snapshot } };
  }
  if (method === 'POST' && (path === '/backups/restore' || path === '/backups/restore-file')) {
    const user = requireUser(ctx);
    const snapshot = (body['snapshot'] as Record<string, AnyRecord[]>) || null;
    if (!snapshot) throw new HttpError('Upload a valid JSON backup snapshot to restore.', 400);
    let restored = 0;
    for (const [col, items] of Object.entries(snapshot)) {
      if (!BACKUP_COLLECTIONS.includes(col) || !Array.isArray(items)) continue;
      for (const item of items) {
        if (!item['id']) continue;
        await upsertDoc(col, num(item['id']), item);
        restored++;
      }
    }
    await syncPublicStats();
    await recordAudit(user, 'BACKUP_RESTORED', 'backups', restored, `Restored ${restored} records`, ctx.authUid);
    return { matched: true, data: { ok: true, restored } };
  }

  // /notifications
  if (method === 'GET' && path === '/notifications') {
    const user = requireUser(ctx);
    const rows = await listDocs<AnyRecord>('notifications', [where('userId', '==', user.id)], 60);
    rows.sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')));
    const items = rows.map((n) => ({
      id: num(n['id']),
      title: String(n['title'] ?? ''),
      message: String(n['message'] ?? ''),
      category: String(n['category'] ?? 'general'),
      isRead: Boolean(n['isRead']),
      createdAt: String(n['createdAt'] ?? new Date().toISOString()),
    }));
    const unreadCount = items.filter((n) => !n.isRead).length;
    return { matched: true, data: { unreadCount, items } };
  }
  const nRead = matchPattern('/notifications/:id/read', path);
  if (nRead && method === 'PATCH') {
    requireUser(ctx);
    await patchDoc('notifications', nRead['id'], { isRead: true });
    return { matched: true, data: { ok: true } };
  }
  if (method === 'POST' && path === '/notifications/read-all') {
    const user = requireUser(ctx);
    const rows = await listDocs<AnyRecord>('notifications', [where('userId', '==', user.id)], 60);
    await Promise.all(rows.filter((r) => !r['isRead']).map((r) => patchDoc('notifications', num(r['id']), { isRead: true })));
    return { matched: true, data: { ok: true } };
  }

  // /search (permission-gated, unified results list)
  if (method === 'GET' && path === '/search') {
    const user = requireUser(ctx);
    const q = (ctx.query.get('q') || '').trim().toLowerCase();
    if (q.length < 2) return { matched: true, data: { results: [] } };
    const isAdmin = isAdminRoleKey(user.roleKey);
    const canRead = (mod: Parameters<typeof hasPermission>[1]) => isAdmin || hasPermission(user.permissions, mod, 'read');

    const [students, teachers, staff, classes, announcements, tasks] = await Promise.all([
      canRead('students') ? listDocs<AnyRecord>('students', [], 250).catch(() => []) : Promise.resolve([]),
      canRead('teachers') ? listDocs<AnyRecord>('teachers', [], 150).catch(() => []) : Promise.resolve([]),
      canRead('staff') ? listDocs<AnyRecord>('staff', [], 150).catch(() => []) : Promise.resolve([]),
      listDocs<AnyRecord>('classes', [], 100).catch(() => []),
      listDocs<AnyRecord>('announcements', isAdmin ? [] : [where('audience', '==', 'all')], 60).catch(() => []),
      canRead('tasks') ? listDocs<AnyRecord>('administrative_tasks', [], 100).catch(() => []) : Promise.resolve([]),
    ]);

    const results: Array<{ type: string; id: number; title: string; subtitle: string; module: string }> = [];

    for (const s of students) {
      if (s['deletedAt']) continue;
      if (`${s['fullName']} ${s['admissionNo']} ${s['guardianName']}`.toLowerCase().includes(q)) {
        results.push({
          type: 'Student',
          id: num(s['id']),
          title: String(s['fullName'] ?? ''),
          subtitle: `Admission ${String(s['admissionNo'] ?? '')}`,
          module: 'students',
        });
      }
      if (results.length >= 20) break;
    }
    for (const t of teachers) {
      if (t['deletedAt']) continue;
      if (`${t['fullName']} ${t['employeeId']} ${t['specialization']}`.toLowerCase().includes(q)) {
        results.push({
          type: 'Teacher',
          id: num(t['id']),
          title: String(t['fullName'] ?? ''),
          subtitle: `${String(t['specialization'] || 'Faculty')} · ${String(t['employeeId'] ?? '')}`,
          module: 'teachers',
        });
      }
    }
    for (const st of staff) {
      if (st['deletedAt']) continue;
      if (`${st['fullName']} ${st['employeeId']} ${st['department']}`.toLowerCase().includes(q)) {
        results.push({
          type: 'Staff',
          id: num(st['id']),
          title: String(st['fullName'] ?? ''),
          subtitle: `${String(st['department'] || 'Operations')} · ${String(st['employeeId'] ?? '')}`,
          module: 'staff',
        });
      }
    }
    for (const c of classes) {
      if (c['isArchived']) continue;
      if (String(c['name'] ?? '').toLowerCase().includes(q)) {
        results.push({
          type: 'Class',
          id: num(c['id']),
          title: String(c['name'] ?? ''),
          subtitle: 'Academic Class',
          module: 'academics',
        });
      }
    }
    for (const a of announcements) {
      if (`${a['title']} ${a['body']}`.toLowerCase().includes(q)) {
        results.push({
          type: 'Notice',
          id: num(a['id']),
          title: String(a['title'] ?? ''),
          subtitle: `Audience: ${String(a['audience'] ?? 'all')}`,
          module: 'announcements',
        });
      }
    }
    for (const t of tasks) {
      if (`${t['title']} ${t['description']}`.toLowerCase().includes(q)) {
        results.push({
          type: 'Task',
          id: num(t['id']),
          title: String(t['title'] ?? ''),
          subtitle: `Status: ${String(t['status'] ?? 'todo')}`,
          module: 'tasks',
        });
      }
    }

    return { matched: true, data: { results: results.slice(0, 18) } };
  }

  return { matched: false };
}
