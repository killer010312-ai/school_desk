import { Check, Copy, Eye, EyeOff, KeyRound, Lock, LogOut } from 'lucide-react';
import { useState } from 'react';
import { ApiError, apiRequest, setReauthToken } from '../../lib/api.ts';
import { Modal } from './Modal.tsx';

interface CredentialModalProps {
  open: boolean;
  target: {
    userId: number;
    fullName: string;
    roleLabel: string;
    identifier: string;
  } | null;
  onClose: () => void;
}

export function CredentialModal({ open, target, onClose }: CredentialModalProps) {
  const [adminPassword, setAdminPassword] = useState('');
  const [needsReauth, setNeedsReauth] = useState(false);
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [showPlain, setShowPlain] = useState(false);
  const [unrecoverableReason, setUnrecoverableReason] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [revokeSessions, setRevokeSessions] = useState(true);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'current' | 'new' | null>(null);
  const [busy, setBusy] = useState(false);

  if (!target) return null;

  const resetLocal = () => {
    setRevealedPassword(null);
    setUnrecoverableReason(null);
    setNewPassword('');
    setConfirmPassword('');
    setAdminPassword('');
    setNeedsReauth(false);
    setMessage(null);
    setShowPlain(false);
    onClose();
  };

  async function revealCurrent() {
    if (!target) return;
    setBusy(true);
    setMessage(null);
    setUnrecoverableReason(null);
    try {
      const res = await apiRequest<{ recoverable: boolean; password?: string; reason?: string; persistentVault?: boolean }>(
        `/api/credentials/${target.userId}/reveal`,
        { method: 'POST', useReauth: true },
      );
      if (res.recoverable && res.password) {
        setRevealedPassword(res.password);
        setShowPlain(true);
        setNeedsReauth(false);
      } else {
        setUnrecoverableReason(res.reason || 'Credential is not currently recoverable.');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'REAUTH_REQUIRED') {
        setNeedsReauth(true);
      } else {
        setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to reveal credential.' });
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitReauth(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiRequest<{ reauthToken: string }>('/api/auth/reauth', {
        method: 'POST',
        body: JSON.stringify({ password: adminPassword }),
      });
      setReauthToken(res.reauthToken);
      setAdminPassword('');
      setNeedsReauth(false);
      await revealCurrent();
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Re-authentication failed.' });
      setBusy(false);
    }
  }

  async function copyPassword(value: string, key: 'current' | 'new') {
    if (!target) return;
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
    await apiRequest(`/api/credentials/${target.userId}/audit-copy`, { method: 'POST' }).catch(() => undefined);
  }

  async function submitNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    if (newPassword !== confirmPassword) {
      setMessage({ type: 'err', text: 'Passwords do not match.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await apiRequest(`/api/credentials/${target.userId}/change-password`, {
        method: 'POST',
        body: JSON.stringify({ password: newPassword, confirmPassword, revokeSessions }),
      });
      setRevealedPassword(newPassword);
      setShowPlain(true);
      setUnrecoverableReason(null);
      setMessage({ type: 'ok', text: 'Password updated and stored securely in encrypted credential vault.' });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update password.' });
    } finally {
      setBusy(false);
    }
  }

  async function revokeAllSessions() {
    if (!target) return;
    setBusy(true);
    setMessage(null);
    try {
      await apiRequest(`/api/credentials/${target.userId}/revoke-sessions`, { method: 'POST' });
      setMessage({ type: 'ok', text: 'All active login sessions for this account have been revoked.' });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to revoke sessions.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={resetLocal}
      title="Credential Management"
      subtitle={`${target.fullName} · ${target.roleLabel} · ${target.identifier}`}
      maxWidth="max-w-lg"
    >
      <div className="space-y-6">
        {message && (
          <div
            className={`px-3.5 py-2.5 rounded-lg text-sm border ${
              message.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-900'
                : 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900'
            }`}
          >
            {message.text}
          </div>
        )}

        {/* Current Encrypted Credential Reveal */}
        <section className="space-y-3 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              Current Issued Password
            </h3>
            {!revealedPassword && (
              <button
                type="button"
                onClick={revealCurrent}
                disabled={busy}
                className="px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg transition-colors"
              >
                Reveal Current Password
              </button>
            )}
          </div>

          {needsReauth && (
            <form onSubmit={submitReauth} className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Enter your administrator password to verify your identity before revealing encrypted credentials. This action is recorded in the audit log.
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Your administrator password"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  Verify
                </button>
              </div>
            </form>
          )}

          {revealedPassword && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <code className="flex-1 font-mono text-sm text-slate-900 dark:text-white break-all">
                {showPlain ? revealedPassword : '••••••••••••'}
              </code>
              <button
                type="button"
                onClick={() => setShowPlain((v) => !v)}
                aria-label={showPlain ? 'Hide password' : 'Show password'}
                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
              >
                {showPlain ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => copyPassword(revealedPassword, 'current')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                {copiedKey === 'current' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'current' ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}

          {unrecoverableReason && (
            <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 rounded-lg">
              {unrecoverableReason}
            </p>
          )}
        </section>

        {/* Manually Set / Change Password */}
        <form onSubmit={submitNewPassword} className="space-y-3 pb-5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            Set New Password Manually
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">New Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars, letters & numbers"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Confirm Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={revokeSessions}
              onChange={(e) => setRevokeSessions(e.target.checked)}
              className="rounded border-slate-300"
            />
            Sign out any active sessions after updating password
          </label>
          <div className="flex items-center justify-between pt-1">
            {newPassword && newPassword === confirmPassword ? (
              <button
                type="button"
                onClick={() => copyPassword(newPassword, 'new')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              >
                {copiedKey === 'new' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'new' ? 'Copied' : 'Copy Newly Entered'}
              </button>
            ) : <span />}
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              Update Password
            </button>
          </div>
        </form>

        {/* Revoke Active Sessions */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Active Login Sessions</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Immediately sign this account out on all devices.</p>
          </div>
          <button
            type="button"
            onClick={revokeAllSessions}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/50 border border-red-200 dark:border-red-900 rounded-lg whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Revoke Sessions
          </button>
        </div>
      </div>
    </Modal>
  );
}
