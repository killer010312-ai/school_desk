import {
  BookOpen,
  Check,
  Copy,
  Edit2,
  Eye,
  IdCard,
  KeyRound,
  Plus,
  Power,
  Search,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, fileToDataUrl } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { TeacherRecord, UserSession } from '../../shared/types.ts';
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog.tsx';
import { CredentialModal } from '../ui/CredentialModal.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { IdCardModal } from '../ui/IdCardModal.tsx';
import { Modal } from '../ui/Modal.tsx';

interface TeachersModuleProps {
  user: UserSession;
  schoolName: string;
  logoUrl?: string | null;
}

const EMPTY_TEACHER = {
  fullName: '',
  employeeId: '',
  email: '',
  phone: '',
  photoUrl: '' as string | null,
  qualification: '',
  specialization: '',
  experienceYears: '0',
  joinDate: new Date().toISOString().slice(0, 10),
  address: '',
  status: 'active',
  password: '',
  confirmPassword: '',
};

export function TeachersModule({ user, schoolName, logoUrl }: TeachersModuleProps) {
  const canWrite = hasPermission(user.permissions, 'teachers', 'write');
  const canCreds = hasPermission(user.permissions, 'credentials', 'read');
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherRecord | null>(null);
  const [viewing, setViewing] = useState<TeacherRecord | null>(null);
  const [idCard, setIdCard] = useState<TeacherRecord | null>(null);
  const [credTarget, setCredTarget] = useState<TeacherRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TeacherRecord | null>(null);
  const [form, setForm] = useState(EMPTY_TEACHER);
  const [error, setError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<{ name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setTeachers(await apiRequest<TeacherRecord[]>('/api/teachers'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = teachers.filter(
    (t) =>
      !query.trim() ||
      t.fullName.toLowerCase().includes(query.toLowerCase()) ||
      t.employeeId.toLowerCase().includes(query.toLowerCase()) ||
      t.specialization.toLowerCase().includes(query.toLowerCase()),
  );

  function openAdd() {
    setEditing(null);
    setError(null);
    setForm(EMPTY_TEACHER);
    setModalOpen(true);
  }

  function openEdit(t: TeacherRecord) {
    setEditing(t);
    setError(null);
    setForm({
      fullName: t.fullName,
      employeeId: t.employeeId,
      email: t.email,
      phone: t.phone,
      photoUrl: t.photoUrl,
      qualification: t.qualification,
      specialization: t.specialization,
      experienceYears: String(t.experienceYears ?? 0),
      joinDate: t.joinDate,
      address: t.address,
      status: t.status,
      password: '',
      confirmPassword: '',
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!editing && form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const payload = { ...form, experienceYears: Number(form.experienceYears || 0) };
      if (editing) {
        await apiRequest(`/api/teachers/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiRequest('/api/teachers', { method: 'POST', body: JSON.stringify(payload) });
        setCreatedBanner({ name: form.fullName, password: form.password });
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save teacher.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(t: TeacherRecord) {
    const next = t.status === 'active' ? 'inactive' : 'active';
    await apiRequest(`/api/teachers/${t.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
    await load();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/teachers/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search faculty name, ID, subject..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white"
          />
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add Teacher
          </button>
        )}
      </div>

      {createdBanner && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-emerald-900 dark:text-emerald-200">
            <span className="font-semibold">{createdBanner.name}</span> added. Manually issued Teacher Workspace password:
            <code className="ml-2 px-2 py-0.5 rounded bg-white dark:bg-slate-900 font-mono text-xs border border-emerald-200 dark:border-emerald-800">
              {createdBanner.password}
            </code>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(createdBanner.password);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Password'}
            </button>
            <button type="button" onClick={() => setCreatedBanner(null)} className="text-xs text-emerald-800 dark:text-emerald-300 hover:underline px-2">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No teachers have been added yet."
          description="Create faculty profiles with manually set passwords so teachers can sign in directly to Teacher Workspace."
          actionLabel={canWrite ? 'Add Teacher' : undefined}
          onAction={canWrite ? openAdd : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Teacher</th>
                <th className="py-3 px-4">Employee ID</th>
                <th className="py-3 px-4">Specialization</th>
                <th className="py-3 px-4">Workload</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      {t.photoUrl ? (
                        <img src={t.photoUrl} alt={t.fullName} referrerPolicy="no-referrer" className="h-9 w-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700" />
                      ) : (
                        <div className="h-9 w-9 rounded-lg bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 font-bold flex items-center justify-center text-xs shrink-0">
                          {t.fullName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{t.fullName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{t.qualification || t.email || '—'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">{t.employeeId}</td>
                  <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                    <p>{t.specialization || '—'}</p>
                    {t.assignedSubjects && t.assignedSubjects.length > 0 && (
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">{t.assignedSubjects.join(' · ')}</p>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                    {t.weeklyWorkload ?? 0} periods/wk
                  </td>
                  <td className="py-3 px-4 text-xs font-medium capitalize text-slate-700 dark:text-slate-300">{t.status}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => setViewing(t)} aria-label={`View profile for ${t.fullName}`} title="View Profile" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <Eye className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => setIdCard(t)} aria-label={`Print ID for ${t.fullName}`} title="Print ID" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <IdCard className="h-4 w-4" />
                      </button>
                      {canWrite && (
                        <>
                          <button type="button" onClick={() => openEdit(t)} aria-label={`Edit ${t.fullName}`} title="Edit" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => toggleStatus(t)} aria-label={`${t.status === 'active' ? 'Deactivate' : 'Activate'} ${t.fullName}`} title={t.status === 'active' ? 'Deactivate' : 'Activate'} className="p-1.5 rounded hover:bg-amber-50 dark:hover:bg-amber-950 text-amber-600 dark:text-amber-400">
                            <Power className="h-4 w-4" />
                          </button>
                        </>
                      )}
                      {canCreds && t.userId && (
                        <button type="button" onClick={() => setCredTarget(t)} aria-label={`Change password for ${t.fullName}`} title="Change / Reveal Password" className="p-1.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950 text-blue-700 dark:text-blue-400">
                          <KeyRound className="h-4 w-4" />
                        </button>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(t)}
                          aria-label={`Delete teacher ${t.fullName}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-900 ml-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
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

      {/* Add/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Teacher' : 'Add Teacher'} maxWidth="max-w-xl">
        <form onSubmit={handleSave} className="space-y-4">
          {error && <p className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Teacher Name *</label>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Employee ID *</label>
              <input required value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Email (admin record)</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Qualification</label>
              <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Specialization</label>
              <input value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Experience (Years)</label>
              <input type="number" min="0" step="0.5" value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Photograph</label>
              <input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setForm({ ...form, photoUrl: await fileToDataUrl(f) }); }} className="text-xs text-slate-600 dark:text-slate-400" />
            </div>
            {!editing && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Teacher Password (manual) *</label>
                  <input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min 8 chars, letters & numbers" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Confirm Password *</label>
                  <input type="password" required minLength={8} value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} placeholder="Re-enter password" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
                </div>
              </>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg">Cancel</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60">
              {busy ? 'Saving...' : editing ? 'Save Changes' : 'Create Teacher'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title="Faculty Profile" maxWidth="max-w-md">
        {viewing && (
          <div className="space-y-3 text-sm">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{viewing.fullName}</h3>
            <p className="font-mono text-xs text-slate-500">{viewing.employeeId} · {viewing.qualification || '—'}</p>
            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div><span className="text-slate-500">Specialization</span><p className="font-medium text-slate-900 dark:text-white">{viewing.specialization || '—'}</p></div>
              <div><span className="text-slate-500">Experience</span><p className="font-medium text-slate-900 dark:text-white">{viewing.experienceYears} years</p></div>
              <div><span className="text-slate-500">Classes</span><p className="font-medium text-slate-900 dark:text-white">{viewing.assignedClasses?.join(', ') || 'None'}</p></div>
              <div><span className="text-slate-500">Workload</span><p className="font-medium text-slate-900 dark:text-white">{viewing.weeklyWorkload ?? 0} periods/wk</p></div>
            </div>
          </div>
        )}
      </Modal>

      <IdCardModal
        open={Boolean(idCard)}
        onClose={() => setIdCard(null)}
        schoolName={schoolName}
        logoUrl={logoUrl}
        person={
          idCard
            ? {
                name: idCard.fullName,
                role: 'Faculty',
                idLabel: 'Employee ID',
                idValue: idCard.employeeId,
                subtitle: idCard.specialization || idCard.qualification || 'Teacher',
                photoUrl: idCard.photoUrl,
                extraLines: [
                  { label: 'Phone', value: idCard.phone },
                  { label: 'Email', value: idCard.email },
                ],
              }
            : null
        }
      />

      <CredentialModal
        open={Boolean(credTarget)}
        onClose={() => setCredTarget(null)}
        target={
          credTarget?.userId
            ? { userId: credTarget.userId, fullName: credTarget.fullName, roleLabel: 'Teacher', identifier: credTarget.employeeId }
            : null
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        title="Delete Teacher Account"
        entityName={deleteTarget?.fullName || ''}
        entityCode={deleteTarget?.employeeId}
        consequences={[
          'Immediately revokes active Teacher Workspace login sessions.',
          'Removes active class, section, and timetable assignments for this teacher.',
          'Preserves historical academic and attendance records in the database archive.',
          'Logs this deletion in the school audit trail.',
        ]}
        loading={busy}
        confirmLabel="Delete Teacher"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
