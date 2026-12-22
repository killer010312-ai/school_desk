import {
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
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, fileToDataUrl } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { RoleRecord, StaffRecord, UserSession } from '../../shared/types.ts';
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog.tsx';
import { CredentialModal } from '../ui/CredentialModal.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { IdCardModal } from '../ui/IdCardModal.tsx';
import { Modal } from '../ui/Modal.tsx';

interface StaffModuleProps {
  user: UserSession;
  schoolName: string;
  logoUrl?: string | null;
}

const EMPTY_STAFF = {
  fullName: '',
  employeeId: '',
  email: '',
  phone: '',
  photoUrl: '' as string | null,
  roleKey: 'accountant',
  department: '',
  category: 'Operations',
  shift: 'Day',
  joinDate: new Date().toISOString().slice(0, 10),
  status: 'active',
  password: '',
  confirmPassword: '',
};

export function StaffModule({ user, schoolName, logoUrl }: StaffModuleProps) {
  const canWrite = hasPermission(user.permissions, 'staff', 'write');
  const canCreds = hasPermission(user.permissions, 'credentials', 'read');
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffRecord | null>(null);
  const [viewing, setViewing] = useState<StaffRecord | null>(null);
  const [idCard, setIdCard] = useState<StaffRecord | null>(null);
  const [credTarget, setCredTarget] = useState<StaffRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffRecord | null>(null);
  const [form, setForm] = useState(EMPTY_STAFF);
  const [error, setError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<{ name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [st, rs] = await Promise.all([
        apiRequest<StaffRecord[]>('/api/staff'),
        apiRequest<RoleRecord[]>('/api/roles'),
      ]);
      setStaff(st);
      setRoles(rs.filter((r) => !['student', 'teacher', 'parent', 'super_admin'].includes(r.roleKey)));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = staff.filter(
    (s) =>
      !query.trim() ||
      s.fullName.toLowerCase().includes(query.toLowerCase()) ||
      s.employeeId.toLowerCase().includes(query.toLowerCase()) ||
      (s.roleLabel || '').toLowerCase().includes(query.toLowerCase()) ||
      s.department.toLowerCase().includes(query.toLowerCase()),
  );

  function openAdd() {
    setEditing(null);
    setError(null);
    setForm({ ...EMPTY_STAFF, roleKey: roles[0]?.roleKey || 'accountant' });
    setModalOpen(true);
  }

  function openEdit(s: StaffRecord) {
    setEditing(s);
    setError(null);
    setForm({
      fullName: s.fullName,
      employeeId: s.employeeId,
      email: s.email,
      phone: s.phone,
      photoUrl: s.photoUrl,
      roleKey: s.roleKey,
      department: s.department,
      category: s.category,
      shift: s.shift,
      joinDate: s.joinDate,
      status: s.status,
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
      if (editing) {
        await apiRequest(`/api/staff/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
      } else {
        await apiRequest('/api/staff', { method: 'POST', body: JSON.stringify(form) });
        setCreatedBanner({ name: form.fullName, password: form.password });
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save employee.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(s: StaffRecord) {
    const next = s.status === 'active' ? 'inactive' : 'active';
    await apiRequest(`/api/staff/${s.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
    await load();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/staff/${deleteTarget.id}`, { method: 'DELETE' });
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
            placeholder="Search staff name, role, dept..."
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
            Add Staff Member
          </button>
        )}
      </div>

      {createdBanner && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-emerald-900 dark:text-emerald-200">
            <span className="font-semibold">{createdBanner.name}</span> added. Manually assigned password:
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
          icon={Users}
          title="No non-teaching staff added yet."
          description="Add accountants, librarians, receptionists, transport coordinators, IT staff, or custom employee roles."
          actionLabel={canWrite ? 'Add Staff Member' : undefined}
          onAction={canWrite ? openAdd : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Employee ID</th>
                <th className="py-3 px-4">Assigned Role</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Category · Shift</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{s.fullName}</td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">{s.employeeId}</td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{s.roleLabel || s.roleKey}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{s.department || '—'}</td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{s.category} · {s.shift}</td>
                  <td className="py-3 px-4 text-xs font-medium capitalize text-slate-700 dark:text-slate-300">{s.status}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => setViewing(s)} aria-label={`View profile for ${s.fullName}`} title="View Profile" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <Eye className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => setIdCard(s)} aria-label={`Print ID for ${s.fullName}`} title="Print ID" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <IdCard className="h-4 w-4" />
                      </button>
                      {canWrite && (
                        <>
                          <button type="button" onClick={() => openEdit(s)} aria-label={`Edit ${s.fullName}`} title="Edit" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => toggleStatus(s)} aria-label={`${s.status === 'active' ? 'Deactivate' : 'Activate'} ${s.fullName}`} title={s.status === 'active' ? 'Deactivate' : 'Activate'} className="p-1.5 rounded hover:bg-amber-50 dark:hover:bg-amber-950 text-amber-600 dark:text-amber-400">
                            <Power className="h-4 w-4" />
                          </button>
                        </>
                      )}
                      {canCreds && s.userId && (
                        <button type="button" onClick={() => setCredTarget(s)} aria-label={`Change password for ${s.fullName}`} title="Change / Reveal Password" className="p-1.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950 text-blue-700 dark:text-blue-400">
                          <KeyRound className="h-4 w-4" />
                        </button>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          aria-label={`Delete staff member ${s.fullName}`}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Staff Member' : 'Add Staff Member'} maxWidth="max-w-xl">
        <form onSubmit={handleSave} className="space-y-4">
          {error && <p className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Employee Name *</label>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Employee ID *</label>
              <input required value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Assigned Role *</label>
              <select value={form.roleKey} onChange={(e) => setForm({ ...form, roleKey: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white">
                {roles.map((r) => <option key={r.roleKey} value={r.roleKey}>{r.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Department</label>
              <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Category</label>
              <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Shift</label>
              <select value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white">
                <option value="Day">Day</option>
                <option value="Morning">Morning</option>
                <option value="Afternoon">Afternoon</option>
                <option value="Night">Night</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Photograph</label>
              <input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setForm({ ...form, photoUrl: await fileToDataUrl(f) }); }} className="text-xs text-slate-600 dark:text-slate-400" />
            </div>
            {!editing && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Employee Password (manual) *</label>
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
              {busy ? 'Saving...' : editing ? 'Save Changes' : 'Create Employee'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title="Employee Profile" maxWidth="max-w-md">
        {viewing && (
          <div className="space-y-3 text-sm">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{viewing.fullName}</h3>
            <p className="font-mono text-xs text-slate-500">{viewing.employeeId} · {viewing.roleLabel}</p>
            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div><span className="text-slate-500">Department</span><p className="font-medium text-slate-900 dark:text-white">{viewing.department || '—'}</p></div>
              <div><span className="text-slate-500">Shift</span><p className="font-medium text-slate-900 dark:text-white">{viewing.shift}</p></div>
              <div><span className="text-slate-500">Email</span><p className="font-medium text-slate-900 dark:text-white">{viewing.email || '—'}</p></div>
              <div><span className="text-slate-500">Phone</span><p className="font-medium text-slate-900 dark:text-white">{viewing.phone || '—'}</p></div>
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
                role: idCard.roleLabel || 'Staff',
                idLabel: 'Employee ID',
                idValue: idCard.employeeId,
                subtitle: idCard.department || idCard.category,
                photoUrl: idCard.photoUrl,
                extraLines: [
                  { label: 'Shift', value: idCard.shift },
                  { label: 'Phone', value: idCard.phone },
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
            ? { userId: credTarget.userId, fullName: credTarget.fullName, roleLabel: credTarget.roleLabel || 'Staff', identifier: credTarget.employeeId }
            : null
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        title="Delete Staff Account"
        entityName={deleteTarget?.fullName || ''}
        entityCode={`${deleteTarget?.employeeId || ''} · ${deleteTarget?.roleLabel || ''}`}
        consequences={[
          'Immediately revokes active login sessions and removes stored credentials.',
          'Removes active role permissions assigned to this employee account.',
          'Preserves historical audit and operational records in the archive.',
          'Records this deletion in the school audit log.',
        ]}
        loading={busy}
        confirmLabel="Delete Employee"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
