import { Database, Download, History, Plus, Save, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, fileToDataUrl } from '../../lib/api.ts';
import { ALL_MODULES, PORTAL_LABELS } from '../../shared/rbac.ts';
import type { AcademicYear, AuditLog, PortalKey, RoleRecord, SchoolSettings } from '../../shared/types.ts';
import { Modal } from '../ui/Modal.tsx';
import { WebsiteContentTab } from './WebsiteContentTab.tsx';

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

interface SettingsModuleProps {
  onSettingsUpdated: (settings: SchoolSettings) => void;
}

export function SettingsModule({ onSettingsUpdated }: SettingsModuleProps) {
  const [tab, setTab] = useState<'profile' | 'website' | 'years' | 'roles' | 'backups' | 'audit'>('profile');
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [checkpoints, setCheckpoints] = useState<Array<{ filename: string; sizeBytes: number; createdAt: string }>>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);

  const [yearForm, setYearForm] = useState({ name: '', startDate: '', endDate: '', isCurrent: true });
  const [roleModal, setRoleModal] = useState(false);
  const [roleForm, setRoleForm] = useState<{ label: string; portal: PortalKey; description: string }>({ label: '', portal: 'staff', description: '' });
  const [selectedRole, setSelectedRole] = useState<RoleRecord | null>(null);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadSettings = useCallback(async () => {
    const s = await apiRequest<SchoolSettings>('/api/settings');
    setSettings(s);
    onSettingsUpdated(s);
  }, [onSettingsUpdated]);

  const loadYears = useCallback(async () => { setYears(await apiRequest<AcademicYear[]>('/api/academic-years')); }, []);
  const loadRoles = useCallback(async () => {
    const list = await apiRequest<RoleRecord[]>('/api/roles');
    setRoles(list);
    if (!selectedRole && list.length > 0) setSelectedRole(list[0]);
  }, [selectedRole]);
  const loadBackups = useCallback(async () => {
    setCheckpoints(
      await apiRequest<Array<{ filename: string; sizeBytes: number; createdAt: string }>>('/api/backups').catch(() => []),
    );
  }, []);
  const loadAudit = useCallback(async () => { setLogs(await apiRequest<AuditLog[]>('/api/audit-logs?limit=150').catch(() => [])); }, []);

  useEffect(() => { loadSettings(); }, [loadSettings]);
  useEffect(() => {
    if (tab === 'years') loadYears();
    if (tab === 'roles') loadRoles();
    if (tab === 'backups') loadBackups();
    if (tab === 'audit') loadAudit();
  }, [tab, loadAudit, loadBackups, loadRoles, loadYears]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/settings', { method: 'PUT', body: JSON.stringify(settings) });
      setNotice('School settings saved.');
      loadSettings();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save settings.'); }
  }

  async function addYear(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/academic-years', { method: 'POST', body: JSON.stringify(yearForm) });
      setYearForm({ name: '', startDate: '', endDate: '', isCurrent: false });
      setNotice('Academic year added.');
      loadYears();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to add academic year.'); }
  }

  async function createRole(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/roles', { method: 'POST', body: JSON.stringify(roleForm) });
      setRoleModal(false);
      setRoleForm({ label: '', portal: 'staff', description: '' });
      setNotice('Custom role created. Configure its module permissions below.');
      loadRoles();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to create role.'); }
  }

  async function saveRolePermissions() {
    if (!selectedRole) return;
    setError('');
    try {
      await apiRequest(`/api/roles/${selectedRole.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: selectedRole.permissions }),
      });
      setNotice(`Saved permissions for ${selectedRole.label}.`);
      loadRoles();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to update permissions.'); }
  }

  async function createCheckpoint() {
    await apiRequest('/api/backups/checkpoint', { method: 'POST' });
    setNotice('Server backup checkpoint created.');
    loadBackups();
  }

  async function restoreCheckpoint(filename: string) {
    await apiRequest('/api/backups/restore-file', { method: 'POST', body: JSON.stringify({ filename }) });
    setNotice('Backup restored safely. A pre-restore safety checkpoint was created automatically.');
    loadBackups();
  }

  async function handleRestoreUpload(file: File) {
    setError('');
    try {
      const text = await file.text();
      const snapshot = JSON.parse(text);
      await apiRequest('/api/backups/restore', { method: 'POST', body: JSON.stringify({ snapshot }) });
      setNotice('Uploaded backup restored successfully.');
      loadBackups();
    } catch (err) { setError(err instanceof Error ? err.message : 'Invalid backup file.'); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">School Settings</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Configure school profile, academic years, custom roles & permissions, backups, and audit logs.</p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
          {([
            ['profile', 'Profile & Rules'],
            ['website', 'Website Content'],
            ['years', 'Academic Years'],
            ['roles', 'Roles & Permissions'],
            ['backups', 'Backup & Recovery'],
            ['audit', 'Audit Logs'],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setTab(key)} className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md ${tab === key ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">{notice}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'profile' && settings && (
        <form onSubmit={saveProfile} className="space-y-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">School Name</label>
              <input value={settings.schoolName} onChange={(e) => setSettings({ ...settings, schoolName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Tagline</label>
              <input value={settings.tagline} onChange={(e) => setSettings({ ...settings, tagline: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">School Email</label>
              <input type="email" value={settings.email} onChange={(e) => setSettings({ ...settings, email: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Phone</label>
              <input value={settings.phone} onChange={(e) => setSettings({ ...settings, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium mb-1">Address</label>
              <input value={settings.address} onChange={(e) => setSettings({ ...settings, address: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Currency Code</label>
              <input value={settings.currency} onChange={(e) => setSettings({ ...settings, currency: e.target.value.toUpperCase() })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Low-Attendance Alert Threshold (%)</label>
              <input type="number" min={10} max={100} value={settings.lowAttendanceThreshold} onChange={(e) => setSettings({ ...settings, lowAttendanceThreshold: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">School Start / End Time</label>
              <div className="grid grid-cols-2 gap-2">
                <input type="time" value={settings.schoolStartTime} onChange={(e) => setSettings({ ...settings, schoolStartTime: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                <input type="time" value={settings.schoolEndTime} onChange={(e) => setSettings({ ...settings, schoolEndTime: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">School Logo</label>
              <input type="file" accept="image/*" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const url = await fileToDataUrl(file);
                setSettings({ ...settings, logoUrl: url });
              }} className="text-xs text-slate-500" />
            </div>
          </div>

          <div>
            <p className="text-sm font-medium mb-2">Working Days</p>
            <div className="flex flex-wrap gap-2">
              {ALL_DAYS.map((day) => {
                const active = settings.workingDays.includes(day);
                return (
                  <button key={day} type="button" onClick={() => setSettings({ ...settings, workingDays: active ? settings.workingDays.filter((d) => d !== day) : [...settings.workingDays, day] })} className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${active ? 'bg-blue-700 text-white border-blue-700' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
              <p className="font-semibold">Email Delivery (SMTP)</p>
              <p className="mt-1 text-slate-500">{settings.smtpConfigured ? 'Configured via server environment.' : 'Not yet configured — set SMTP_HOST, SMTP_USER, and SMTP_PASS on the server.'}</p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
              <p className="font-semibold">SMS Gateway</p>
              <p className="mt-1 text-slate-500">{settings.smsConfigured ? 'Configured via server environment.' : 'Not yet configured — set SMS_PROVIDER_KEY on the server.'}</p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
              <p className="font-semibold">Authentication & Database</p>
              <p className="mt-1 text-slate-500">Powered by Firebase Authentication (Google Sign-In) and Cloud Firestore.</p>
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">
              <Save className="h-4 w-4" /> Save Settings
            </button>
          </div>
        </form>
      )}

      {tab === 'website' && <WebsiteContentTab />}

      {tab === 'years' && (
        <div className="space-y-4">
          <form onSubmit={addYear} className="grid sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <input required placeholder="e.g., 2026–2027" value={yearForm.name} onChange={(e) => setYearForm({ ...yearForm, name: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="date" required value={yearForm.startDate} onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="date" required value={yearForm.endDate} onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium"><Plus className="h-4 w-4" /> Add Year</button>
          </form>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {years.length === 0 ? <p className="p-6 text-sm text-slate-500 text-center">No academic years configured yet.</p> : years.map((y) => (
              <div key={y.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">{y.name} {y.isCurrent && <span className="ml-2 text-xs text-emerald-700 dark:text-emerald-400">Active</span>}</p>
                  <p className="text-xs font-mono text-slate-500">{y.startDate} to {y.endDate}</p>
                </div>
                <div className="flex gap-2">
                  {!y.isCurrent && <button type="button" onClick={async () => { await apiRequest(`/api/academic-years/${y.id}/activate`, { method: 'POST' }); loadYears(); }} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Set Active</button>}
                  <button type="button" onClick={async () => { await apiRequest(`/api/academic-years/${y.id}`, { method: 'DELETE' }); loadYears(); }} className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'roles' && (
        <div className="grid lg:grid-cols-3 gap-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
            <div className="flex items-center justify-between px-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-sm font-semibold">Roles ({roles.length})</span>
              <button type="button" onClick={() => setRoleModal(true)} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400"><Plus className="h-3.5 w-3.5" /> Custom Role</button>
            </div>
            <div className="max-h-[480px] overflow-y-auto space-y-1">
              {roles.map((r) => (
                <button key={r.id} type="button" onClick={() => setSelectedRole(JSON.parse(JSON.stringify(r)))} className={`w-full text-left px-3 py-2 rounded-lg text-sm ${selectedRole?.id === r.id ? 'bg-blue-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                  <p className="font-medium truncate">{r.label}</p>
                  <p className={`text-[11px] truncate ${selectedRole?.id === r.id ? 'text-blue-100' : 'text-slate-400'}`}>{PORTAL_LABELS[r.portal]}{r.isSystem ? ' · Built-in' : ' · Custom'}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            {selectedRole ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-blue-700 dark:text-blue-400" /> {selectedRole.label}</h3>
                    <p className="text-xs text-slate-500">{selectedRole.description || PORTAL_LABELS[selectedRole.portal]}</p>
                  </div>
                  <div className="flex gap-2">
                    {!selectedRole.isSystem && (
                      <button type="button" onClick={async () => { await apiRequest(`/api/roles/${selectedRole.id}`, { method: 'DELETE' }); setSelectedRole(null); loadRoles(); }} className="px-3 py-1.5 rounded-lg border border-red-300 text-red-600 text-xs font-medium">Delete Role</button>
                    )}
                    <button type="button" disabled={selectedRole.roleKey === 'super_admin'} onClick={saveRolePermissions} className="px-4 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-medium disabled:opacity-50">Save Permissions</button>
                  </div>
                </div>
                <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-3">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-slate-500"><tr><th className="py-2">Module</th><th className="py-2 text-center">View</th><th className="py-2 text-center">Manage / Write</th></tr></thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {ALL_MODULES.map((m) => {
                        const perm = selectedRole.permissions[m.key] || { read: false, write: false };
                        return (
                          <tr key={m.key}>
                            <td className="py-2">{m.label}</td>
                            <td className="py-2 text-center">
                              <input type="checkbox" disabled={selectedRole.roleKey === 'super_admin'} checked={perm.read || perm.write} onChange={(e) => setSelectedRole({ ...selectedRole, permissions: { ...selectedRole.permissions, [m.key]: { read: e.target.checked, write: e.target.checked ? perm.write : false } } })} />
                            </td>
                            <td className="py-2 text-center">
                              <input type="checkbox" disabled={selectedRole.roleKey === 'super_admin'} checked={perm.write} onChange={(e) => setSelectedRole({ ...selectedRole, permissions: { ...selectedRole.permissions, [m.key]: { read: e.target.checked ? true : perm.read, write: e.target.checked } } })} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : <p className="text-sm text-slate-500">Select a role to view or edit permissions.</p>}
          </div>
        </div>
      )}

      {tab === 'backups' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={createCheckpoint} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium"><Database className="h-4 w-4" /> Create Cloud Checkpoint</button>
            <button
              type="button"
              onClick={async () => {
                const res = await apiRequest<{ filename: string; snapshot: Record<string, unknown> }>('/api/backups/checkpoint', { method: 'POST' });
                const blob = new Blob([JSON.stringify(res.snapshot, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = res.filename;
                a.click();
                URL.revokeObjectURL(url);
                setNotice('Downloaded JSON backup snapshot from Cloud Firestore.');
                loadBackups();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" /> Download JSON Backup
            </button>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
              <Upload className="h-4 w-4" /> Restore from JSON File
              <input type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleRestoreUpload(f); }} />
            </label>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {checkpoints.length === 0 ? <p className="p-6 text-sm text-slate-500 text-center">No server checkpoints created yet.</p> : checkpoints.map((cp) => (
              <div key={cp.filename} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-sm font-medium">{cp.filename}</p>
                  <p className="text-xs text-slate-500">{(cp.sizeBytes / 1024).toFixed(1)} KB · {new Date(cp.createdAt).toLocaleString()}</p>
                </div>
                <button type="button" onClick={() => restoreCheckpoint(cp.filename)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">Restore</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {logs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 flex flex-col items-center gap-2"><History className="h-6 w-6 opacity-50" /> No audit activity logged yet.</div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-left font-semibold text-slate-500"><tr><th className="px-4 py-3">Time</th><th className="px-4 py-3">Actor</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Details</th></tr></thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 font-mono whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{l.userName} <span className="text-slate-400">({l.userRole})</span></td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">{l.action}</td>
                    <td className="px-4 py-2.5">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <Modal open={roleModal} title="Create Custom Role" onClose={() => setRoleModal(false)}>
        <form onSubmit={createRole} className="space-y-4">
          <input required placeholder="Role name (e.g., Sports Coordinator)" value={roleForm.label} onChange={(e) => setRoleForm({ ...roleForm, label: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <select value={roleForm.portal} onChange={(e) => setRoleForm({ ...roleForm, portal: e.target.value as PortalKey })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
            <option value="staff">Staff Hub</option><option value="office">School Office</option><option value="teacher">Teacher Workspace</option>
          </select>
          <input placeholder="Description" value={roleForm.description} onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setRoleModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Create Role</button></div>
        </form>
      </Modal>
    </div>
  );
}
