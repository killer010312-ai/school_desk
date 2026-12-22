import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Building2,
  ClipboardCheck,
  DoorOpen,
  FileWarning,
  ShieldAlert,
  Users,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api.ts';
import type { ModuleKey, UserSession, WardenScopePermissions } from '../../../shared/types.ts';

interface WardenDashboardPayload {
  portal: 'warden';
  scope: WardenScopePermissions;
  hasAssignments: boolean;
  stats: {
    totalStudents: number;
    boysCount: number;
    girlsCount: number;
    hostelCount: number;
    totalRooms: number;
    totalBeds: number;
    occupiedBeds: number;
    occupancyRate: number;
    todayPresent: number;
    todayTotalMarked: number;
    todayAttendanceRate: number | null;
    absentToday: number;
    onApprovedLeave: number;
    pendingLeaves: number;
    overdueLeaves: number;
    pendingComplaints: number;
    pendingMaintenance: number;
    recentIncidentsCount: number;
  };
  alerts: Array<{ level: 'critical' | 'warning' | 'info'; title: string; detail: string; module: ModuleKey }>;
  recentIncidents: Array<{
    id: number;
    title: string;
    severity: string;
    incidentDate: string;
    isConfidential: boolean;
    escalatedToPrincipal: boolean;
    hostelName: string;
    studentName: string;
  }>;
  pendingLeaveList: Array<{
    id: number;
    studentName: string;
    admissionNo: string;
    hostelName: string;
    roomNumber: string;
    leaveType: string;
    destination: string;
    departurePlanned: string;
    returnPlanned: string;
  }>;
  hostelBreakdown: Array<{
    id: number;
    name: string;
    code: string;
    genderType: string;
    roomCount: number;
    totalBeds: number;
    occupiedBeds: number;
    occupancyRate: number;
  }>;
}

interface WardenDashboardViewProps {
  user: UserSession;
  onNavigateModule: (mod: ModuleKey) => void;
}

