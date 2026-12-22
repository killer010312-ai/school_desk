import { Check, LogIn, LogOut, Plus, UserCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api.ts';
import type { HostelStudentRecord, HostelVisitorRecord } from '../../../shared/types.ts';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Modal } from '../../ui/Modal.tsx';

export function HostelVisitorsModule() {
  const [visitors, setVisitors] = useState<HostelVisitorRecord[]>([]);
  const [students, setStudents] = useState<HostelStudentRecord[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ studentId: '', visitorName: '', phone: '', relation: 'Parent', purpose: '', badgeNo: '', notes: '' });

  async function load() {
    const [vis, stus] = await Promise.all([
      apiRequest<HostelVisitorRecord[]>('/api/warden/visitors'),
      apiRequest<HostelStudentRecord[]>('/api/warden/students'),
    ]);
    setVisitors(vis);
    setStudents(stus);
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Unable to load visitor register.'));
  }, []);

  async function registerVisitor(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/warden/visitors', {
        method: 'POST',
        body: JSON.stringify({ ...form, studentId: Number(form.studentId) }),
      });
      setModalOpen(false);
      setForm({ studentId: '', visitorName: '', phone: '', relation: 'Parent', purpose: '', badgeNo: '', notes: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register visitor.');
    }
  }

  async function updateStatus(id: number, status: string) {
    await apiRequest(`/api/warden/visitors/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Hostel Visitor Register</h2>
          <p className="text-xs text-slate-500">Approve visitors and log entry and exit times for assigned students.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (students[0]) setForm((f) => ({ ...f, studentId: String(students[0].id) }));
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
        >
          <Plus className="h-4 w-4" />
          Register Visitor
        </button>
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">{error}</div>}

      {visitors.length === 0 ? (
        <EmptyState icon={UserCheck} title="No hostel visitors registered yet." description="Visitors requesting access to hostel residents will appear here." />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Visitor</th>
                <th className="py-3 px-4">Student Visited</th>
                <th className="py-3 px-4">Purpose</th>
                <th className="py-3 px-4">Entry / Exit</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visitors.map((v) => (
                <tr key={v.id}>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900 dark:text-white">{v.visitorName}</p>
                    <p className="text-xs font-mono text-slate-500">{v.phone || '—'} · {v.relation}</p>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <p className="font-medium text-slate-900 dark:text-white">{v.studentName}</p>
                    <p className="text-slate-500">{v.hostelName} {v.roomNumber ? `· Rm ${v.roomNumber}` : ''}</p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{v.purpose || '—'}</td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-500">
                    <p>In: {v.checkInAt ? new Date(v.checkInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</p>
                    <p>Out: {v.checkOutAt ? new Date(v.checkOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</p>
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold capitalize">{v.status.replace('_', ' ')}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {v.status === 'pending' && (
                        <>
                          <button type="button" onClick={() => updateStatus(v.id, 'approved')} className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded bg-emerald-700 text-white">
                            <Check className="h-3.5 w-3.5" /> Approve
                          </button>
                          <button type="button" onClick={() => updateStatus(v.id, 'rejected')} className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded bg-red-50 text-red-700 border border-red-200">
                            <X className="h-3.5 w-3.5" /> Reject
                          </button>
                        </>
                      )}
                      {v.status === 'approved' && (
                        <button type="button" onClick={() => updateStatus(v.id, 'checked_in')} className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded bg-blue-700 text-white">
                          <LogIn className="h-3.5 w-3.5" /> Check In
                        </button>
                      )}
                      {v.status === 'checked_in' && (
                        <button type="button" onClick={() => updateStatus(v.id, 'checked_out')} className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded bg-teal-700 text-white">
                          <LogOut className="h-3.5 w-3.5" /> Check Out
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Register Hostel Visitor" maxWidth="max-w-md">
        <form onSubmit={registerVisitor} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Student Being Visited *</label>
            <select required value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">Select student...</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} (Rm {s.roomNumber})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Visitor Name *</label>
              <input required value={form.visitorName} onChange={(e) => setForm({ ...form, visitorName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Phone *</label>
              <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Relation</label>
              <input value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Badge No</label>
              <input value={form.badgeNo} onChange={(e) => setForm({ ...form, badgeNo: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Purpose *</label>
            <input required value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Register</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
