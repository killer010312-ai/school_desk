import { Calendar, Megaphone, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { Announcement, SchoolClass, SchoolEvent, UserSession } from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

export function CommunicationModule({ user }: { user: UserSession }) {
  const canWrite = hasPermission(user.permissions, 'announcements', 'write') && user.roleKey !== 'student';
  const [tab, setTab] = useState<'announcements' | 'events'>('announcements');
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [modal, setModal] = useState<'announcement' | 'event' | null>(null);

  const [aForm, setAForm] = useState({ title: '', body: '', audience: 'all', classId: '', priority: 'normal', scheduledFor: '' });
  const [eForm, setEForm] = useState({ title: '', description: '', eventDate: '', startTime: '09:00', endTime: '11:00', location: '', category: 'Academic' });

  const loadAll = useCallback(async () => {
    try {
      const [a, e] = await Promise.all([apiRequest<Announcement[]>('/api/announcements'), apiRequest<SchoolEvent[]>('/api/events')]);
      setAnnouncements(a);
      setEvents(e);
      if (canWrite) setClasses(await apiRequest<SchoolClass[]>('/api/classes').catch(() => []));
    } catch {
      // ignore
    }
  }, [canWrite]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function saveAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/announcements', { method: 'POST', body: JSON.stringify({ ...aForm, classId: aForm.audience === 'class' && aForm.classId ? Number(aForm.classId) : null }) });
    setModal(null);
    setAForm({ title: '', body: '', audience: 'all', classId: '', priority: 'normal', scheduledFor: '' });
    loadAll();
  }

  async function saveEvent(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/events', { method: 'POST', body: JSON.stringify(eForm) });
    setModal(null);
    setEForm({ title: '', description: '', eventDate: '', startTime: '09:00', endTime: '11:00', location: '', category: 'Academic' });
    loadAll();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Announcements & Events</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Broadcast notices to students, teachers, staff, or specific classes and maintain the school calendar.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['announcements', 'events'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 text-sm font-medium rounded-md capitalize ${tab === t ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>{t}</button>
            ))}
          </div>
          {canWrite && (
            <button type="button" onClick={() => setModal(tab === 'announcements' ? 'announcement' : 'event')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">
              <Plus className="h-4 w-4" /> New {tab === 'announcements' ? 'Announcement' : 'Event'}
            </button>
          )}
        </div>
      </div>

      {tab === 'announcements' ? (announcements.length === 0 ? (
        <EmptyState icon={Megaphone} title="No announcements published" description="School-wide, staff, teacher, and class notices will appear here." actionLabel={canWrite ? 'Post Announcement' : undefined} onAction={canWrite ? () => setModal('announcement') : undefined} />
      ) : (
        <div className="grid gap-4">
          {announcements.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white">{a.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5 capitalize">
                    Audience: {a.audience}{a.className ? ` (${a.className})` : ''} · Priority: {a.priority} · By {a.publishedByName}
                  </p>
                </div>
                {canWrite && (
                  <button type="button" onClick={async () => { await apiRequest(`/api/announcements/${a.id}`, { method: 'DELETE' }); loadAll(); }} className="text-slate-400 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <p className="mt-3 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{a.body}</p>
            </div>
          ))}
        </div>
      )) : (events.length === 0 ? (
        <EmptyState icon={Calendar} title="No school events scheduled" description="Add academic milestones, exams, assemblies, or parent meetings to the calendar." actionLabel={canWrite ? 'Add Event' : undefined} onAction={canWrite ? () => setModal('event') : undefined} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {events.map((ev) => (
            <div key={ev.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold text-slate-900 dark:text-white">{ev.title}</h3>
                {canWrite && <button type="button" onClick={async () => { await apiRequest(`/api/events/${ev.id}`, { method: 'DELETE' }); loadAll(); }} className="text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
              </div>
              <p className="font-mono text-xs text-blue-700 dark:text-blue-400">{ev.eventDate} · {ev.startTime}–{ev.endTime}</p>
              {ev.location && <p className="text-xs text-slate-500">{ev.location}</p>}
              {ev.description && <p className="text-sm text-slate-600 dark:text-slate-300">{ev.description}</p>}
            </div>
          ))}
        </div>
      ))}

      <Modal open={modal === 'announcement'} title="Publish Announcement" onClose={() => setModal(null)}>
        <form onSubmit={saveAnnouncement} className="space-y-4">
          <input required placeholder="Headline" value={aForm.title} onChange={(e) => setAForm({ ...aForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <textarea required rows={4} placeholder="Message content" value={aForm.body} onChange={(e) => setAForm({ ...aForm, body: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <select value={aForm.audience} onChange={(e) => setAForm({ ...aForm, audience: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="all">Everyone</option><option value="students">Students</option><option value="teachers">Teachers</option><option value="staff">Staff</option><option value="class">Specific Class</option>
            </select>
            <select value={aForm.priority} onChange={(e) => setAForm({ ...aForm, priority: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option>
            </select>
          </div>
          {aForm.audience === 'class' && (
            <select value={aForm.classId} onChange={(e) => setAForm({ ...aForm, classId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">Select class</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Publish</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'event'} title="Add School Event" onClose={() => setModal(null)}>
        <form onSubmit={saveEvent} className="space-y-4">
          <input required placeholder="Event title" value={eForm.title} onChange={(e) => setEForm({ ...eForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-3 gap-2">
            <input type="date" required value={eForm.eventDate} onChange={(e) => setEForm({ ...eForm, eventDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
            <input type="time" value={eForm.startTime} onChange={(e) => setEForm({ ...eForm, startTime: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
            <input type="time" value={eForm.endTime} onChange={(e) => setEForm({ ...eForm, endTime: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
          </div>
          <input placeholder="Location" value={eForm.location} onChange={(e) => setEForm({ ...eForm, location: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <textarea rows={3} placeholder="Description" value={eForm.description} onChange={(e) => setEForm({ ...eForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Save Event</button></div>
        </form>
      </Modal>
    </div>
  );
}
