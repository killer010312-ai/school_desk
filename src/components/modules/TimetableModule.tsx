import { CalendarClock, Download, Plus, Send, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { exportTableToPdf } from '../../lib/exportReports.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { SchoolClass, Section, Subject, TeacherRecord, TimetableEntry, UserSession } from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface TimetableModuleProps {
  user: UserSession;
  schoolName: string;
}

export function TimetableModule({ user, schoolName }: TimetableModuleProps) {
  const canWrite = hasPermission(user.permissions, 'timetable', 'write') && user.roleKey !== 'student';
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [filterClassId, setFilterClassId] = useState<string>('');
  const [modal, setModal] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    classId: '',
    sectionId: '',
    dayOfWeek: 'Monday',
    periodNo: 1,
    startTime: '08:00',
    endTime: '08:45',
    isBreak: false,
    breakLabel: 'Lunch Break',
    subjectId: '',
    teacherId: '',
    roomLabel: '',
  });

  const loadAll = useCallback(async () => {
    try {
      const qs = filterClassId ? `?classId=${filterClassId}` : '';
      const tt = await apiRequest<TimetableEntry[]>(`/api/timetables${qs}`);
      setEntries(tt);
      if (canWrite) {
        const [cls, sec, sub, tea] = await Promise.all([
          apiRequest<SchoolClass[]>('/api/classes'),
          apiRequest<Section[]>('/api/sections'),
          apiRequest<Subject[]>('/api/subjects'),
          apiRequest<TeacherRecord[]>('/api/teachers').catch(() => []),
        ]);
        setClasses(cls);
        setSections(sec);
        setSubjects(sub);
        setTeachers(tea);
      }
    } catch {
      setEntries([]);
    }
  }, [canWrite, filterClassId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveSlot(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/timetables', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          classId: Number(form.classId),
          sectionId: form.sectionId ? Number(form.sectionId) : null,
          periodNo: Number(form.periodNo),
          subjectId: form.isBreak ? null : Number(form.subjectId),
          teacherId: form.isBreak || !form.teacherId ? null : Number(form.teacherId),
        }),
      });
      setModal(false);
      setNotice('Period added without scheduling conflicts.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save period.');
    }
  }

  async function publishTimetable() {
    setError('');
    try {
      await apiRequest('/api/timetables/publish', {
        method: 'POST',
        body: JSON.stringify({ classId: filterClassId ? Number(filterClassId) : undefined }),
      });
      setNotice('Timetable published to students and teachers.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish timetable.');
    }
  }

  async function removeSlot(id: number) {
    await apiRequest(`/api/timetables/${id}`, { method: 'DELETE' });
    loadAll();
  }

  const maxPeriod = Math.max(6, ...entries.map((e) => e.periodNo));
  const periods = Array.from({ length: maxPeriod }, (_, i) => i + 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Timetable</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Weekly schedule with automatic teacher, room, and section conflict detection.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <select value={filterClassId} onChange={(e) => setFilterClassId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
              <option value="">All Classes</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() =>
                exportTableToPdf(
                  'School Timetable',
                  ['Day', 'Period', 'Time', 'Class', 'Subject', 'Teacher', 'Room'],
                  entries.map((e) => [e.dayOfWeek, e.periodNo, `${e.startTime}-${e.endTime}`, e.className || '', e.isBreak ? e.breakLabel : e.subjectName || '', e.teacherName || '', e.roomLabel || '']),
                  schoolName,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" /> PDF
            </button>
          )}
          {canWrite && (
            <>
              <button type="button" onClick={publishTimetable} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-teal-300 text-teal-700 dark:border-teal-800 dark:text-teal-300 text-sm font-medium hover:bg-teal-50 dark:hover:bg-teal-950/40">
                <Send className="h-4 w-4" /> Publish
              </button>
              <button type="button" onClick={() => setModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium">
                <Plus className="h-4 w-4" /> Add Period
              </button>
            </>
          )}
        </div>
      </div>

      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">{notice}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {entries.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No timetable periods yet"
          description={canWrite ? 'Add weekly periods with room and teacher assignments. Conflicts are blocked automatically.' : 'Your timetable will appear here once published by your school office.'}
          actionLabel={canWrite ? 'Add Period' : undefined}
          onAction={canWrite ? () => setModal(true) : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-xs min-w-[780px]">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left font-semibold text-slate-500">
              <tr>
                <th className="px-3 py-3 w-20">Period</th>
                {DAYS.map((d) => <th key={d} className="px-3 py-3">{d}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {periods.map((p) => (
                <tr key={p}>
                  <td className="px-3 py-3 font-semibold text-slate-700 dark:text-slate-300 align-top">Period {p}</td>
                  {DAYS.map((d) => {
                    const cellItems = entries.filter((e) => e.dayOfWeek === d && e.periodNo === p);
                    return (
                      <td key={d} className="px-2 py-2 align-top">
                        {cellItems.map((item) => (
                          <div key={item.id} className={`mb-1.5 rounded-lg border p-2 ${item.isBreak ? 'bg-amber-50/70 border-amber-200 dark:bg-amber-950/30 dark:border-amber-900' : 'bg-slate-50 border-slate-200 dark:bg-slate-800/70 dark:border-slate-700'}`}>
                            <div className="flex items-start justify-between gap-1">
                              <span className="font-semibold text-slate-900 dark:text-white">{item.isBreak ? item.breakLabel : item.subjectName}</span>
                              {canWrite && (
                                <button type="button" onClick={() => removeSlot(item.id)} aria-label="Remove period" className="text-slate-400 hover:text-red-600">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.className}{item.sectionName ? ` · ${item.sectionName}` : ''}</p>
                            {!item.isBreak && <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.teacherName || 'Unassigned'}{item.roomLabel ? ` · ${item.roomLabel}` : ''}</p>}
                            <p className="text-[10px] font-mono text-slate-400 mt-0.5">{item.startTime}–{item.endTime}{item.isPublished ? ' · Published' : ' · Draft'}</p>
                          </div>
                        ))}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modal} title="Add Timetable Period" onClose={() => setModal(false)}>
        <form onSubmit={saveSlot} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <select required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">Select class</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">All sections / optional</option>
              {sections.filter((s) => !form.classId || String(s.classId) === form.classId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              {DAYS.map((d) => <option key={d}>{d}</option>)}
            </select>
            <input type="number" min={1} max={12} required value={form.periodNo} onChange={(e) => setForm({ ...form, periodNo: Number(e.target.value) })} placeholder="Period number" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isBreak} onChange={(e) => setForm({ ...form, isBreak: e.target.checked })} />
            Mark this slot as a Break / Recess
          </label>
          {form.isBreak ? (
            <input value={form.breakLabel} onChange={(e) => setForm({ ...form, breakLabel: e.target.value })} placeholder="Break label" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          ) : (
            <div className="grid sm:grid-cols-3 gap-3">
              <select required value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Subject</option>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Teacher</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
              </select>
              <input placeholder="Room" value={form.roomLabel} onChange={(e) => setForm({ ...form, roomLabel: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Save Period</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
