import {
  Check,
  Copy,
  Download,
  Edit2,
  Eye,
  GraduationCap,
  IdCard,
  KeyRound,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { apiRequest, fileToDataUrl } from '../../lib/api.ts';
import { exportTableToExcel, exportTableToPdf } from '../../lib/exportReports.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { AcademicYear, SchoolClass, Section, StudentRecord, UserSession } from '../../shared/types.ts';
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog.tsx';
import { CredentialModal } from '../ui/CredentialModal.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { IdCardModal } from '../ui/IdCardModal.tsx';
import { Modal } from '../ui/Modal.tsx';

interface StudentsModuleProps {
  user: UserSession;
  schoolName: string;
  logoUrl?: string | null;
}

const EMPTY_FORM = {
  fullName: '',
  admissionNo: '',
  rollNo: '',
  gender: 'Male',
  dob: '',
  email: '',
  phone: '',
  address: '',
  bloodGroup: '',
  photoUrl: '' as string | null,
  classId: '',
  sectionId: '',
  academicYearId: '',
  guardianName: '',
  guardianRelation: '',
  guardianPhone: '',
  guardianEmail: '',
  emergencyContact: '',
  previousSchool: '',
  admissionDate: new Date().toISOString().slice(0, 10),
  status: 'active',
  password: '',
  confirmPassword: '',
};

export function StudentsModule({ user, schoolName, logoUrl }: StudentsModuleProps) {
  const canWrite = hasPermission(user.permissions, 'students', 'write');
  const canCreds = hasPermission(user.permissions, 'credentials', 'read');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentRecord | null>(null);
  const [viewing, setViewing] = useState<StudentRecord | null>(null);
  const [idCardStudent, setIdCardStudent] = useState<StudentRecord | null>(null);
  const [credTarget, setCredTarget] = useState<StudentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentRecord | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<{ name: string; password: string } | null>(null);
  const [copiedBanner, setCopiedBanner] = useState(false);
  const [busy, setBusy] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [stu, cls, sec, yrs] = await Promise.all([
        apiRequest<StudentRecord[]>('/api/students'),
        apiRequest<SchoolClass[]>('/api/classes'),
        apiRequest<Section[]>('/api/sections'),
        apiRequest<AcademicYear[]>('/api/academic-years'),
      ]);
      setStudents(stu);
      setClasses(cls);
      setSections(sec);
      setYears(yrs);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const filtered = students.filter((s) => {
    const matchesQ =
      !query.trim() ||
      s.fullName.toLowerCase().includes(query.toLowerCase()) ||
      s.admissionNo.toLowerCase().includes(query.toLowerCase()) ||
      s.rollNo.toLowerCase().includes(query.toLowerCase());
    const matchesClass = !filterClass || String(s.classId) === filterClass;
    return matchesQ && matchesClass;
  });

  function openAdd() {
    setEditing(null);
    setError(null);
    setForm({ ...EMPTY_FORM, academicYearId: years.find((y) => y.isCurrent)?.id ? String(years.find((y) => y.isCurrent)!.id) : '' });
    setModalOpen(true);
  }

  function openEdit(s: StudentRecord) {
    setEditing(s);
    setError(null);
    setForm({
      fullName: s.fullName,
      admissionNo: s.admissionNo,
      rollNo: s.rollNo,
      gender: s.gender || 'Male',
      dob: s.dob,
      email: s.email,
      phone: s.phone,
      address: s.address,
      bloodGroup: s.bloodGroup,
      photoUrl: s.photoUrl,
      classId: s.classId ? String(s.classId) : '',
      sectionId: s.sectionId ? String(s.sectionId) : '',
      academicYearId: s.academicYearId ? String(s.academicYearId) : '',
      guardianName: s.guardianName,
      guardianRelation: s.guardianRelation,
      guardianPhone: s.guardianPhone,
      guardianEmail: s.guardianEmail,
      emergencyContact: s.emergencyContact,
      previousSchool: s.previousSchool,
      admissionDate: s.admissionDate,
      status: s.status,
      password: '',
      confirmPassword: '',
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!editing && form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...form,
        classId: form.classId ? Number(form.classId) : null,
        sectionId: form.sectionId ? Number(form.sectionId) : null,
        academicYearId: form.academicYearId ? Number(form.academicYearId) : null,
      };
      if (editing) {
        await apiRequest(`/api/students/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiRequest('/api/students', { method: 'POST', body: JSON.stringify(payload) });
        setCreatedBanner({ name: form.fullName, password: form.password });
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save student.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/students/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete student.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBulk(action: 'activate' | 'deactivate') {
    if (selectedIds.length === 0) return;
    await apiRequest('/api/students/bulk-action', {
      method: 'POST',
      body: JSON.stringify({ ids: selectedIds, action }),
    });
    setSelectedIds([]);
    await loadAll();
  }

  async function handleImportFile(file: File) {
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
    const res = await apiRequest<{ imported: number; errors: string[] }>('/api/students/import', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    });
    await loadAll();
    setError(
      res.errors.length > 0
        ? `Imported ${res.imported} student(s). Skipped: ${res.errors.slice(0, 3).join(' | ')}`
        : null,
    );
  }

  const classSections = sections.filter((s) => !form.classId || String(s.classId) === form.classId);

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, admission, roll..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
          >
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {students.length > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportTableToExcel(
                    'students-directory',
                    ['Admission No', 'Roll No', 'Name', 'Class', 'Section', 'Guardian', 'Phone', 'Status'],
                    filtered.map((s) => [s.admissionNo, s.rollNo, s.fullName, s.className || '', s.sectionName || '', s.guardianName, s.guardianPhone, s.status]),
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  exportTableToPdf(
                    'Student Directory',
                    ['Admission No', 'Roll', 'Student Name', 'Class', 'Guardian', 'Status'],
                    filtered.map((s) => [s.admissionNo, s.rollNo, s.fullName, `${s.className || ''} ${s.sectionName || ''}`.trim(), s.guardianName, s.status]),
                    schoolName,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                PDF
              </button>
            </>
          )}
          {canWrite && (
            <>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                Import CSV/XLSX
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add Student
              </button>
            </>
          )}
        </div>
      </div>

      {/* Created Password Copy Banner */}
      {createdBanner && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-emerald-900 dark:text-emerald-200">
            <span className="font-semibold">{createdBanner.name}</span> created. Share their manually assigned Student Space login password:
            <code className="ml-2 px-2 py-0.5 rounded bg-white dark:bg-slate-900 font-mono text-xs border border-emerald-200 dark:border-emerald-800">
              {createdBanner.password}
            </code>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(createdBanner.password);
                setCopiedBanner(true);
                setTimeout(() => setCopiedBanner(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg"
            >
              {copiedBanner ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedBanner ? 'Copied' : 'Copy Password'}
            </button>
            <button
              type="button"
              onClick={() => setCreatedBanner(null)}
              className="text-xs text-emerald-800 dark:text-emerald-300 hover:underline px-2"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {error && !modalOpen && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Bulk Bar */}
      {canWrite && selectedIds.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs">
          <span className="font-semibold text-blue-900 dark:text-blue-200">{selectedIds.length} selected</span>
          <button type="button" onClick={() => handleBulk('activate')} className="text-blue-700 dark:text-blue-300 font-medium hover:underline">
            Activate
          </button>
          <button type="button" onClick={() => handleBulk('deactivate')} className="text-amber-700 dark:text-amber-300 font-medium hover:underline">
            Deactivate
          </button>
        </div>
      )}

      {/* Directory Table */}
      {loading ? (
        <div className="h-48 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="No students have been added yet."
          description="Add your first student with a manually issued password so they can access Student Space, notebooks, classwork, and attendance."
          actionLabel={canWrite ? 'Add Student' : undefined}
          onAction={canWrite ? openAdd : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                {canWrite && <th className="py-3 px-4 w-10"><input type="checkbox" aria-label="Select all students" checked={selectedIds.length === filtered.length} onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((s) => s.id) : [])} /></th>}
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Admission No</th>
                <th className="py-3 px-4">Roll No</th>
                <th className="py-3 px-4">Class &amp; Section</th>
                <th className="py-3 px-4">Guardian Contact</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  {canWrite && (
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        aria-label={`Select ${s.fullName}`}
                        checked={selectedIds.includes(s.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)))
                        }
                      />
                    </td>
                  )}
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      {s.photoUrl ? (
                        <img src={s.photoUrl} alt={s.fullName} referrerPolicy="no-referrer" className="h-9 w-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700" />
                      ) : (
                        <div className="h-9 w-9 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold flex items-center justify-center text-xs shrink-0">
                          {s.fullName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{s.fullName}</p>
                        {s.email && <p className="text-xs text-slate-500 dark:text-slate-400">{s.email}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">{s.admissionNo}</td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">{s.rollNo || '—'}</td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                    {s.className ? `${s.className}${s.sectionName ? ` · ${s.sectionName}` : ''}` : 'Unassigned'}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                    <p className="font-medium text-slate-800 dark:text-slate-200">{s.guardianName || '—'}</p>
                    <p>{s.guardianPhone || ''}</p>
                  </td>
                  <td className="py-3 px-4 text-xs font-medium capitalize text-slate-700 dark:text-slate-300">{s.status}</td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => setViewing(s)} aria-label={`View profile for ${s.fullName}`} title="View Profile" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <Eye className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => setIdCardStudent(s)} aria-label={`Print ID card for ${s.fullName}`} title="Print ID Card" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <IdCard className="h-4 w-4" />
                      </button>
                      {canWrite && (
                        <button type="button" onClick={() => openEdit(s)} aria-label={`Edit ${s.fullName}`} title="Edit" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                          <Edit2 className="h-4 w-4" />
                        </button>
                      )}
                      {canCreds && s.userId && (
                        <button type="button" onClick={() => setCredTarget(s)} aria-label={`Manage password for ${s.fullName}`} title="Password & Credentials" className="p-1.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950 text-blue-700 dark:text-blue-400">
                          <KeyRound className="h-4 w-4" />
                        </button>
                      )}
                      {canWrite && (
                        <button type="button" onClick={() => setDeleteTarget(s)} aria-label={`Delete ${s.fullName}`} title="Delete" className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950 text-red-600 dark:text-red-400">
                          <Trash2 className="h-4 w-4" />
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

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Student Record' : 'Add New Student'}
        subtitle={editing ? undefined : 'Manually assign a unique login password for Student Space.'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error && <p className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900">{error}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Full Name *</label>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Admission Number *</label>
              <input required value={form.admissionNo} onChange={(e) => setForm({ ...form, admissionNo: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Roll Number</label>
              <input value={form.rollNo} onChange={(e) => setForm({ ...form, rollNo: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Class</label>
              <select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value, sectionId: '' })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white">
                <option value="">Select class</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Section</label>
              <select value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white">
                <option value="">Select section</option>
                {classSections.map((sec) => <option key={sec.id} value={sec.id}>{sec.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Academic Year</label>
              <select value={form.academicYearId} onChange={(e) => setForm({ ...form, academicYearId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white">
                <option value="">Select year</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Guardian Name</label>
              <input value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Guardian Phone</label>
              <input value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Emergency Contact</label>
              <input value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Previous School</label>
              <input value={form.previousSchool} onChange={(e) => setForm({ ...form, previousSchool: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Photograph</label>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setForm({ ...form, photoUrl: await fileToDataUrl(f) });
                }}
                className="text-xs text-slate-600 dark:text-slate-400"
              />
            </div>

            {!editing && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Student Password (manual) *</label>
                  <input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min 8 chars, letters & numbers" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Confirm Password *</label>
                  <input type="password" required minLength={8} value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} placeholder="Re-enter password" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white" />
                </div>
              </>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg">Cancel</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60">
              {busy ? 'Saving...' : editing ? 'Save Changes' : 'Create Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Profile View Modal */}
      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title="Student Profile" maxWidth="max-w-lg">
        {viewing && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-4">
              {viewing.photoUrl ? (
                <img src={viewing.photoUrl} alt={viewing.fullName} referrerPolicy="no-referrer" className="h-16 w-16 rounded-xl object-cover" />
              ) : (
                <div className="h-16 w-16 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-display text-2xl font-bold flex items-center justify-center">
                  {viewing.fullName.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{viewing.fullName}</h3>
                <p className="font-mono text-xs text-slate-500">{viewing.admissionNo} · Roll {viewing.rollNo || '—'}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div><span className="text-slate-500">Class</span><p className="font-medium text-slate-900 dark:text-white">{viewing.className || 'Unassigned'}</p></div>
              <div><span className="text-slate-500">Section</span><p className="font-medium text-slate-900 dark:text-white">{viewing.sectionName || '—'}</p></div>
              <div><span className="text-slate-500">Guardian</span><p className="font-medium text-slate-900 dark:text-white">{viewing.guardianName || '—'}</p></div>
              <div><span className="text-slate-500">Guardian Phone</span><p className="font-medium text-slate-900 dark:text-white">{viewing.guardianPhone || '—'}</p></div>
              <div><span className="text-slate-500">Emergency Contact</span><p className="font-medium text-slate-900 dark:text-white">{viewing.emergencyContact || '—'}</p></div>
              <div><span className="text-slate-500">Previous School</span><p className="font-medium text-slate-900 dark:text-white">{viewing.previousSchool || '—'}</p></div>
            </div>
            {canCreds && viewing.userId && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewing;
                    setViewing(null);
                    setCredTarget(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Manage Issued Password
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <IdCardModal
        open={Boolean(idCardStudent)}
        onClose={() => setIdCardStudent(null)}
        schoolName={schoolName}
        logoUrl={logoUrl}
        person={
          idCardStudent
            ? {
                name: idCardStudent.fullName,
                role: 'Student',
                idLabel: 'Admission No',
                idValue: idCardStudent.admissionNo,
                subtitle: `${idCardStudent.className || 'Unassigned'}${idCardStudent.sectionName ? ` · Section ${idCardStudent.sectionName}` : ''}`,
                photoUrl: idCardStudent.photoUrl,
                extraLines: [
                  { label: 'Roll Number', value: idCardStudent.rollNo },
                  { label: 'Guardian', value: idCardStudent.guardianName },
                  { label: 'Emergency', value: idCardStudent.emergencyContact || idCardStudent.guardianPhone },
                ],
              }
            : null
        }
      />

      <CredentialModal
        open={Boolean(credTarget)}
        onClose={() => setCredTarget(null)}
        target={
          credTarget?.userId
            ? {
                userId: credTarget.userId,
                fullName: credTarget.fullName,
                roleLabel: 'Student',
                identifier: credTarget.admissionNo,
              }
            : null
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        title="Delete Student Account"
        entityName={deleteTarget?.fullName || ''}
        entityCode={deleteTarget?.admissionNo}
        consequences={[
          'Immediately revokes active login sessions and removes stored credentials.',
          'Deactivates student portal access so the issued password stops working.',
          'Preserves historical attendance, examination, and fee records in the archive.',
          'Records this action in the school audit log.',
        ]}
        loading={busy}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
