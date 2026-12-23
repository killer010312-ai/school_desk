import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  CreditCard,
  DoorOpen,
  FileText,
  FileWarning,
  GraduationCap,
  Inbox,
  Layers,
  Megaphone,
  NotebookPen,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import {
  type ActivityFeedItem,
  type AttendanceTrendDay,
  type ClassDistItem,
  type FinancialSummary,
  formatDashboardDate,
  getGreeting,
} from '../../shared/dashboardMetrics.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { ModuleKey, UserSession } from '../../shared/types.ts';
import type { SidebarBadges } from '../AppShell.tsx';
import { AnimatedCounter } from '../ui/CinematicMotion.tsx';
import { WardenDashboardView } from './warden/WardenDashboardView.tsx';

interface DashboardViewProps {
  user: UserSession;
  onNavigateModule: (mod: ModuleKey) => void;
  onBadgesUpdated?: (badges: SidebarBadges) => void;
}

interface DashboardPayload {
  portal: 'office' | 'staff' | 'teacher' | 'student';
  schoolName?: string;
  academicYearName?: string;
  currency?: string;
  canViewFinance?: boolean;
  student?: {
    fullName: string;
    admissionNo: string;
    rollNo: string;
    className: string | null;
    sectionName: string | null;
  } | null;
  stats: Record<string, number | null>;
  attendanceTrend?: AttendanceTrendDay[];
  hostelAttendanceTrend?: AttendanceTrendDay[];
  classDistribution?: ClassDistItem[];
  upcomingExams?: Array<{ id: number; title: string; term: string; startDate: string; endDate: string; status: string }>;
  examSummary?: { publishedCount: number; averagePercentage: number | null; totalExams: number };
  financial?: FinancialSummary | null;
  recentActivities?: ActivityFeedItem[];
  recentResults?: Array<{ examTitle: string; percentage: number; overallGrade: string }>;
  pendingTasks?: Array<{ id: number; title: string; priority: string; dueDate: string; status: string }>;
  upcomingEvents?: Array<{ id: number; title: string; eventDate: string; startTime: string; location: string; category: string }>;
  announcements?: Array<{ id: number; title: string; priority: string; audience: string; publishedByName: string; createdAt: string }>;
  sidebarBadges?: SidebarBadges;
}

