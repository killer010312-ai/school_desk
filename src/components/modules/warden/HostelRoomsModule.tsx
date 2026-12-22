import {
  BedDouble,
  Building2,
  Eye,
  HeartPulse,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api.ts';
import { isSuperOrSchoolAdmin } from '../../../shared/rbac.ts';
import type {
  HostelRecord,
  HostelRoomRecord,
  HostelStudentRecord,
  StudentMedicalInfo,
  UserSession,
  WardenAssignmentRecord,
  WardenScopePermissions,
} from '../../../shared/types.ts';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Modal } from '../../ui/Modal.tsx';

interface HostelRoomsModuleProps {
  user: UserSession;
}

export function HostelRoomsModule({ user }: HostelRoomsModuleProps) {
  const isAdmin = isSuperOrSchoolAdmin(user.roleKey);
  const [tab, setTab] = useState<'students' | 'rooms' | 'hostels' | 'wardens'>('students');
  const [scope, setScope] = useState<WardenScopePermissions | null>(null);
  const [hostels, setHostels] = useState<HostelRecord[]>([]);
  const [rooms, setRooms] = useState<HostelRoomRecord[]>([]);
  const [students, setStudents] = useState<HostelStudentRecord[]>([]);
  const [unassigned, setUnassigned] = useState<Array<{ id: number; fullName: string; admissionNo: string; className: string; gender: string }>>([]);
  const [assignments, setAssignments] = useState<WardenAssignmentRecord[]>([]);
  const [availableWardens, setAvailableWardens] = useState<Array<{ id: number; fullName: string; email: string; identifier: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterHostel, setFilterHostel] = useState('');
  const [filterRoom, setFilterRoom] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [filterAtt, setFilterAtt] = useState('all');

  // Modals
  const [hostelModal, setHostelModal] = useState(false);
  const [hostelForm, setHostelForm] = useState({ name: '', code: '', genderType: 'boys', address: '', capacity: '100' });
  const [roomModal, setRoomModal] = useState(false);
  const [roomForm, setRoomForm] = useState({ hostelId: '', blockName: 'A', floorLabel: '1st', roomNumber: '', capacity: '4', roomType: 'Dormitory' });
  const [assignRoomModal, setAssignRoomModal] = useState(false);
  const [allocForm, setAllocForm] = useState({ studentId: '', roomId: '', bedLabel: '' });
  const [wardenModal, setWardenModal] = useState(false);
  const [wardenForm, setWardenForm] = useState({
    wardenUserId: '',
    hostelId: '',
    blockName: '',
    floorLabel: '',
    canAssignRooms: true,
    canApproveLeave: true,
    canViewMedical: true,
    canViewConfidentialIncidents: false,
  });

  const [viewingStudent, setViewingStudent] = useState<HostelStudentRecord | null>(null);
  const [medForm, setMedForm] = useState<StudentMedicalInfo | null>(null);
  const [savingMed, setSavingMed] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [sc, hs, rms, stus] = await Promise.all([
        apiRequest<WardenScopePermissions>('/api/warden/scope'),
        apiRequest<HostelRecord[]>('/api/warden/hostels'),
        apiRequest<HostelRoomRecord[]>('/api/warden/rooms'),
        apiRequest<HostelStudentRecord[]>('/api/warden/students'),
      ]);
      setScope(sc);
      setHostels(hs);
      setRooms(rms);
      setStudents(stus);
      if (sc.isAdmin || sc.canAssignRooms) {
        const un = await apiRequest<Array<{ id: number; fullName: string; admissionNo: string; className: string; gender: string }>>(
          '/api/warden/unassigned-students',
        ).catch(() => []);
        setUnassigned(un);
      }
      if (isAdmin) {
        const [asg, wds] = await Promise.all([
          apiRequest<WardenAssignmentRecord[]>('/api/warden/assignments').catch(() => []),
          apiRequest<Array<{ id: number; fullName: string; email: string; identifier: string }>>('/api/warden/available-wardens').catch(() => []),
        ]);
        setAssignments(asg);
        setAvailableWardens(wds);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load hostel data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const canAssignRooms = Boolean(scope?.isAdmin || scope?.canAssignRooms);
  const canViewMedical = Boolean(scope?.isAdmin || scope?.canViewMedical);
  const classOptions = Array.from(new Set(students.map((s) => s.className).filter(Boolean)));

  const filteredStudents = students.filter((st) => {
    if (filterHostel && String(st.hostelId) !== filterHostel) return false;
    if (filterRoom && String(st.roomId) !== filterRoom) return false;
    if (filterClass && st.className !== filterClass) return false;
    if (filterAtt !== 'all') {
      if (filterAtt === 'unmarked' && st.todayAttendanceStatus !== null) return false;
      else if (filterAtt === 'on_leave' && !st.onApprovedLeave && st.todayAttendanceStatus !== 'on_leave') return false;
      else if (filterAtt !== 'unmarked' && filterAtt !== 'on_leave' && st.todayAttendanceStatus !== filterAtt) return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        st.fullName.toLowerCase().includes(q) ||
        st.admissionNo.toLowerCase().includes(q) ||
        st.roomNumber.toLowerCase().includes(q) ||
        st.className.toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function saveHostel(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/warden/hostels', {
        method: 'POST',
        body: JSON.stringify({ ...hostelForm, capacity: Number(hostelForm.capacity) }),
      });
      setHostelModal(false);
      setHostelForm({ name: '', code: '', genderType: 'boys', address: '', capacity: '100' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create hostel.');
    }
  }

  async function saveRoom(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/warden/rooms', {
        method: 'POST',
        body: JSON.stringify({
          ...roomForm,
          hostelId: Number(roomForm.hostelId),
          capacity: Number(roomForm.capacity),
        }),
      });
      setRoomModal(false);
      setRoomForm({ hostelId: hostels[0]?.id ? String(hostels[0].id) : '', blockName: 'A', floorLabel: '1st', roomNumber: '', capacity: '4', roomType: 'Dormitory' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create room.');
    }
  }

  async function saveAllocation(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/warden/allocations', {
        method: 'POST',
        body: JSON.stringify({
          studentId: Number(allocForm.studentId),
          roomId: Number(allocForm.roomId),
          bedLabel: allocForm.bedLabel,
        }),
      });
      setAssignRoomModal(false);
      setAllocForm({ studentId: '', roomId: '', bedLabel: '' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign room.');
    }
  }

  async function removeAllocation(studentId: number) {
    try {
      await apiRequest(`/api/warden/allocations/${studentId}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove room assignment.');
    }
  }

  async function saveWardenAssignment(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/warden/assignments', {
        method: 'POST',
        body: JSON.stringify({
          ...wardenForm,
          wardenUserId: Number(wardenForm.wardenUserId),
          hostelId: Number(wardenForm.hostelId),
        }),
      });
      setWardenModal(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign warden.');
    }
  }

  async function saveMedicalInfo(e: React.FormEvent) {
    e.preventDefault();
    if (!medForm) return;
    setSavingMed(true);
    try {
      await apiRequest(`/api/warden/students/${medForm.studentId}/medical`, {
        method: 'PUT',
        body: JSON.stringify(medForm),
      });
      await loadAll();
      setViewingStudent(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update medical record.');
    } finally {
      setSavingMed(false);
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Tabs + Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          {[
            { key: 'students' as const, label: 'Assigned Students', icon: Users },
            { key: 'rooms' as const, label: 'Rooms & Beds', icon: BedDouble },
            { key: 'hostels' as const, label: 'Hostels', icon: Building2 },
            ...(isAdmin ? [{ key: 'wardens' as const, label: 'Warden Assignments', icon: ShieldCheck }] : []),
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === t.key ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {canAssignRooms && (
            <button
              type="button"
              onClick={() => {
                setAllocForm({ studentId: unassigned[0]?.id ? String(unassigned[0].id) : '', roomId: rooms[0]?.id ? String(rooms[0].id) : '', bedLabel: '' });
                setAssignRoomModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <UserPlus className="h-4 w-4" />
              Assign Student to Room
            </button>
          )}
          {isAdmin && tab === 'rooms' && (
            <button
              type="button"
              onClick={() => {
                setRoomForm({ ...roomForm, hostelId: hostels[0]?.id ? String(hostels[0].id) : '' });
                setRoomModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <Plus className="h-4 w-4" />
              Add Room
            </button>
          )}
          {isAdmin && tab === 'hostels' && (
            <button
              type="button"
              onClick={() => setHostelModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <Plus className="h-4 w-4" />
              Add Hostel
            </button>
          )}
          {isAdmin && tab === 'wardens' && (
            <button
              type="button"
              onClick={() => {
                setWardenForm({
                  wardenUserId: availableWardens[0]?.id ? String(availableWardens[0].id) : '',
                  hostelId: hostels[0]?.id ? String(hostels[0].id) : '',
                  blockName: '',
                  floorLabel: '',
                  canAssignRooms: true,
                  canApproveLeave: true,
                  canViewMedical: true,
                  canViewConfidentialIncidents: false,
                });
                setWardenModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <Plus className="h-4 w-4" />
              Assign Warden
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-56 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : tab === 'students' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student, admission no, room..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <select value={filterHostel} onChange={(e) => setFilterHostel(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white">
              <option value="">All Hostels</option>
              {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            <select value={filterClass} onChange={(e) => setFilterClass(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white">
              <option value="">All Classes</option>
              {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={filterAtt} onChange={(e) => setFilterAtt(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white">
              <option value="all">All Statuses</option>
              <option value="present">Present Today</option>
              <option value="absent">Absent Today</option>
              <option value="on_leave">On Leave / Outpass</option>
              <option value="unmarked">Unmarked</option>
            </select>
          </div>

          {filteredStudents.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No hostel students found."
              description="Assign enrolled students to hostel rooms so they appear under supervision."
              actionLabel={canAssignRooms ? 'Assign Student to Room' : undefined}
              onAction={canAssignRooms ? () => setAssignRoomModal(true) : undefined}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Class</th>
                    <th className="py-3 px-4">Hostel · Room / Bed</th>
                    <th className="py-3 px-4">Parent Contact</th>
                    <th className="py-3 px-4">Today</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredStudents.map((st) => (
                    <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {st.photoUrl ? (
                            <img src={st.photoUrl} alt={st.fullName} className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-slate-700" />
                          ) : (
                            <div className="h-9 w-9 rounded-full bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 text-xs font-bold flex items-center justify-center">
                              {st.fullName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">{st.fullName}</p>
                            <p className="font-mono text-xs text-slate-500">{st.admissionNo}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {st.className || '—'}{st.sectionName ? ` (${st.sectionName})` : ''}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        <p className="font-medium">{st.hostelName}</p>
                        <p className="text-xs text-slate-500">
                          Block {st.blockName} · Rm {st.roomNumber}{st.bedLabel ? ` · ${/^bed\b/i.test(st.bedLabel.trim()) ? st.bedLabel.trim() : `Bed ${st.bedLabel.trim()}`}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{st.guardianName || '—'}</p>
                        <p className="font-mono">{st.guardianPhone || st.emergencyContact || '—'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">
                        {st.onApprovedLeave ? (
                          <span className="font-semibold text-blue-700 dark:text-blue-400">On Leave</span>
                        ) : st.todayAttendanceStatus ? (
                          <span
                            className={`font-semibold ${
                              st.todayAttendanceStatus === 'absent'
                                ? 'text-red-600 dark:text-red-400'
                                : st.todayAttendanceStatus === 'present'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {st.todayAttendanceStatus.replace('_', ' ')}
                          </span>
                        ) : (
                          <span className="text-slate-400">Unmarked</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setViewingStudent(st);
                              setMedForm(
                                st.medicalInfo ?? {
                                  studentId: st.id,
                                  bloodGroup: '',
                                  allergies: '',
                                  medicalConditions: '',
                                  medications: '',
                                  doctorName: '',
                                  doctorPhone: '',
                                  emergencyInstructions: '',
                                },
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Profile
                          </button>
                          {canAssignRooms && (
                            <button
                              type="button"
                              onClick={() => removeAllocation(st.id)}
                              title="Remove from room"
                              aria-label={`Vacate room for ${st.fullName}`}
                              className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950 text-red-600 dark:text-red-400"
                            >
                              <UserMinus className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === 'rooms' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <select value={filterHostel} onChange={(e) => setFilterHostel(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white">
              <option value="">All Hostels</option>
              {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            <select value={filterRoom} onChange={(e) => setFilterRoom(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white">
              <option value="">All Rooms</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.hostelName} · Rm {r.roomNumber}</option>)}
            </select>
          </div>
          {rooms.length === 0 ? (
            <EmptyState
              icon={BedDouble}
              title="No hostel rooms configured yet."
              description="Administrators can add rooms with block, floor, and bed capacity."
              actionLabel={isAdmin ? 'Add Room' : undefined}
              onAction={isAdmin ? () => setRoomModal(true) : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms
                .filter((r) => (!filterHostel || String(r.hostelId) === filterHostel) && (!filterRoom || String(r.id) === filterRoom))
                .map((room) => (
                  <div key={room.id} className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display font-bold text-slate-900 dark:text-white">
                          Room {room.roomNumber}
                        </p>
                        <p className="text-xs text-slate-500">
                          {room.hostelName} · Block {room.blockName} · {room.floorLabel} Floor
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold capitalize ${
                          room.status === 'full' ? 'text-red-600 dark:text-red-400' : room.status === 'maintenance' ? 'text-amber-600' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {room.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 font-mono">
                      <span>{room.occupiedBeds} / {room.capacity} beds occupied</span>
                      <span>{room.availableBeds} free</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${room.availableBeds === 0 ? 'bg-red-500' : 'bg-teal-600'}`}
                        style={{ width: `${room.capacity > 0 ? Math.min(100, (room.occupiedBeds / room.capacity) * 100) : 0}%` }}
                      />
                    </div>
                    {room.occupants && room.occupants.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
                        {room.occupants.map((o) => (
                          <p key={o.studentId} className="text-slate-700 dark:text-slate-300 flex justify-between">
                            <span>{o.fullName}</span>
                            <span className="font-mono text-slate-400">{o.bedLabel || o.admissionNo}</span>
                          </p>
                        ))}
                      </div>
                    )}
                    {isAdmin && (
                      <div className="pt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/warden/rooms/${room.id}`, { method: 'DELETE' });
                            await loadAll();
                          }}
                          className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      ) : tab === 'hostels' ? (
        hostels.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No hostels created yet."
            description="Create boys, girls, or co-ed residential hostels to start assigning rooms and wardens."
            actionLabel={isAdmin ? 'Add Hostel' : undefined}
            onAction={isAdmin ? () => setHostelModal(true) : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {hostels.map((h) => (
              <div key={h.id} className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{h.name}</h3>
                    <p className="text-xs font-mono text-slate-500">{h.code} · <span className="capitalize">{h.genderType}</span> Hostel</p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/warden/hostels/${h.id}`, { method: 'DELETE' });
                        await loadAll();
                      }}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{h.address || 'No location details added.'}</p>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div><span className="text-slate-500">Rooms</span><p className="font-mono font-bold text-slate-900 dark:text-white">{h.roomCount ?? 0}</p></div>
                  <div><span className="text-slate-500">Occupancy</span><p className="font-mono font-bold text-slate-900 dark:text-white">{h.occupiedBeds ?? 0}/{h.totalBeds ?? 0}</p></div>
                  <div><span className="text-slate-500">Wardens</span><p className="font-mono font-bold text-slate-900 dark:text-white">{h.wardenCount ?? 0}</p></div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {assignments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No warden assignments yet. Create a staff account with the Hostel Warden role in Staff Directory, then assign them to a hostel here.
            </div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Warden</th>
                  <th className="py-3 px-4">Assigned Hostel / Scope</th>
                  <th className="py-3 px-4">Permissions</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{a.wardenName}</p>
                      <p className="text-xs text-slate-500 font-mono">{a.wardenIdentifier || a.wardenEmail}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                      {a.hostelName}
                      {a.blockName ? ` · Block ${a.blockName}` : ' · All Blocks'}
                      {a.floorLabel ? ` · ${a.floorLabel} Floor` : ''}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {[
                        a.canAssignRooms && 'Room Assign',
                        a.canApproveLeave && 'Approve Leave',
                        a.canViewMedical && 'Medical Info',
                        a.canViewConfidentialIncidents && 'Confidential Incidents',
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'View only'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/warden/assignments/${a.id}`, { method: 'DELETE' });
                          await loadAll();
                        }}
                        className="text-xs font-medium text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Student Profile & Permission-Gated Medical Drawer */}
      <Modal open={Boolean(viewingStudent)} onClose={() => setViewingStudent(null)} title="Hostel Student Profile" maxWidth="max-w-lg">
        {viewingStudent && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-3">
              {viewingStudent.photoUrl ? (
                <img src={viewingStudent.photoUrl} alt={viewingStudent.fullName} className="h-14 w-14 rounded-full object-cover border border-slate-200 dark:border-slate-700" />
              ) : (
                <div className="h-14 w-14 rounded-full bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 font-bold flex items-center justify-center">
                  {viewingStudent.fullName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{viewingStudent.fullName}</h3>
                <p className="text-xs font-mono text-slate-500">
                  {viewingStudent.admissionNo} · {viewingStudent.className} {viewingStudent.sectionName}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs">
              <div><span className="text-slate-500">Hostel &amp; Room</span><p className="font-semibold text-slate-900 dark:text-white">{viewingStudent.hostelName} · Rm {viewingStudent.roomNumber}</p></div>
              <div><span className="text-slate-500">Bed</span><p className="font-semibold text-slate-900 dark:text-white">{viewingStudent.bedLabel || '—'}</p></div>
              <div><span className="text-slate-500">Guardian</span><p className="font-semibold text-slate-900 dark:text-white">{viewingStudent.guardianName || '—'}</p></div>
              <div><span className="text-slate-500">Parent Phone</span><p className="font-mono font-semibold text-slate-900 dark:text-white">{viewingStudent.guardianPhone || viewingStudent.emergencyContact || '—'}</p></div>
            </div>

            {canViewMedical && medForm ? (
              <form onSubmit={saveMedicalInfo} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
                  <HeartPulse className="h-4 w-4" />
                  Medical &amp; Emergency Record
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Blood Group</label>
                    <input value={medForm.bloodGroup} onChange={(e) => setMedForm({ ...medForm, bloodGroup: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Doctor Phone</label>
                    <input value={medForm.doctorPhone} onChange={(e) => setMedForm({ ...medForm, doctorPhone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Allergies</label>
                    <input value={medForm.allergies} onChange={(e) => setMedForm({ ...medForm, allergies: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Doctor Name</label>
                    <input value={medForm.doctorName} onChange={(e) => setMedForm({ ...medForm, doctorName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Conditions / Medications</label>
                  <input value={medForm.medicalConditions} onChange={(e) => setMedForm({ ...medForm, medicalConditions: e.target.value })} placeholder="Known medical conditions" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs mb-2" />
                  <input value={medForm.medications} onChange={(e) => setMedForm({ ...medForm, medications: e.target.value })} placeholder="Regular medications" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Emergency Instructions</label>
                  <textarea rows={2} value={medForm.emergencyInstructions} onChange={(e) => setMedForm({ ...medForm, emergencyInstructions: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs" />
                </div>
                <div className="flex justify-end">
                  <button type="submit" disabled={savingMed} className="px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">
                    {savingMed ? 'Saving...' : 'Save Medical Record'}
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-xs text-slate-500 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40">
                Medical records require administrator-granted permission for your warden assignment.
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Add Hostel Modal */}
      <Modal open={hostelModal} onClose={() => setHostelModal(false)} title="Create Hostel" maxWidth="max-w-md">
        <form onSubmit={saveHostel} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Hostel Name *</label>
            <input required value={hostelForm.name} onChange={(e) => setHostelForm({ ...hostelForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Code *</label>
              <input required value={hostelForm.code} onChange={(e) => setHostelForm({ ...hostelForm, code: e.target.value })} placeholder="e.g. BH-A" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Type</label>
              <select value={hostelForm.genderType} onChange={(e) => setHostelForm({ ...hostelForm, genderType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="boys">Boys Hostel</option>
                <option value="girls">Girls Hostel</option>
                <option value="coed">Co-ed Hostel</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Address / Campus Wing</label>
            <input value={hostelForm.address} onChange={(e) => setHostelForm({ ...hostelForm, address: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setHostelModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Create Hostel</button>
          </div>
        </form>
      </Modal>

      {/* Add Room Modal */}
      <Modal open={roomModal} onClose={() => setRoomModal(false)} title="Add Hostel Room" maxWidth="max-w-md">
        <form onSubmit={saveRoom} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Hostel *</label>
            <select required value={roomForm.hostelId} onChange={(e) => setRoomForm({ ...roomForm, hostelId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">Select hostel...</option>
              {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Block</label>
              <input value={roomForm.blockName} onChange={(e) => setRoomForm({ ...roomForm, blockName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Floor</label>
              <input value={roomForm.floorLabel} onChange={(e) => setRoomForm({ ...roomForm, floorLabel: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Room No *</label>
              <input required value={roomForm.roomNumber} onChange={(e) => setRoomForm({ ...roomForm, roomNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Bed Capacity *</label>
              <input required type="number" min={1} max={50} value={roomForm.capacity} onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Type</label>
              <input value={roomForm.roomType} onChange={(e) => setRoomForm({ ...roomForm, roomType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRoomModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Add Room</button>
          </div>
        </form>
      </Modal>

      {/* Assign Student to Room Modal */}
      <Modal open={assignRoomModal} onClose={() => setAssignRoomModal(false)} title="Assign Student to Room & Bed" maxWidth="max-w-md">
        <form onSubmit={saveAllocation} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Student *</label>
            <select required value={allocForm.studentId} onChange={(e) => setAllocForm({ ...allocForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">Select unassigned student...</option>
              {unassigned.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.admissionNo}) {u.className ? `· ${u.className}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Room *</label>
            <select required value={allocForm.roomId} onChange={(e) => setAllocForm({ ...allocForm, roomId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">Select room...</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.hostelName} · Block {r.blockName} · Rm {r.roomNumber} ({r.availableBeds} free)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Bed Label (Optional)</label>
            <input value={allocForm.bedLabel} onChange={(e) => setAllocForm({ ...allocForm, bedLabel: e.target.value })} placeholder="e.g. Bed 1 / Upper A" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAssignRoomModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">Assign Bed</button>
          </div>
        </form>
      </Modal>

      {/* Assign Warden Scope Modal */}
      <Modal open={wardenModal} onClose={() => setWardenModal(false)} title="Assign Warden Responsibility" maxWidth="max-w-md">
        <form onSubmit={saveWardenAssignment} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Hostel Warden *</label>
            <select required value={wardenForm.wardenUserId} onChange={(e) => setWardenForm({ ...wardenForm, wardenUserId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">Select warden...</option>
              {availableWardens.map((w) => (
                <option key={w.id} value={w.id}>{w.fullName} ({w.identifier || w.email})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Hostel *</label>
            <select required value={wardenForm.hostelId} onChange={(e) => setWardenForm({ ...wardenForm, hostelId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="">Select hostel...</option>
              {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Block (blank = all)</label>
              <input value={wardenForm.blockName} onChange={(e) => setWardenForm({ ...wardenForm, blockName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Floor (blank = all)</label>
              <input value={wardenForm.floorLabel} onChange={(e) => setWardenForm({ ...wardenForm, floorLabel: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="space-y-2 pt-2 text-xs text-slate-700 dark:text-slate-300">
            {[
              { k: 'canAssignRooms', label: 'Can assign students to rooms & beds' },
              { k: 'canApproveLeave', label: 'Can approve or reject leave / outpass requests' },
              { k: 'canViewMedical', label: 'Can view & update student medical/emergency records' },
              { k: 'canViewConfidentialIncidents', label: 'Can view confidential disciplinary incidents' },
            ].map((flag) => (
              <label key={flag.k} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(wardenForm[flag.k as keyof typeof wardenForm])}
                  onChange={(e) => setWardenForm({ ...wardenForm, [flag.k]: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>{flag.label}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setWardenModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Save Assignment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
