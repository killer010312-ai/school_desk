import { Save, UserCircle2 } from 'lucide-react';
import { useState } from 'react';
import { apiRequest, fileToDataUrl } from '../../lib/api.ts';
import { PORTAL_LABELS } from '../../shared/rbac.ts';
import type { UserSession } from '../../shared/types.ts';

interface ProfileModuleProps {
  user: UserSession;
  onUpdated: () => void;
}

export function ProfileModule({ user, onUpdated }: ProfileModuleProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [photoUrl, setPhotoUrl] = useState<string | null>(user.photoUrl);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await apiRequest('/api/auth/profile', { method: 'PUT', body: JSON.stringify({ fullName, photoUrl }) });
      setMessage('Profile updated.');
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">My Profile</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">Manage your display name and profile picture inside {PORTAL_LABELS[user.portal]}.</p>
      </div>

      {message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">{message}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      <form onSubmit={save} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex items-center gap-4">
          {photoUrl ? (
            <img src={photoUrl} alt={user.fullName} className="h-16 w-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700" />
          ) : (
            <div className="h-16 w-16 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
              <UserCircle2 className="h-9 w-9" />
            </div>
          )}
          <div className="space-y-1">
            <label className="inline-block px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              Upload Photo
              <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try { setPhotoUrl(await fileToDataUrl(file)); } catch (err) { setError(err instanceof Error ? err.message : 'Invalid image.'); }
              }} />
            </label>
            <p className="text-xs text-slate-400">PNG or JPG up to 2 MB.</p>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Full Name</label>
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
        </div>

        <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-sm">
          <div>
            <p className="text-xs text-slate-500">Assigned Role</p>
            <p className="font-medium mt-0.5">{user.roleLabel}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Active Workspace</p>
            <p className="font-medium mt-0.5">{PORTAL_LABELS[user.portal]}</p>
          </div>
          {user.identifier && (
            <div>
              <p className="text-xs text-slate-500">ID</p>
              <p className="font-mono text-xs mt-0.5">{user.identifier}</p>
            </div>
          )}
          {user.email && (
            <div>
              <p className="text-xs text-slate-500">Email</p>
              <p className="mt-0.5">{user.email}</p>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-60">
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