function formatMoney(value: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString()}`;
  }
}

export function DashboardView({ user, onNavigateModule, onBadgesUpdated }: DashboardViewProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trendMode, setTrendMode] = useState<'classroom' | 'hostel'>('classroom');
  const [activityFilter, setActivityFilter] = useState('');

  const loadDashboard = useCallback(async () => {
    if (user.portal === 'warden' || user.roleKey === 'hostel_warden') return;
    setLoading(true);
    setError(null);
    try {
      const payload = await apiRequest<DashboardPayload>('/api/dashboard');
      setData(payload);
      if (payload.sidebarBadges && onBadgesUpdated) {
        onBadgesUpdated(payload.sidebarBadges);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [user.portal, user.roleKey, onBadgesUpdated]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (user.portal === 'warden' || user.roleKey === 'hostel_warden') {
    return <WardenDashboardView user={user} onNavigateModule={onNavigateModule} />;
  }

  if (error) {
    return (
      <div className="p-6 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-red-800 dark:text-red-200">Unable to load dashboard</p>
            <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse" aria-label="Loading dashboard">
        <div className="h-28 rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-72 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="lg:col-span-5 h-72 rounded-xl bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const s = data.stats;
  const currency = data.currency || 'USD';
  const greeting = getGreeting();
  const formattedDate = formatDashboardDate();

  // STUDENT DASHBOARD
  if (data.portal === 'student') {
    return (
      <div className="space-y-6">
        <section className="p-6 rounded-2xl bg-gradient-to-br from-[#060f20] via-[#0b1933] to-[#132c59] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/10">
          <div>
            <p className="text-xs text-[#e0c37a] font-medium">
              {formattedDate}
              {data.academicYearName ? ` · ${data.academicYearName}` : ''}
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold">{greeting}, {user.fullName}</h2>
            <p className="mt-1 text-sm text-slate-300">
              {data.student?.className
                ? `${data.student.className}${data.student.sectionName ? ` · Section ${data.student.sectionName}` : ''} · ${data.student.admissionNo}`
                : 'Your class assignment will appear here once configured by the school office.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('notebooks')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#071226] bg-[#e0c37a] hover:bg-[#edd79b] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <NotebookPen className="h-4 w-4" />
            Open My Notebooks
          </button>
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Attendance Rate', value: s['attendanceRate'] !== null ? `${s['attendanceRate']}%` : 'No records', icon: CheckSquare, mod: 'attendance' as ModuleKey },
            { label: 'Pending Homework', value: String(s['pendingHomework'] ?? 0), icon: BookOpen, mod: 'learning' as ModuleKey },
            { label: 'My Notebooks', value: String(s['notebookCount'] ?? 0), icon: NotebookPen, mod: 'notebooks' as ModuleKey },
            { label: 'Upcoming Exams', value: String(s['upcomingExams'] ?? 0), icon: ClipboardCheck, mod: 'exams' as ModuleKey },
          ].map((card, idx) => (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateModule(card.mod)}
              style={{ animationDelay: `${idx * 40}ms` }}
              className="animate-card-rise text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#c9a24b]/60 hover:shadow-sm transition-all"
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
          <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Recent Results</h3>
            {!data.recentResults || data.recentResults.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">No published examination results yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentResults.map((r, i) => (
                  <div key={i} className="py-3 flex items-center justify-between text-sm">
                    <span className="text-slate-800 dark:text-slate-200 font-medium">{r.examTitle}</span>
                    <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {r.percentage}% · {r.overallGrade}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Announcements</h3>
            {!data.announcements || data.announcements.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">No announcements have been published yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.announcements.map((a) => (
                  <div key={a.id} className="py-3">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{a.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {a.priority} · {new Date(a.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // TEACHER DASHBOARD
  if (data.portal === 'teacher') {
    return (
      <div className="space-y-6">
        <section className="p-6 rounded-2xl bg-gradient-to-br from-[#060f20] via-[#0b1933] to-[#0f355c] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/10">
          <div>
            <p className="text-xs text-[#e0c37a] font-medium">
              {formattedDate}
              {data.academicYearName ? ` · ${data.academicYearName}` : ''}
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold">{greeting}, {user.fullName}</h2>
            <p className="mt-1 text-sm text-slate-300">Manage your assigned classes, attendance, homework reviews, and marks.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('attendance')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#071226] bg-[#e0c37a] hover:bg-[#edd79b] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Mark Attendance
            <ArrowRight className="h-4 w-4" />
          </button>
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Assigned Classes', value: s['assignedClasses'] ?? 0, icon: Layers, mod: 'academics' as ModuleKey },
            { label: 'Assigned Subjects', value: s['assignedSubjects'] ?? 0, icon: BookOpen, mod: 'academics' as ModuleKey },
            { label: 'Assigned Students', value: s['assignedStudents'] ?? 0, icon: GraduationCap, mod: 'students' as ModuleKey },
            { label: 'Pending Reviews', value: s['pendingReviews'] ?? 0, icon: ClipboardCheck, mod: 'learning' as ModuleKey },
          ].map((card, idx) => (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateModule(card.mod)}
              style={{ animationDelay: `${idx * 40}ms` }}
              className="animate-card-rise text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#c9a24b]/60 hover:shadow-sm transition-all"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
                <card.icon className="h-4 w-4 text-[#1d4ed8] dark:text-[#e0c37a]" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                <AnimatedCounter value={Number(card.value)} />
              </p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Announcements</h3>
            {!data.announcements || data.announcements.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">No announcements yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.announcements.map((a) => (
                  <div key={a.id} className="py-3">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{a.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {a.priority} · {new Date(a.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Upcoming Events</h3>
            {!data.upcomingEvents || data.upcomingEvents.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">No upcoming school events scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.upcomingEvents.map((ev) => (
                  <div key={ev.id} className="py-3 flex justify-between gap-2 text-sm">
                    <span className="font-medium text-slate-900 dark:text-white truncate">{ev.title}</span>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">{ev.eventDate}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // SCHOOL OFFICE & STAFF CONTROL CENTRE
  const isEmptySchool =
    (s['totalStudents'] ?? 0) === 0 &&
    (s['totalTeachers'] ?? 0) === 0 &&
    (s['totalClasses'] ?? 0) === 0;

  const canFinance = Boolean(data.canViewFinance && data.financial);
  const hostelTotalBeds = Number(s['hostelTotalBeds'] ?? 0);
  const hostelOccupiedBeds = Number(s['hostelOccupiedBeds'] ?? 0);
  const hostelOccPct = hostelTotalBeds > 0 ? Math.round((hostelOccupiedBeds / hostelTotalBeds) * 100) : 0;

  const trendSeries = (trendMode === 'classroom' ? data.attendanceTrend : data.hostelAttendanceTrend) ?? [];
  const hasTrendData = trendSeries.some((p) => p.total > 0);
  const maxTrend = Math.max(1, ...trendSeries.map((p) => p.present + p.late + p.absent + p.onLeave));

  const classDist = data.classDistribution ?? [];
  const maxClassCount = Math.max(1, ...classDist.map((c) => c.studentCount));

  const filteredActivities = (data.recentActivities ?? []).filter((item) => {
    if (!activityFilter.trim()) return true;
    const q = activityFilter.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.actor.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  const kpiCards = [
    {
      label: 'Total Students',
      num: Number(s['totalStudents'] ?? 0),
      sub: 'Active enrolled students',
      icon: GraduationCap,
      mod: 'students' as ModuleKey,
    },
    {
      label: 'Total Teachers',
      num: Number(s['totalTeachers'] ?? 0),
      sub: `${s['teacherPresentToday'] ?? 0} marked present today`,
      icon: BookOpen,
      mod: 'teachers' as ModuleKey,
    },
    {
      label: 'Total Staff',
      num: Number(s['totalStaff'] ?? 0),
      sub: 'Operations & support staff',
      icon: Users,
      mod: 'staff' as ModuleKey,
    },
    {
      label: 'Total Classes',
      num: Number(s['totalClasses'] ?? 0),
      sub: `${s['totalSections'] ?? 0} active sections`,
      icon: Layers,
      mod: 'academics' as ModuleKey,
    },
    {
      label: "Today's Attendance",
      display: s['todayAttendanceRate'] !== null ? `${s['todayAttendanceRate']}%` : 'No records',
      sub:
        s['todayAttendanceRate'] !== null
          ? `${s['studentsPresentToday'] ?? 0} present · ${s['studentsAbsentToday'] ?? 0} absent`
          : 'Mark attendance to track rate',
      icon: CheckSquare,
      mod: 'attendance' as ModuleKey,
    },
    {
      label: 'Hostel Residents',
      num: hostelOccupiedBeds,
      sub: hostelTotalBeds > 0 ? `${hostelOccPct}% of ${hostelTotalBeds} beds occupied` : `${s['hostelCount'] ?? 0} hostels configured`,
      icon: Building2,
      mod: 'hostel' as ModuleKey,
    },
    canFinance
      ? {
          label: 'Pending Fee Payments',
          display: formatMoney(Number(s['feeOutstanding'] ?? 0), currency),
          sub: `${s['pendingInvoices'] ?? 0} open invoices`,
          icon: CreditCard,
          mod: 'fees' as ModuleKey,
        }
      : {
          label: 'Pending Tasks',
          num: Number(s['pendingTasksCount'] ?? 0),
          sub: `${s['openTickets'] ?? 0} open IT tickets`,
          icon: ClipboardCheck,
          mod: 'tasks' as ModuleKey,
        },
    {
      label: 'Pending Admissions',
      num: Number(s['pendingAdmissions'] ?? 0),
      sub: 'Open & follow-up enquiries',
      icon: Inbox,
      mod: 'frontdesk' as ModuleKey,
    },
  ];

  const allQuickActions: Array<{ label: string; icon: typeof UserPlus; mod: ModuleKey; perm: ModuleKey }> = [
    { label: 'Add Student', icon: UserPlus, mod: 'students', perm: 'students' },
    { label: 'Add Teacher', icon: BookOpen, mod: 'teachers', perm: 'teachers' },
    { label: 'Add Staff', icon: Users, mod: 'staff', perm: 'staff' },
    { label: 'Mark Attendance', icon: CheckSquare, mod: 'attendance', perm: 'attendance' },
    { label: 'Create Class', icon: Layers, mod: 'academics', perm: 'academics' },
    { label: 'Create Timetable', icon: CalendarClock, mod: 'timetable', perm: 'timetable' },
    { label: 'Record Fee Payment', icon: CreditCard, mod: 'fees', perm: 'fees' },
    { label: 'Publish Notice', icon: Megaphone, mod: 'announcements', perm: 'announcements' },
  ];
  const quickActions = allQuickActions.filter((qa) => hasPermission(user.permissions, qa.perm, 'read'));

  return (
    <div className="space-y-6">
      {/* Executive Control Centre Header */}
      <section className="rounded-2xl bg-gradient-to-br from-[#060f20] via-[#0b1933] to-[#132c59] text-white p-6 border border-white/10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#e0c37a]">
              {formattedDate}
              {data.schoolName ? ` · ${data.schoolName}` : ''}
              {data.academicYearName ? ` · ${data.academicYearName}` : ''}
            </p>
            <h2 className="mt-1.5 font-display text-xl sm:text-2xl font-bold tracking-tight">
              {greeting}, {user.fullName}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {isEmptySchool
                ? 'Your workspace starts completely clean. Add your first class, teacher, or student to populate live school insights.'
                : 'Live overview of students, attendance, academics, hostel operations, and school communications.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start lg:self-center disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Data
          </button>
        </div>
      </section>

      {/* 8 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((kpi, idx) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigateModule(kpi.mod)}
            style={{ animationDelay: `${idx * 35}ms` }}
            className="animate-card-rise group text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#1d4ed8]/60 dark:hover:border-[#c9a24b]/60 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</span>
              <span className="h-8 w-8 rounded-lg bg-slate-50 dark:bg-slate-800/80 flex items-center justify-center shrink-0 group-hover:bg-blue-50 dark:group-hover:bg-[#1d4ed8]/20 transition-colors">
                <kpi.icon className="h-4 w-4 text-[#1d4ed8] dark:text-[#e0c37a]" />
              </span>
            </div>
            <p className="mt-3 font-mono text-2xl font-bold text-[#0b1933] dark:text-white tabular-nums tracking-tight">
              {'display' in kpi && kpi.display !== undefined ? kpi.display : <AnimatedCounter value={kpi.num ?? 0} />}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">{kpi.sub}</p>
          </button>
        ))}
      </div>

      {/* Quick Actions */}
      {quickActions.length > 0 && (
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Quick Actions</h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">Jump directly to common tasks</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {quickActions.map((qa) => (
              <button
                key={qa.label}
                type="button"
                onClick={() => onNavigateModule(qa.mod)}
                className="flex flex-col items-center justify-center gap-1.5 px-2.5 py-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 hover:border-[#1d4ed8] dark:hover:border-[#c9a24b] hover:bg-blue-50/50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors text-center"
              >
                <qa.icon className="h-4 w-4 text-[#1d4ed8] dark:text-[#e0c37a]" />
                <span className="text-[11px] font-medium leading-tight">{qa.label}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* A. Student Attendance Overview + B. Academic Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 p-5 sm:p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#1d4ed8] dark:text-[#e0c37a]" />
                Student Attendance Overview
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Daily breakdown and 7-day trend from recorded registers</p>
            </div>
            <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
              {(['classroom', 'hostel'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTrendMode(m)}
                  className={`px-3 py-1 rounded-md font-medium capitalize transition-colors ${
                    trendMode === m
                      ? 'bg-[#0b1933] text-white dark:bg-[#e0c37a] dark:text-[#071226]'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4 mb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Present</p>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {Number(s['studentsPresentToday'] ?? 0) + Number(s['studentsLateToday'] ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Absent</p>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {Number(s['studentsAbsentToday'] ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">On Leave</p>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {Number(s['studentsOnLeaveToday'] ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Attendance Rate</p>
              <p className="font-mono text-lg font-bold text-[#1d4ed8] dark:text-[#e0c37a] tabular-nums">
                {s['todayAttendanceRate'] !== null ? `${s['todayAttendanceRate']}%` : '—'}
              </p>
            </div>
          </div>

          {!hasTrendData ? (
            <div className="h-44 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No attendance recorded in the last 7 days</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Once registers are saved, weekly bars will appear automatically.</p>
              <button
                type="button"
                onClick={() => onNavigateModule(trendMode === 'classroom' ? 'attendance' : 'hostel_attendance')}
                className="mt-3 px-3.5 py-1.5 rounded-lg bg-[#1d4ed8] hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
              >
                Mark {trendMode === 'classroom' ? 'Classroom' : 'Hostel'} Attendance
              </button>
            </div>
          ) : (
            <>
              <div className="h-44 flex items-end justify-between gap-2 sm:gap-4 px-1 pt-2">
                {trendSeries.map((pt) => {
                  const presentTotal = pt.present + pt.late;
                  const presentH = Math.round((presentTotal / maxTrend) * 100);
                  const absentH = Math.round((pt.absent / maxTrend) * 100);
                  const leaveH = Math.round((pt.onLeave / maxTrend) * 100);
                  return (
                    <div key={pt.date} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                      <div
                        className="w-full max-w-[44px] flex-1 flex items-end justify-center gap-0.5"
                        title={`${pt.date}: ${presentTotal} present/late, ${pt.absent} absent, ${pt.onLeave} on leave`}
                      >
                        <div
                          className="flex-1 rounded-t bg-[#1d4ed8] dark:bg-blue-500 transition-all duration-500"
                          style={{ height: `${presentTotal > 0 ? Math.max(8, presentH) : 0}%` }}
                        />
                        <div
                          className="flex-1 rounded-t bg-[#c9a24b] transition-all duration-500"
                          style={{ height: `${pt.absent > 0 ? Math.max(8, absentH) : 0}%` }}
                        />
                        <div
                          className="flex-1 rounded-t bg-slate-400 dark:bg-slate-600 transition-all duration-500"
                          style={{ height: `${pt.onLeave > 0 ? Math.max(8, leaveH) : 0}%` }}
                        />
                      </div>
                      <div className="text-center">
                        <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">{pt.label}</p>
                        <p className="font-mono text-[10px] text-slate-400 tabular-nums">{pt.rate !== null ? `${pt.rate}%` : '—'}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1d4ed8] dark:bg-blue-500" /> Present / Late
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#c9a24b]" /> Absent
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-slate-400 dark:bg-slate-600" /> On Leave
                </span>
              </div>
            </>
          )}
        </section>

        {/* B. Academic Overview */}
        <section className="lg:col-span-5 p-5 sm:p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col gap-5">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Academic Overview</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Class-wise student distribution</p>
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
              <div className="py-8 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 text-center px-4">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No classes created yet</p>
                <button
                  type="button"
                  onClick={() => onNavigateModule('academics')}
                  className="mt-2.5 text-xs font-semibold text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
                >
                  Create First Class
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-40 overflow-y-auto pr-1">
                {classDist.map((cls) => {
                  const pct = Math.round((cls.studentCount / maxClassCount) * 100);
                  return (
                    <div key={cls.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{cls.name}</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">{cls.studentCount}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0b1933] to-[#1d4ed8] dark:from-[#1d4ed8] dark:to-[#c9a24b] transition-all duration-500"
                          style={{ width: `${cls.studentCount > 0 ? Math.max(4, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">Examinations &amp; Performance</h4>
              <button
                type="button"
                onClick={() => onNavigateModule('exams')}
                className="text-xs font-medium text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
              >
                Open Exams
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-2.5 tabular-nums">
              {data.examSummary?.publishedCount
                ? `${data.examSummary.publishedCount} published results · Average ${data.examSummary.averagePercentage ?? 0}%`
                : 'No published examination results yet.'}
            </p>
            {data.upcomingExams && data.upcomingExams.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.upcomingExams.slice(0, 3).map((ex) => (
                  <div key={ex.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{ex.title}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">{ex.startDate || ex.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* C. School Operations */}
      <section className="p-5 sm:p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#0f766e] dark:text-teal-400" />
              School &amp; Residential Operations
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Live hostel occupancy, warden approvals, maintenance, and welfare items</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('hostel')}
            className="text-xs font-medium text-[#0f766e] dark:text-teal-400 hover:underline"
          >
            Open Residential Module
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => onNavigateModule('hostel')}
            className="text-left p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 hover:border-[#0f766e] transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Hostel Occupancy</span>
              <Building2 className="h-3.5 w-3.5 text-[#0f766e] dark:text-teal-400" />
            </div>
            <p className="mt-1.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {hostelOccupiedBeds} / {hostelTotalBeds}
            </p>
            <div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div className="h-full bg-[#0f766e] rounded-full transition-all" style={{ width: `${hostelTotalBeds > 0 ? hostelOccPct : 0}%` }} />
            </div>
          </button>

          {[
            { label: 'Pending Warden Reports', val: Number(s['hostelPendingReports'] ?? 0), sub: 'Awaiting review', icon: FileText, mod: 'hostel_reports' as ModuleKey },
            { label: 'Leave & Outpass', val: Number(s['hostelPendingLeaves'] ?? 0), sub: 'Pending approvals', icon: DoorOpen, mod: 'hostel_leave' as ModuleKey },
            { label: 'Maintenance Requests', val: Number(s['hostelOpenMaintenance'] ?? 0), sub: 'Open work orders', icon: Wrench, mod: 'hostel_maintenance' as ModuleKey },
            { label: 'Student Complaints', val: Number(s['hostelOpenComplaints'] ?? 0), sub: `${s['hostelEscalatedItems'] ?? 0} escalated to office`, icon: FileWarning, mod: 'hostel_complaints' as ModuleKey },
          ].map((op) => (
            <button
              key={op.label}
              type="button"
              onClick={() => onNavigateModule(op.mod)}
              className="text-left p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 hover:border-[#0f766e] transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">{op.label}</span>
                <op.icon className="h-3.5 w-3.5 text-[#0f766e] dark:text-teal-400 shrink-0" />
              </div>
              <p className="mt-1.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">{op.val}</p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">{op.sub}</p>
            </button>
          ))}
        </div>
      </section>

      {/* D. Financial Overview (Strictly permission-gated) */}
      {canFinance && data.financial && (
        <section className="p-5 sm:p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#c9a24b]" />
                Financial Overview
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Fee collections, outstanding balances, and upcoming deadlines</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateModule('fees')}
              className="text-xs font-medium text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
            >
              Manage Fees &amp; Payments
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Collected</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#0f766e] dark:text-teal-400 tabular-nums">
                {formatMoney(data.financial.totalCollected, currency)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Pending Fees</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#0b1933] dark:text-white tabular-nums">
                {formatMoney(data.financial.totalPending, currency)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Open / Overdue Invoices</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {data.financial.pendingInvoiceCount} <span className="text-sm font-normal text-slate-500">/ {data.financial.overdueInvoiceCount} overdue</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2.5">Recent Payments</h4>
              {data.financial.recentPayments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                  No fee payments recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.financial.recentPayments.map((p) => (
                        <tr key={p.id} className="h-9">
                          <td className="font-medium text-slate-800 dark:text-slate-200 pr-2 truncate max-w-[160px]">{p.studentName}</td>
                          <td className="text-slate-500 dark:text-slate-400 pr-2 whitespace-nowrap">{p.receiptNo} · {p.paymentMethod}</td>
                          <td className="font-mono font-semibold text-right text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                            {formatMoney(p.amount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2.5">Upcoming Fee Deadlines</h4>
              {data.financial.upcomingDeadlines.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                  No pending fee deadlines.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {data.financial.upcomingDeadlines.map((d) => (
                    <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{d.studentName} · {d.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Due {d.dueDate} · {d.status}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                        {formatMoney(d.balance, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* E. Recent Activities + Pending Tasks & Upcoming Events */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 p-5 sm:p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Activities</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Admissions, payments, attendance, announcements, and staff logs</p>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
              <input
                type="search"
                value={activityFilter}
                onChange={(e) => setActivityFilter(e.target.value)}
                placeholder="Filter activity..."
                aria-label="Filter recent activities"
                className="w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>
          {filteredActivities.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                {activityFilter ? 'No matching activity records.' : 'No school activity recorded yet.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Enroll a student, mark attendance, or publish a notice to start building the live feed.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredActivities.map((item) => (
                <div key={item.id} className="py-3 flex items-start justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="text-slate-900 dark:text-white font-medium truncate">{item.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                      {item.category} · {item.actor}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-400 shrink-0 tabular-nums">
                    {new Date(item.timestamp).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-6">
          <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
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
              <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center">No pending administrative tasks.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.pendingTasks.map((t) => (
                  <div key={t.id} className="py-2.5 flex justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{t.title}</span>
                    <span className="text-slate-500 dark:text-slate-400 shrink-0 font-mono tabular-nums">{t.dueDate || t.priority}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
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
              <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center">No upcoming school events scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.upcomingEvents.map((ev) => (
                  <div key={ev.id} className="py-2.5 flex justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{ev.title}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">{ev.eventDate}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
