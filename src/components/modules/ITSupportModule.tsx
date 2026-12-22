import { CheckCircle2, MonitorCheck, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { ITAsset, ITTicket, UserSession } from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

export function ITSupportModule({ user }: { user: UserSession }) {
  const canWrite = hasPermission(user.permissions, 'it_support', 'write');
  const [tab, setTab] = useState<'tickets' | 'assets'>('tickets');
  const [tickets, setTickets] = useState<ITTicket[]>([]);
  const [assets, setAssets] = useState<ITAsset[]>([]);
  const [modal, setModal] = useState<'ticket' | 'asset' | null>(null);
  const [error, setError] = useState('');

  const [tForm, setTForm] = useState({ title: '', category: 'Account Support', priority: 'medium', assignedToName: '' });
  const [aForm, setAForm] = useState({ assetTag: '', name: '', category: 'Computer', location: '', assignedTo: '', condition: 'good', purchasedDate: '' });

  const loadAll = useCallback(async () => {
    try {
      const [t, a] = await Promise.all([apiRequest<ITTicket[]>('/api/it/tickets'), apiRequest<ITAsset[]>('/api/it/assets')]);
      setTickets(t);
      setAssets(a);
    } catch {
      // keep empty
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function saveTicket(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/it/tickets', { method: 'POST', body: JSON.stringify(tForm) });
    setModal(null);
    setTForm({ title: '', category: 'Account Support', priority: 'medium', assignedToName: '' });
    loadAll();
  }

  async function resolveTicket(id: number) {
    await apiRequest(`/api/it/tickets/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'resolved', resolution: 'Resolved by IT support.' }) });
    loadAll();
  }

  async function saveAsset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/it/assets', { method: 'POST', body: JSON.stringify(aForm) });
      setModal(null);
      setAForm({ assetTag: '', name: '', category: 'Computer', location: '', assignedTo: '', condition: 'good', purchasedDate: '' });
      loadAll();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save asset.'); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">IT Assets & Tickets</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Track device inventory and resolve school IT support requests.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['tickets', 'assets'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 text-sm font-medium rounded-md capitalize ${tab === t ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>{t}</button>
            ))}
          </div>
          {canWrite && (
            <button type="button" onClick={() => setModal(tab === 'tickets' ? 'ticket' : 'asset')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">
              <Plus className="h-4 w-4" /> New {tab === 'tickets' ? 'Ticket' : 'Asset'}
            </button>
          )}
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'tickets' ? (tickets.length === 0 ? (
        <EmptyState icon={MonitorCheck} title="No support tickets open" description="Log technical requests for accounts, projectors, lab devices, or campus network issues." />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500"><tr><th className="px-4 py-3">Issue</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Priority</th><th className="px-4 py-3">Reported By</th><th className="px-4 py-3">Status</th>{canWrite && <th className="px-4 py-3 text-right">Action</th>}</tr></thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-medium">{t.title}</td>
                  <td className="px-4 py-3">{t.category}</td>
                  <td className="px-4 py-3 capitalize">{t.priority}</td>
                  <td className="px-4 py-3">{t.reportedByName}</td>
                  <td className="px-4 py-3 capitalize">{t.status.replace('_', ' ')}</td>
                  {canWrite && <td className="px-4 py-3 text-right">{t.status !== 'resolved' && <button type="button" onClick={() => resolveTicket(t.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white text-xs font-medium"><CheckCircle2 className="h-3.5 w-3.5" /> Resolve</button>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )) : (assets.length === 0 ? (
        <EmptyState icon={MonitorCheck} title="No IT assets logged" description="Track computers, tablets, projectors, and lab hardware by asset tag." />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500"><tr><th className="px-4 py-3">Asset Tag</th><th className="px-4 py-3">Device</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Location</th><th className="px-4 py-3">Condition</th></tr></thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {assets.map((a) => (
                <tr key={a.id}><td className="px-4 py-3 font-mono text-xs">{a.assetTag}</td><td className="px-4 py-3 font-medium">{a.name}</td><td className="px-4 py-3">{a.category}</td><td className="px-4 py-3">{a.location || '—'}</td><td className="px-4 py-3 capitalize">{a.condition}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <Modal open={modal === 'ticket'} title="Open IT Support Ticket" onClose={() => setModal(null)}>
        <form onSubmit={saveTicket} className="space-y-4">
          <input required placeholder="Issue summary" value={tForm.title} onChange={(e) => setTForm({ ...tForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <select value={tForm.category} onChange={(e) => setTForm({ ...tForm, category: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option>Account Support</option><option>Hardware</option><option>Network</option><option>Software</option></select>
            <select value={tForm.priority} onChange={(e) => setTForm({ ...tForm, priority: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option></select>
          </div>
          <input placeholder="Assigned technician (optional)" value={tForm.assignedToName} onChange={(e) => setTForm({ ...tForm, assignedToName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Submit Ticket</button></div>
        </form>
      </Modal>

      <Modal open={modal === 'asset'} title="Add IT Asset" onClose={() => setModal(null)}>
        <form onSubmit={saveAsset} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Asset tag" value={aForm.assetTag} onChange={(e) => setAForm({ ...aForm, assetTag: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input required placeholder="Device name" value={aForm.name} onChange={(e) => setAForm({ ...aForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input placeholder="Category" value={aForm.category} onChange={(e) => setAForm({ ...aForm, category: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input placeholder="Room / Lab location" value={aForm.location} onChange={(e) => setAForm({ ...aForm, location: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <select value={aForm.condition} onChange={(e) => setAForm({ ...aForm, condition: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"><option value="good">Good</option><option value="fair">Fair</option><option value="repair">Needs Repair</option><option value="retired">Retired</option></select>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button><button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Save Asset</button></div>
        </form>
      </Modal>
    </div>
  );
}
