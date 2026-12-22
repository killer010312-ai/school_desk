import { CheckCircle2, ClipboardCheck, Download, Plus, Printer, Send } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { exportTableToPdf } from '../../lib/exportReports.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type {
  Examination,
  MarkEntry,
  SchoolClass,
  StudentRecord,
  Subject,
  TeacherRecord,
  UserSession,
} from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

interface ExamsModuleProps {
  user: UserSession;
  schoolName: string;
}

interface ResultRow {
  id: number;
  examId: number;
  examTitle: string;
  term: string;
  studentId: number;
  studentName: string;
  admissionNo: string;
  rollNo: string;
  className: string;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  overallGrade: string;
  passed: boolean;
  publishedAt: string;
}

export function ExamsModule({ user, schoolName }: ExamsModuleProps) {
  const canWrite = hasPermission(user.permissions, 'exams', 'write') && user.roleKey !== 'student';
  const isStudent = user.roleKey === 'student';

  const [tab, setTab] = useState<'exams' | 'marks' | 'results'>(isStudent ? 'results' : 'exams');
  const [exams, setExams] = useState<Examination[]>([]);
  const [marks, setMarks] = useState<MarkEntry[]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);

  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [examModal, setExamModal] = useState(false);
  const [scheduleModal, setScheduleModal] = useState<Examination | null>(null);
  const [markModal, setMarkModal] = useState(false);
  const [reportCard, setReportCard] = useState<ResultRow | null>(null);

  const [examForm, setExamForm] = useState({ title: '', term: 'Term 1', startDate: '', endDate: '' });
  const [schedForm, setSchedForm] = useState({ classId: '', subjectId: '', examDate: '', startTime: '09:00', endTime: '12:00', roomLabel: '', invigilatorId: '', maxMarks: 100, passMarks: 40 });
  const [markForm, setMarkForm] = useState({ examId: '', studentId: '', subjectId: '', marksObtained: '', maxMarks: 100, passMarks: 40, remarks: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [ex, res] = await Promise.all([
        apiRequest<Examination[]>('/api/exams'),
        apiRequest<ResultRow[]>('/api/results'),
      ]);
      setExams(ex);
      setResults(res);
      if (ex.length > 0 && !selectedExamId) setSelectedExamId(ex[0].id);
      if (!isStudent) {
        const [cls, sub, stu, tea] = await Promise.all([
          apiRequest<SchoolClass[]>('/api/classes'),
          apiRequest<Subject[]>('/api/subjects'),
          apiRequest<StudentRecord[]>('/api/students').catch(() => []),
          apiRequest<TeacherRecord[]>('/api/teachers').catch(() => []),
        ]);
        setClasses(cls);
        setSubjects(sub);
        setStudents(stu);
        setTeachers(tea);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load examination data.');
    }
  }, [isStudent, selectedExamId]);

  const loadMarks = useCallback(async () => {
    try {
      const qs = selectedExamId && !isStudent ? `?examId=${selectedExamId}` : '';
      setMarks(await apiRequest<MarkEntry[]>(`/api/marks${qs}`));
    } catch {
      setMarks([]);
    }
  }, [isStudent, selectedExamId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadMarks();
  }, [loadMarks]);

  async function createExam(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/exams', { method: 'POST', body: JSON.stringify(examForm) });
      setExamModal(false);
      setExamForm({ title: '', term: 'Term 1', startDate: '', endDate: '' });
      setNotice('Examination created.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create exam.');
    }
  }

  async function addSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!scheduleModal) return;
    setError('');
    try {
      await apiRequest(`/api/exams/${scheduleModal.id}/schedules`, {
        method: 'POST',
        body: JSON.stringify({
          ...schedForm,
          classId: Number(schedForm.classId),
          subjectId: Number(schedForm.subjectId),
          invigilatorId: schedForm.invigilatorId ? Number(schedForm.invigilatorId) : null,
          maxMarks: Number(schedForm.maxMarks),
          passMarks: Number(schedForm.passMarks),
        }),
      });
      setScheduleModal(null);
      setNotice('Exam schedule added.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add schedule.');
    }
  }

  async function saveMark(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const resp = await apiRequest<{ grade: string }>('/api/marks', {
        method: 'POST',
        body: JSON.stringify({
          examId: Number(markForm.examId || selectedExamId),
          studentId: Number(markForm.studentId),
          subjectId: Number(markForm.subjectId),
          marksObtained: Number(markForm.marksObtained),
          maxMarks: Number(markForm.maxMarks),
          passMarks: Number(markForm.passMarks),
          remarks: markForm.remarks,
        }),
      });
      setMarkModal(false);
      setNotice(`Marks saved (Grade: ${resp.grade}).`);
      loadMarks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save marks.');
    }
  }

  async function verifyExam(examId: number) {
    try {
      await apiRequest(`/api/exams/${examId}/verify`, { method: 'POST' });
      setNotice('Examination marks verified.');
      loadAll();
      loadMarks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify marks.');
    }
  }

  async function publishExam(examId: number) {
    try {
      await apiRequest(`/api/exams/${examId}/publish`, { method: 'POST' });
      setNotice('Results calculated and published.');
      loadAll();
      loadMarks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish results.');
    }
  }

  const reportMarks = reportCard
    ? marks.filter((m) => m.examId === reportCard.examId && m.studentId === reportCard.studentId)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Examinations & Results</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isStudent ? 'View your published examination results and printable report cards.' : 'Create exams, schedule rooms, enter and verify marks, and publish official report cards.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isStudent && (
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {(['exams', 'marks', 'results'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`px-3.5 py-1.5 text-sm font-medium rounded-md capitalize transition-colors ${
                    tab === t ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => setExamModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium"
            >
              <Plus className="h-4 w-4" />
              New Exam
            </button>
          )}
        </div>
      </div>

      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-900 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">{notice}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-900 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'exams' && (
        exams.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No examinations scheduled"
            description="Create your first term examination to add subject dates, rooms, invigilators, and marks."
            actionLabel={canWrite ? 'Create Examination' : undefined}
            onAction={canWrite ? () => setExamModal(true) : undefined}
          />
        ) : (
          <div className="grid gap-4">
            {exams.map((exam) => (
              <div key={exam.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{exam.title}</h3>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs font-medium capitalize text-slate-700 dark:text-slate-300">
                        {exam.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {exam.term} · {exam.startDate || 'TBD'} to {exam.endDate || 'TBD'}
                    </p>
                  </div>
                  {canWrite && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setScheduleModal(exam)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Add Schedule
                      </button>
                      <button
                        type="button"
                        onClick={() => verifyExam(exam.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-teal-300 text-teal-700 dark:border-teal-800 dark:text-teal-300 text-xs font-medium hover:bg-teal-50 dark:hover:bg-teal-950/40"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verify Marks
                      </button>
                      <button
                        type="button"
                        onClick={() => publishExam(exam.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-medium hover:bg-blue-800"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Publish Results
                      </button>
                    </div>
                  )}
                </div>

                {(exam.schedules || []).length > 0 && (
                  <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-3">
                    <table className="w-full text-xs">
                      <thead className="text-left text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2 pr-4">Date</th>
                          <th className="py-2 pr-4">Time</th>
                          <th className="py-2 pr-4">Class</th>
                          <th className="py-2 pr-4">Subject</th>
                          <th className="py-2 pr-4">Room</th>
                          <th className="py-2 pr-4">Invigilator</th>
                          <th className="py-2">Marks (Pass/Max)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {exam.schedules!.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2 pr-4 font-mono">{s.examDate || '—'}</td>
                            <td className="py-2 pr-4">{s.startTime}–{s.endTime}</td>
                            <td className="py-2 pr-4">{s.className}</td>
                            <td className="py-2 pr-4 font-medium">{s.subjectName}</td>
                            <td className="py-2 pr-4">{s.roomLabel || '—'}</td>
                            <td className="py-2 pr-4">{s.invigilatorName || 'Unassigned'}</td>
                            <td className="py-2 tabular-nums">{s.passMarks} / {s.maxMarks}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'marks' && !isStudent && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={selectedExamId ?? ''}
              onChange={(e) => setSelectedExamId(e.target.value ? Number(e.target.value) : null)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="">All Examinations</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.title}</option>
              ))}
            </select>
            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  setMarkForm((f) => ({ ...f, examId: String(selectedExamId || exams[0]?.id || '') }));
                  setMarkModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium"
              >
                <Plus className="h-4 w-4" />
                Enter Marks
              </button>
            )}
          </div>

          {marks.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="No marks entered" description="Enter student subject scores here; grades calculate automatically from your school grading scale." />
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Grade</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {marks.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                        {m.studentName} <span className="font-mono text-xs text-slate-400">({m.admissionNo})</span>
                      </td>
                      <td className="px-4 py-3">{m.subjectName}</td>
                      <td className="px-4 py-3 tabular-nums font-medium">{m.marksObtained} / {m.maxMarks}</td>
                      <td className="px-4 py-3 font-semibold text-blue-700 dark:text-blue-400">{m.grade}</td>
                      <td className="px-4 py-3 capitalize text-xs text-slate-500">{m.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'results' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              disabled={results.length === 0}
              onClick={() =>
                exportTableToPdf(
                  'Examination Results',
                  ['Exam', 'Student', 'Admission No', 'Class', 'Total', 'Percentage', 'Grade', 'Status'],
                  results.map((r) => [r.examTitle, r.studentName, r.admissionNo, r.className, `${r.totalObtained}/${r.totalMax}`, `${r.percentage}%`, r.overallGrade, r.passed ? 'Passed' : 'Needs Review']),
                  schoolName,
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium disabled:opacity-50 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Export PDF
            </button>
          </div>
          {results.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="No published results yet" description="Once exam marks are verified and published, official report cards appear here." />
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Exam</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Percentage</th>
                    <th className="px-4 py-3">Grade</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Report Card</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {results.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium">{r.examTitle}</td>
                      <td className="px-4 py-3">{r.studentName}</td>
                      <td className="px-4 py-3 text-slate-500">{r.className || '—'}</td>
                      <td className="px-4 py-3 tabular-nums">{r.totalObtained} / {r.totalMax}</td>
                      <td className="px-4 py-3 tabular-nums font-medium">{r.percentage}%</td>
                      <td className="px-4 py-3 font-bold text-blue-700 dark:text-blue-400">{r.overallGrade}</td>
                      <td className="px-4 py-3">{r.passed ? 'Passed' : 'Failed'}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedExamId(r.examId);
                            setReportCard(r);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          View Card
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* New Exam Modal */}
      <Modal open={examModal} title="Create Examination" onClose={() => setExamModal(false)}>
        <form onSubmit={createExam} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Exam Title</label>
            <input required value={examForm.title} onChange={(e) => setExamForm({ ...examForm, title: e.target.value })} placeholder="e.g., Mid-Term Assessment" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Term</label>
              <input value={examForm.term} onChange={(e) => setExamForm({ ...examForm, term: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Start Date</label>
              <input type="date" value={examForm.startDate} onChange={(e) => setExamForm({ ...examForm, startDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">End Date</label>
              <input type="date" value={examForm.endDate} onChange={(e) => setExamForm({ ...examForm, endDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExamModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800">Create Exam</button>
          </div>
        </form>
      </Modal>

      {/* Add Schedule Modal */}
      <Modal open={Boolean(scheduleModal)} title={`Add Schedule — ${scheduleModal?.title || ''}`} onClose={() => setScheduleModal(null)}>
        <form onSubmit={addSchedule} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Class</label>
              <select required value={schedForm.classId} onChange={(e) => setSchedForm({ ...schedForm, classId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select class</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Subject</label>
              <select required value={schedForm.subjectId} onChange={(e) => setSchedForm({ ...schedForm, subjectId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select subject</option>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Exam Date</label>
              <input type="date" required value={schedForm.examDate} onChange={(e) => setSchedForm({ ...schedForm, examDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Room</label>
              <input value={schedForm.roomLabel} onChange={(e) => setSchedForm({ ...schedForm, roomLabel: e.target.value })} placeholder="Hall / Room" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Start Time</label>
              <input type="time" value={schedForm.startTime} onChange={(e) => setSchedForm({ ...schedForm, startTime: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">End Time</label>
              <input type="time" value={schedForm.endTime} onChange={(e) => setSchedForm({ ...schedForm, endTime: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Invigilator</label>
              <select value={schedForm.invigilatorId} onChange={(e) => setSchedForm({ ...schedForm, invigilatorId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Optional</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-sm font-medium mb-1">Max</label>
                <input type="number" value={schedForm.maxMarks} onChange={(e) => setSchedForm({ ...schedForm, maxMarks: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Pass</label>
                <input type="number" value={schedForm.passMarks} onChange={(e) => setSchedForm({ ...schedForm, passMarks: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setScheduleModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800">Save Schedule</button>
          </div>
        </form>
      </Modal>

      {/* Enter Marks Modal */}
      <Modal open={markModal} title="Enter Student Marks" onClose={() => setMarkModal(false)}>
        <form onSubmit={saveMark} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Examination</label>
              <select required value={markForm.examId} onChange={(e) => setMarkForm({ ...markForm, examId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select exam</option>
                {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Student</label>
              <select required value={markForm.studentId} onChange={(e) => setMarkForm({ ...markForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select student</option>
                {students.map((st) => <option key={st.id} value={st.id}>{st.fullName} ({st.admissionNo})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Subject</label>
              <select required value={markForm.subjectId} onChange={(e) => setMarkForm({ ...markForm, subjectId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select subject</option>
                {subjects.map((sb) => <option key={sb.id} value={sb.id}>{sb.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Marks Obtained</label>
              <input type="number" step="0.5" min={0} required value={markForm.marksObtained} onChange={(e) => setMarkForm({ ...markForm, marksObtained: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Max Marks</label>
              <input type="number" value={markForm.maxMarks} onChange={(e) => setMarkForm({ ...markForm, maxMarks: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Pass Marks</label>
              <input type="number" value={markForm.passMarks} onChange={(e) => setMarkForm({ ...markForm, passMarks: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Teacher Remarks</label>
            <input value={markForm.remarks} onChange={(e) => setMarkForm({ ...markForm, remarks: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMarkModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800">Save Marks</button>
          </div>
        </form>
      </Modal>

      {/* Printable Report Card */}
      <Modal open={Boolean(reportCard)} title="Official Report Card" onClose={() => setReportCard(null)} maxWidth="max-w-2xl">
        {reportCard && (
          <div className="space-y-5">
            <div className="text-center border-b border-slate-200 dark:border-slate-800 pb-4">
              <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">{schoolName}</h3>
              <p className="text-sm text-slate-500">{reportCard.examTitle} · {reportCard.term}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><span className="text-slate-500">Student:</span> <strong>{reportCard.studentName}</strong></div>
              <div><span className="text-slate-500">Admission No:</span> <strong className="font-mono">{reportCard.admissionNo}</strong></div>
              <div><span className="text-slate-500">Class:</span> <strong>{reportCard.className || '—'}</strong></div>
              <div><span className="text-slate-500">Overall Grade:</span> <strong className="text-blue-700 dark:text-blue-400">{reportCard.overallGrade} ({reportCard.percentage}%)</strong></div>
            </div>
            <table className="w-full text-sm border border-slate-200 dark:border-slate-700">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left text-xs">
                <tr>
                  <th className="p-2.5">Subject</th>
                  <th className="p-2.5">Obtained</th>
                  <th className="p-2.5">Max</th>
                  <th className="p-2.5">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {reportMarks.map((m) => (
                  <tr key={m.id}>
                    <td className="p-2.5">{m.subjectName}</td>
                    <td className="p-2.5 tabular-nums">{m.marksObtained}</td>
                    <td className="p-2.5 tabular-nums">{m.maxMarks}</td>
                    <td className="p-2.5 font-semibold">{m.grade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">
                <Printer className="h-4 w-4" />
                Print Report Card
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
