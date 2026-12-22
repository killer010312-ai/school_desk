import { AlertOctagon, FileWarning, Lock, Paperclip, Plus, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, getAuthToken } from '../../../lib/api.ts';
import type {
  HostelComplaintCategory,
  HostelComplaintRecord,
  HostelIncidentRecord,
  HostelRecord,
  HostelStudentRecord,
  UserSession,
} from '../../../shared/types.ts';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Modal } from '../../ui/Modal.tsx';

export function HostelComplaintsModule({ user }: { user: UserSession }) {
  const isStudent = user.roleKey === 'student';
  const [tab, setTab] = useState<'complaints' | 'incidents'>('complaints');
  const [complaints, setComplaints] = useState<HostelComplaintRecord[]>([]);
  const [incidents, setIncidents] = useState<HostelIncidentRecord[]>([]);
  const [hostels, setHostels] = useState<HostelRecord[]>([]);
  const [students, setStudents] = useState<HostelStudentRecord[]>([]);
  const [complaintModal, setComplaintModal] = useState(false);
  const [incidentModal, setIncidentModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingFor, setUploadingFor] = useState<number | null>(null);

  const [cForm, setCForm] = useState({
    hostelId: '',
    studentId: '',
    category: 'room' as HostelComplaintCategory,
    title: '',
    description: '',
    priority: 'medium',
  });
  const [iForm, setIForm] = useState({
    hostelId: '',
    studentId: '',
    title: '',
    description: '',
    incidentDate: new Date().toISOString().slice(0, 10),
    severity: 'medium',
    isConfidential: false,
    escalatedToPrincipal: false,
    actionTaken: '',
  });

  async function load() {
    setError(null);
    const comps = await apiRequest<HostelComplaintRecord[]>('/api/warden/complaints');
    setComplaints(comps);
    if (!isStudent) {
      const [hs, stus, incs] = await Promise.all([
        apiRequest<HostelRecord[]>('/api/warden/hostels'),
        apiRequest<HostelStudentRecord[]>('/api/warden/students'),
        apiRequest<HostelIncidentRecord[]>('/api/warden/incidents'),
      ]);
      setHostels(hs);
      setStudents(stus);
      setIncidents(incs);
      if (hs[0]) {
        setCForm((f) => ({ ...f, hostelId: f.hostelId || String(hs[0].id) }));
        setIForm((f) => ({ ...f, hostelId: f.hostelId || String(hs[0].id) }));
      }
    }
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Unable to load complaints.'));
  }, []);

  async function submitComplaint(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/warden/complaints', {
        method: 'POST',
        body: JSON.stringify({
          ...cForm,
          hostelId: cForm.hostelId ? Number(cForm.hostelId) : undefined,
          studentId: isStudent ? undefined : cForm.studentId ? Number(cForm.studentId) : null,
        }),
      });
      setComplaintModal(false);
      setCForm((f) => ({ ...f, title: '', description: '' }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit complaint.');
    }
  }

  async function updateComplaint(id: number, status: string, escalate = false) {
    await apiRequest(`/api/warden/complaints/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, escalatedToAdmin: escalate }),
    });
    await load();
  }

  async function submitIncident(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/warden/incidents', {
        method: 'POST',
        body: JSON.stringify({
          ...iForm,
          hostelId: Number(iForm.hostelId),
          studentId: iForm.studentId ? Number(iForm.studentId) : null,
        }),
      });
      setIncidentModal(false);
      setIForm((f) => ({ ...f, title: '', description: '', actionTaken: '', isConfidential: false, escalatedToPrincipal: false }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log incident.');
    }
  }

  async function attachFile(incidentId: number, file: File) {
    setUploadingFor(incidentId);
    try {
      const reader = new FileReader();
      const base64Data = await new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('File read failed'));
        reader.readAsDataURL(file);
      });
      await apiRequest('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({
          originalName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          entityType: 'hostel_incident',
          entityId: incidentId,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach file.');
    } finally {
      setUploadingFor(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('complaints')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === 'complaints' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
          >
            Student Complaints
          </button>
          {!isStudent && (
            <button
              type="button"
              onClick={() => setTab('incidents')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === 'incidents' ? 'bg-white dark:bg-slate-900 text-red-700 dark:text-red-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Disciplinary Incidents
            </button>
          )}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setComplaintModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            <Plus className="h-4 w-4" />
            New Complaint
          </button>
          {!isStudent && (
            <button
              type="button"
              onClick={() => setIncidentModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg"
            >
              <AlertOctagon className="h-4 w-4" />
              Log Incident
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'complaints' ? (
        complaints.length === 0 ? (
          <EmptyState icon={FileWarning} title="No complaints recorded." description="Categorized complaints covering food, room, sanitation, health, bullying, and safety appear here." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {complaints.map((c) => (
              <div key={c.id} className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">
                      {c.category} · {c.priority}
                    </span>
                    <h3 className="font-display font-bold text-slate-900 dark:text-white mt-0.5">{c.title}</h3>
                  </div>
                  <span className="text-xs font-semibold capitalize text-slate-600 dark:text-slate-300">{c.status.replace('_', ' ')}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{c.description || 'No description provided.'}</p>
                <p className="text-[11px] text-slate-500">
                  {c.hostelName}{c.roomNumber ? ` · Rm ${c.roomNumber}` : ''}{c.studentName ? ` · ${c.studentName}` : ''}
                  {c.escalatedToAdmin ? ' · Escalated to Admin' : ''}
                </p>
                {!isStudent && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {c.status === 'pending' && (
                      <button type="button" onClick={() => updateComplaint(c.id, 'under_review')} className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
                        Mark Under Review
                      </button>
                    )}
                    {c.status !== 'resolved' && (
                      <button type="button" onClick={() => updateComplaint(c.id, 'resolved')} className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800">
                        Resolve
                      </button>
                    )}
                    {!c.escalatedToAdmin && (
                      <button type="button" onClick={() => updateComplaint(c.id, c.status, true)} className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-red-50 text-red-700 border border-red-200 hover:bg-red-100">
                        Escalate to Principal
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : incidents.length === 0 ? (
        <EmptyState icon={ShieldAlert} title="No disciplinary incidents logged." description="Record incidents with severity, attachments, confidentiality protection, and escalation." />
      ) : (
        <div className="space-y-4">
          {incidents.map((inc) => (
            <div key={inc.id} className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-red-700 dark:text-red-400 uppercase">{inc.severity}</span>
                    <span className="text-slate-400">· {inc.incidentDate}</span>
                    {inc.isConfidential && (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                        <Lock className="h-3 w-3" /> Confidential
                      </span>
                    )}
                    {inc.escalatedToPrincipal && (
                      <span className="font-semibold text-red-700 dark:text-red-400">Escalated to Principal</span>
                    )}
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-0.5">{inc.title}</h3>
                </div>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                  <Paperclip className="h-3.5 w-3.5" />
                  {uploadingFor === inc.id ? 'Uploading...' : 'Attach File'}
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) attachFile(inc.id, f);
                    }}
                  />
                </label>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300">{inc.description}</p>
              {inc.actionTaken && <p className="text-xs text-slate-500"><strong>Action taken:</strong> {inc.actionTaken}</p>}
              <p className="text-xs text-slate-500">
                {inc.hostelName}{inc.studentName ? ` · Student: ${inc.studentName}` : ''} · Reported by {inc.reportedByName}
              </p>
              {inc.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {inc.attachments.map((doc) => (
                    <a
                      key={doc.id}
                      href={`/api/files/${doc.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        const token = getAuthToken();
                        fetch(`/api/files/${doc.id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
                          .then((res) => res.blob())
                          .then((blob) => {
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = doc.originalName;
                            a.click();
                            URL.revokeObjectURL(url);
                          });
                      }}
                      className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      <Paperclip className="h-3 w-3" /> {doc.originalName}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={complaintModal} onClose={() => setComplaintModal(false)} title="Submit Hostel Complaint" maxWidth="max-w-md">
        <form onSubmit={submitComplaint} className="space-y-3.5">
          {!isStudent && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Hostel *</label>
                <select required value={cForm.hostelId} onChange={(e) => setCForm({ ...cForm, hostelId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Student (Optional)</label>
                <select value={cForm.studentId} onChange={(e) => setCForm({ ...cForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="">General</option>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
                </select>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Category</label>
              <select value={cForm.category} onChange={(e) => setCForm({ ...cForm, category: e.target.value as HostelComplaintCategory })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="food">Food</option>
                <option value="room">Room</option>
                <option value="sanitation">Sanitation</option>
                <option value="health">Health</option>
                <option value="bullying">Bullying</option>
                <option value="safety">Safety</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Priority</label>
              <select value={cForm.priority} onChange={(e) => setCForm({ ...cForm, priority: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Title *</label>
            <input required value={cForm.title} onChange={(e) => setCForm({ ...cForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Description</label>
            <textarea rows={3} value={cForm.description} onChange={(e) => setCForm({ ...cForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setComplaintModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Submit</button>
          </div>
        </form>
      </Modal>

      <Modal open={incidentModal} onClose={() => setIncidentModal(false)} title="Record Disciplinary Incident" maxWidth="max-w-lg">
        <form onSubmit={submitIncident} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Hostel *</label>
              <select required value={iForm.hostelId} onChange={(e) => setIForm({ ...iForm, hostelId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Student Involved</label>
              <select value={iForm.studentId} onChange={(e) => setIForm({ ...iForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select if applicable...</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Incident Date *</label>
              <input required type="date" value={iForm.incidentDate} onChange={(e) => setIForm({ ...iForm, incidentDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Severity</label>
              <select value={iForm.severity} onChange={(e) => setIForm({ ...iForm, severity: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Incident Title *</label>
            <input required value={iForm.title} onChange={(e) => setIForm({ ...iForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Description *</label>
            <textarea required rows={3} value={iForm.description} onChange={(e) => setIForm({ ...iForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Action Taken</label>
            <input value={iForm.actionTaken} onChange={(e) => setIForm({ ...iForm, actionTaken: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={iForm.isConfidential} onChange={(e) => setIForm({ ...iForm, isConfidential: e.target.checked })} />
              <span>Mark as confidential (restricted to Principal/Admins &amp; authorized wardens)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={iForm.escalatedToPrincipal} onChange={(e) => setIForm({ ...iForm, escalatedToPrincipal: e.target.checked })} />
              <span>Escalate immediately to Principal &amp; Administration</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setIncidentModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg">Save Incident</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