export function WardenDashboardView({ user, onNavigateModule }: WardenDashboardViewProps) {
  const [data, setData] = useState<WardenDashboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<WardenDashboardPayload>('/api/warden/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load warden dashboard.'));
  }, []);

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

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-6 rounded-xl bg-[#0b1933] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-teal-300">Warden Portal · Hostel Supervision</p>
          <h2 className="mt-1 font-display text-2xl font-bold">Welcome, {user.fullName}</h2>
          <p className="mt-1 text-sm text-slate-300">
            {!data.hasAssignments
              ? 'No hostel block has been assigned to your account yet. Ask your school administrator to assign your supervision scope.'
              : data.scope.assignments.length > 0
                ? `Assigned to: ${data.scope.assignments
                    .map((a) => `${a.hostelName}${a.blockName ? ` (Block ${a.blockName})` : ''}${a.floorLabel ? ` · ${a.floorLabel} Floor` : ''}`)
                    .join(', ')}`
                : 'Supervising all residential hostels and blocks.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateModule('hostel_attendance')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-teal-600 hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap"
          >
            <ClipboardCheck className="h-4 w-4" />
            Take Roll Call
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule('hostel_reports')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-white/10 hover:bg-white/20 rounded-lg transition-colors whitespace-nowrap"
          >
            Daily Report
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Active Alerts */}
      {data.alerts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {data.alerts.map((alert, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onNavigateModule(alert.module)}
              className={`text-left p-4 rounded-xl border flex items-start gap-3 transition-colors ${
                alert.level === 'critical'
                  ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-900 dark:text-red-200'
                  : alert.level === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                    : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200'
              }`}
            >
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{alert.title}</p>
                <p className="text-xs opacity-85 mt-0.5">{alert.detail}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Primary KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Supervised Students',
            value: String(s.totalStudents),
            sub: `${s.boysCount} boys · ${s.girlsCount} girls`,
            icon: Users,
            mod: 'hostel' as ModuleKey,
          },
          {
            label: 'Bed Occupancy',
            value: `${s.occupancyRate}%`,
            sub: `${s.occupiedBeds} / ${s.totalBeds} beds across ${s.totalRooms} rooms`,
            icon: BedDouble,
            mod: 'hostel' as ModuleKey,
          },
          {
            label: "Today's Hostel Attendance",
            value: s.todayAttendanceRate !== null ? `${s.todayAttendanceRate}%` : 'No records',
            sub: `${s.todayPresent} present · ${s.todayTotalMarked} marked`,
            icon: ClipboardCheck,
            mod: 'hostel_attendance' as ModuleKey,
          },
          {
            label: 'Absent from Hostel',
            value: String(s.absentToday),
            sub: s.absentToday > 0 ? 'Requires roll-call follow-up' : 'All marked students accounted for',
            icon: ShieldAlert,
            mod: 'hostel_attendance' as ModuleKey,
          },
          {
            label: 'On Approved Leave / Outpass',
            value: String(s.onApprovedLeave),
            sub: s.overdueLeaves > 0 ? `${s.overdueLeaves} overdue return(s)` : 'All returns on schedule',
            icon: DoorOpen,
            mod: 'hostel_leave' as ModuleKey,
          },
          {
            label: 'Pending Leave Requests',
            value: String(s.pendingLeaves),
            sub: data.scope.canApproveLeave ? 'Ready for your review' : 'Forwarded to admin',
            icon: DoorOpen,
            mod: 'hostel_leave' as ModuleKey,
          },
          {
            label: 'Pending Complaints',
            value: String(s.pendingComplaints),
            sub: `${s.recentIncidentsCount} recent incident record(s)`,
            icon: FileWarning,
            mod: 'hostel_complaints' as ModuleKey,
          },
          {
            label: 'Pending Maintenance',
            value: String(s.pendingMaintenance),
            sub: 'Rooms, electrical, water & sanitation',
            icon: Wrench,
            mod: 'hostel_maintenance' as ModuleKey,
          },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigateModule(card.mod)}
            className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 dark:hover:border-teal-500 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</span>
              <card.icon className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{card.value}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">{card.sub}</p>
          </button>
        ))}
      </div>

      {/* Breakdown & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              Hostel Occupancy
            </h3>
            <button type="button" onClick={() => onNavigateModule('hostel')} className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
              View Rooms
            </button>
          </div>
          {data.hostelBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">No hostels assigned yet.</p>
          ) : (
            <div className="space-y-4">
              {data.hostelBreakdown.map((h) => (
                <div key={h.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {h.name} <span className="text-slate-400 font-normal capitalize">({h.genderType})</span>
                    </span>
                    <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {h.occupiedBeds}/{h.totalBeds} ({h.occupancyRate}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${h.occupancyRate}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Pending Leave Requests</h3>
            <button type="button" onClick={() => onNavigateModule('hostel_leave')} className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
              Manage All
            </button>
          </div>
          {data.pendingLeaveList.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">No pending leave or outpass requests.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data.pendingLeaveList.map((l) => (
                <div key={l.id} className="py-2.5 space-y-0.5">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{l.studentName}</span>
                    <span className="uppercase font-medium text-blue-700 dark:text-blue-400">{l.leaveType}</span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 truncate">
                    {l.hostelName} {l.roomNumber ? `· Rm ${l.roomNumber}` : ''} → {l.destination}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Incidents</h3>
            <button type="button" onClick={() => onNavigateModule('hostel_complaints')} className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
              Open Log
            </button>
          </div>
          {data.recentIncidents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">No disciplinary incidents recorded.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data.recentIncidents.map((inc) => (
                <div key={inc.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white truncate">{inc.title}</span>
                    <span className="capitalize font-mono text-slate-500 dark:text-slate-400">{inc.severity}</span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400">
                    {inc.hostelName} · {inc.incidentDate}
                    {inc.isConfidential ? ' · Confidential' : ''}
                    {inc.escalatedToPrincipal ? ' · Escalated' : ''}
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
