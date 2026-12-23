import { AlertTriangle, CheckCircle2, ClipboardCheck, Download, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api.ts';
import { exportTableToExcel, exportTableToPdf } from '../../../lib/exportReports.ts';
import type {
  HostelAttendanceRecord,
  HostelAttSession,
  HostelAttStatus,
  HostelRecord,
  HostelStudentRecord,
} from '../../../shared/types.ts';
import { EmptyState } from '../../ui/EmptyState.tsx';

interface SummaryPayload {
  period: 'weekly' | 'monthly';
  from: string;
  to: string;
  overall: { total: number; present: number; absent: number; onLeave: number; medical: number; late: number; attendanceRate: number; unexplainedAbsences: number };
  byStudent: Array<{ studentId: number; fullName: string; admissionNo: string; roomNumber: string; total: number; present: number; absent: number; onLeave: number; late: number; attendanceRate: number }>;
}

export function HostelAttendanceModule({ schoolName }: { schoolName: string }) {
  const [tab, setTab] = useState<'rollcall' | 'history' | 'reports'>('rollcall');
  const [hostels, setHostels] = useState<HostelRecord[]>([]);
  const [hostelId, setHostelId] = useState('');
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [session, setSession] = useState<HostelAttSession>('morning');
  const [students, setStudents] = useState<HostelStudentRecord[]>([]);
  const [marks, setMarks] = useState<Record<number, { status: HostelAttStatus; remarks: string }>>({});
  const [history, setHistory] = useState<HostelAttendanceRecord[]>([]);
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [summary, setSummary] = useState<SummaryPayload | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<HostelRecord[]>('/api/warden/hostels')
      .then((hs) => {
        setHostels(hs);
        if (hs[0]) setHostelId(String(hs[0].id));
      })
      .catch(() => undefined);
  }, []);

  async function loadRollCall() {
    if (!hostelId) return;
    setError(null);
    const [stus, existing] = await Promise.all([
      apiRequest<HostelStudentRecord[]>(`/api/warden/students?hostelId=${hostelId}`),
      apiRequest<HostelAttendanceRecord[]>(`/api/warden/attendance?hostelId=${hostelId}&date=${attDate}&session=${session}`),
    ]);
    const safeStudents = Array.isArray(stus) ? stus : [];
    const safeExisting = Array.isArray(existing) ? existing : [];
    setStudents(safeStudents);
    const existingMap = new Map(safeExisting.map((e) => [e.studentId, e]));
    const nextMarks: Record<number, { status: HostelAttStatus; remarks: string }> = {};
    for (const st of safeStudents) {
      const prev = existingMap.get(st.id);
      nextMarks[st.id] = {
        status: prev ? prev.status : st.onApprovedLeave ? 'on_leave' : 'present',
        remarks: prev?.remarks || '',
      };
    }
    setMarks(nextMarks);
  }

  async function loadHistory() {
    setError(null);
    const q = hostelId ? `?hostelId=${hostelId}` : '';
    const rows = await apiRequest<HostelAttendanceRecord[]>(`/api/warden/attendance${q}`);
    setHistory(Array.isArray(rows) ? rows : []);
  }

  async function loadSummary() {
    setError(null);
    const q = `?period=${period}${hostelId ? `&hostelId=${hostelId}` : ''}`;
    const res = await apiRequest<SummaryPayload>(`/api/warden/attendance/summary${q}`);
    if (res && res.overall && Array.isArray(res.byStudent)) {
      setSummary(res);
    } else {
      setSummary({
        period,
        from: '',
        to: '',
        overall: { total: 0, present: 0, absent: 0, onLeave: 0, medical: 0, late: 0, attendanceRate: 0, unexplainedAbsences: 0 },
        byStudent: [],
      });
    }
  }

  useEffect(() => {
    const onErr = (err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load hostel attendance data.');
    if (tab === 'rollcall') loadRollCall().catch(onErr);
    if (tab === 'history') loadHistory().catch(onErr);
    if (tab === 'reports') loadSummary().catch(onErr);
  }, [tab, hostelId, attDate, session, period]);

  async function saveAttendance() {
    if (!hostelId || students.length === 0) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const entries = students.map((st) => ({
        studentId: st.id,
        status: marks[st.id]?.status || 'present',
        remarks: marks[st.id]?.remarks || '',
      }));
      const res = await apiRequest<{ ok: boolean; markedCount?: number; count?: number; unexplainedAbsentees?: string[] }>('/api/warden/attendance', {
        method: 'POST',
        body: JSON.stringify({ hostelId: Number(hostelId), attDate, session, entries }),
      });
      const markedCount = res.markedCount ?? res.count ?? entries.length;
      const unexplained = Array.isArray(res.unexplainedAbsentees) ? res.unexplainedAbsentees : [];
      if (unexplained.length > 0) {
        setNotice(
          `Saved ${markedCount} record(s). Alert sent to Principal & Admin for ${unexplained.length} unexplained absence(s): ${unexplained.join(', ')}.`,
        );
      } else {
        setNotice(`Saved ${markedCount} attendance record(s) for ${session.replace('_', ' ')} on ${attDate}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save attendance.');
    } finally {
      setSaving(false);
    }
  }

  const absentUnaccounted = students.filter((s) => marks[s.id]?.status === 'absent' && !s.onApprovedLeave);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          {[
            { k: 'rollcall' as const, label: 'Roll Call & Attendance' },
            { k: 'history' as const, label: 'Attendance History' },
            { k: 'reports' as const, label: 'Weekly & Monthly Reports' },
          ].map((t) => (
            <button
              key={t.k}
              type="button"
              onClick={() => setTab(t.k)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                tab === t.k ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select value={hostelId} onChange={(e) => setHostelId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white">
            {hostels.length === 0 && <option value="">No hostels</option>}
            {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
          {tab === 'rollcall' && (
            <>
              <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white" />
              <select value={session} onChange={(e) => setSession(e.target.value as HostelAttSession)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white">
                <option value="morning">Morning Attendance</option>
                <option value="evening">Evening Attendance</option>
                <option value="night">Night Attendance</option>
                <option value="roll_call">Night Roll Call</option>
              </select>
            </>
          )}
        </div>
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">{error}</div>}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {tab === 'rollcall' ? (
        students.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="No students assigned to this hostel." description="Assign students to rooms under Hostels & Rooms to conduct roll calls." />
        ) : (
          <div className="space-y-4">
            {absentUnaccounted.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {absentUnaccounted.length} unaccounted-for absent student(s) detected. Saving will automatically notify the Principal &amp; Administrators.
                </span>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Room</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {students.map((st) => {
                    const m = marks[st.id] ?? { status: 'present' as HostelAttStatus, remarks: '' };
                    return (
                      <tr key={st.id}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900 dark:text-white">{st.fullName}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {st.admissionNo}{st.onApprovedLeave ? ' · Approved Leave' : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                          Block {st.blockName} · Rm {st.roomNumber}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={m.status}
                            onChange={(e) => setMarks({ ...marks, [st.id]: { ...m, status: e.target.value as HostelAttStatus } })}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium"
                          >
                            <option value="present">Present</option>
                            <option value="absent">Absent</option>
                            <option value="on_leave">On Leave</option>
                            <option value="medical">Medical / Sickbay</option>
                            <option value="late">Late</option>
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <input
                            value={m.remarks}
                            onChange={(e) => setMarks({ ...marks, [st.id]: { ...m, remarks: e.target.value } })}
                            placeholder="Optional note..."
                            className="w-full max-w-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={saveAttendance}
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Roll Call'}
              </button>
            </div>
          </div>
        )
      ) : tab === 'history' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {history.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No hostel attendance history recorded yet.</div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Session</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Room</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Marked By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 px-4 font-mono text-xs">{h.attDate}</td>
                    <td className="py-2.5 px-4 capitalize text-xs">{h.session.replace('_', ' ')}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{h.studentName}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">{h.roomNumber || '—'}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold capitalize">{h.status.replace('_', ' ')}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">{h.markedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden text-xs">
              <button type="button" onClick={() => setPeriod('weekly')} className={`px-3.5 py-2 font-semibold ${period === 'weekly' ? 'bg-blue-700 text-white' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'}`}>
                Weekly (7 Days)
              </button>
              <button type="button" onClick={() => setPeriod('monthly')} className={`px-3.5 py-2 font-semibold ${period === 'monthly' ? 'bg-blue-700 text-white' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'}`}>
                Monthly (30 Days)
              </button>
            </div>
            {summary && Array.isArray(summary.byStudent) && summary.byStudent.length > 0 && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportTableToPdf(
                      `Hostel Attendance (${period})`,
                      ['Admission No', 'Student', 'Room', 'Marks', 'Present', 'Absent', 'On Leave', 'Rate %'],
                      summary.byStudent.map((s) => [s.admissionNo, s.fullName, s.roomNumber, s.total, s.present, s.absent, s.onLeave, `${s.attendanceRate}%`]),
                      schoolName,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportTableToExcel(
                      `hostel-attendance-${period}`,
                      ['Admission No', 'Student', 'Room', 'Marks', 'Present', 'Absent', 'On Leave', 'Rate %'],
                      summary.byStudent.map((s) => [s.admissionNo, s.fullName, s.roomNumber, s.total, s.present, s.absent, s.onLeave, s.attendanceRate]),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Excel
                </button>
              </div>
            )}
          </div>

          {summary && summary.overall && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Attendance Rate', value: `${summary.overall.attendanceRate}%` },
                  { label: 'Present / Late', value: `${summary.overall.present + summary.overall.late}` },
                  { label: 'Absences', value: `${summary.overall.absent}` },
                  { label: 'On Approved Leave', value: `${summary.overall.onLeave}` },
                ].map((stat) => (
                  <div key={stat.label} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-xs text-slate-500">{stat.label}</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">{stat.value}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                {!Array.isArray(summary.byStudent) || summary.byStudent.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">No attendance records found for this period.</div>
                ) : (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-3 px-4">Student</th>
                        <th className="py-3 px-4">Room</th>
                        <th className="py-3 px-4">Present</th>
                        <th className="py-3 px-4">Absent</th>
                        <th className="py-3 px-4">Leave</th>
                        <th className="py-3 px-4 text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {summary.byStudent.map((s) => (
                        <tr key={s.studentId}>
                          <td className="py-2.5 px-4 font-medium">{s.fullName} <span className="text-xs font-mono text-slate-400">({s.admissionNo})</span></td>
                          <td className="py-2.5 px-4 text-xs text-slate-500">{s.roomNumber || '—'}</td>
                          <td className="py-2.5 px-4 font-mono text-xs">{s.present}</td>
                          <td className="py-2.5 px-4 font-mono text-xs">{s.absent}</td>
                          <td className="py-2.5 px-4 font-mono text-xs">{s.onLeave}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs font-bold">{s.attendanceRate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
