import { Bus, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { Driver, StudentRecord, TransportRoute, UserSession, Vehicle } from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

export function TransportModule({ user }: { user: UserSession }) {
  const canWrite = hasPermission(user.permissions, 'transport', 'write');
  const [tab, setTab] = useState<'routes' | 'vehicles' | 'drivers'>('routes');
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [modal, setModal] = useState<'route' | 'vehicle' | 'driver' | 'allocate' | null>(null);
  const [error, setError] = useState('');

  const [driverForm, setDriverForm] = useState({ fullName: '', licenseNumber: '', licenseExpiry: '', phone: '' });
  const [vehicleForm, setVehicleForm] = useState({ vehicleNumber: '', vehicleType: 'Bus', capacity: 30, driverId: '', insuranceExpiry: '', fitnessExpiry: '' });
  const [routeForm, setRouteForm] = useState({ routeName: '', vehicleId: '', stops: '', departureTime: '07:00', returnTime: '15:30', monthlyFee: 0 });
  const [allocForm, setAllocForm] = useState({ routeId: '', studentId: '', pickupStop: '' });

  const loadAll = useCallback(async () => {
    try {
      const [r, v, d] = await Promise.all([
        apiRequest<TransportRoute[]>('/api/transport/routes'),
        apiRequest<Vehicle[]>('/api/transport/vehicles'),
        apiRequest<Driver[]>('/api/transport/drivers'),
      ]);
      setRoutes(r);
      setVehicles(v);
      setDrivers(d);
      if (canWrite) setStudents(await apiRequest<StudentRecord[]>('/api/students').catch(() => []));
    } catch {
      // leave empty
    }
  }, [canWrite]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (modal === 'driver') await apiRequest('/api/transport/drivers', { method: 'POST', body: JSON.stringify(driverForm) });
      if (modal === 'vehicle') await apiRequest('/api/transport/vehicles', { method: 'POST', body: JSON.stringify({ ...vehicleForm, capacity: Number(vehicleForm.capacity), driverId: vehicleForm.driverId ? Number(vehicleForm.driverId) : null }) });
      if (modal === 'route') await apiRequest('/api/transport/routes', { method: 'POST', body: JSON.stringify({ ...routeForm, vehicleId: routeForm.vehicleId ? Number(routeForm.vehicleId) : null, monthlyFee: Number(routeForm.monthlyFee) }) });
      if (modal === 'allocate') await apiRequest('/api/transport/allocations', { method: 'POST', body: JSON.stringify({ routeId: Number(allocForm.routeId), studentId: Number(allocForm.studentId), pickupStop: allocForm.pickupStop }) });
      setModal(null);
      loadAll();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save transport record.'); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Transport</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Manage drivers, vehicles, routes, stops, and student transport allocations.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['routes', 'vehicles', 'drivers'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 text-sm font-medium rounded-md capitalize ${tab === t ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>{t}</button>
            ))}
          </div>
          {canWrite && (
            <>
              <button type="button" onClick={() => setModal('allocate')} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800">Assign Student</button>
              <button type="button" onClick={() => setModal(tab === 'routes' ? 'route' : tab === 'vehicles' ? 'vehicle' : 'driver')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800">
                <Plus className="h-4 w-4" /> Add {tab === 'routes' ? 'Route' : tab === 'vehicles' ? 'Vehicle' : 'Driver'}
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'routes' && (routes.length === 0 ? (
        <EmptyState icon={Bus} title="No transport routes yet" description="Create routes with stops, timings, vehicles, and monthly fees." />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {routes.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex items-start justify-between">
                <h3 className="font-semibold text-slate-900 dark:text-white">{r.routeName}</h3>
                {canWrite && <button type="button" onClick={async () => { await apiRequest(`/api/transport/routes/${r.id}`, { method: 'DELETE' }); loadAll(); }} className="text-red-600 hover:opacity-80"><Trash2 className="h-4 w-4" /></button>}
              </div>
              <p className="text-xs text-slate-500">Vehicle: {r.vehicleNumber || 'Unassigned'} · {r.departureTime} / {r.returnTime}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">Stops: {r.stops.length > 0 ? r.stops.join(' → ') : 'None listed'}</p>
              <p className="text-xs font-mono text-blue-700 dark:text-blue-400">Fee: {r.monthlyFee} · {r.allocatedCount || 0} student(s)</p>
            </div>
          ))}
        </div>
      ))}

      {tab === 'vehicles' && (vehicles.length === 0 ? (
        <EmptyState icon={Bus} title="No vehicles registered" description="Register buses or vans with capacities and insurance/fitness expiry dates." />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500"><tr><th className="px-4 py-3">Vehicle No</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Capacity</th><th className="px-4 py-3">Driver</th><th className="px-4 py-3">Insurance Expiry</th></tr></thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {vehicles.map((v) => <tr key={v.id}><td className="px-4 py-3 font-mono font-medium">{v.vehicleNumber}</td><td className="px-4 py-3">{v.vehicleType}</td><td className="px-4 py-3 tabular-nums">{v.capacity}</td><td className="px-4 py-3">{v.driverName || '—'}</td><td className="px-4 py-3 font-mono text-xs">{v.insuranceExpiry || '—'}</td></tr>)}
            </tbody>
          </table>
        </div>
      ))}

      {tab === 'drivers' && (drivers.length === 0 ? (
        <EmptyState icon={Bus} title="No drivers added" description="Add school drivers with license numbers and expiry dates." />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">License No</th><th className="px-4 py-3">Expiry</th><th className="px-4 py-3">Phone</th></tr></thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {drivers.map((d) => <tr key={d.id}><td className="px-4 py-3 font-medium">{d.fullName}</td><td className="px-4 py-3 font-mono text-xs">{d.licenseNumber}</td><td className="px-4 py-3 font-mono text-xs">{d.licenseExpiry || '—'}</td><td className="px-4 py-3">{d.phone || '—'}</td></tr>)}
            </tbody>
          </table>
        </div>
      ))}

      <Modal open={Boolean(modal)} title={modal === 'driver' ? 'Add Driver' : modal === 'vehicle' ? 'Add Vehicle' : modal === 'route' ? 'Add Route' : 'Assign Student to Route'} onClose={() => setModal(null)}>
        <form onSubmit={submitForm} className="space-y-4">
          {modal === 'driver' && (
            <>
              <input required placeholder="Full name" value={driverForm.fullName} onChange={(e) => setDriverForm({ ...driverForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              <input required placeholder="License number" value={driverForm.licenseNumber} onChange={(e) => setDriverForm({ ...driverForm, licenseNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              <div className="grid grid-cols-2 gap-3">
                <input type="date" value={driverForm.licenseExpiry} onChange={(e) => setDriverForm({ ...driverForm, licenseExpiry: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                <input placeholder="Phone" value={driverForm.phone} onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
            </>
          )}
          {modal === 'vehicle' && (
            <>
              <input required placeholder="Vehicle number" value={vehicleForm.vehicleNumber} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="Type (Bus, Van)" value={vehicleForm.vehicleType} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                <input type="number" min={1} value={vehicleForm.capacity} onChange={(e) => setVehicleForm({ ...vehicleForm, capacity: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <select value={vehicleForm.driverId} onChange={(e) => setVehicleForm({ ...vehicleForm, driverId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Assign driver (optional)</option>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
              </select>
              <input type="date" placeholder="Insurance expiry" value={vehicleForm.insuranceExpiry} onChange={(e) => setVehicleForm({ ...vehicleForm, insuranceExpiry: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </>
          )}
          {modal === 'route' && (
            <>
              <input required placeholder="Route name" value={routeForm.routeName} onChange={(e) => setRouteForm({ ...routeForm, routeName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              <select value={routeForm.vehicleId} onChange={(e) => setRouteForm({ ...routeForm, vehicleId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select vehicle (optional)</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicleNumber}</option>)}
              </select>
              <input placeholder="Stops (comma-separated)" value={routeForm.stops} onChange={(e) => setRouteForm({ ...routeForm, stops: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              <div className="grid grid-cols-3 gap-2">
                <input type="time" value={routeForm.departureTime} onChange={(e) => setRouteForm({ ...routeForm, departureTime: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
                <input type="time" value={routeForm.returnTime} onChange={(e) => setRouteForm({ ...routeForm, returnTime: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
                <input type="number" placeholder="Fee" value={routeForm.monthlyFee} onChange={(e) => setRouteForm({ ...routeForm, monthlyFee: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
              </div>
            </>
          )}
          {modal === 'allocate' && (
            <>
              <select required value={allocForm.routeId} onChange={(e) => setAllocForm({ ...allocForm, routeId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select route</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.routeName}</option>)}
              </select>
              <select required value={allocForm.studentId} onChange={(e) => setAllocForm({ ...allocForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">Select student</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNo})</option>)}
              </select>
              <input placeholder="Pickup stop" value={allocForm.pickupStop} onChange={(e) => setAllocForm({ ...allocForm, pickupStop: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
