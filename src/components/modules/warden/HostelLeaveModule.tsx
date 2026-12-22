import { AlertTriangle, Check, DoorOpen, LogIn, LogOut, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api.ts';
import type { HostelLeaveRequest, HostelStudentRecord, UserSession, WardenScopePermissions } from '../../../shared/types.ts';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Modal } from '../../ui/Modal.tsx';

export function HostelLeaveModule({ user }: { user: UserSession }) {
  const isStudent = user.roleKey === 'student';
  const [leaves, setLeaves] = useState<HostelLeaveRequest[]>([]);
  const [students, setStudents] = useState<HostelStudentRecord[]>([]);
  const [scope, setScope] = useState<WardenScopePermissions | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    studentId: '',
    leaveType: 'outpass',
    reason: '',
    destination: '',
    departurePlanned: '',
    returnPlanned: '',
  });

  async function load() {
    setError(null);
    const lvs = await apiRequest<HostelLeaveRequest[]>('/api/warden/leaves');
    setLeaves(lvs);
    if (!isStudent) {
      const [sc, stus] = await Promise.all([
        apiRequest<WardenScopePermissions>('/api/warden/scope'),
        apiRequest<HostelStudentRecord[]>('/api/warden/students'),
      ]);
      setScope(sc);
      setStudents(stus);
    }
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Unable to load leave records.'));
  }, []);

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/warden/leaves', {
        method: 'POST',
        body: JSON.stringify({ ...form, studentId: isStudent ? undefined : Number(form.studentId) }),
      });
      setModalOpen(false);
      setForm({ studentId: '', leaveType: 'outpass', reason: '', destination: '', departurePlanned: '', returnPlanned: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit leave request.');
    }
  }

  async function reviewLeave(id: number, decision: 'approved' | 'rejected') {
    try {
      await apiRequest(`/api/warden/leaves/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update leave status.');
    }
  }

  async function logMovement(id: number, action: 'depart' | 'return') {
    try {
      await apiRequest(`/api/warden/leaves/${id}/movement`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record movement.');
    }
  }

  const overdueCount = leaves.filter((l) => l.isOverdue).length;
  const canApprove = Boolean(!isStudent && (scope?.isAdmin || scope?.canApproveLeave));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Leave &amp; Outpass Register</h2>
          <p className="text-xs text-slate-500">Approve requests, record actual departure/return times, and notify parents automatically.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!isStudent && students[0]) setForm((f) => ({ ...f, studentId: String(students[0].id) }));
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
        >
          <Plus className="h-4 w-4" />
          New Leave / Outpass
        </button>
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">{error}</div>}
      {overdueCount > 0 && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-center gap-2 font-medium">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {overdueCount} student(s) have not returned by their expected return time.
        </div>
      )}

      {leaves.length === 0 ? (
        <EmptyState icon={DoorOpen} title="No leave or outpass requests yet." description="Applications submitted by students or wardens will appear here." />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Type &amp; Destination</th>
                <th className="py-3 px-4">Planned Schedule</th>
                <th className="py-3 px-4">Actual Movement</th>
                <th className="py-3 px-4">Status</th>
                {!isStudent && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaves.map((l) => (
                <tr key={l.id} className={l.isOverdue ? 'bg-red-50/40 dark:bg-red-950/20' : ''}>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900 dark:text-white">{l.studentName}</p>
                    <p className="text-xs text-slate-500">{l.hostelName} {l.roomNumber ? `· Rm ${l.roomNumber}` : ''}</p>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <p className="font-semibold uppercase text-blue-700 dark:text-blue-400">{l.leaveType} → {l.destination}</p>
                    <p className="text-slate-500 mt-0.5">{l.reason}</p>
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-300">
                    <p>Out: {l.departurePlanned.replace('T', ' ')}</p>
                    <p>Ret: {l.returnPlanned.replace('T', ' ')}</p>
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                    <p>Out: {l.actualDeparture ? l.actualDeparture.replace('T', ' ') : '—'}</p>
                    <p>Ret: {l.actualReturn ? l.actualReturn.replace('T', ' ') : '—'}</p>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <span className={`font-semibold capitalize ${l.isOverdue ? 'text-red-600' : l.status === 'approved' ? 'text-emerald-700 dark:text-emerald-400' : l.status === 'rejected' ? 'text-red-600' : l.status === 'returned' ? 'text-slate-600 dark:text-slate-400' : 'text-amber-600'}`}>
                      {l.isOverdue ? 'Overdue Return' : l.status}
                    </span>
                    {l.parentNotifiedAt && <p className="text-[11px] text-slate-400">Parent notified</p>}
                  </td>
                  {!isStudent && (
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {l.status === 'pending' && canApprove && (
                          <>
                            <button type="button" onClick={() => reviewLeave(l.id, 'approved')} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded bg-emerald-700 hover:bg-emerald-800 text-white">
                              <Check className="h-3.5 w-3.5" /> Approve
                            </button>
                            <button type="button" onClick={() => reviewLeave(l.id, 'rejected')} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded bg-red-50 hover:bg-red-100 text-red-700 border border-red-200">
                              <X className="h-3.5 w-3.5" /> Reject
                            </button>
                          </>
                        )}
                        {l.status === 'approved' && !l.actualDeparture && (
                          <button type="button" onClick={() => logMovement(l.id, 'depart')} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
                            <LogOut className="h-3.5 w-3.5" /> Depart
                          </button>
                        )}
                        {l.status === 'approved' && !l.actualReturn && (
                          <button type="button" onClick={() => logMovement(l.id, 'return')} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded bg-teal-700 hover:bg-teal-800 text-white">
                            <LogIn className="h-3.5 w-3.5" /> Returned
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Submit Leave / Outpass Request" maxWidth="max-w-md">
        <form onSubmit={submitRequest} className="space-y-3.5">
          {!isStudent && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Student *</label>
              <select required value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select hostel student...</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} (Rm {s.roomNumber})</option>)}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Type</label>
              <select value={form.leaveType} onChange={(e) => setForm({ ...form, leaveType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="outpass">Day Outpass</option>
                <option value="leave">Overnight Leave</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Destination *</label>
              <input required value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Reason *</label>
            <textarea required rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Planned Departure *</label>
              <input required type="datetime-local" value={form.departurePlanned} onChange={(e) => setForm({ ...form, departurePlanned: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Expected Return *</label>
              <input required type="datetime-local" value={form.returnPlanned} onChange={(e) => setForm({ ...form, returnPlanned: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Submit Request</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
