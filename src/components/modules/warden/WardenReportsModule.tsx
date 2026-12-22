import { AlertTriangle, CheckCircle2, Download, FileText, Megaphone, Plus, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api.ts';
import { exportTableToPdf } from '../../../lib/exportReports.ts';
import { isAdminRoleKey } from '../../../shared/rbac.ts';
import type { HostelMessageRecord, HostelRecord, UserSession, WardenDailyReportRecord } from '../../../shared/types.ts';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Modal } from '../../ui/Modal.tsx';

export function WardenReportsModule({ user, schoolName }: { user: UserSession; schoolName: string }) {
  const isAdmin = isAdminRoleKey(user.roleKey);
  const [tab, setTab] = useState<'reports' | 'comms'>('reports');
  const [reports, setReports] = useState<WardenDailyReportRecord[]>([]);
  const [messages, setMessages] = useState<HostelMessageRecord[]>([]);
  const [hostels, setHostels] = useState<HostelRecord[]>([]);
  const [reportModal, setReportModal] = useState(false);
  const [msgModal, setMsgModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rForm, setRForm] = useState({
    hostelId: '',
    reportDate: new Date().toISOString().slice(0, 10),
    morningSummary: '',
    eveningSummary: '',
    nightRollCallSummary: '',
    studentsOnLeaveCount: '0',
    absentCount: '0',
    incidentsSummary: '',
    healthConcerns: '',
    cleanlinessStatus: 'Good',
    maintenanceIssues: '',
    observations: '',
    submitNow: true,
  });
  const [mForm, setMForm] = useState({
    hostelId: '',
    recipientType: 'student_group',
    subject: '',
    body: '',
    isEmergency: false,
  });

  async function load() {
    const [reps, msgs, hs] = await Promise.all([
      apiRequest<WardenDailyReportRecord[]>('/api/warden/reports'),
      apiRequest<HostelMessageRecord[]>('/api/warden/messages'),
      apiRequest<HostelRecord[]>('/api/warden/hostels'),
    ]);
    setReports(reps);
    setMessages(msgs);
    setHostels(hs);
    if (hs[0]) {
      setRForm((f) => ({ ...f, hostelId: f.hostelId || String(hs[0].id) }));
      setMForm((f) => ({ ...f, hostelId: f.hostelId || String(hs[0].id) }));
    }
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Unable to load reports.'));
  }, []);

  async function saveReport(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/warden/reports', {
        method: 'POST',
        body: JSON.stringify({
          ...rForm,
          hostelId: Number(rForm.hostelId),
          studentsOnLeaveCount: Number(rForm.studentsOnLeaveCount),
          absentCount: Number(rForm.absentCount),
        }),
      });
      setReportModal(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save daily report.');
    }
  }

  async function reviewReport(id: number) {
    await apiRequest(`/api/warden/reports/${id}/review`, { method: 'PATCH' });
    await load();
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/warden/messages', {
        method: 'POST',
        body: JSON.stringify({
          ...mForm,
          hostelId: mForm.hostelId ? Number(mForm.hostelId) : null,
        }),
      });
      setMsgModal(false);
      setMForm((f) => ({ ...f, subject: '', body: '', isEmergency: false }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          <button type="button" onClick={() => setTab('reports')} className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === 'reports' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Daily Warden Reports</button>
          <button type="button" onClick={() => setTab('comms')} className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === 'comms' ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Announcements &amp; Alerts</button>
        </div>

        <div className="flex flex-wrap gap-2">
          {tab === 'reports' && reports.length > 0 && (
            <button
              type="button"
              onClick={() =>
                exportTableToPdf(
                  'Daily Warden Reports',
                  ['Date', 'Hostel', 'Leave', 'Absent', 'Cleanliness', 'Status', 'Submitted By'],
                  reports.map((r) => [r.reportDate, r.hostelName || '', r.studentsOnLeaveCount, r.absentCount, r.cleanlinessStatus, r.status, r.submittedByName]),
                  schoolName,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Export PDF
            </button>
          )}
          <button type="button" onClick={() => setReportModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
            <Plus className="h-4 w-4" /> New Daily Report
          </button>
          <button type="button" onClick={() => setMsgModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">
            <Send className="h-4 w-4" /> Send Notice / Alert
          </button>
        </div>
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'reports' ? (
        reports.length === 0 ? (
          <EmptyState icon={FileText} title="No daily warden reports submitted yet." description="Submit end-of-day summaries covering roll call, leaves, incidents, health, cleanliness, and maintenance." />
        ) : (
          <div className="space-y-4">
            {reports.map((r) => (
              <div key={r.id} className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-slate-900 dark:text-white">
                      {r.hostelName} — {r.reportDate}
                    </h3>
                    <p className="text-xs text-slate-500">Submitted by {r.submittedByName} · Leave: {r.studentsOnLeaveCount} · Absent: {r.absentCount}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-semibold capitalize ${r.status === 'reviewed' ? 'text-emerald-700 dark:text-emerald-400' : 'text-blue-700 dark:text-blue-400'}`}>
                      {r.status}
                    </span>
                    {isAdmin && r.status === 'submitted' && (
                      <button type="button" onClick={() => reviewReport(r.id)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-emerald-700 text-white hover:bg-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Reviewed
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div><strong className="text-slate-600 dark:text-slate-300">Morning:</strong> {r.morningSummary || '—'}</div>
                  <div><strong className="text-slate-600 dark:text-slate-300">Evening:</strong> {r.eveningSummary || '—'}</div>
                  <div><strong className="text-slate-600 dark:text-slate-300">Night Roll Call:</strong> {r.nightRollCallSummary || '—'}</div>
                  <div><strong className="text-slate-600 dark:text-slate-300">Incidents:</strong> {r.incidentsSummary || 'None'}</div>
                  <div><strong className="text-slate-600 dark:text-slate-300">Health Concerns:</strong> {r.healthConcerns || 'None'}</div>
                  <div><strong className="text-slate-600 dark:text-slate-300">Cleanliness:</strong> {r.cleanlinessStatus || '—'}</div>
                </div>
                {(r.maintenanceIssues || r.observations) && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {r.maintenanceIssues ? `Maintenance: ${r.maintenanceIssues}. ` : ''}
                    {r.observations ? `Observations: ${r.observations}` : ''}
                  </p>
                )}
              </div>
            ))}
          </div>
        )
      ) : messages.length === 0 ? (
        <EmptyState icon={Megaphone} title="No hostel notices or messages yet." description="Send announcements to assigned students, authorized messages to parents, or emergency alerts to the Principal." />
      ) : (
        <div className="space-y-3">
          {messages.map((m) => (
            <div key={m.id} className={`p-4 rounded-xl border ${m.isEmergency ? 'bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-900' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    {m.isEmergency && <AlertTriangle className="h-3.5 w-3.5 text-red-600" />}
                    <span className="font-semibold uppercase text-blue-700 dark:text-blue-400">{m.recipientType.replace('_', ' ')}</span>
                    <span className="text-slate-400">· {m.channel.replace('_', ' ')}</span>
                  </div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white mt-0.5">{m.subject}</h4>
                </div>
                <span className="font-mono text-[11px] text-slate-400 shrink-0">{new Date(m.createdAt).toLocaleString()}</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 mt-1.5">{m.body}</p>
              <p className="text-[11px] text-slate-500 mt-1.5">From {m.senderName} {m.hostelName ? `· ${m.hostelName}` : ''}</p>
            </div>
          ))}
        </div>
      )}

      <Modal open={reportModal} onClose={() => setReportModal(false)} title="Submit Daily Warden Report" maxWidth="max-w-xl">
        <form onSubmit={saveReport} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Hostel *</label>
              <select required value={rForm.hostelId} onChange={(e) => setRForm({ ...rForm, hostelId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Date *</label>
              <input required type="date" value={rForm.reportDate} onChange={(e) => setRForm({ ...rForm, reportDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Students on Leave</label>
              <input type="number" min={0} value={rForm.studentsOnLeaveCount} onChange={(e) => setRForm({ ...rForm, studentsOnLeaveCount: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Absent Count</label>
              <input type="number" min={0} value={rForm.absentCount} onChange={(e) => setRForm({ ...rForm, absentCount: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input placeholder="Morning attendance..." value={rForm.morningSummary} onChange={(e) => setRForm({ ...rForm, morningSummary: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            <input placeholder="Evening attendance..." value={rForm.eveningSummary} onChange={(e) => setRForm({ ...rForm, eveningSummary: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            <input placeholder="Night roll call..." value={rForm.nightRollCallSummary} onChange={(e) => setRForm({ ...rForm, nightRollCallSummary: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="Hostel incidents summary" value={rForm.incidentsSummary} onChange={(e) => setRForm({ ...rForm, incidentsSummary: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            <input placeholder="Health concerns" value={rForm.healthConcerns} onChange={(e) => setRForm({ ...rForm, healthConcerns: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            <input placeholder="Cleanliness status" value={rForm.cleanlinessStatus} onChange={(e) => setRForm({ ...rForm, cleanlinessStatus: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            <input placeholder="Maintenance issues" value={rForm.maintenanceIssues} onChange={(e) => setRForm({ ...rForm, maintenanceIssues: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
          </div>
          <textarea rows={2} placeholder="Important observations for Principal / Administrator..." value={rForm.observations} onChange={(e) => setRForm({ ...rForm, observations: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReportModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Submit to Principal &amp; Admin</button>
          </div>
        </form>
      </Modal>

      <Modal open={msgModal} onClose={() => setMsgModal(false)} title="Send Hostel Announcement / Alert" maxWidth="max-w-md">
        <form onSubmit={sendMessage} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Hostel</label>
              <select value={mForm.hostelId} onChange={(e) => setMForm({ ...mForm, hostelId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Recipient</label>
              <select value={mForm.recipientType} onChange={(e) => setMForm({ ...mForm, recipientType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="student_group">Assigned Students</option>
                <option value="parent">Parents (Authorized Channel)</option>
                <option value="principal">Principal</option>
                <option value="admin">School Administrators</option>
                <option value="warden">Hostel Wardens</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Subject *</label>
            <input required value={mForm.subject} onChange={(e) => setMForm({ ...mForm, subject: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Message *</label>
            <textarea required rows={3} value={mForm.body} onChange={(e) => setMForm({ ...mForm, body: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <label className="flex items-center gap-2 text-xs text-red-700 dark:text-red-400 cursor-pointer font-medium">
            <input type="checkbox" checked={mForm.isEmergency} onChange={(e) => setMForm({ ...mForm, isEmergency: e.target.checked })} />
            <span>Emergency Alert (immediately notifies Principal &amp; Administrators)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMsgModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">Send Message</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
