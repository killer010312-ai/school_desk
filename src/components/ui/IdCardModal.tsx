import { Printer } from 'lucide-react';
import { Logo } from './Logo.tsx';
import { Modal } from './Modal.tsx';

interface IdCardModalProps {
  open: boolean;
  onClose: () => void;
  schoolName: string;
  logoUrl?: string | null;
  person: {
    name: string;
    role: string;
    idLabel: string;
    idValue: string;
    subtitle: string;
    photoUrl?: string | null;
    extraLines: Array<{ label: string; value: string }>;
  } | null;
}

export function IdCardModal({ open, onClose, schoolName, logoUrl, person }: IdCardModalProps) {
  if (!person) return null;
  return (
    <Modal open={open} onClose={onClose} title="Identity Card Preview" maxWidth="max-w-md">
      <div className="space-y-5">
        <div className="mx-auto max-w-[320px] rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white text-slate-900 shadow-lg">
          <div className="bg-[#0b1933] px-5 py-4 text-white flex items-center justify-between">
            <Logo dark logoUrl={logoUrl} showWordmark={false} />
            <div className="text-right">
              <p className="font-display text-sm font-bold leading-tight">{schoolName}</p>
              <p className="text-[11px] text-blue-200">{person.role} ID Card</p>
            </div>
          </div>
          <div className="p-5 flex flex-col items-center text-center">
            {person.photoUrl ? (
              <img
                src={person.photoUrl}
                alt={person.name}
                referrerPolicy="no-referrer"
                className="h-20 w-20 rounded-xl object-cover border border-slate-200 mb-3"
              />
            ) : (
              <div className="h-20 w-20 rounded-xl bg-blue-50 text-blue-800 flex items-center justify-center font-display text-2xl font-bold border border-blue-100 mb-3">
                {person.name.charAt(0).toUpperCase()}
              </div>
            )}
            <h3 className="font-display text-lg font-bold text-slate-900">{person.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{person.subtitle}</p>
            <div className="mt-4 w-full border-t border-slate-100 pt-3 space-y-1.5 text-left text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{person.idLabel}</span>
                <span className="font-mono font-semibold text-slate-900">{person.idValue}</span>
              </div>
              {person.extraLines.map((line, i) => (
                <div key={i} className="flex justify-between gap-2">
                  <span className="text-slate-500">{line.label}</span>
                  <span className="font-medium text-slate-800 truncate">{line.value || '—'}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 no-print">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            <Printer className="h-4 w-4" />
            Print ID Card
          </button>
        </div>
      </div>
    </Modal>
  );
}
