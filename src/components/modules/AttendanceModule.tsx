import { AlertTriangle, CheckSquare, History, Save } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type {
  AttendanceEntry,
  SchoolClass,
  StaffRecord,
  StudentRecord,
  TeacherRecord,
  UserSession,
} from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';

interface AttendanceModuleProps {
  user: UserSession;
}

type AttStatus = 'present' | 'absent' | 'late' | 'excused';

export function AttendanceModule({ user }: AttendanceModuleProps) {
  const canWrite = hasPermission(user.permissions, 'attendance', 'write') && user.roleKey !== 'student';
  const isStudent = user.roleKey === 'student';

  const [tab, setTab] = useState<'mark' | 'history' | 'alerts'>(isStudent ? 'history' : 'mark');
  const [subjectType, setSubjectType] = useState<'student' | 'teacher' | 'staff'>('student');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [periodNo, setPeriodNo] = useState<string>('');
  const [classId, setClassId] = useState<string>('');

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [entries, setEntries] = useState<Record<number, { status: AttStatus; remarks: string }>>({});

  const [history, setHistory] = useState<AttendanceEntry[]>([]);
  const [alerts, setAlerts] = useState<Array<{ studentId: number; fullName: string; admissionNo: string; totalDays: number; presentDays: number; percentage: number }>>([]);
  const [threshold, setThreshold] = useState(75);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadRoster = useCallback(async () => {
    if (isStudent) return;
    try {
      const [clsRes, stuRes, teaRes, stRes] = await Promise.all([
        apiRequest<SchoolClass[]>('/api/classes'),
        apiRequest<StudentRecord[]>('/api/students'),
        apiRequest<TeacherRecord[]>('/api/teachers').catch(() => []),
        apiRequest<StaffRecord[]>('/api/staff').catch(() => []),
      ]);
      setClasses(clsRes);
      setStudents(stuRes);
      setTeachers(teaRes);
      setStaff(stRes);
    } catch {
      // handled per tab
    }
  }, [isStudent]);

  const loadHistory = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ subjectType });
      if (!isStudent && attDate) qs.set('date', attDate);
      if (!isStudent && subjectType === 'student' && classId) qs.set('classId', classId);
      const rows = await apiRequest<AttendanceEntry[]>(`/api/attendance?${qs.toString()}`);
      setHistory(rows);

      // Hydrate current mark sheet with saved statuses for the chosen date
      const prefill: Record<number, { status: AttStatus; remarks: string }> = {};
      for (const r of rows) {
        if (r.attDate === attDate && String(r.periodNo ?? '') === periodNo) {
          prefill[r.subjectId] = { status: r.status, remarks: r.remarks || '' };
        }
      }
      setEntries((prev) => ({ ...prev, ...prefill }));
    } catch {
      setHistory([]);
    }
  }, [attDate, classId, isStudent, periodNo, subjectType]);

  const loadAlerts = useCallback(async () => {
    if (isStudent) return;
    try {
      const res = await apiRequest<{ threshold: number; alerts: typeof alerts }>('/api/attendance/low-alerts');
      setThreshold(res.threshold);
      setAlerts(res.alerts);
    } catch {
      setAlerts([]);
    }
  }, [isStudent]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (tab === 'alerts') loadAlerts();
  }, [tab, loadAlerts]);

  const rosterRows =
    subjectType === 'student'
      ? students
          .filter((s) => !classId || String(s.classId || '') === classId)
          .map((s) => ({
            id: s.id,
            name: s.fullName,
            code: s.admissionNo,
            meta: [s.className, s.sectionName].filter(Boolean).join(' · ') || 'Unassigned',
            classId: s.classId,
            sectionId: s.sectionId,
          }))
      : subjectType === 'teacher'
      ? teachers.map((t) => ({
          id: t.id,
          name: t.fullName,
          code: t.employeeId,
          meta: t.specialization || 'Teacher',
          classId: null,
          sectionId: null,
        }))
      : staff.map((st) => ({
          id: st.id,
          name: st.fullName,
          code: st.employeeId,
          meta: st.roleLabel || st.department || 'Staff',
          classId: null,
          sectionId: null,
        }));

  function markAll(status: AttStatus) {
    const next: Record<number, { status: AttStatus; remarks: string }> = { ...entries };
    for (const r of rosterRows) {
      next[r.id] = { status, remarks: next[r.id]?.remarks || '' };
    }
    setEntries(next);
  }

  async function saveAttendance() {
    if (rosterRows.length === 0) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await apiRequest('/api/attendance/mark', {
        method: 'POST',
        body: JSON.stringify({
          subjectType,
          attDate,
          periodNo: periodNo ? Number(periodNo) : null,
          entries: rosterRows.map((r) => ({
            subjectId: r.id,
            classId: r.classId,
            sectionId: r.sectionId,
            status: entries[r.id]?.status || 'present',
            remarks: entries[r.id]?.remarks || '',
          })),
        }),
      });
      setMessage(`Saved ${rosterRows.length} attendance records for ${attDate}.`);
      loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save attendance.');
    } finally {
      setSaving(false);
    }
  }

  const statusTone: Record<AttStatus, string> = {
    present: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
    absent: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900',
    late: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
    excused: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Attendance</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isStudent ? 'Your personal attendance record across recorded school days.' : 'Mark daily or period-wise attendance and track low-attendance alerts.'}
          </p>
        </div>

        {!isStudent && (
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['mark', 'history', 'alerts'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors ${
                  tab === t
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t === 'mark' ? 'Mark Attendance' : t === 'history' ? 'History & Log' : 'Low-Attendance Alerts'}
              </button>
            ))}
          </div>
        )}
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-900 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-900 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {tab === 'mark' && canWrite && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Attendance Group</label>
              <select
                value={subjectType}
                onChange={(e) => setSubjectType(e.target.value as 'student' | 'teacher' | 'staff')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="student">Students</option>
                {hasPermission(user.permissions, 'teachers', 'read') && <option value="teacher">Teachers</option>}
                {hasPermission(user.permissions, 'staff', 'read') && <option value="staff">Staff</option>}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Date</label>
              <input
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Period (Optional)</label>
              <input
                type="number"
                min={1}
                max={12}
                placeholder="Full day"
                value={periodNo}
                onChange={(e) => setPeriodNo(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            {subjectType === 'student' && (
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Class Filter</label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="">All Classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={saveAttendance}
                disabled={saving || rosterRows.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium transition-colors"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Roll'}
              </button>
            </div>
          </div>

          {rosterRows.length === 0 ? (
            <EmptyState
              icon={CheckSquare}
              title={`No ${subjectType} records found`}
              description={`Add ${subjectType}s in the directory before marking attendance for this date.`}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {rosterRows.length} {subjectType}{rosterRows.length === 1 ? '' : 's'} listed
                </span>
                <div className="flex items-center gap-2 text-xs">
                  <button type="button" onClick={() => markAll('present')} className="px-2.5 py-1 rounded border border-emerald-200 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40">
                    All Present
                  </button>
                  <button type="button" onClick={() => markAll('absent')} className="px-2.5 py-1 rounded border border-red-200 text-red-700 dark:border-red-900 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40">
                    All Absent
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Group</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rosterRows.map((row) => {
                      const current = entries[row.id]?.status || 'present';
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{row.name}</td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">{row.code}</td>
                          <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{row.meta}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              {(['present', 'absent', 'late', 'excused'] as AttStatus[]).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() =>
                                    setEntries((prev) => ({
                                      ...prev,
                                      [row.id]: { status: st, remarks: prev[row.id]?.remarks || '' },
                                    }))
                                  }
                                  className={`px-2.5 py-1 rounded-md border text-xs font-medium capitalize transition-colors ${
                                    current === st
                                      ? statusTone[st]
                                      : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {st}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="text"
                              value={entries[row.id]?.remarks || ''}
                              onChange={(e) =>
                                setEntries((prev) => ({
                                  ...prev,
                                  [row.id]: { status: current, remarks: e.target.value },
                                }))
                              }
                              placeholder="Optional note"
                              className="w-full min-w-[140px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-4">
          {!isStudent && (
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={subjectType}
                onChange={(e) => setSubjectType(e.target.value as 'student' | 'teacher' | 'staff')}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="student">Students</option>
                <option value="teacher">Teachers</option>
                <option value="staff">Staff</option>
              </select>
              <input
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              />
            </div>
          )}
          {history.length === 0 ? (
            <EmptyState
              icon={History}
              title="No attendance records yet"
              description="Recorded daily and period attendance entries will appear here."
            />
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Period</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Remarks</th>
                    <th className="px-4 py-3">Marked By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-3 font-mono text-xs">{h.attDate}</td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{h.subjectName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{h.subjectIdentifier}</td>
                      <td className="px-4 py-3 text-slate-500">{h.periodNo ? `Period ${h.periodNo}` : 'Full Day'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2 py-0.5 rounded border text-xs font-medium capitalize ${statusTone[h.status]}`}>
                          {h.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{h.remarks || '—'}</td>
                      <td className="px-4 py-3 text-slate-500">{h.markedByName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'alerts' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
            Showing active students whose recorded attendance is below <span className="font-semibold text-slate-900 dark:text-white">{threshold}%</span> (configurable in School Settings).
          </div>
          {alerts.length === 0 ? (
            <EmptyState
              icon={AlertTriangle}
              title="No low-attendance alerts"
              description="Once student attendance is recorded, any student below your school's threshold will be flagged here."
            />
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Admission No</th>
                    <th className="px-4 py-3">Present / Total</th>
                    <th className="px-4 py-3">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {alerts.map((a) => (
                    <tr key={a.studentId}>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{a.fullName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{a.admissionNo}</td>
                      <td className="px-4 py-3 tabular-nums">{a.presentDays} / {a.totalDays}</td>
                      <td className="px-4 py-3 font-semibold text-red-600 dark:text-red-400 tabular-nums">{a.percentage}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
