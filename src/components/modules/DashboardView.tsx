import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  CreditCard,
  Globe,
  GraduationCap,
  Inbox,
  Library,
  Megaphone,
  NotebookPen,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import type { AttendanceTrendPoint } from '../../shared/siteContent.ts';
import type { ModuleKey, UserSession } from '../../shared/types.ts';
import { AnimatedCounter } from '../ui/CinematicMotion.tsx';
import { WardenDashboardView } from './warden/WardenDashboardView.tsx';

interface DashboardViewProps {
  user: UserSession;
  onNavigateModule: (mod: ModuleKey) => void;
}

interface DashboardPayload {
  portal: string;
  student?: {
    full_name: string;
    admission_no: string;
    roll_no: string;
    class_name: string | null;
    section_name: string | null;
  } | null;
  stats: Record<string, number | null>;
  recentActivity?: Array<{ id: number; user_name: string; action: string; details: string; created_at: string }>;
  upcomingEvents?: Array<{ id: number; title: string; event_date: string; start_time: string; location: string }>;
  events?: Array<{ id: number; title: string; event_date: string; start_time: string; location: string }>;
  pendingTasks?: Array<{ id: number; title: string; priority: string; due_date: string; status: string }>;
  announcements?: Array<{ id: number; title: string; priority: string; created_at: string }>;
  recentResults?: Array<{ overall_grade: string; percentage: number; exam_title: string }>;
  attendanceTrend?: AttendanceTrendPoint[];
  hostelAttendanceTrend?: AttendanceTrendPoint[];
  classDistribution?: Array<{ id: number; name: string; student_count: number }>;
}

