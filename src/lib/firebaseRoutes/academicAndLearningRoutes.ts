import { where } from 'firebase/firestore';
import { DEFAULT_GRADING_SCALE } from '../../shared/rbac.ts';
import type { GradeBand } from '../../shared/types.ts';
import {
  type AnyRecord,
  createDocWithId,
  getDocData,
  listDocs,
  patchDoc,
  recordAudit,
  removeDoc,
  syncPublicStats,
} from '../firebaseDb.ts';
import { HttpError, type RouteContext, matchPattern, num, requireUser, str } from './routerTypes.ts';

function computeGrade(percent: number, scale: GradeBand[]): string {
  const sorted = [...scale].sort((a, b) => b.minPercent - a.minPercent);
  for (const band of sorted) {
    if (percent >= band.minPercent) return band.grade;
  }
  return 'F';
}

export async function handleAcademicAndLearningRoutes(ctx: RouteContext): Promise<{ matched: true; data: unknown } | { matched: false }> {
  const { method, path, body, query } = ctx;

  // Classes
  if (method === 'GET' && path === '/classes') {
    requireUser(ctx);
    const [classes, sections, students] = await Promise.all([
      listDocs<AnyRecord>('classes', [], 200),
      listDocs<AnyRecord>('sections', [], 300).catch(() => []),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
    ]);
    const list: AnyRecord[] = classes
      .filter((c) => !c['isArchived'])
      .map((c): AnyRecord => ({
        ...c,
        sectionCount: sections.filter((s) => num(s['classId']) === num(c['id']) && !s['isArchived']).length,
        studentCount: students.filter((s) => num(s['classId']) === num(c['id']) && !s['deletedAt']).length,
      }));
    list.sort((a, b) => num(a['numericOrder']) - num(b['numericOrder']) || num(a['id']) - num(b['id']));
    return { matched: true, data: list };
  }
  if (method === 'POST' && path === '/classes') {
    const user = requireUser(ctx);
    const name = str(body['name'], 100);
    if (!name) throw new HttpError('Class name is required.', 400);
    const created = await createDocWithId('classes', {
      name,
      numericOrder: num(body['numericOrder']),
      academicYearId: body['academicYearId'] ? num(body['academicYearId']) : null,
      isArchived: false,
    });
    await syncPublicStats();
    await recordAudit(user, 'CLASS_CREATED', 'classes', created.id, name, ctx.authUid);
    return { matched: true, data: { id: created.id } };
  }
  const clsMatch = matchPattern('/classes/:id', path);
  if (clsMatch && method === 'PUT') {
    requireUser(ctx);
    await patchDoc('classes', clsMatch['id'], {
      name: str(body['name'], 100),
      numericOrder: num(body['numericOrder']),
    });
    return { matched: true, data: { ok: true } };
  }
  if (clsMatch && method === 'DELETE') {
    requireUser(ctx);
    await patchDoc('classes', clsMatch['id'], { isArchived: true });
    await syncPublicStats();
    return { matched: true, data: { ok: true } };
  }

  // Sections
  if (method === 'GET' && path === '/sections') {
    requireUser(ctx);
    const [sections, classes, teachers, students] = await Promise.all([
      listDocs<AnyRecord>('sections', [], 300),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('teachers', [], 200).catch(() => []),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
    ]);
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    const tMap = new Map(teachers.map((t) => [num(t['id']), String(t['fullName'])]));
    return {
      matched: true,
      data: sections
        .filter((s) => !s['isArchived'])
        .map((s) => ({
          ...s,
          className: cMap.get(num(s['classId'])) ?? '',
          classTeacherName: s['classTeacherId'] ? tMap.get(num(s['classTeacherId'])) ?? null : null,
          studentCount: students.filter((st) => num(st['sectionId']) === num(s['id']) && !st['deletedAt']).length,
        })),
    };
  }
  if (method === 'POST' && path === '/sections') {
    requireUser(ctx);
    const name = str(body['name'], 80);
    if (!name || !body['classId']) throw new HttpError('Class and section name are required.', 400);
    const created = await createDocWithId('sections', {
      classId: num(body['classId']),
      name,
      roomLabel: str(body['roomLabel'], 60),
      capacity: num(body['capacity'], 40),
      classTeacherId: body['classTeacherId'] ? num(body['classTeacherId']) : null,
      isArchived: false,
    });
    return { matched: true, data: { id: created.id } };
  }
  const secMatch = matchPattern('/sections/:id', path);
  if (secMatch && method === 'PUT') {
    requireUser(ctx);
    await patchDoc('sections', secMatch['id'], {
      name: str(body['name'], 80),
      roomLabel: str(body['roomLabel'], 60),
      capacity: num(body['capacity'], 40),
      classTeacherId: body['classTeacherId'] ? num(body['classTeacherId']) : null,
    });
    return { matched: true, data: { ok: true } };
  }
  if (secMatch && method === 'DELETE') {
    requireUser(ctx);
    await patchDoc('sections', secMatch['id'], { isArchived: true });
    return { matched: true, data: { ok: true } };
  }

  // Subjects
  if (method === 'GET' && path === '/subjects') {
    requireUser(ctx);
    const [subjects, classes] = await Promise.all([
      listDocs<AnyRecord>('subjects', [], 300),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
    ]);
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    return {
      matched: true,
      data: subjects
        .filter((s) => !s['isArchived'])
        .map((s) => ({ ...s, className: s['classId'] ? cMap.get(num(s['classId'])) ?? null : null })),
    };
  }
  if (method === 'POST' && path === '/subjects') {
    requireUser(ctx);
    const name = str(body['name'], 100);
    const code = str(body['code'], 30);
    if (!name || !code) throw new HttpError('Subject name and code are required.', 400);
    const created = await createDocWithId('subjects', {
      name,
      code,
      subjectType: body['subjectType'] === 'optional' ? 'optional' : 'compulsory',
      classId: body['classId'] ? num(body['classId']) : null,
      maxMarks: num(body['maxMarks'], 100),
      passMarks: num(body['passMarks'], 40),
      isArchived: false,
    });
    return { matched: true, data: { id: created.id } };
  }
  const subMatch = matchPattern('/subjects/:id', path);
  if (subMatch && method === 'PUT') {
    requireUser(ctx);
    await patchDoc('subjects', subMatch['id'], {
      name: str(body['name'], 100),
      code: str(body['code'], 30),
      subjectType: body['subjectType'] === 'optional' ? 'optional' : 'compulsory',
      classId: body['classId'] ? num(body['classId']) : null,
      maxMarks: num(body['maxMarks'], 100),
      passMarks: num(body['passMarks'], 40),
    });
    return { matched: true, data: { ok: true } };
  }
  if (subMatch && method === 'DELETE') {
    requireUser(ctx);
    await patchDoc('subjects', subMatch['id'], { isArchived: true });
    return { matched: true, data: { ok: true } };
  }

  // Teacher Assignments
  if (method === 'GET' && path === '/assignments') {
    requireUser(ctx);
    const [rows, teachers, classes, sections, subjects] = await Promise.all([
      listDocs<AnyRecord>('teacher_assignments', [], 400),
      listDocs<AnyRecord>('teachers', [], 200).catch(() => []),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('sections', [], 300).catch(() => []),
      listDocs<AnyRecord>('subjects', [], 200).catch(() => []),
    ]);
    const tMap = new Map(teachers.map((t) => [num(t['id']), t]));
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    const secMap = new Map(sections.map((s) => [num(s['id']), String(s['name'])]));
    const subMap = new Map(subjects.map((s) => [num(s['id']), s]));
    return {
      matched: true,
      data: rows.map((r) => ({
        ...r,
        teacherName: tMap.get(num(r['teacherId']))?.['fullName'] ?? '',
        employeeId: tMap.get(num(r['teacherId']))?.['employeeId'] ?? '',
        className: cMap.get(num(r['classId'])) ?? '',
        sectionName: r['sectionId'] ? secMap.get(num(r['sectionId'])) ?? null : null,
        subjectName: subMap.get(num(r['subjectId']))?.['name'] ?? '',
        subjectCode: subMap.get(num(r['subjectId']))?.['code'] ?? '',
      })),
    };
  }
  if (method === 'POST' && path === '/assignments') {
    requireUser(ctx);
    const created = await createDocWithId('teacher_assignments', {
      teacherId: num(body['teacherId']),
      classId: num(body['classId']),
      sectionId: body['sectionId'] ? num(body['sectionId']) : null,
      subjectId: num(body['subjectId']),
      isClassTeacher: Boolean(body['isClassTeacher']),
      weeklyPeriods: num(body['weeklyPeriods'], 5),
    });
    return { matched: true, data: { id: created.id } };
  }
  const asnMatch = matchPattern('/assignments/:id', path);
  if (asnMatch && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('teacher_assignments', asnMatch['id']);
    return { matched: true, data: { ok: true } };
  }

  // Timetables
  if (method === 'GET' && path === '/timetables') {
    requireUser(ctx);
    const [rows, classes, sections, subjects, teachers] = await Promise.all([
      listDocs<AnyRecord>('timetables', [], 500),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('sections', [], 300).catch(() => []),
      listDocs<AnyRecord>('subjects', [], 200).catch(() => []),
      listDocs<AnyRecord>('teachers', [], 200).catch(() => []),
    ]);
    const classId = query.get('classId');
    const teacherId = query.get('teacherId');
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    const secMap = new Map(sections.map((s) => [num(s['id']), String(s['name'])]));
    const subMap = new Map(subjects.map((s) => [num(s['id']), String(s['name'])]));
    const tMap = new Map(teachers.map((t) => [num(t['id']), String(t['fullName'])]));
    const filtered = rows.filter((r) => {
      if (classId && num(r['classId']) !== num(classId)) return false;
      if (teacherId && num(r['teacherId']) !== num(teacherId)) return false;
      return true;
    });
    return {
      matched: true,
      data: filtered.map((r) => ({
        ...r,
        className: cMap.get(num(r['classId'])) ?? '',
        sectionName: r['sectionId'] ? secMap.get(num(r['sectionId'])) ?? null : null,
        subjectName: r['subjectId'] ? subMap.get(num(r['subjectId'])) ?? null : null,
        teacherName: r['teacherId'] ? tMap.get(num(r['teacherId'])) ?? null : null,
      })),
    };
  }
  if (method === 'POST' && path === '/timetables') {
    requireUser(ctx);
    const created = await createDocWithId('timetables', {
      academicYearId: body['academicYearId'] ? num(body['academicYearId']) : null,
      classId: num(body['classId']),
      sectionId: body['sectionId'] ? num(body['sectionId']) : null,
      dayOfWeek: str(body['dayOfWeek'], 20),
      periodNo: num(body['periodNo'], 1),
      startTime: str(body['startTime'], 10),
      endTime: str(body['endTime'], 10),
      isBreak: Boolean(body['isBreak']),
      breakLabel: str(body['breakLabel'], 60),
      subjectId: body['subjectId'] ? num(body['subjectId']) : null,
      teacherId: body['teacherId'] ? num(body['teacherId']) : null,
      roomLabel: str(body['roomLabel'], 60),
      isPublished: Boolean(body['isPublished']),
    });
    return { matched: true, data: { id: created.id } };
  }
  if (method === 'POST' && path === '/timetables/publish') {
    requireUser(ctx);
    const classId = body['classId'] ? num(body['classId']) : null;
    const rows = await listDocs<AnyRecord>('timetables', [], 500);
    await Promise.all(
      rows
        .filter((r) => !classId || num(r['classId']) === classId)
        .map((r) => patchDoc('timetables', num(r['id']), { isPublished: true })),
    );
    return { matched: true, data: { ok: true } };
  }
  const ttMatch = matchPattern('/timetables/:id', path);
  if (ttMatch && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('timetables', ttMatch['id']);
    return { matched: true, data: { ok: true } };
  }

  // Attendance
  if (method === 'GET' && path === '/attendance') {
    requireUser(ctx);
    const rows = await listDocs<AnyRecord>('attendance', [], 500);
    const subjectType = query.get('subjectType');
    const attDate = query.get('date');
    const classId = query.get('classId');
    const fromDate = query.get('from');
    const toDate = query.get('to');
    const filtered = rows.filter((r) => {
      if (subjectType && r['subjectType'] !== subjectType) return false;
      if (attDate && r['attDate'] !== attDate) return false;
      if (classId && num(r['classId']) !== num(classId)) return false;
      if (fromDate && String(r['attDate']) < fromDate) return false;
      if (toDate && String(r['attDate']) > toDate) return false;
      return true;
    });
    return { matched: true, data: filtered };
  }
  if (method === 'POST' && path === '/attendance/mark') {
    const user = requireUser(ctx);
    const entries = Array.isArray(body['entries']) ? (body['entries'] as AnyRecord[]) : [];
    const subjectType = str(body['subjectType'] || 'student', 20);
    const attDate = str(body['date'] || body['attDate'], 20) || new Date().toISOString().slice(0, 10);
    const existing = await listDocs<AnyRecord>('attendance', [where('attDate', '==', attDate)], 500);
    for (const e of entries) {
      const subjectId = num(e['subjectId']);
      const match = existing.find((x) => x['subjectType'] === subjectType && num(x['subjectId']) === subjectId);
      const record = {
        subjectType,
        subjectId,
        subjectName: str(e['subjectName'], 160),
        subjectIdentifier: str(e['subjectIdentifier'], 60),
        classId: body['classId'] ? num(body['classId']) : (e['classId'] ? num(e['classId']) : null),
        sectionId: body['sectionId'] ? num(body['sectionId']) : null,
        attDate,
        periodNo: body['periodNo'] ? num(body['periodNo']) : null,
        status: str(e['status'] || 'present', 20),
        remarks: str(e['remarks'], 200),
        markedByUserId: user.id,
        markedByName: user.fullName,
      };
      if (match) {
        await patchDoc('attendance', num(match['id']), record);
      } else {
        await createDocWithId('attendance', record);
      }
    }
    return { matched: true, data: { ok: true, count: entries.length } };
  }
  if (method === 'GET' && path === '/attendance/low-alerts') {
    requireUser(ctx);
    const [settings, students, att] = await Promise.all([
      getDocData<AnyRecord>('public_config', 'school_settings'),
      listDocs<AnyRecord>('students', [], 500),
      listDocs<AnyRecord>('attendance', [where('subjectType', '==', 'student')], 500),
    ]);
    const threshold = num(settings?.['lowAttendanceThreshold'], 75);
    const alerts = students
      .filter((s) => !s['deletedAt'])
      .map((s) => {
        const recs = att.filter((a) => num(a['subjectId']) === num(s['id']));
        if (recs.length === 0) return null;
        const present = recs.filter((a) => a['status'] === 'present' || a['status'] === 'late').length;
        const percent = Math.round((present / recs.length) * 100);
        if (percent >= threshold) return null;
        return {
          studentId: num(s['id']),
          fullName: String(s['fullName']),
          admissionNo: String(s['admissionNo']),
          totalDays: recs.length,
          presentDays: present,
          percentage: percent,
        };
      })
      .filter(Boolean);
    return { matched: true, data: { threshold, alerts } };
  }

  // Notebooks (owner-scoped via ownerAuthUid!)
  if (method === 'GET' && path === '/notebooks') {
    requireUser(ctx);
    const [nbs, pages, subjects] = await Promise.all([
      listDocs<AnyRecord>('notebooks', [where('ownerAuthUid', '==', ctx.authUid)], 100),
      listDocs<AnyRecord>('notebook_pages', [where('ownerAuthUid', '==', ctx.authUid)], 300).catch(() => []),
      listDocs<AnyRecord>('subjects', [], 200).catch(() => []),
    ]);
    const subMap = new Map(subjects.map((s) => [num(s['id']), String(s['name'])]));
    return {
      matched: true,
      data: nbs.map((n) => ({
        ...n,
        subjectName: n['subjectId'] ? subMap.get(num(n['subjectId'])) ?? null : null,
        pageCount: pages.filter((p) => num(p['notebookId']) === num(n['id'])).length,
      })),
    };
  }
  if (method === 'POST' && path === '/notebooks') {
    const user = requireUser(ctx);
    const title = str(body['title'], 160);
    if (!title) throw new HttpError('Notebook title is required.', 400);
    const created = await createDocWithId('notebooks', {
      ownerUserId: user.id,
      ownerAuthUid: ctx.authUid,
      title,
      subjectId: body['subjectId'] ? num(body['subjectId']) : null,
      coverColor: str(body['coverColor'] || '#1d4ed8', 32),
      paperStyle: str(body['paperStyle'] || 'ruled', 20),
    });
    await createDocWithId('notebook_pages', {
      notebookId: created.id,
      ownerAuthUid: ctx.authUid,
      pageNumber: 1,
      title: 'Page 1',
      paperStyle: str(body['paperStyle'] || 'ruled', 20),
      contentText: '',
      elements: [],
      strokes: [],
    });
    return { matched: true, data: { id: created.id } };
  }
  const nbPagesMatch = matchPattern('/notebooks/:id/pages', path);
  if (nbPagesMatch && method === 'GET') {
    requireUser(ctx);
    const nbId = num(nbPagesMatch['id']);
    const pages = await listDocs<AnyRecord>('notebook_pages', [where('ownerAuthUid', '==', ctx.authUid)], 300);
    const mine = pages.filter((p) => num(p['notebookId']) === nbId);
    mine.sort((a, b) => num(a['pageNumber']) - num(b['pageNumber']));
    return { matched: true, data: mine.map((p) => ({ ...p, attachments: [] })) };
  }
  if (nbPagesMatch && method === 'POST') {
    requireUser(ctx);
    const nbId = num(nbPagesMatch['id']);
    const pages = await listDocs<AnyRecord>('notebook_pages', [where('ownerAuthUid', '==', ctx.authUid)], 300);
    const nextPageNo = pages.filter((p) => num(p['notebookId']) === nbId).length + 1;
    const created = await createDocWithId('notebook_pages', {
      notebookId: nbId,
      ownerAuthUid: ctx.authUid,
      pageNumber: nextPageNo,
      title: str(body['title'] || `Page ${nextPageNo}`, 160),
      paperStyle: str(body['paperStyle'] || 'ruled', 20),
      contentText: str(body['contentText'], 50000),
      elements: [],
      strokes: [],
    });
    return { matched: true, data: { id: created.id, pageNumber: nextPageNo } };
  }
  const nbPageDetail = matchPattern('/notebooks/:id/pages/:pageId', path);
  if (nbPageDetail && method === 'GET') {
    requireUser(ctx);
    const page = await getDocData<AnyRecord>('notebook_pages', nbPageDetail['pageId']);
    if (!page) throw new HttpError('Page not found.', 404);
    return { matched: true, data: { ...page, attachments: [] } };
  }
  if (nbPageDetail && method === 'PUT') {
    requireUser(ctx);
    await patchDoc('notebook_pages', nbPageDetail['pageId'], {
      title: str(body['title'], 160),
      paperStyle: str(body['paperStyle'] || 'ruled', 20),
      contentText: str(body['contentText'], 50000),
      elements: Array.isArray(body['elements']) ? body['elements'].slice(0, 20) : [],
      strokes: Array.isArray(body['strokes']) ? body['strokes'].slice(0, 200) : [],
    });
    return { matched: true, data: { ok: true } };
  }
  const nbExport = matchPattern('/notebooks/:id/export', path);
  if (nbExport && method === 'GET') {
    requireUser(ctx);
    const nb = await getDocData<AnyRecord>('notebooks', nbExport['id']);
    const pages = await listDocs<AnyRecord>('notebook_pages', [where('ownerAuthUid', '==', ctx.authUid)], 300);
    return { matched: true, data: { notebook: nb, pages: pages.filter((p) => num(p['notebookId']) === num(nbExport['id'])) } };
  }
  const nbMatch = matchPattern('/notebooks/:id', path);
  if (nbMatch && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('notebooks', nbMatch['id']);
    return { matched: true, data: { ok: true } };
  }

  // Classwork
  if (method === 'GET' && path === '/classwork') {
    requireUser(ctx);
    const [rows, classes, subjects] = await Promise.all([
      listDocs<AnyRecord>('classwork', [], 200),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('subjects', [], 200).catch(() => []),
    ]);
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    const subMap = new Map(subjects.map((s) => [num(s['id']), String(s['name'])]));
    return {
      matched: true,
      data: rows.map((r) => ({
        ...r,
        className: cMap.get(num(r['classId'])) ?? '',
        subjectName: r['subjectId'] ? subMap.get(num(r['subjectId'])) ?? null : null,
        attachments: [],
      })),
    };
  }
  if (method === 'POST' && path === '/classwork') {
    const user = requireUser(ctx);
    const created = await createDocWithId('classwork', {
      title: str(body['title'], 160),
      instructions: str(body['instructions'], 4000),
      classId: num(body['classId']),
      sectionId: body['sectionId'] ? num(body['sectionId']) : null,
      subjectId: body['subjectId'] ? num(body['subjectId']) : null,
      teacherName: user.fullName,
      publishedAt: new Date().toISOString(),
    });
    return { matched: true, data: { id: created.id } };
  }
  const cwNote = matchPattern('/classwork/:id/note', path);
  if (cwNote && method === 'POST') {
    const user = requireUser(ctx);
    await createDocWithId('classwork_notes', {
      classworkId: num(cwNote['id']),
      studentUserId: user.id,
      noteText: str(body['noteText'], 5000),
    });
    return { matched: true, data: { ok: true } };
  }
  const cwDel = matchPattern('/classwork/:id', path);
  if (cwDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('classwork', cwDel['id']);
    return { matched: true, data: { ok: true } };
  }

  // Homework
  if (method === 'GET' && path === '/homework') {
    requireUser(ctx);
    const [rows, subs, classes, subjects] = await Promise.all([
      listDocs<AnyRecord>('homework', [], 200),
      listDocs<AnyRecord>('homework_submissions', [], 300).catch(() => []),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('subjects', [], 200).catch(() => []),
    ]);
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    const subMap = new Map(subjects.map((s) => [num(s['id']), String(s['name'])]));
    return {
      matched: true,
      data: rows.map((r) => ({
        ...r,
        className: cMap.get(num(r['classId'])) ?? '',
        subjectName: r['subjectId'] ? subMap.get(num(r['subjectId'])) ?? null : null,
        attachments: [],
        submissionCount: subs.filter((s) => num(s['homeworkId']) === num(r['id'])).length,
      })),
    };
  }
  if (method === 'POST' && path === '/homework') {
    const user = requireUser(ctx);
    const created = await createDocWithId('homework', {
      title: str(body['title'], 160),
      instructions: str(body['instructions'], 4000),
      classId: num(body['classId']),
      sectionId: body['sectionId'] ? num(body['sectionId']) : null,
      subjectId: body['subjectId'] ? num(body['subjectId']) : null,
      teacherName: user.fullName,
      dueDate: str(body['dueDate'], 20),
      maxMarks: num(body['maxMarks'], 10),
    });
    return { matched: true, data: { id: created.id } };
  }
  const hwSub = matchPattern('/homework/:id/submit', path);
  if (hwSub && method === 'POST') {
    const user = requireUser(ctx);
    const created = await createDocWithId('homework_submissions', {
      homeworkId: num(hwSub['id']),
      studentId: user.linkedStudentId ?? user.id,
      studentName: user.fullName,
      answerText: str(body['answerText'], 10000),
      status: 'submitted',
      marks: null,
      feedback: '',
      submittedAt: new Date().toISOString(),
    });
    return { matched: true, data: { id: created.id } };
  }
  const hwSubs = matchPattern('/homework/:id/submissions', path);
  if (hwSubs && method === 'GET') {
    requireUser(ctx);
    const subs = await listDocs<AnyRecord>('homework_submissions', [where('homeworkId', '==', num(hwSubs['id']))], 200);
    return { matched: true, data: subs.map((s) => ({ ...s, attachments: [] })) };
  }
  const subGrade = matchPattern('/submissions/:id/grade', path);
  if (subGrade && method === 'PATCH') {
    requireUser(ctx);
    await patchDoc('homework_submissions', subGrade['id'], {
      marks: num(body['marks']),
      feedback: str(body['feedback'], 1000),
      status: 'graded',
    });
    return { matched: true, data: { ok: true } };
  }
  const hwDel = matchPattern('/homework/:id', path);
  if (hwDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('homework', hwDel['id']);
    return { matched: true, data: { ok: true } };
  }

  // Learning Resources
  if (method === 'GET' && path === '/resources') {
    requireUser(ctx);
    const rows = await listDocs<AnyRecord>('learning_resources', [], 200);
    return { matched: true, data: rows };
  }
  if (method === 'POST' && path === '/resources') {
    const user = requireUser(ctx);
    const created = await createDocWithId('learning_resources', {
      title: str(body['title'], 160),
      description: str(body['description'], 1500),
      resourceUrl: str(body['resourceUrl'], 500),
      classId: body['classId'] ? num(body['classId']) : null,
      subjectId: body['subjectId'] ? num(body['subjectId']) : null,
      createdByName: user.fullName,
    });
    return { matched: true, data: { id: created.id } };
  }
  const resDel = matchPattern('/resources/:id', path);
  if (resDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('learning_resources', resDel['id']);
    return { matched: true, data: { ok: true } };
  }

  // Exams, Schedules, Marks, Results
  if (method === 'GET' && path === '/exams') {
    requireUser(ctx);
    const [exams, schedules, classes, subjects, teachers] = await Promise.all([
      listDocs<AnyRecord>('examinations', [], 100),
      listDocs<AnyRecord>('examination_schedules', [], 300).catch(() => []),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('subjects', [], 200).catch(() => []),
      listDocs<AnyRecord>('teachers', [], 200).catch(() => []),
    ]);
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    const subMap = new Map(subjects.map((s) => [num(s['id']), String(s['name'])]));
    const tMap = new Map(teachers.map((t) => [num(t['id']), String(t['fullName'])]));
    return {
      matched: true,
      data: exams.map((e) => ({
        ...e,
        schedules: schedules
          .filter((sc) => num(sc['examId']) === num(e['id']))
          .map((sc) => ({
            ...sc,
            className: cMap.get(num(sc['classId'])) ?? '',
            subjectName: subMap.get(num(sc['subjectId'])) ?? '',
            invigilatorName: sc['invigilatorId'] ? tMap.get(num(sc['invigilatorId'])) ?? null : null,
          })),
      })),
    };
  }
  if (method === 'POST' && path === '/exams') {
    requireUser(ctx);
    const created = await createDocWithId('examinations', {
      title: str(body['title'], 160),
      term: str(body['term'], 60),
      academicYearId: body['academicYearId'] ? num(body['academicYearId']) : null,
      startDate: str(body['startDate'], 20),
      endDate: str(body['endDate'], 20),
      status: 'scheduled',
    });
    return { matched: true, data: { id: created.id } };
  }
  const exSched = matchPattern('/exams/:id/schedules', path);
  if (exSched && method === 'POST') {
    requireUser(ctx);
    const created = await createDocWithId('examination_schedules', {
      examId: num(exSched['id']),
      classId: num(body['classId']),
      subjectId: num(body['subjectId']),
      examDate: str(body['examDate'], 20),
      startTime: str(body['startTime'] || '09:00', 10),
      endTime: str(body['endTime'] || '12:00', 10),
      roomLabel: str(body['roomLabel'], 60),
      invigilatorId: body['invigilatorId'] ? num(body['invigilatorId']) : null,
      maxMarks: num(body['maxMarks'], 100),
      passMarks: num(body['passMarks'], 40),
    });
    return { matched: true, data: { id: created.id } };
  }
  const exVerify = matchPattern('/exams/:id/verify', path);
  if (exVerify && method === 'POST') {
    requireUser(ctx);
    await patchDoc('examinations', exVerify['id'], { status: 'verified' });
    const ms = await listDocs<AnyRecord>('marks', [where('examId', '==', num(exVerify['id']))], 500);
    await Promise.all(ms.map((m) => patchDoc('marks', num(m['id']), { status: 'verified' })));
    return { matched: true, data: { ok: true } };
  }
  const exPub = matchPattern('/exams/:id/publish', path);
  if (exPub && method === 'POST') {
    requireUser(ctx);
    const examId = num(exPub['id']);
    await patchDoc('examinations', examId, { status: 'published' });
    const [ms, settings] = await Promise.all([
      listDocs<AnyRecord>('marks', [where('examId', '==', examId)], 500),
      getDocData<AnyRecord>('public_config', 'school_settings'),
    ]);
    const scale = (Array.isArray(settings?.['gradingScale']) ? settings['gradingScale'] : DEFAULT_GRADING_SCALE) as GradeBand[];
    await Promise.all(ms.map((m) => patchDoc('marks', num(m['id']), { status: 'published' })));
    const byStudent = new Map<number, AnyRecord[]>();
    for (const m of ms) {
      const sid = num(m['studentId']);
      byStudent.set(sid, [...(byStudent.get(sid) ?? []), m]);
    }
    for (const [studentId, list] of byStudent.entries()) {
      const totalObtained = list.reduce((s, x) => s + num(x['marksObtained']), 0);
      const totalMax = list.reduce((s, x) => s + num(x['maxMarks'], 100), 0);
      const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
      await createDocWithId('results', {
        examId,
        studentId,
        totalObtained,
        totalMax,
        percentage,
        overallGrade: computeGrade(percentage, scale),
        passed: list.every((x) => num(x['marksObtained']) >= num(x['passMarks'], 40)),
        publishedAt: new Date().toISOString(),
      });
    }
    return { matched: true, data: { ok: true } };
  }
  const exDel = matchPattern('/exams/:id', path);
  if (exDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('examinations', exDel['id']);
    return { matched: true, data: { ok: true } };
  }
  if (method === 'GET' && path === '/marks') {
    requireUser(ctx);
    const examId = query.get('examId');
    const [marks, students, subjects, exams] = await Promise.all([
      examId
        ? listDocs<AnyRecord>('marks', [where('examId', '==', num(examId))], 500)
        : listDocs<AnyRecord>('marks', [], 500),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('subjects', [], 200).catch(() => []),
      listDocs<AnyRecord>('examinations', [], 100).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const subMap = new Map(subjects.map((s) => [num(s['id']), String(s['name'])]));
    const eMap = new Map(exams.map((e) => [num(e['id']), String(e['title'])]));
    return {
      matched: true,
      data: marks.map((m) => ({
        ...m,
        studentName: stMap.get(num(m['studentId']))?.['fullName'] ?? '',
        admissionNo: stMap.get(num(m['studentId']))?.['admissionNo'] ?? '',
        rollNo: stMap.get(num(m['studentId']))?.['rollNo'] ?? '',
        subjectName: subMap.get(num(m['subjectId'])) ?? '',
        examTitle: eMap.get(num(m['examId'])) ?? '',
      })),
    };
  }
  if (method === 'POST' && path === '/marks') {
    requireUser(ctx);
    const settings = await getDocData<AnyRecord>('public_config', 'school_settings');
    const scale = (Array.isArray(settings?.['gradingScale']) ? settings['gradingScale'] : DEFAULT_GRADING_SCALE) as GradeBand[];
    const maxMarks = num(body['maxMarks'], 100);
    const marksObtained = num(body['marksObtained'], 0);
    const grade = computeGrade(maxMarks > 0 ? (marksObtained / maxMarks) * 100 : 0, scale);
    const created = await createDocWithId('marks', {
      examId: num(body['examId']),
      studentId: num(body['studentId']),
      subjectId: num(body['subjectId']),
      marksObtained,
      maxMarks,
      passMarks: num(body['passMarks'], 40),
      grade,
      status: 'draft',
      remarks: str(body['remarks'], 200),
    });
    return { matched: true, data: { id: created.id, grade } };
  }
  if (method === 'GET' && path === '/results') {
    requireUser(ctx);
    const [results, students, exams] = await Promise.all([
      listDocs<AnyRecord>('results', [], 500),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('examinations', [], 100).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const eMap = new Map(exams.map((e) => [num(e['id']), String(e['title'])]));
    return {
      matched: true,
      data: results.map((r) => ({
        ...r,
        studentName: stMap.get(num(r['studentId']))?.['fullName'] ?? '',
        admissionNo: stMap.get(num(r['studentId']))?.['admissionNo'] ?? '',
        examTitle: eMap.get(num(r['examId'])) ?? '',
      })),
    };
  }

  return { matched: false };
}
