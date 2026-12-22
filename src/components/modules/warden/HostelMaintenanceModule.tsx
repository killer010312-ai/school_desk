import { Plus, Sparkles, Wrench } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api.ts';
import type {
  HostelInspectionRecord,
  HostelMaintenanceArea,
  HostelMaintenanceRecord,
  HostelRecord,
  HostelRoomRecord,
} from '../../../shared/types.ts';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Modal } from '../../ui/Modal.tsx';

export function HostelMaintenanceModule() {
  const [tab, setTab] = useState<'maintenance' | 'inspections'>('maintenance');
  const [items, setItems] = useState<HostelMaintenanceRecord[]>([]);
  const [inspections, setInspections] = useState<HostelInspectionRecord[]>([]);
  const [hostels, setHostels] = useState<HostelRecord[]>([]);
  const [rooms, setRooms] = useState<HostelRoomRecord[]>([]);
  const [maintModal, setMaintModal] = useState(false);
  const [inspModal, setInspModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [mForm, setMForm] = useState({
    hostelId: '',
    roomId: '',
    area: 'room' as HostelMaintenanceArea,
    title: '',
    description: '',
    isPropertyDamage: false,
    priority: 'medium',
  });
  const [iForm, setIForm] = useState({
    hostelId: '',
    roomId: '',
    inspectionType: 'cleanliness',
    inspectionDate: new Date().toISOString().slice(0, 10),
    rating: 'good',
    score: '85',
    notes: '',
  });

  async function load() {
    const [m, insp, hs, rms] = await Promise.all([
      apiRequest<HostelMaintenanceRecord[]>('/api/warden/maintenance'),
      apiRequest<HostelInspectionRecord[]>('/api/warden/inspections'),
      apiRequest<HostelRecord[]>('/api/warden/hostels'),
      apiRequest<HostelRoomRecord[]>('/api/warden/rooms'),
    ]);
    setItems(m);
    setInspections(insp);
    setHostels(hs);
    setRooms(rms);
    if (hs[0]) {
      setMForm((f) => ({ ...f, hostelId: f.hostelId || String(hs[0].id) }));
      setIForm((f) => ({ ...f, hostelId: f.hostelId || String(hs[0].id) }));
    }
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Unable to load maintenance data.'));
  }, []);

  async function saveMaint(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/warden/maintenance', {
        method: 'POST',
        body: JSON.stringify({
          ...mForm,
          hostelId: Number(mForm.hostelId),
          roomId: mForm.roomId ? Number(mForm.roomId) : null,
        }),
      });
      setMaintModal(false);
      setMForm((f) => ({ ...f, title: '', description: '', isPropertyDamage: false }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    }
  }

  async function updateMaintStatus(id: number, status: string) {
    await apiRequest(`/api/warden/maintenance/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    await load();
  }

  async function saveInspection(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/warden/inspections', {
        method: 'POST',
        body: JSON.stringify({
          ...iForm,
          hostelId: Number(iForm.hostelId),
          roomId: iForm.roomId ? Number(iForm.roomId) : null,
          score: Number(iForm.score),
        }),
      });
      setInspModal(false);
      setIForm((f) => ({ ...f, notes: '' }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save inspection.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          <button type="button" onClick={() => setTab('maintenance')} className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === 'maintenance' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>
            Maintenance &amp; Damage
          </button>
          <button type="button" onClick={() => setTab('inspections')} className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === 'inspections' ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>
            Cleanliness &amp; Sanitation
          </button>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={() => setMaintModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
            <Plus className="h-4 w-4" /> Report Repair / Damage
          </button>
          <button type="button" onClick={() => setInspModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">
            <Sparkles className="h-4 w-4" /> Log Inspection
          </button>
        </div>
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'maintenance' ? (
        items.length === 0 ? (
          <EmptyState icon={Wrench} title="No maintenance requests logged." description="Track room repairs, bathroom, electrical, water, and damaged furniture reports." />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Issue</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Area · Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {m.title}{m.isPropertyDamage ? ' (Property Damage)' : ''}
                      </p>
                      <p className="text-xs text-slate-500">{m.description}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {m.hostelName}{m.roomNumber ? ` · Rm ${m.roomNumber}` : ''}
                    </td>
                    <td className="py-3 px-4 text-xs capitalize text-slate-600 dark:text-slate-300">{m.area} · {m.priority}</td>
                    <td className="py-3 px-4 text-xs font-semibold capitalize">{m.status.replace('_', ' ')}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {m.status === 'open' && (
                        <button type="button" onClick={() => updateMaintStatus(m.id, 'in_progress')} className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1">
                          Start Repair
                        </button>
                      )}
                      {m.status !== 'completed' && (
                        <button type="button" onClick={() => updateMaintStatus(m.id, 'completed')} className="px-2.5 py-1 text-xs font-semibold rounded bg-teal-700 text-white hover:bg-teal-800">
                          Complete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : inspections.length === 0 ? (
        <EmptyState icon={Sparkles} title="No cleanliness or sanitation inspections yet." description="Record daily room and sanitation inspections to maintain hygiene standards." />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Hostel · Room</th>
                <th className="py-3 px-4">Rating · Score</th>
                <th className="py-3 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {inspections.map((i) => (
                <tr key={i.id}>
                  <td className="py-2.5 px-4 font-mono text-xs">{i.inspectionDate}</td>
                  <td className="py-2.5 px-4 capitalize text-xs font-medium">{i.inspectionType}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">{i.hostelName}{i.roomNumber ? ` · Rm ${i.roomNumber}` : ''}</td>
                  <td className="py-2.5 px-4 text-xs font-semibold capitalize">{i.rating} ({i.score}/100)</td>
                  <td className="py-2.5 px-4 text-xs text-slate-500">{i.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={maintModal} onClose={() => setMaintModal(false)} title="Submit Maintenance / Damage Request" maxWidth="max-w-md">
        <form onSubmit={saveMaint} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Hostel *</label>
              <select required value={mForm.hostelId} onChange={(e) => setMForm({ ...mForm, hostelId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Room (Optional)</label>
              <select value={mForm.roomId} onChange={(e) => setMForm({ ...mForm, roomId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Common Area</option>
                {rooms.filter((r) => String(r.hostelId) === mForm.hostelId).map((r) => <option key={r.id} value={r.id}>Rm {r.roomNumber}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Area</label>
              <select value={mForm.area} onChange={(e) => setMForm({ ...mForm, area: e.target.value as HostelMaintenanceArea })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="room">Room</option>
                <option value="bathroom">Bathroom</option>
                <option value="electrical">Electrical</option>
                <option value="water">Water Facility</option>
                <option value="furniture">Furniture / Property</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Priority</label>
              <select value={mForm.priority} onChange={(e) => setMForm({ ...mForm, priority: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Issue Title *</label>
            <input required value={mForm.title} onChange={(e) => setMForm({ ...mForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Details</label>
            <textarea rows={2} value={mForm.description} onChange={(e) => setMForm({ ...mForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={mForm.isPropertyDamage} onChange={(e) => setMForm({ ...mForm, isPropertyDamage: e.target.checked })} />
            <span>Report as damaged furniture / hostel property</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMaintModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Submit</button>
          </div>
        </form>
      </Modal>

      <Modal open={inspModal} onClose={() => setInspModal(false)} title="Log Cleanliness / Sanitation Inspection" maxWidth="max-w-md">
        <form onSubmit={saveInspection} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Hostel *</label>
              <select required value={iForm.hostelId} onChange={(e) => setIForm({ ...iForm, hostelId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Room (Optional)</label>
              <select value={iForm.roomId} onChange={(e) => setIForm({ ...iForm, roomId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Whole Hostel</option>
                {rooms.filter((r) => String(r.hostelId) === iForm.hostelId).map((r) => <option key={r.id} value={r.id}>Rm {r.roomNumber}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Type</label>
              <select value={iForm.inspectionType} onChange={(e) => setIForm({ ...iForm, inspectionType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="cleanliness">Room Cleanliness</option>
                <option value="sanitation">Sanitation Inspection</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Date</label>
              <input type="date" value={iForm.inspectionDate} onChange={(e) => setIForm({ ...iForm, inspectionDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Rating</label>
              <select value={iForm.rating} onChange={(e) => setIForm({ ...iForm, rating: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="excellent">Excellent</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="poor">Poor</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Score (0–100)</label>
              <input type="number" min={0} max={100} value={iForm.score} onChange={(e) => setIForm({ ...iForm, score: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Notes</label>
            <textarea rows={2} value={iForm.notes} onChange={(e) => setIForm({ ...iForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setInspModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">Save Inspection</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
