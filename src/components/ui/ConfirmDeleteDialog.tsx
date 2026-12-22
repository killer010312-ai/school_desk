import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal.tsx';

interface ConfirmDeleteDialogProps {
  open: boolean;
  title: string;
  entityName: string;
  entityCode?: string;
  consequences: string[];
  loading?: boolean;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDeleteDialog({
  open,
  title,
  entityName,
  entityCode,
  consequences,
  loading = false,
  confirmLabel = 'Confirm Delete',
  onConfirm,
  onClose,
}: ConfirmDeleteDialogProps) {
  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60">
          <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="text-sm text-red-900 dark:text-red-200">
            <p className="font-semibold">{entityName}</p>
            {entityCode && <p className="font-mono text-xs mt-0.5 opacity-80">{entityCode}</p>}
          </div>
        </div>

        <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
          {consequences.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            {loading ? 'Deleting...' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
