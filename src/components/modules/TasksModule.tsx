import { CheckSquare, MessageSquare, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { AdminTask, UserSession } from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

export function TasksModule({ user }: { user: UserSession }) {
  const canWrite = hasPermission(user.permissions, 'tasks', 'write');
  const [tasks, setTasks] = useState<AdminTask[]>([]);
  const [users, setUsers] = useState<Array<{ id: number; fullName: string; roleLabel: string }>>([]);
  const [modal, setModal] = useState(false);
  const [commentTask, setCommentTask] = useState<AdminTask | null>(null);
  const [comments, setComments] = useState<Array<{ id: number; author_name: string; comment_text: string; created_at: string }>>([]);
  const [commentText, setCommentText] = useState('');
  const [form, setForm] = useState({ title: '', description: '', assignedToUserId: '', priority: 'medium', dueDate: '' });

  const loadAll = useCallback(async () => {
    try {
      const [t, u] = await Promise.all([
        apiRequest<AdminTask[]>('/api/tasks'),
        apiRequest<Array<{ id: number; fullName: string; roleLabel: string }>>('/api/users/assignable').catch(() => []),
      ]);
      setTasks(t);
      setUsers(u);
    } catch {
      setTasks([]);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({ ...form, assignedToUserId: form.assignedToUserId ? Number(form.assignedToUserId) : null }),
    });
    setModal(false);
    setForm({ title: '', description: '', assignedToUserId: '', priority: 'medium', dueDate: '' });
    loadAll();
  }

  async function moveStatus(id: number, status: AdminTask['status']) {
    await apiRequest(`/api/tasks/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    loadAll();
  }

  async function openComments(task: AdminTask) {
    setCommentTask(task);
    setComments(await apiRequest(`/api/tasks/${task.id}/comments`));
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentTask || !commentText.trim()) return;
    await apiRequest(`/api/tasks/${commentTask.id}/comments`, { method: 'POST', body: JSON.stringify({ commentText }) });
    setCommentText('');
    setComments(await apiRequest(`/api/tasks/${commentTask.id}/comments`));
    loadAll();
  }

  const columns: Array<{ key: AdminTask['status']; label: string }> = [
    { key: 'todo', label: 'To Do' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'completed', label: 'Completed' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Tasks</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Assign school office, academic, and operations tasks with deadlines and comments.</p>
        </div>
        {canWrite && (
          <button type="button" onClick={() => setModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">
            <Plus className="h-4 w-4" /> New Task
          </button>
        )}
      </div>

      {tasks.length === 0 ? (
        <EmptyState icon={CheckSquare} title="No tasks yet" description="Assign operational tasks across your team and track progress from To Do to Completed." actionLabel={canWrite ? 'Create Task' : undefined} onAction={canWrite ? () => setModal(true) : undefined} />
      ) : (
        <div className="grid lg:grid-cols-3 gap-4">
          {columns.map((col) => {
            const list = tasks.filter((t) => t.status === col.key);
            return (
              <div key={col.key} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60 p-3.5 space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">{col.label}</h3>
                  <span className="text-xs font-mono text-slate-500">{list.length}</span>
                </div>
                {list.map((t) => (
                  <div key={t.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{t.title}</p>
                      {canWrite && <button type="button" onClick={async () => { await apiRequest(`/api/tasks/${t.id}`, { method: 'DELETE' }); loadAll(); }} className="text-slate-400 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>}
                    </div>
                    {t.description && <p className="text-xs text-slate-500 dark:text-slate-400">{t.description}</p>}
                    <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
                      <span className="capitalize">Priority: {t.priority}</span>
                      <span>Owner: {t.assignedToName}</span>
                      {t.dueDate && <span className="font-mono">Due {t.dueDate}</span>}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <select value={t.status} disabled={!canWrite} onChange={(e) => moveStatus(t.id, e.target.value as AdminTask['status'])} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs">
                        <option value="todo">To Do</option><option value="in_progress">In Progress</option><option value="completed">Completed</option>
                      </select>
                      <button type="button" onClick={() => openComments(t)} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-blue-700 dark:hover:text-blue-400">
                        <MessageSquare className="h-3.5 w-3.5" /> {t.commentCount || 0}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modal} title="Create Task" onClose={() => setModal(false)}>
        <form onSubmit={createTask} className="space-y-4">
          <input required placeholder="Task title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <textarea rows={3} placeholder="Details" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <select value={form.assignedToUserId} onChange={(e) => setForm({ ...form, assignedToUserId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">Unassigned</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.fullName} ({u.roleLabel})</option>)}
            </select>
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option>
            </select>
          </div>
          <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Create Task</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(commentTask)} title={`Comments — ${commentTask?.title || ''}`} onClose={() => setCommentTask(null)}>
        <div className="space-y-4">
          <div className="space-y-2.5 max-h-60 overflow-y-auto">
            {comments.length === 0 ? <p className="text-sm text-slate-500">No comments yet.</p> : comments.map((c) => (
              <div key={c.id} className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-sm">
                <p className="font-semibold text-xs text-slate-900 dark:text-white">{c.author_name} <span className="font-normal text-slate-400">· {new Date(c.created_at).toLocaleString()}</span></p>
                <p className="mt-1 text-slate-700 dark:text-slate-300">{c.comment_text}</p>
              </div>
            ))}
          </div>
          <form onSubmit={addComment} className="flex gap-2">
            <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Write a comment..." className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium">Post</button>
          </form>
        </div>
      </Modal>
    </div>
  );
}
