import { ShieldCheck } from 'lucide-react';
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
  if (!target) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Account Sign-In Access"
      subtitle={`${target.fullName} · ${target.roleLabel} · ${target.identifier}`}
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white">
              Secured with Firebase Google Sign-In
            </p>
            <p>
              SCHOOLDESK does not store plaintext or recoverable passwords. To grant access, make sure this user&apos;s Google email address is saved on their profile, then ask them to sign in with Google on their portal.
            </p>
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#0b1933] text-white hover:bg-blue-900"
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
