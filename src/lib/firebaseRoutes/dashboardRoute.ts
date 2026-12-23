import { where } from 'firebase/firestore';
import {
  buildAttendanceTrend,
  buildClassDistribution,
  buildFinancialSummary,
  buildRecentActivities,
  lastNDates,
  percentageOrNull,
} from '../../shared/dashboardMetrics.ts';
import { hasPermission, isAdminRoleKey } from '../../shared/rbac.ts';
import type { ModuleKey } from '../../shared/types.ts';
import { type AnyRecord, getDocData, listDocs } from '../firebaseDb.ts';
import { type RouteContext, num, requireUser } from './routerTypes.ts';

function safeList(allowed: boolean, col: string, maxItems: number): Promise<AnyRecord[]> {
  if (!allowed) return Promise.resolve([]);
  return listDocs<AnyRecord>(col, [], maxItems).catch(() => []);
}

export async function handleDashboardRoute(ctx: RouteContext): Promise<{ matched: true; data: unknown } | { matched: false }> {
  const { method, path } = ctx;
  if (method !== 'GET' || path !== '/dashboard') {
    return { matched: false };
  }

  const user = requireUser(ctx);
  const isAdmin = isAdminRoleKey(user.roleKey);
  const canRead = (mod: ModuleKey) => isAdmin || hasPermission(user.permissions, mod, 'read');
  const today = new Date().toISOString().slice(0, 10);
  const trendDates = lastNDates(7);

  // Common metadata (readable by all active members)
  const [settingsRaw, academicYears, announcementsRaw, eventsRaw, notificationsRaw] = await Promise.all([
    getDocData<AnyRecord>('public_config', 'school_settings').catch(() => null),
    listDocs<AnyRecord>('academic_years', [], 50).catch(() => []),
    listDocs<AnyRecord>('announcements', isAdmin ? [] : [where('audience', '==', 'all')], 40).catch(() => []),
    listDocs<AnyRecord>('school_events', isAdmin ? [] : [where('isPublic', '==', true)], 40).catch(() => []),
    listDocs<AnyRecord>('notifications', [where('userId', '==', user.id)], 60).catch(() => []),
  ]);

  const currentYear =
    academicYears.find((y) => Boolean(y['isCurrent'])) ??
    academicYears.sort((a, b) => String(b['startDate'] ?? '').localeCompare(String(a['startDate'] ?? '')))[0] ??
    null;

  const schoolName = String(settingsRaw?.['schoolName'] || 'SCHOOLDESK');
  const academicYearName = currentYear ? String(currentYear['name'] ?? '') : '';
  const currency = String(settingsRaw?.['currency'] || 'USD');
  const unreadNotifications = notificationsRaw.filter((n) => !n['isRead']).length;

  const mappedAnnouncements = [...announcementsRaw]
    .sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')))
    .slice(0, 6)
    .map((a) => ({
      id: num(a['id']),
      title: String(a['title'] ?? ''),
      priority: String(a['priority'] ?? 'normal'),
      audience: String(a['audience'] ?? 'all'),
      publishedByName: String(a['publishedByName'] ?? ''),
      createdAt: String(a['createdAt'] ?? new Date().toISOString()),
    }));

  const mappedEvents = eventsRaw
    .filter((e) => String(e['eventDate'] ?? '') >= today)
    .sort((a, b) => String(a['eventDate'] ?? '').localeCompare(String(b['eventDate'] ?? '')))
    .slice(0, 6)
    .map((e) => ({
      id: num(e['id']),
      title: String(e['title'] ?? ''),
      eventDate: String(e['eventDate'] ?? ''),
      startTime: String(e['startTime'] ?? ''),
      location: String(e['location'] ?? ''),
      category: String(e['category'] ?? 'Academic'),
    }));

  // STUDENT DASHBOARD
  if (user.portal === 'student') {
    const [students, classes, sections, attendance, homework, submissions, notebooks, exams, results] = await Promise.all([
      safeList(canRead('students') || canRead('attendance') || canRead('learning') || canRead('exams'), 'students', 300),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('sections', [], 300).catch(() => []),
      safeList(canRead('attendance'), 'attendance', 400),
      safeList(canRead('learning'), 'homework', 100),
      safeList(canRead('learning'), 'homework_submissions', 200),
      ctx.authUid
        ? listDocs<AnyRecord>('notebooks', [where('ownerAuthUid', '==', ctx.authUid)], 100).catch(() => [])
        : Promise.resolve([]),
      safeList(canRead('exams'), 'examinations', 100),
      safeList(canRead('exams'), 'results', 100),
    ]);

    const me =
      students.find((s) => num(s['id']) === num(user.linkedStudentId) || (user.email && String(s['email'] ?? '').toLowerCase() === user.email.toLowerCase())) ??
      null;
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'] ?? '')]));
    const sMap = new Map(sections.map((s) => [num(s['id']), String(s['name'] ?? '')]));
    const exMap = new Map(exams.map((e) => [num(e['id']), String(e['title'] ?? '')]));

    const myAtt = me ? attendance.filter((a) => String(a['subjectType']) === 'student' && num(a['subjectId']) === num(me['id'])) : [];
    const presentCount = myAtt.filter((a) => a['status'] === 'present' || a['status'] === 'late').length;
    const mySubmittedIds = new Set(
      me ? submissions.filter((s) => num(s['studentId']) === num(me['id'])).map((s) => num(s['homeworkId'])) : [],
    );
    const pendingHomework = me
      ? homework.filter((h) => num(h['classId']) === num(me['classId']) && !mySubmittedIds.has(num(h['id']))).length
      : homework.length;
    const upcomingExams = exams.filter((e) => String(e['startDate'] ?? '') >= today || e['status'] === 'scheduled');
    const myResults = (me ? results.filter((r) => num(r['studentId']) === num(me['id'])) : [])
      .slice(0, 6)
      .map((r) => ({
        examTitle: exMap.get(num(r['examId'])) || String(r['examTitle'] ?? 'Examination'),
        percentage: num(r['percentage']),
        overallGrade: String(r['overallGrade'] ?? ''),
      }));

    return {
      matched: true,
      data: {
        portal: 'student',
        schoolName,
        academicYearName,
        currency,
        canViewFinance: false,
        student: me
          ? {
              fullName: String(me['fullName'] ?? user.fullName),
              admissionNo: String(me['admissionNo'] ?? ''),
              rollNo: String(me['rollNo'] ?? ''),
              className: me['classId'] ? cMap.get(num(me['classId'])) ?? null : null,
              sectionName: me['sectionId'] ? sMap.get(num(me['sectionId'])) ?? null : null,
            }
          : null,
        stats: {
          attendanceRate: percentageOrNull(presentCount, myAtt.length),
          pendingHomework,
          notebookCount: notebooks.length,
          upcomingExams: upcomingExams.length,
        },
        recentResults: myResults,
        announcements: mappedAnnouncements,
        upcomingEvents: mappedEvents,
        sidebarBadges: {
          notifications: unreadNotifications,
        },
      },
    };
  }

  // TEACHER DASHBOARD
  if (user.portal === 'teacher') {
    const [assignments, students, classes, subjects, submissions, attendance] = await Promise.all([
      listDocs<AnyRecord>('teacher_assignments', [], 300).catch(() => []),
      safeList(canRead('students'), 'students', 400),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('subjects', [], 200).catch(() => []),
      safeList(canRead('learning'), 'homework_submissions', 200),
      safeList(canRead('attendance'), 'attendance', 400),
    ]);

    const myAssignments = user.linkedTeacherId
      ? assignments.filter((a) => num(a['teacherId']) === num(user.linkedTeacherId))
      : assignments;
    const assignedClassIds = new Set(myAssignments.map((a) => num(a['classId'])));
    const assignedSubjectIds = new Set(myAssignments.map((a) => num(a['subjectId'])));
    const activeStudents = students.filter((s) => !s['deletedAt']);
    const assignedStudents = assignedClassIds.size > 0
      ? activeStudents.filter((s) => assignedClassIds.has(num(s['classId']))).length
      : activeStudents.length;

    return {
      matched: true,
      data: {
        portal: 'teacher',
        schoolName,
        academicYearName,
        currency,
        canViewFinance: false,
        stats: {
          assignedClasses: assignedClassIds.size || classes.filter((c) => !c['isArchived']).length,
          assignedSubjects: assignedSubjectIds.size || subjects.filter((s) => !s['isArchived']).length,
          assignedStudents,
          pendingReviews: submissions.filter((s) => s['status'] === 'submitted').length,
        },
        attendanceTrend: buildAttendanceTrend(attendance, trendDates, 'classroom'),
        classDistribution: buildClassDistribution(classes, activeStudents),
        announcements: mappedAnnouncements,
        upcomingEvents: mappedEvents,
        sidebarBadges: {
          notifications: unreadNotifications,
          learning: submissions.filter((s) => s['status'] === 'submitted').length,
        },
      },
    };
  }

  // SCHOOL OFFICE & STAFF CONTROL CENTRE (Permission-gated, 100% Firestore-backed)
  const canFinance = canRead('fees');
  const [
    studentsRaw,
    teachersRaw,
    staffRaw,
    classesRaw,
    sectionsRaw,
    attendanceRaw,
    hostelsRaw,
    roomsRaw,
    allocsRaw,
    hostelAttRaw,
    leavesRaw,
    complaintsRaw,
    maintenanceRaw,
    wardenReportsRaw,
    enquiriesRaw,
    tasksRaw,
    itTicketsRaw,
    examsRaw,
    resultsRaw,
    feesRaw,
    paymentsRaw,
    auditLogsRaw,
  ] = await Promise.all([
    safeList(canRead('students') || canRead('fees') || canRead('hostel') || canRead('attendance') || canRead('frontdesk'), 'students', 500),
    safeList(canRead('teachers') || canRead('academics') || canRead('timetable') || canRead('attendance'), 'teachers', 300),
    safeList(canRead('staff') || canRead('attendance'), 'staff', 300),
    listDocs<AnyRecord>('classes', [], 200).catch(() => []),
    listDocs<AnyRecord>('sections', [], 300).catch(() => []),
    safeList(canRead('attendance'), 'attendance', 600),
    safeList(canRead('hostel') || canRead('hostel_attendance') || canRead('hostel_leave') || canRead('hostel_complaints') || canRead('hostel_maintenance') || canRead('hostel_reports'), 'hostels', 100),
    safeList(canRead('hostel') || canRead('hostel_attendance') || canRead('hostel_maintenance'), 'hostel_rooms', 300),
    safeList(canRead('hostel') || canRead('hostel_attendance') || canRead('hostel_leave'), 'hostel_allocations', 500),
    safeList(canRead('hostel_attendance'), 'hostel_attendance', 500),
    safeList(canRead('hostel_leave'), 'hostel_leave_requests', 250),
    safeList(canRead('hostel_complaints'), 'hostel_complaints', 250),
    safeList(canRead('hostel_maintenance'), 'hostel_maintenance', 250),
    safeList(canRead('hostel_reports'), 'warden_daily_reports', 150),
    safeList(canRead('frontdesk'), 'enquiries', 250),
    safeList(canRead('tasks'), 'administrative_tasks', 250),
    safeList(canRead('it_support'), 'it_tickets', 200),
    safeList(canRead('exams'), 'examinations', 100),
    safeList(canRead('exams'), 'results', 300),
    safeList(canFinance, 'fees', 500),
    safeList(canFinance, 'payments', 500),
    safeList(isAdmin || canRead('settings'), 'audit_logs', 80),
  ]);

  const activeStudents = studentsRaw.filter((s) => !s['deletedAt'] && String(s['status'] || 'active') !== 'archived');
  const activeTeachers = teachersRaw.filter((t) => !t['deletedAt'] && String(t['status'] || 'active') !== 'archived');
  const activeStaff = staffRaw.filter((s) => !s['deletedAt'] && String(s['status'] || 'active') !== 'archived');
  const activeClasses = classesRaw.filter((c) => !c['isArchived']);
  const activeSections = sectionsRaw.filter((s) => !s['isArchived']);

  // Today's student attendance
  const todayStudentAtt = attendanceRaw.filter(
    (a) => String(a['subjectType']) === 'student' && String(a['attDate']).slice(0, 10) === today,
  );
  const todayTeacherPresent = attendanceRaw.filter(
    (a) => String(a['subjectType']) === 'teacher' && String(a['attDate']).slice(0, 10) === today && (a['status'] === 'present' || a['status'] === 'late'),
  ).length;
  const presentToday = todayStudentAtt.filter((a) => a['status'] === 'present').length;
  const lateToday = todayStudentAtt.filter((a) => a['status'] === 'late').length;
  const absentToday = todayStudentAtt.filter((a) => a['status'] === 'absent').length;
  const onLeaveToday = todayStudentAtt.filter((a) => a['status'] === 'excused' || a['status'] === 'on_leave').length;
  const todayAttendanceRate = percentageOrNull(presentToday + lateToday, todayStudentAtt.length);

  // Hostel & operations
  const activeAllocs = allocsRaw.filter((a) => a['status'] !== 'released');
  const hostelTotalBeds = roomsRaw.reduce((sum, r) => sum + num(r['capacity']), 0);
  const hostelOccupiedBeds = activeAllocs.length;
  const hostelAbsentToday = hostelAttRaw.filter((a) => String(a['attDate']).slice(0, 10) === today && a['status'] === 'absent').length;
  const hostelPendingLeaves = leavesRaw.filter((l) => l['status'] === 'pending').length;
  const hostelPendingReports = wardenReportsRaw.filter((r) => r['status'] === 'submitted').length;
  const hostelOpenMaintenance = maintenanceRaw.filter((m) => m['status'] !== 'completed').length;
  const hostelOpenComplaints = complaintsRaw.filter((c) => c['status'] !== 'resolved').length;
  const hostelEscalatedItems = complaintsRaw.filter((c) => Boolean(c['escalatedToAdmin']) && c['status'] !== 'resolved').length;

  // Front desk, tasks & IT
  const pendingAdmissions = enquiriesRaw.filter((e) => e['status'] !== 'resolved').length;
  const pendingTasks = tasksRaw.filter((t) => t['status'] !== 'completed');
  const openTickets = itTicketsRaw.filter((t) => t['status'] !== 'resolved').length;

  // Academics / exams
  const upcomingExams = examsRaw
    .filter((e) => String(e['startDate'] ?? '') >= today || e['status'] === 'scheduled' || e['status'] === 'in_progress')
    .sort((a, b) => String(a['startDate'] ?? '').localeCompare(String(b['startDate'] ?? '')))
    .slice(0, 5)
    .map((e) => ({
      id: num(e['id']),
      title: String(e['title'] ?? ''),
      term: String(e['term'] ?? ''),
      startDate: String(e['startDate'] ?? ''),
      endDate: String(e['endDate'] ?? ''),
      status: String(e['status'] ?? 'scheduled'),
    }));

  const examAvgPct =
    resultsRaw.length > 0
      ? Math.round(resultsRaw.reduce((sum, r) => sum + num(r['percentage']), 0) / resultsRaw.length)
      : null;

  // Financials (only when permitted)
  const financial = canFinance
    ? buildFinancialSummary(feesRaw, paymentsRaw, activeStudents, today)
    : null;

  // Recent activities
  const sortedAudit = [...auditLogsRaw].sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')));
  const recentActivities = buildRecentActivities({
    auditLogs: sortedAudit,
    students: activeStudents,
    payments: canFinance ? paymentsRaw : [],
    announcements: announcementsRaw,
    attendanceCountToday: todayStudentAtt.length,
    today,
  });

  const sortedTasks = [...pendingTasks]
    .sort((a, b) => String(a['dueDate'] || '9999').localeCompare(String(b['dueDate'] || '9999')))
    .slice(0, 6)
    .map((t) => ({
      id: num(t['id']),
      title: String(t['title'] ?? ''),
      priority: String(t['priority'] ?? 'medium'),
      dueDate: String(t['dueDate'] ?? ''),
      status: String(t['status'] ?? 'todo'),
    }));

  return {
    matched: true,
    data: {
      portal: user.portal === 'staff' ? 'staff' : 'office',
      schoolName,
      academicYearName,
      currency,
      canViewFinance: canFinance,
      stats: {
        totalStudents: activeStudents.length,
        totalTeachers: activeTeachers.length,
        totalStaff: activeStaff.length,
        totalClasses: activeClasses.length,
        totalSections: activeSections.length,
        todayAttendanceRate,
        studentsPresentToday: presentToday,
        studentsLateToday: lateToday,
        studentsAbsentToday: absentToday,
        studentsOnLeaveToday: onLeaveToday,
        teacherPresentToday: todayTeacherPresent,
        hostelCount: hostelsRaw.length,
        hostelTotalBeds,
        hostelOccupiedBeds,
        hostelAbsentToday,
        hostelPendingLeaves,
        hostelPendingReports,
        hostelOpenMaintenance,
        hostelOpenComplaints,
        hostelEscalatedItems,
        feeCollected: financial ? financial.totalCollected : null,
        feeOutstanding: financial ? financial.totalPending : null,
        pendingInvoices: financial ? financial.pendingInvoiceCount : null,
        pendingAdmissions,
        pendingTasksCount: pendingTasks.length,
        openTickets,
      },
      attendanceTrend: buildAttendanceTrend(attendanceRaw, trendDates, 'classroom'),
      hostelAttendanceTrend: buildAttendanceTrend(hostelAttRaw, trendDates, 'hostel'),
      classDistribution: buildClassDistribution(classesRaw, activeStudents),
      upcomingExams,
      examSummary: {
        publishedCount: resultsRaw.length,
        averagePercentage: examAvgPct,
        totalExams: examsRaw.length,
      },
      financial,
      recentActivities,
      pendingTasks: sortedTasks,
      upcomingEvents: mappedEvents,
      announcements: mappedAnnouncements,
      sidebarBadges: {
        notifications: unreadNotifications,
        hostel_leave: hostelPendingLeaves,
        hostel_complaints: hostelOpenComplaints,
        hostel_maintenance: hostelOpenMaintenance,
        hostel_reports: hostelPendingReports,
        tasks: pendingTasks.length,
        frontdesk: pendingAdmissions,
        it_support: openTickets,
      },
    },
  };
}
