import { BookOpen, ExternalLink, FileUp, FolderOpen, Paperclip, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, uploadFileRecord } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import { safeUrl } from '../../shared/validators.ts';
import type {
  ClassworkItem,
  HomeworkItem,
  HomeworkSubmission,
  SchoolClass,
  Subject,
  UserSession,
} from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

interface ResourceItem {
  id: number;
  title: string;
  description: string;
  resourceUrl: string;
  classId: number | null;
  className: string | null;
  subjectId: number | null;
  subjectName: string | null;
  createdByName: string;
  createdAt: string;
}

export function LearningModule({ user }: { user: UserSession }) {
  const isStudent = user.roleKey === 'student';
  const canCreate = !isStudent && hasPermission(user.permissions, 'learning', 'write');

  const [tab, setTab] = useState<'classwork' | 'homework' | 'resources'>('homework');
  const [classwork, setClasswork] = useState<ClassworkItem[]>([]);
  const [homework, setHomework] = useState<HomeworkItem[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const [modal, setModal] = useState<'classwork' | 'homework' | 'resource' | null>(null);
  const [submitModal, setSubmitModal] = useState<HomeworkItem | null>(null);
  const [subsModal, setSubsModal] = useState<{ item: HomeworkItem; subs: HomeworkSubmission[] } | null>(null);
  const [noteEdits, setNoteEdits] = useState<Record<number, string>>({});

  const [cwForm, setCwForm] = useState({ title: '', instructions: '', classId: '', subjectId: '' });
  const [hwForm, setHwForm] = useState({ title: '', instructions: '', classId: '', subjectId: '', dueDate: '', maxMarks: 10 });
  const [resForm, setResForm] = useState({ title: '', description: '', resourceUrl: '', classId: '', subjectId: '' });
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [cw, hw, rs] = await Promise.all([
        apiRequest<ClassworkItem[]>('/api/classwork'),
        apiRequest<HomeworkItem[]>('/api/homework'),
        apiRequest<ResourceItem[]>('/api/resources'),
      ]);
      setClasswork(cw);
      setHomework(hw);
      setResources(rs);
      const notes: Record<number, string> = {};
      cw.forEach((c) => { notes[c.id] = c.personalNote || ''; });
      setNoteEdits(notes);
      if (canCreate) {
        const [cls, sub] = await Promise.all([
          apiRequest<SchoolClass[]>('/api/classes'),
          apiRequest<Subject[]>('/api/subjects'),
        ]);
        setClasses(cls);
        setSubjects(sub);
      }
    } catch {
      // keep empty
    }
  }, [canCreate]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function createClasswork(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const resp = await apiRequest<{ id: number }>('/api/classwork', {
        method: 'POST',
        body: JSON.stringify({ ...cwForm, classId: Number(cwForm.classId), subjectId: cwForm.subjectId ? Number(cwForm.subjectId) : null }),
      });
      if (pendingFile) await uploadFileRecord(pendingFile, 'classwork', resp.id);
      setPendingFile(null);
      setModal(null);
      setCwForm({ title: '', instructions: '', classId: '', subjectId: '' });
      setNotice('Classwork published.');
      loadAll();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to publish classwork.'); }
  }

  async function createHomework(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const resp = await apiRequest<{ id: number }>('/api/homework', {
        method: 'POST',
        body: JSON.stringify({ ...hwForm, classId: Number(hwForm.classId), subjectId: hwForm.subjectId ? Number(hwForm.subjectId) : null, maxMarks: Number(hwForm.maxMarks) }),
      });
      if (pendingFile) await uploadFileRecord(pendingFile, 'homework', resp.id);
      setPendingFile(null);
      setModal(null);
      setHwForm({ title: '', instructions: '', classId: '', subjectId: '', dueDate: '', maxMarks: 10 });
      setNotice('Homework assigned.');
      loadAll();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to assign homework.'); }
  }

  async function createResource(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/resources', {
        method: 'POST',
        body: JSON.stringify({ ...resForm, classId: resForm.classId ? Number(resForm.classId) : null, subjectId: resForm.subjectId ? Number(resForm.subjectId) : null }),
      });
      setModal(null);
      setResForm({ title: '', description: '', resourceUrl: '', classId: '', subjectId: '' });
      setNotice('Learning resource shared.');
      loadAll();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save resource.'); }
  }

  async function submitHomework(e: React.FormEvent) {
    e.preventDefault();
    if (!submitModal) return;
    setError('');
    try {
      const resp = await apiRequest<{ id: number }>(`/api/homework/${submitModal.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answerText }),
      });
      if (pendingFile) await uploadFileRecord(pendingFile, 'submission', resp.id);
      setPendingFile(null);
      setAnswerText('');
      setSubmitModal(null);
      setNotice('Homework submitted.');
      loadAll();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to submit homework.'); }
  }

  async function openSubmissions(item: HomeworkItem) {
    const subs = await apiRequest<HomeworkSubmission[]>(`/api/homework/${item.id}/submissions`);
    setSubsModal({ item, subs });
  }

  async function gradeSubmission(subId: number, marks: string, feedback: string) {
    await apiRequest(`/api/submissions/${subId}/grade`, {
      method: 'PATCH',
      body: JSON.stringify({ marks: marks === '' ? null : Number(marks), feedback, status: 'graded' }),
    });
    if (subsModal) {
      const subs = await apiRequest<HomeworkSubmission[]>(`/api/homework/${subsModal.item.id}/submissions`);
      setSubsModal({ item: subsModal.item, subs });
    }
    loadAll();
  }

  async function savePersonalNote(cwId: number) {
    await apiRequest(`/api/classwork/${cwId}/note`, { method: 'POST', body: JSON.stringify({ noteText: noteEdits[cwId] || '' }) });
    setNotice('Personal note saved.');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Classwork & Homework</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isStudent ? 'Review lesson notes, submit homework with attachments, and access shared resources.' : 'Publish lessons, assign homework, review submissions, and share learning materials.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['homework', 'classwork', 'resources'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 text-sm font-medium rounded-md capitalize ${tab === t ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>{t}</button>
            ))}
          </div>
          {canCreate && (
            <button type="button" onClick={() => { setPendingFile(null); setModal(tab === 'resources' ? 'resource' : tab); }} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">
              <Plus className="h-4 w-4" /> New {tab === 'resources' ? 'Resource' : tab === 'classwork' ? 'Classwork' : 'Homework'}
            </button>
          )}
        </div>
      </div>

      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">{notice}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'homework' && (homework.length === 0 ? (
        <EmptyState icon={BookOpen} title="No homework assignments" description={isStudent ? 'When your teachers assign homework, it will appear here with due dates and submission upload.' : 'Assign homework to classes with due dates, marks, and optional PDF or worksheet attachments.'} actionLabel={canCreate ? 'Assign Homework' : undefined} onAction={canCreate ? () => setModal('homework') : undefined} />
      ) : (
        <div className="grid gap-4">
          {homework.map((hw) => (
            <div key={hw.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">{hw.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {hw.className}{hw.subjectName ? ` · ${hw.subjectName}` : ''} · Due <span className="font-mono">{hw.dueDate}</span> · Max {hw.maxMarks} marks
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isStudent ? (
                    <button type="button" onClick={() => { setSubmitModal(hw); setAnswerText(hw.mySubmission?.answerText || ''); setPendingFile(null); }} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-medium hover:bg-blue-800">
                      <FileUp className="h-3.5 w-3.5" /> {hw.mySubmission ? 'Update Submission' : 'Submit Work'}
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => openSubmissions(hw)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
                        Submissions ({hw.submissionCount || 0})
                      </button>
                      {canCreate && (
                        <button type="button" onClick={async () => { await apiRequest(`/api/homework/${hw.id}`, { method: 'DELETE' }); loadAll(); }} className="p-1.5 text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                      )}
                    </>
                  )}
                </div>
              </div>
              {hw.instructions && <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{hw.instructions}</p>}
              {hw.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {hw.attachments.map((att) => (
                    <a key={att.id} href={`/api/files/${att.id}`} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs text-blue-700 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800">
                      <Paperclip className="h-3.5 w-3.5" /> {att.originalName}
                    </a>
                  ))}
                </div>
              )}
              {isStudent && hw.mySubmission && (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-xs space-y-1">
                  <p className="font-semibold capitalize text-slate-900 dark:text-white">
                    Submission Status: {hw.mySubmission.status}{hw.mySubmission.marks !== null ? ` · Marks: ${hw.mySubmission.marks}/${hw.maxMarks}` : ''}
                  </p>
                  {hw.mySubmission.feedback && <p className="text-slate-600 dark:text-slate-300">Feedback: {hw.mySubmission.feedback}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}

      {tab === 'classwork' && (classwork.length === 0 ? (
        <EmptyState icon={BookOpen} title="No classwork posted yet" description="Daily lesson summaries and lecture materials will appear here." actionLabel={canCreate ? 'Post Classwork' : undefined} onAction={canCreate ? () => setModal('classwork') : undefined} />
      ) : (
        <div className="grid gap-4">
          {classwork.map((cw) => (
            <div key={cw.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white">{cw.title}</h3>
                  <p className="text-xs text-slate-500">{cw.className}{cw.subjectName ? ` · ${cw.subjectName}` : ''} · By {cw.teacherName}</p>
                </div>
                {canCreate && <button type="button" onClick={async () => { await apiRequest(`/api/classwork/${cw.id}`, { method: 'DELETE' }); loadAll(); }} className="text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
              </div>
              {cw.instructions && <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{cw.instructions}</p>}
              {cw.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {cw.attachments.map((att) => (
                    <a key={att.id} href={`/api/files/${att.id}`} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs text-blue-700 dark:text-blue-400"><Paperclip className="h-3.5 w-3.5" /> {att.originalName}</a>
                  ))}
                </div>
              )}
              {isStudent && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <label className="text-xs font-medium text-slate-500">My Personal Note</label>
                  <div className="flex gap-2">
                    <input value={noteEdits[cw.id] || ''} onChange={(e) => setNoteEdits({ ...noteEdits, [cw.id]: e.target.value })} placeholder="Add your study takeaway..." className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs" />
                    <button type="button" onClick={() => savePersonalNote(cw.id)} className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-700 text-white text-xs font-medium">Save Note</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}

      {tab === 'resources' && (resources.length === 0 ? (
        <EmptyState icon={FolderOpen} title="No shared learning resources" description="Add reference links, reading guides, or study material for your classes." actionLabel={canCreate ? 'Add Resource' : undefined} onAction={canCreate ? () => setModal('resource') : undefined} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {resources.map((r) => {
            const href = safeUrl(r.resourceUrl);
            return (
              <div key={r.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-slate-900 dark:text-white">{r.title}</h3>
                  {canCreate && <button type="button" onClick={async () => { await apiRequest(`/api/resources/${r.id}`, { method: 'DELETE' }); loadAll(); }} className="text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
                </div>
                <p className="text-xs text-slate-500">{[r.className, r.subjectName].filter(Boolean).join(' · ') || 'General'}</p>
                {r.description && <p className="text-sm text-slate-600 dark:text-slate-300">{r.description}</p>}
                {href && (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
                    Open Resource <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {/* Create Classwork / Homework / Resource */}
      <Modal open={modal === 'classwork'} title="Publish Classwork" onClose={() => setModal(null)}>
        <form onSubmit={createClasswork} className="space-y-4">
          <input required placeholder="Lesson title" value={cwForm.title} onChange={(e) => setCwForm({ ...cwForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <select required value={cwForm.classId} onChange={(e) => setCwForm({ ...cwForm, classId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Select class</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select value={cwForm.subjectId} onChange={(e) => setCwForm({ ...cwForm, subjectId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Subject (optional)</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </div>
          <textarea rows={4} placeholder="Instructions or notes" value={cwForm.instructions} onChange={(e) => setCwForm({ ...cwForm, instructions: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <input type="file" onChange={(e) => setPendingFile(e.target.files?.[0] || null)} className="text-xs text-slate-500" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Publish</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'homework'} title="Assign Homework" onClose={() => setModal(null)}>
        <form onSubmit={createHomework} className="space-y-4">
          <input required placeholder="Assignment title" value={hwForm.title} onChange={(e) => setHwForm({ ...hwForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <select required value={hwForm.classId} onChange={(e) => setHwForm({ ...hwForm, classId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Select class</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select value={hwForm.subjectId} onChange={(e) => setHwForm({ ...hwForm, subjectId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Subject (optional)</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <input type="date" required value={hwForm.dueDate} onChange={(e) => setHwForm({ ...hwForm, dueDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="number" min={1} value={hwForm.maxMarks} onChange={(e) => setHwForm({ ...hwForm, maxMarks: Number(e.target.value) })} placeholder="Max marks" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <textarea rows={4} placeholder="Instructions" value={hwForm.instructions} onChange={(e) => setHwForm({ ...hwForm, instructions: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <input type="file" onChange={(e) => setPendingFile(e.target.files?.[0] || null)} className="text-xs text-slate-500" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Assign</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'resource'} title="Add Learning Resource" onClose={() => setModal(null)}>
        <form onSubmit={createResource} className="space-y-4">
          <input required placeholder="Resource title" value={resForm.title} onChange={(e) => setResForm({ ...resForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <input type="url" placeholder="https://..." value={resForm.resourceUrl} onChange={(e) => setResForm({ ...resForm, resourceUrl: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <select value={resForm.classId} onChange={(e) => setResForm({ ...resForm, classId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">All classes</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select value={resForm.subjectId} onChange={(e) => setResForm({ ...resForm, subjectId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">General</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </div>
          <textarea rows={3} placeholder="Description" value={resForm.description} onChange={(e) => setResForm({ ...resForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Save Resource</button></div>
        </form>
      </Modal>

      {/* Student Homework Submission */}
      <Modal open={Boolean(submitModal)} title={`Submit Homework — ${submitModal?.title || ''}`} onClose={() => setSubmitModal(null)}>
        <form onSubmit={submitHomework} className="space-y-4">
          <textarea rows={5} placeholder="Write your answer or summary here..." value={answerText} onChange={(e) => setAnswerText(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Attach File (PDF, Image, Document)</label>
            <input type="file" onChange={(e) => setPendingFile(e.target.files?.[0] || null)} className="text-xs text-slate-500" />
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setSubmitModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Submit</button></div>
        </form>
      </Modal>

      {/* Teacher Review Submissions */}
      <Modal open={Boolean(subsModal)} title={`Submissions — ${subsModal?.item.title || ''}`} onClose={() => setSubsModal(null)} maxWidth="max-w-2xl">
        <div className="space-y-4">
          {!subsModal || subsModal.subs.length === 0 ? (
            <p className="text-sm text-slate-500">No student submissions received yet.</p>
          ) : (
            subsModal.subs.map((sub) => (
              <SubmissionCard key={sub.id} sub={sub} maxMarks={subsModal.item.maxMarks} onGrade={gradeSubmission} />
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}

function SubmissionCard({ sub, maxMarks, onGrade }: { sub: HomeworkSubmission; maxMarks: number; onGrade: (id: number, marks: string, feedback: string) => void }) {
  const [marks, setMarks] = useState(sub.marks === null ? '' : String(sub.marks));
  const [feedback, setFeedback] = useState(sub.feedback || '');
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-2.5 text-sm">
      <div className="flex items-center justify-between">
        <p className="font-semibold">{sub.studentName} <span className="font-mono text-xs text-slate-400">({sub.admissionNo})</span></p>
        <span className="text-xs capitalize text-slate-500">{sub.status}</span>
      </div>
      {sub.answerText && <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{sub.answerText}</p>}
      {sub.attachments.map((att) => (
        <a key={att.id} href={`/api/files/${att.id}`} className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline mr-3">
          <Paperclip className="h-3.5 w-3.5" /> {att.originalName}
        </a>
      ))}
      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        <input type="number" step="0.5" min={0} max={maxMarks} value={marks} onChange={(e) => setMarks(e.target.value)} placeholder={`Marks / ${maxMarks}`} className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs" />
        <input value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Feedback for student" className="flex-1 min-w-[160px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs" />
        <button type="button" onClick={() => onGrade(sub.id, marks, feedback)} className="px-3 py-1 rounded bg-emerald-700 text-white text-xs font-medium">Save Grade</button>
      </div>
    </div>
  );
}
