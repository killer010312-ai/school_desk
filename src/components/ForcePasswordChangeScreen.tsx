import { Eye, EyeOff, KeyRound, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type { UserSession } from '../shared/types.ts';
import { Logo } from './ui/Logo.tsx';

interface ForcePasswordChangeScreenProps {
  user: UserSession;
  schoolName: string;
  logoUrl?: string | null;
  onPasswordUpdated: (user: UserSession, token: string) => void;
  onLogout: () => void;
}

export function ForcePasswordChangeScreen({
  user,
  schoolName,
  logoUrl,
  onPasswordUpdated,
  onLogout,
}: ForcePasswordChangeScreenProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (!/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError('New password must include both letters and numbers.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Please choose a new password different from your temporary password.');
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserSession }>('/api/auth/change-own-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setAuthToken(res.token);
      onPasswordUpdated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950">
      <div className="lg:w-[44%] bg-[#060f20] text-white p-8 sm:p-12 flex flex-col justify-between border-r border-white/10">
        <div className="flex items-center justify-between gap-4">
          <Logo dark logoUrl={logoUrl} />
          <span className="text-xs font-medium text-[#e0c37a] truncate">{schoolName}</span>
        </div>

        <div className="my-12 lg:my-0 space-y-5 max-w-md">
          <div className="h-12 w-12 rounded-xl bg-[#c9a24b]/15 border border-[#c9a24b]/35 text-[#e0c37a] flex items-center justify-center">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
            Secure Your Administrator Account
          </h1>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            You signed in using a temporary password. To protect student records, finances, and school operations, you must set a permanent password before opening the dashboard.
          </p>
          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 text-xs text-slate-300 space-y-1">
            <p className="font-semibold text-white">Signed in as</p>
            <p>{user.fullName} · {user.roleLabel}</p>
            {user.email && <p className="text-[#e0c37a]">{user.email}</p>}
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 self-start text-sm text-slate-300 hover:text-white transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Sign out and change later
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-7 sm:p-9 space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-[#e0c37a] mb-2">
              <KeyRound className="h-4 w-4" />
              Temporary Password Update Required
            </div>
            <h2 className="font-display text-2xl font-bold text-[#0b1933] dark:text-white">
              Set a New Password
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Your new password must be at least 8 characters, include letters and numbers, and differ from your temporary password.
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="current-temp-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Current Temporary Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="current-temp-password"
                  type={showPasswords ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your temporary password"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-10 py-2.5 text-sm text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="new-permanent-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                New Password
              </label>
              <input
                id="new-permanent-password"
                type={showPasswords ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 chars with letters & numbers"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="confirm-new-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Confirm New Password
              </label>
              <input
                id="confirm-new-password"
                type={showPasswords ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0b1933] hover:bg-blue-900 dark:bg-[#e0c37a] dark:text-[#071226] dark:hover:bg-[#edd79b] rounded-lg transition-colors disabled:opacity-60"
            >
              {busy ? 'Updating Password...' : 'Update Password & Open Dashboard'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