export function DashboardView({ user, onNavigateModule }: DashboardViewProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [trendMode, setTrendMode] = useState<'classroom' | 'hostel'>('classroom');
  const [activityFilter, setActivityFilter] = useState('');

  useEffect(() => {
    if (user.portal === 'warden' || user.roleKey === 'hostel_warden') return;
    apiRequest<DashboardPayload>('/api/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load dashboard.'));
  }, [user.portal, user.roleKey]);

  if (user.portal === 'warden' || user.roleKey === 'hostel_warden') {
    return <WardenDashboardView user={user} onNavigateModule={onNavigateModule} />;
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800" />
        ))}
      </div>
    );
  }

  const s = data.stats;

  // STUDENT DASHBOARD
  if (data.portal === 'student') {
    return (
      <div className="space-y-6">
        <div className="p-6 rounded-2xl bg-gradient-to-br from-[#060f20] via-[#0b1933] to-[#132c59] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/10">
          <div>
            <p className="text-xs font-semibold text-[#e0c37a]">Student Space</p>
            <h2 className="mt-1 font-display text-2xl font-bold">Welcome, {user.fullName}</h2>
            <p className="mt-1 text-sm text-slate-300">
              {data.student?.class_name
                ? `${data.student.class_name}${data.student.section_name ? ` · Section ${data.student.section_name}` : ''} · ${data.student.admission_no}`
                : 'Your class assignment will appear here once configured by the school.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('notebooks')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#071226] bg-[#e0c37a] hover:bg-[#edd79b] rounded-lg transition-colors whitespace-nowrap"
          >
            <NotebookPen className="h-4 w-4" />
            Open My Notebooks
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Attendance Rate', value: s['attendanceRate'] !== null ? `${s['attendanceRate']}%` : 'No records', icon: CheckSquare, mod: 'attendance' as ModuleKey },
            { label: 'Pending Homework', value: String(s['pendingHomework'] ?? 0), icon: BookOpen, mod: 'learning' as ModuleKey },
            { label: 'My Notebooks', value: String(s['notebookCount'] ?? 0), icon: NotebookPen, mod: 'notebooks' as ModuleKey },
            { label: 'Upcoming Exams', value: String(s['upcomingExams'] ?? 0), icon: ClipboardCheck, mod: 'exams' as ModuleKey },
          ].map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateModule(card.mod)}
              className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#c9a24b]/60 transition-colors"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{card.label}</span>
                <card.icon className="h-4 w-4 text-[#1d4ed8] dark:text-[#e0c37a]" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{card.value}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Recent Results</h3>
            {!data.recentResults || data.recentResults.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">No published examination results yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentResults.map((r, i) => (
                  <div key={i} className="py-3 flex items-center justify-between text-sm">
                    <span className="text-slate-800 dark:text-slate-200 font-medium">{r.exam_title}</span>
                    <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {r.percentage}% · {r.overall_grade}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Announcements</h3>
            {!data.announcements || data.announcements.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">No announcements have been published yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.announcements.map((a) => (
                  <div key={a.id} className="py-3">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{a.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{a.priority} · {new Date(a.created_at).toLocaleDateString()}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // TEACHER DASHBOARD
  if (data.portal === 'teacher') {
    return (
      <div className="space-y-6">
        <div className="p-6 rounded-2xl bg-gradient-to-br from-[#060f20] via-[#0b1933] to-[#0f355c] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/10">
          <div>
            <p className="text-xs font-semibold text-[#e0c37a]">Teacher Workspace</p>
            <h2 className="mt-1 font-display text-2xl font-bold">Welcome, {user.fullName}</h2>
            <p className="mt-1 text-sm text-slate-300">Manage your assigned classes, attendance, classwork, homework, and marks.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('attendance')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#071226] bg-[#e0c37a] hover:bg-[#edd79b] rounded-lg transition-colors whitespace-nowrap"
          >
            Mark Attendance
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Assigned Classes', value: s['assignedClasses'] ?? 0, mod: 'academics' as ModuleKey },
            { label: 'Assigned Subjects', value: s['assignedSubjects'] ?? 0, mod: 'academics' as ModuleKey },
            { label: 'Assigned Students', value: s['assignedStudents'] ?? 0, mod: 'students' as ModuleKey },
            { label: 'Pending Reviews', value: s['pendingReviews'] ?? 0, mod: 'learning' as ModuleKey },
          ].map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateModule(card.mod)}
              className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#c9a24b]/60 transition-colors"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                <AnimatedCounter value={Number(card.value)} />
              </p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Announcements</h3>
            {!data.announcements || data.announcements.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">No announcements yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.announcements.map((a) => (
                  <div key={a.id} className="py-3">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{a.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{a.priority} · {new Date(a.created_at).toLocaleDateString()}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Upcoming Events</h3>
            {!data.events || data.events.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">No upcoming school events scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.events.map((ev) => (
                  <div key={ev.id} className="py-3 flex justify-between gap-2 text-sm">
                    <span className="font-medium text-slate-900 dark:text-white">{ev.title}</span>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{ev.event_date}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // SCHOOL OFFICE & STAFF HUB CONTROL CENTRE (100% Real DB Metrics & Interactive Charts)
  const isEmptySchool =
    (s['totalStudents'] ?? 0) === 0 &&
    (s['totalTeachers'] ?? 0) === 0 &&
    (s['totalClasses'] ?? 0) === 0;

  const hostelTotalBeds = Number(s['hostelTotalBeds'] ?? 0);
  const hostelOccupiedBeds = Number(s['hostelOccupiedBeds'] ?? 0);
  const hostelOccPct = hostelTotalBeds > 0 ? Math.round((hostelOccupiedBeds / hostelTotalBeds) * 100) : 0;

  const trendSeries = (trendMode === 'classroom' ? data.attendanceTrend : data.hostelAttendanceTrend) ?? [];
  const hasTrendData = trendSeries.some((p) => p.total > 0);
  const maxTrend = Math.max(1, ...trendSeries.map((p) => p.total));

  const classDist = data.classDistribution ?? [];
  const maxClassCount = Math.max(1, ...classDist.map((c) => c.student_count));

  const filteredActivity = (data.recentActivity ?? []).filter((log) => {
    if (!activityFilter.trim()) return true;
    const q = activityFilter.toLowerCase();
    return (
      log.details?.toLowerCase().includes(q) ||
      log.user_name?.toLowerCase().includes(q) ||
      log.action?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Control Centre Header + Quick Actions */}
      <div className="rounded-2xl bg-gradient-to-br from-[#060f20] via-[#0b1933] to-[#132c59] text-white p-6 border border-white/10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#e0c37a]">School Office Control Centre</p>
            <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold">
              {isEmptySchool ? 'Welcome to Your Clean SCHOOLDESK Workspace' : `Welcome back, ${user.fullName}`}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {isEmptySchool
                ? 'Your database has zero preloaded sample records. Add your first class, teacher, or student to bring live analytics online.'
                : 'Live academic, financial, hostel, and admissions metrics fetched directly from your school database.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {[
              { label: 'Enroll Student', icon: UserPlus, mod: 'students' as ModuleKey },
              { label: 'Attendance', icon: CheckSquare, mod: 'attendance' as ModuleKey },
              { label: 'Hostel Roll Call', icon: Building2, mod: 'hostel_attendance' as ModuleKey },
              { label: 'Notice', icon: Megaphone, mod: 'announcements' as ModuleKey },
              { label: 'Website CMS', icon: Globe, mod: 'settings' as ModuleKey },
            ].map((qa) => (
              <button
                key={qa.label}
                type="button"
                onClick={() => onNavigateModule(qa.mod)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors whitespace-nowrap"
              >
                <qa.icon className="h-3.5 w-3.5 text-[#e0c37a]" />
                {qa.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 8 Requested Clickable Animated KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Students', num: Number(s['totalStudents'] ?? 0), sub: 'Active enrolled students', icon: GraduationCap, mod: 'students' as ModuleKey },
          { label: 'Teachers', num: Number(s['totalTeachers'] ?? 0), sub: 'Active faculty accounts', icon: BookOpen, mod: 'teachers' as ModuleKey },
          { label: 'Staff', num: Number(s['totalStaff'] ?? 0), sub: 'Administrative & support staff', icon: Users, mod: 'staff' as ModuleKey },
          { label: 'Classes', num: Number(s['totalClasses'] ?? 0), sub: `${s['totalSections'] ?? 0} active sections`, icon: Library, mod: 'academics' as ModuleKey },
          {
            label: 'Hostel Occupancy',
            display: hostelTotalBeds > 0 ? `${hostelOccPct}%` : '0%',
            sub: `${hostelOccupiedBeds} / ${hostelTotalBeds} beds across ${s['hostelCount'] ?? 0} hostels`,
            icon: Building2,
            mod: 'hostel' as ModuleKey,
          },
          {
            label: 'Daily Attendance',
            display: s['todayAttendanceRate'] !== null ? `${s['todayAttendanceRate']}%` : 'No records',
            sub: `${s['studentsAbsentToday'] ?? 0} absent · ${s['teacherPresentToday'] ?? 0} teachers present`,
            icon: CheckSquare,
            mod: 'attendance' as ModuleKey,
          },
          {
            label: 'Pending Fees',
            num: Number(s['feeOutstanding'] ?? 0),
            sub: `${Number(s['feeCollected'] ?? 0).toLocaleString()} collected`,
            icon: CreditCard,
            mod: 'fees' as ModuleKey,
          },
          {
            label: 'Active Applications',
            num: Number(s['pendingAdmissions'] ?? 0),
            sub: `${s['pendingTasksCount'] ?? 0} pending tasks · ${s['openTickets'] ?? 0} IT tickets`,
            icon: Inbox,
            mod: 'frontdesk' as ModuleKey,
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigateModule(kpi.mod)}
            className="group text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#c9a24b]/70 hover:shadow-md transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</span>
              <kpi.icon className="h-4 w-4 text-[#1d4ed8] dark:text-[#e0c37a] group-hover:scale-110 transition-transform" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-[#0b1933] dark:text-white tabular-nums">
              {'display' in kpi && kpi.display !== undefined ? kpi.display : <AnimatedCounter value={kpi.num ?? 0} />}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">{kpi.sub}</p>
          </button>
        ))}
      </div>

      {/* Interactive Analytics Charts Row (100% Real DB Data) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 7-Day Attendance Trend Chart */}
        <section className="lg:col-span-7 p-5 sm:p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#1d4ed8] dark:text-[#e0c37a]" />
                7-Day Attendance Overview
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Present vs absent counts from database records</p>
            </div>
            <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setTrendMode('classroom')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  trendMode === 'classroom'
                    ? 'bg-[#0b1933] text-white dark:bg-[#e0c37a] dark:text-[#071226]'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Classroom
              </button>
              <button
                type="button"
                onClick={() => setTrendMode('hostel')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  trendMode === 'hostel'
                    ? 'bg-[#0b1933] text-white dark:bg-[#e0c37a] dark:text-[#071226]'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Hostel
              </button>
            </div>
          </div>

          {!hasTrendData ? (
            <div className="h-48 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No attendance marked in the last 7 days</p>
              <button
                type="button"
                onClick={() => onNavigateModule(trendMode === 'classroom' ? 'attendance' : 'hostel_attendance')}
                className="mt-2.5 text-xs font-semibold text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
              >
                Mark {trendMode === 'classroom' ? 'Daily' : 'Hostel'} Attendance
              </button>
            </div>
          ) : (
            <div className="h-48 flex items-end justify-between gap-2 sm:gap-4 px-2 pt-4">
              {trendSeries.map((pt) => {
                const presentH = Math.round((pt.present / maxTrend) * 100);
                const absentH = Math.round((pt.absent / maxTrend) * 100);
                return (
                  <div key={pt.date} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                    <div className="w-full max-w-[44px] flex-1 flex items-end justify-center gap-1" title={`${pt.date}: ${pt.present} present, ${pt.absent} absent`}>
                      <div
                        className="w-1/2 rounded-t-md bg-[#1d4ed8] dark:bg-blue-500 transition-all duration-500"
                        style={{ height: `${Math.max(pt.present > 0 ? 6 : 0, presentH)}%` }}
                      />
                      <div
                        className="w-1/2 rounded-t-md bg-[#c9a24b] transition-all duration-500"
                        style={{ height: `${Math.max(pt.absent > 0 ? 6 : 0, absentH)}%` }}
                      />
                    </div>
                    <div className="text-center">
                      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">{pt.label}</p>
                      <p className="font-mono text-[10px] text-slate-400">{pt.rate !== null ? `${pt.rate}%` : '—'}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-4 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1d4ed8] dark:bg-blue-500" /> Present / Late
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#c9a24b]" /> Absent
            </span>
          </div>
        </section>

        {/* Class Enrolment Distribution */}
        <section className="lg:col-span-5 p-5 sm:p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Students by Class</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Live enrolment breakdown</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateModule('academics')}
              className="text-xs font-medium text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
            >
              Manage
            </button>
          </div>

          {classDist.length === 0 ? (
            <div className="h-48 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No classes created yet</p>
              <button
                type="button"
                onClick={() => onNavigateModule('academics')}
                className="mt-2.5 text-xs font-semibold text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
              >
                Create First Class
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {classDist.map((cls) => {
                const pct = Math.round((cls.student_count / maxClassCount) * 100);
                return (
                  <div key={cls.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{cls.name}</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">{cls.student_count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#0b1933] to-[#1d4ed8] dark:from-[#1d4ed8] dark:to-[#c9a24b] transition-all duration-500"
                        style={{ width: `${cls.student_count > 0 ? Math.max(4, pct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Hostel & Warden Oversight */}
      <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#0f766e] dark:text-teal-400" />
            Hostel &amp; Warden Oversight
          </h3>
          <button
            type="button"
            onClick={() => onNavigateModule('hostel')}
            className="text-xs font-medium text-[#0f766e] dark:text-teal-400 hover:underline"
          >
            Open Hostel Management
          </button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {[
            { label: 'Hostels', val: String(s['hostelCount'] ?? 0), mod: 'hostel' as ModuleKey },
            { label: 'Occupied Beds', val: `${hostelOccupiedBeds} / ${hostelTotalBeds}`, mod: 'hostel' as ModuleKey },
            { label: 'Absent Today', val: String(s['hostelAbsentToday'] ?? 0), mod: 'hostel_attendance' as ModuleKey },
            { label: 'Pending Leaves', val: String(s['hostelPendingLeaves'] ?? 0), mod: 'hostel_leave' as ModuleKey },
            { label: 'Escalations / Reports', val: `${s['hostelEscalatedItems'] ?? 0} / ${s['hostelPendingReports'] ?? 0}`, mod: 'hostel_reports' as ModuleKey },
          ].map((h) => (
            <button
              key={h.label}
              type="button"
              onClick={() => onNavigateModule(h.mod)}
              className="text-left p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 hover:border-[#0f766e] transition-colors"
            >
              <span className="text-slate-500 dark:text-slate-400">{h.label}</span>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">{h.val}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Activity (with live search filter), Tasks, and Events */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent System Activity</h3>
            <div className="flex items-center gap-3">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="search"
                  value={activityFilter}
                  onChange={(e) => setActivityFilter(e.target.value)}
                  placeholder="Filter logs..."
                  className="w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-2.5 py-1 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => onNavigateModule('settings')}
                className="text-xs font-medium text-[#1d4ed8] dark:text-[#e0c37a] hover:underline whitespace-nowrap"
              >
                Audit Logs
              </button>
            </div>
          </div>
          {filteredActivity.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              {activityFilter ? 'No matching activity records.' : 'No activity logged yet.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredActivity.map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="text-slate-900 dark:text-white font-medium truncate">
                      {log.details || log.action}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {log.user_name} · {log.action}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-400 shrink-0">
                    {new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-6">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Pending Tasks</h3>
              <button
                type="button"
                onClick={() => onNavigateModule('tasks')}
                className="text-xs font-medium text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
              >
                Open Board
              </button>
            </div>
            {!data.pendingTasks || data.pendingTasks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">No pending administrative tasks.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.pendingTasks.map((t) => (
                  <div key={t.id} className="py-2.5 flex justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{t.title}</span>
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">{t.due_date || t.priority}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-[#c9a24b]" />
                Upcoming Events
              </h3>
              <button
                type="button"
                onClick={() => onNavigateModule('announcements')}
                className="text-xs font-medium text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
              >
                Manage
              </button>
            </div>
            {!data.upcomingEvents || data.upcomingEvents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">No upcoming school events scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.upcomingEvents.map((ev) => (
                  <div key={ev.id} className="py-2.5 flex justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{ev.title}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">{ev.event_date}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
