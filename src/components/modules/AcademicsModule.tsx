import { BookOpen, Layers, Plus, Trash2, UserCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type {
  AcademicYear,
  SchoolClass,
  Section,
  Subject,
  TeacherAssignment,
  TeacherRecord,
  UserSession,
} from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

export function AcademicsModule({ user }: { user: UserSession }) {
  const canWrite = hasPermission(user.permissions, 'academics', 'write');
  const [tab, setTab] = useState<'classes' | 'sections' | 'subjects' | 'assignments'>('classes');
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [modal, setModal] = useState<'class' | 'section' | 'subject' | 'assignment' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [classForm, setClassForm] = useState({ name: '', numericOrder: '1', academicYearId: '' });
  const [secForm, setSecForm] = useState({ classId: '', name: '', roomLabel: '', capacity: '40', classTeacherId: '' });
  const [subForm, setSubForm] = useState({ name: '', code: '', subjectType: 'compulsory', classId: '', maxMarks: '100', passMarks: '40' });
  const [assignForm, setAssignForm] = useState({ teacherId: '', classId: '', sectionId: '', subjectId: '', weeklyPeriods: '5', isClassTeacher: false });

  async function loadAll() {
    const [cls, sec, sub, asg, yrs] = await Promise.all([
      apiRequest<SchoolClass[]>('/api/classes'),
      apiRequest<Section[]>('/api/sections'),
      apiRequest<Subject[]>('/api/subjects'),
      apiRequest<TeacherAssignment[]>('/api/assignments'),
      apiRequest<AcademicYear[]>('/api/academic-years'),
    ]);
    setClasses(cls);
    setSections(sec);
    setSubjects(sub);
    setAssignments(asg);
    setYears(yrs);
    if (hasPermission(user.permissions, 'teachers', 'read')) {
      setTeachers(await apiRequest<TeacherRecord[]>('/api/teachers').catch(() => []));
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function submitClass(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: classForm.name,
          numericOrder: Number(classForm.numericOrder || 0),
          academicYearId: classForm.academicYearId ? Number(classForm.academicYearId) : null,
        }),
      });
      setModal(null);
      setClassForm({ name: '', numericOrder: '1', academicYearId: '' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error creating class.');
    }
  }

  async function submitSection(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/sections', {
        method: 'POST',
        body: JSON.stringify({
          classId: Number(secForm.classId),
          name: secForm.name,
          roomLabel: secForm.roomLabel,
          capacity: Number(secForm.capacity || 40),
          classTeacherId: secForm.classTeacherId ? Number(secForm.classTeacherId) : null,
        }),
      });
      setModal(null);
      setSecForm({ classId: '', name: '', roomLabel: '', capacity: '40', classTeacherId: '' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error creating section.');
    }
  }

  async function submitSubject(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({
          name: subForm.name,
          code: subForm.code,
          subjectType: subForm.subjectType,
          classId: subForm.classId ? Number(subForm.classId) : null,
          maxMarks: Number(subForm.maxMarks || 100),
          passMarks: Number(subForm.passMarks || 40),
        }),
      });
      setModal(null);
      setSubForm({ name: '', code: '', subjectType: 'compulsory', classId: '', maxMarks: '100', passMarks: '40' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error creating subject.');
    }
  }

  async function submitAssignment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/assignments', {
        method: 'POST',
        body: JSON.stringify({
          teacherId: Number(assignForm.teacherId),
          classId: Number(assignForm.classId),
          sectionId: assignForm.sectionId ? Number(assignForm.sectionId) : null,
          subjectId: Number(assignForm.subjectId),
          weeklyPeriods: Number(assignForm.weeklyPeriods || 5),
          isClassTeacher: assignForm.isClassTeacher,
        }),
      });
      setModal(null);
      setAssignForm({ teacherId: '', classId: '', sectionId: '', subjectId: '', weeklyPeriods: '5', isClassTeacher: false });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error assigning teacher.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 gap-1 overflow-x-auto">
          {[
            { key: 'classes', label: 'Classes' },
            { key: 'sections', label: 'Sections' },
            { key: 'subjects', label: 'Subjects' },
            { key: 'assignments', label: 'Teacher Assignments' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as typeof tab)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === t.key ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModal(tab === 'classes' ? 'class' : tab === 'sections' ? 'section' : tab === 'subjects' ? 'subject' : 'assignment');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {tab === 'classes' ? 'Add Class' : tab === 'sections' ? 'Add Section' : tab === 'subjects' ? 'Add Subject' : 'Assign Teacher'}
          </button>
        )}
      </div>

      {tab === 'classes' &&
        (classes.length === 0 ? (
          <EmptyState icon={Layers} title="Create your first class to get started." description="Classes organize sections, students, subjects, timetables, and exams." actionLabel={canWrite ? 'Add Class' : undefined} onAction={canWrite ? () => setModal('class') : undefined} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {classes.map((c) => (
              <div key={c.id} className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{c.name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      {c.sectionCount ?? 0} sections · {c.studentCount ?? 0} students
                    </p>
                  </div>
                  {canWrite && (
                    <button type="button" onClick={async () => { await apiRequest(`/api/classes/${c.id}`, { method: 'DELETE' }); loadAll(); }} aria-label={`Delete class ${c.name}`} className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950 text-red-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ))}

      {tab === 'sections' &&
        (sections.length === 0 ? (
          <EmptyState icon={Layers} title="No sections added yet." description="Create sections under your classes and assign classrooms and class teachers." actionLabel={canWrite ? 'Add Section' : undefined} onAction={canWrite ? () => setModal('section') : undefined} />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4">Section</th>
                  <th className="py-3 px-4">Room</th>
                  <th className="py-3 px-4">Class Teacher</th>
                  <th className="py-3 px-4">Capacity</th>
                  {canWrite && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sections.map((sec) => (
                  <tr key={sec.id}>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{sec.className}</td>
                    <td className="py-3 px-4">{sec.name}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{sec.roomLabel || '—'}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{sec.classTeacherName || 'Unassigned'}</td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">{sec.studentCount ?? 0} / {sec.capacity}</td>
                    {canWrite && (
                      <td className="py-3 px-4 text-right">
                        <button type="button" onClick={async () => { await apiRequest(`/api/sections/${sec.id}`, { method: 'DELETE' }); loadAll(); }} aria-label={`Delete section ${sec.name}`} className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950 text-red-600">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'subjects' &&
        (subjects.length === 0 ? (
          <EmptyState icon={BookOpen} title="No subjects created yet." description="Define compulsory and optional subjects with codes and examination mark defaults." actionLabel={canWrite ? 'Add Subject' : undefined} onAction={canWrite ? () => setModal('subject') : undefined} />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4">Max / Pass</th>
                  {canWrite && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {subjects.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{sub.name}</td>
                    <td className="py-3 px-4 font-mono text-xs">{sub.code}</td>
                    <td className="py-3 px-4 capitalize text-xs text-slate-600 dark:text-slate-400">{sub.subjectType}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{sub.className || 'All Classes'}</td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">{sub.maxMarks} / {sub.passMarks}</td>
                    {canWrite && (
                      <td className="py-3 px-4 text-right">
                        <button type="button" onClick={async () => { await apiRequest(`/api/subjects/${sub.id}`, { method: 'DELETE' }); loadAll(); }} aria-label={`Delete subject ${sub.name}`} className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950 text-red-600">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'assignments' &&
        (assignments.length === 0 ? (
          <EmptyState icon={UserCheck} title="No teacher assignments yet." description="Assign teachers to classes, sections, and subjects to enforce workspace access and track weekly workloads." actionLabel={canWrite ? 'Assign Teacher' : undefined} onAction={canWrite ? () => setModal('assignment') : undefined} />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Teacher</th>
                  <th className="py-3 px-4">Class &amp; Section</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Periods/Wk</th>
                  {canWrite && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{a.teacherName}</td>
                    <td className="py-3 px-4">{a.className}{a.sectionName ? ` · ${a.sectionName}` : ''}</td>
                    <td className="py-3 px-4">{a.subjectName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{a.isClassTeacher ? 'Class Teacher' : 'Subject Teacher'}</td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">{a.weeklyPeriods}</td>
                    {canWrite && (
                      <td className="py-3 px-4 text-right">
                        <button type="button" onClick={async () => { await apiRequest(`/api/assignments/${a.id}`, { method: 'DELETE' }); loadAll(); }} aria-label="Remove assignment" className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950 text-red-600">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* Modals */}
      <Modal open={modal === 'class'} onClose={() => setModal(null)} title="Add Class" maxWidth="max-w-md">
        <form onSubmit={submitClass} className="space-y-4">
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div><label className="block text-xs font-medium mb-1">Class Name *</label><input required value={classForm.name} onChange={(e) => setClassForm({ ...classForm, name: e.target.value })} placeholder="e.g., Grade 1" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
          <div><label className="block text-xs font-medium mb-1">Display Order</label><input type="number" value={classForm.numericOrder} onChange={(e) => setClassForm({ ...classForm, numericOrder: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
          <div><label className="block text-xs font-medium mb-1">Academic Year</label><select value={classForm.academicYearId} onChange={(e) => setClassForm({ ...classForm, academicYearId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Current / Unassigned</option>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></div>
          <div className="flex justify-end gap-2"><button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg">Create Class</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'section'} onClose={() => setModal(null)} title="Add Section" maxWidth="max-w-md">
        <form onSubmit={submitSection} className="space-y-4">
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div><label className="block text-xs font-medium mb-1">Class *</label><select required value={secForm.classId} onChange={(e) => setSecForm({ ...secForm, classId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Select class</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label className="block text-xs font-medium mb-1">Section Name *</label><input required value={secForm.name} onChange={(e) => setSecForm({ ...secForm, name: e.target.value })} placeholder="e.g., A" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Room</label><input value={secForm.roomLabel} onChange={(e) => setSecForm({ ...secForm, roomLabel: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Capacity</label><input type="number" min="1" value={secForm.capacity} onChange={(e) => setSecForm({ ...secForm, capacity: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
          </div>
          <div><label className="block text-xs font-medium mb-1">Class Teacher</label><select value={secForm.classTeacherId} onChange={(e) => setSecForm({ ...secForm, classTeacherId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Unassigned</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}</select></div>
          <div className="flex justify-end"><button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg">Create Section</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'subject'} onClose={() => setModal(null)} title="Add Subject" maxWidth="max-w-md">
        <form onSubmit={submitSubject} className="space-y-4">
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Subject Name *</label><input required value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Code *</label><input required value={subForm.code} onChange={(e) => setSubForm({ ...subForm, code: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono uppercase" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Type</label><select value={subForm.subjectType} onChange={(e) => setSubForm({ ...subForm, subjectType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="compulsory">Compulsory</option><option value="optional">Optional</option></select></div>
            <div><label className="block text-xs font-medium mb-1">Class</label><select value={subForm.classId} onChange={(e) => setSubForm({ ...subForm, classId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">All Classes</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Max Marks</label><input type="number" value={subForm.maxMarks} onChange={(e) => setSubForm({ ...subForm, maxMarks: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Pass Marks</label><input type="number" value={subForm.passMarks} onChange={(e) => setSubForm({ ...subForm, passMarks: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
          </div>
          <div className="flex justify-end"><button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg">Create Subject</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'assignment'} onClose={() => setModal(null)} title="Assign Teacher" maxWidth="max-w-md">
        <form onSubmit={submitAssignment} className="space-y-4">
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div><label className="block text-xs font-medium mb-1">Teacher *</label><select required value={assignForm.teacherId} onChange={(e) => setAssignForm({ ...assignForm, teacherId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Select teacher</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName} ({t.employeeId})</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Class *</label><select required value={assignForm.classId} onChange={(e) => setAssignForm({ ...assignForm, classId: e.target.value, sectionId: '' })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Select class</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="block text-xs font-medium mb-1">Section</label><select value={assignForm.sectionId} onChange={(e) => setAssignForm({ ...assignForm, sectionId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">All sections</option>{sections.filter((s) => String(s.classId) === assignForm.classId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Subject *</label><select required value={assignForm.subjectId} onChange={(e) => setAssignForm({ ...assignForm, subjectId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="">Select subject</option>{subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}</select></div>
            <div><label className="block text-xs font-medium mb-1">Weekly Periods</label><input type="number" min="1" value={assignForm.weeklyPeriods} onChange={(e) => setAssignForm({ ...assignForm, weeklyPeriods: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
          </div>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={assignForm.isClassTeacher} onChange={(e) => setAssignForm({ ...assignForm, isClassTeacher: e.target.checked })} /> Assign as Class Teacher</label>
          <div className="flex justify-end"><button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg">Save Assignment</button></div>
        </form>
      </Modal>
    </div>
  );
}
