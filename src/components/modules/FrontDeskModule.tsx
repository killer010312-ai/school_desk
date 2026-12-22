import { LogOut, PhoneIncoming, Plus, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { EnquiryRecord, StudentRecord, UserSession, VisitorRecord } from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

export function FrontDeskModule({ user }: { user: UserSession }) {
  const canWrite = hasPermission(user.permissions, 'frontdesk', 'write');
  const [tab, setTab] = useState<'visitors' | 'enquiries' | 'lookup'>('visitors');
  const [visitors, setVisitors] = useState<VisitorRecord[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [lookup, setLookup] = useState('');
  const [modal, setModal] = useState<'visitor' | 'enquiry' | null>(null);

  const [vForm, setVForm] = useState({ visitorName: '', phone: '', purpose: '', personToMeet: '', badgeNo: '', notes: '' });
  const [eForm, setEForm] = useState({ callerName: '', phone: '', email: '', enquiryType: 'Admission', message: '', followUpDate: '' });

  const loadAll = useCallback(async () => {
    try {
      const [v, e] = await Promise.all([
        apiRequest<VisitorRecord[]>('/api/frontdesk/visitors'),
        apiRequest<EnquiryRecord[]>('/api/frontdesk/enquiries'),
      ]);
      setVisitors(v);
      setEnquiries(e);
      if (hasPermission(user.permissions, 'students', 'read')) {
        setStudents(await apiRequest<StudentRecord[]>('/api/students').catch(() => []));
      }
    } catch {
      // keep empty
    }
  }, [user.permissions]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function saveVisitor(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/frontdesk/visitors', { method: 'POST', body: JSON.stringify(vForm) });
    setModal(null);
    setVForm({ visitorName: '', phone: '', purpose: '', personToMeet: '', badgeNo: '', notes: '' });
    loadAll();
  }

  async function checkoutVisitor(id: number) {
    await apiRequest(`/api/frontdesk/visitors/${id}/checkout`, { method: 'PATCH' });
    loadAll();
  }

  async function saveEnquiry(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/frontdesk/enquiries', { method: 'POST', body: JSON.stringify(eForm) });
    setModal(null);
    setEForm({ callerName: '', phone: '', email: '', enquiryType: 'Admission', message: '', followUpDate: '' });
    loadAll();
  }

  async function updateEnquiryStatus(id: number, status: string) {
    await apiRequest(`/api/frontdesk/enquiries/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    loadAll();
  }

  const filteredStudents = students.filter((s) =>
    `${s.fullName} ${s.admissionNo} ${s.className || ''}`.toLowerCase().includes(lookup.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Reception & Visitors</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Visitor logbook, admission enquiries, and restricted student lookup.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['visitors', 'enquiries', 'lookup'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 text-sm font-medium rounded-md capitalize ${tab === t ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>
                {t === 'lookup' ? 'Student Lookup' : t}
              </button>
            ))}
          </div>
          {canWrite && tab !== 'lookup' && (
            <button type="button" onClick={() => setModal(tab === 'visitors' ? 'visitor' : 'enquiry')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">
              <Plus className="h-4 w-4" /> Log {tab === 'visitors' ? 'Visitor' : 'Enquiry'}
            </button>
          )}
        </div>
      </div>

      {tab === 'visitors' && (visitors.length === 0 ? (
        <EmptyState icon={UserCheck} title="No visitors logged" description="Track campus visitors, meeting hosts, badge numbers, and check-out times." actionLabel={canWrite ? 'Log Visitor' : undefined} onAction={canWrite ? () => setModal('visitor') : undefined} />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
              <tr><th className="px-4 py-3">Visitor</th><th className="px-4 py-3">Purpose</th><th className="px-4 py-3">Meeting</th><th className="px-4 py-3">Badge</th><th className="px-4 py-3">Check In</th><th className="px-4 py-3 text-right">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {visitors.map((v) => (
                <tr key={v.id}>
                  <td className="px-4 py-3 font-medium">{v.visitorName} <span className="text-xs text-slate-400">{v.phone}</span></td>
                  <td className="px-4 py-3">{v.purpose || '—'}</td>
                  <td className="px-4 py-3">{v.personToMeet || '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs">{v.badgeNo || '—'}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{new Date(v.checkInAt).toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">
                    {v.checkOutAt ? (
                      <span className="text-xs text-emerald-700 dark:text-emerald-400">Checked Out</span>
                    ) : canWrite ? (
                      <button type="button" onClick={() => checkoutVisitor(v.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
                        <LogOut className="h-3.5 w-3.5" /> Check Out
                      </button>
                    ) : (
                      <span className="text-xs text-amber-600">On Campus</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {tab === 'enquiries' && (enquiries.length === 0 ? (
        <EmptyState icon={PhoneIncoming} title="No enquiries recorded" description="Log phone or walk-in admission enquiries and schedule follow-up dates." actionLabel={canWrite ? 'Log Enquiry' : undefined} onAction={canWrite ? () => setModal('enquiry') : undefined} />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
              <tr><th className="px-4 py-3">Caller</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Message</th><th className="px-4 py-3">Follow Up</th><th className="px-4 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {enquiries.map((q) => (
                <tr key={q.id}>
                  <td className="px-4 py-3 font-medium">{q.callerName}<div className="text-xs text-slate-400">{q.phone}</div></td>
                  <td className="px-4 py-3">{q.enquiryType}</td>
                  <td className="px-4 py-3 max-w-xs truncate">{q.message || '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs">{q.followUpDate || '—'}</td>
                  <td className="px-4 py-3">
                    <select value={q.status} disabled={!canWrite} onChange={(e) => updateEnquiryStatus(q.id, e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs">
                      <option value="open">Open</option><option value="follow_up">Follow Up</option><option value="resolved">Resolved</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {tab === 'lookup' && (
        <div className="space-y-4">
          <input type="search" value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="Search by student name or admission number..." className="w-full max-w-md rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm" />
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
                <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Admission No</th><th className="px-4 py-3">Class</th><th className="px-4 py-3">Guardian</th><th className="px-4 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredStudents.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No matching students found.</td></tr>
                ) : filteredStudents.map((s) => (
                  <tr key={s.id}><td className="px-4 py-3 font-medium">{s.fullName}</td><td className="px-4 py-3 font-mono text-xs">{s.admissionNo}</td><td className="px-4 py-3">{[s.className, s.sectionName].filter(Boolean).join(' · ') || '—'}</td><td className="px-4 py-3">{s.guardianName || '—'}</td><td className="px-4 py-3 capitalize">{s.status}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modal === 'visitor'} title="Log Campus Visitor" onClose={() => setModal(null)}>
        <form onSubmit={saveVisitor} className="space-y-4">
          <input required placeholder="Visitor full name" value={vForm.visitorName} onChange={(e) => setVForm({ ...vForm, visitorName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="Phone" value={vForm.phone} onChange={(e) => setVForm({ ...vForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input placeholder="Badge No" value={vForm.badgeNo} onChange={(e) => setVForm({ ...vForm, badgeNo: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <input placeholder="Purpose of visit" value={vForm.purpose} onChange={(e) => setVForm({ ...vForm, purpose: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <input placeholder="Person to meet" value={vForm.personToMeet} onChange={(e) => setVForm({ ...vForm, personToMeet: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Check In</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'enquiry'} title="Log Admission / General Enquiry" onClose={() => setModal(null)}>
        <form onSubmit={saveEnquiry} className="space-y-4">
          <input required placeholder="Caller / parent name" value={eForm.callerName} onChange={(e) => setEForm({ ...eForm, callerName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="Phone" value={eForm.phone} onChange={(e) => setEForm({ ...eForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <select value={eForm.enquiryType} onChange={(e) => setEForm({ ...eForm, enquiryType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option>Admission</option><option>General</option><option>Transport</option><option>Fees</option></select>
          </div>
          <input type="email" placeholder="Email (optional)" value={eForm.email} onChange={(e) => setEForm({ ...eForm, email: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <textarea placeholder="Details" rows={3} value={eForm.message} onChange={(e) => setEForm({ ...eForm, message: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <input type="date" value={eForm.followUpDate} onChange={(e) => setEForm({ ...eForm, followUpDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Save Enquiry</button></div>
        </form>
      </Modal>
    </div>
  );
}
