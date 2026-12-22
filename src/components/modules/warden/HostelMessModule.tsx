import { Plus, Save, Utensils } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api.ts';
import type {
  HostelRecord,
  HostelStudentRecord,
  MessFeedbackRecord,
  MessMealType,
  MessMenuRecord,
  UserSession,
} from '../../../shared/types.ts';
import { Modal } from '../../ui/Modal.tsx';

const MEALS: Array<{ key: MessMealType; label: string }> = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'snacks', label: 'Evening Snacks' },
  { key: 'dinner', label: 'Dinner' },
];

export function HostelMessModule({ user }: { user: UserSession }) {
  const isStudent = user.roleKey === 'student';
  const [tab, setTab] = useState<'menu' | 'feedback' | 'attendance'>('menu');
  const [hostels, setHostels] = useState<HostelRecord[]>([]);
  const [hostelId, setHostelId] = useState('');
  const [menuDate, setMenuDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [menus, setMenus] = useState<MessMenuRecord[]>([]);
  const [draftItems, setDraftItems] = useState<Record<MessMealType, string>>({ breakfast: '', lunch: '', snacks: '', dinner: '' });
  const [feedback, setFeedback] = useState<MessFeedbackRecord[]>([]);
  const [students, setStudents] = useState<HostelStudentRecord[]>([]);
  const [mealType, setMealType] = useState<MessMealType>('lunch');
  const [mealMarks, setMealMarks] = useState<Record<number, string>>({});
  const [fbModal, setFbModal] = useState(false);
  const [fbForm, setFbForm] = useState({ mealType: 'lunch' as MessMealType, entryType: 'feedback', rating: '4', description: '' });
  const [notice, setNotice] = useState<string | null>(null);

  async function loadBase() {
    if (!isStudent) {
      const hs = await apiRequest<HostelRecord[]>('/api/warden/hostels');
      setHostels(hs);
      if (hs[0] && !hostelId) setHostelId(String(hs[0].id));
    }
  }

  async function loadMenus() {
    const ms = await apiRequest<MessMenuRecord[]>(`/api/warden/mess/menus?date=${menuDate}`);
    const filtered = hostelId ? ms.filter((m) => String(m.hostelId) === hostelId) : ms;
    setMenus(filtered);
    const next: Record<MessMealType, string> = { breakfast: '', lunch: '', snacks: '', dinner: '' };
    for (const m of filtered) next[m.mealType] = m.itemsText;
    setDraftItems(next);
  }

  async function loadFeedback() {
    if (isStudent) return;
    setFeedback(await apiRequest<MessFeedbackRecord[]>('/api/warden/mess/feedback'));
  }

  async function loadMealStudents() {
    if (isStudent || !hostelId) return;
    const stus = await apiRequest<HostelStudentRecord[]>(`/api/warden/students?hostelId=${hostelId}`);
    setStudents(stus);
    const init: Record<number, string> = {};
    for (const s of stus) init[s.id] = 'present';
    setMealMarks(init);
  }

  useEffect(() => {
    loadBase().catch(() => undefined);
  }, []);

  useEffect(() => {
    loadMenus().catch(() => undefined);
    if (tab === 'feedback') loadFeedback().catch(() => undefined);
    if (tab === 'attendance') loadMealStudents().catch(() => undefined);
  }, [hostelId, menuDate, tab]);

  async function saveMeal(mt: MessMealType) {
    if (!hostelId) return;
    setNotice(null);
    await apiRequest('/api/warden/mess/menus', {
      method: 'POST',
      body: JSON.stringify({ hostelId: Number(hostelId), menuDate, mealType: mt, itemsText: draftItems[mt] }),
    });
    setNotice(`Updated ${mt} menu for ${menuDate}.`);
    await loadMenus();
  }

  async function submitFeedback(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/warden/mess/feedback', {
      method: 'POST',
      body: JSON.stringify({
        hostelId: Number(hostelId),
        menuDate,
        ...fbForm,
        rating: fbForm.entryType === 'feedback' ? Number(fbForm.rating) : null,
      }),
    });
    setFbModal(false);
    setFbForm({ mealType: 'lunch', entryType: 'feedback', rating: '4', description: '' });
    await loadFeedback();
  }

  async function saveMealAttendance() {
    if (!hostelId || students.length === 0) return;
    await apiRequest('/api/warden/mess/attendance', {
      method: 'POST',
      body: JSON.stringify({
        hostelId: Number(hostelId),
        mealDate: menuDate,
        mealType,
        entries: students.map((s) => ({ studentId: s.id, status: mealMarks[s.id] || 'present' })),
      }),
    });
    setNotice(`Saved ${mealType} meal attendance for ${menuDate}.`);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          <button type="button" onClick={() => setTab('menu')} className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === 'menu' ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Daily Menu</button>
          {!isStudent && (
            <>
              <button type="button" onClick={() => setTab('feedback')} className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === 'feedback' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Quality &amp; Shortages</button>
              <button type="button" onClick={() => setTab('attendance')} className={`px-3 py-1.5 rounded-md text-xs font-semibold ${tab === 'attendance' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Meal Attendance</button>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isStudent && (
            <select value={hostelId} onChange={(e) => setHostelId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs">
              {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          )}
          <input type="date" value={menuDate} onChange={(e) => setMenuDate(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
          {!isStudent && tab === 'feedback' && (
            <button type="button" onClick={() => setFbModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
              <Plus className="h-4 w-4" /> Log Feedback / Shortage
            </button>
          )}
        </div>
      </div>

      {notice && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">{notice}</div>}

      {tab === 'menu' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MEALS.map((meal) => {
            const existing = menus.find((m) => m.mealType === meal.key);
            return (
              <div key={meal.key} className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Utensils className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                    {meal.label}
                  </h3>
                  <span className="text-xs font-mono text-slate-400">{menuDate}</span>
                </div>
                {isStudent ? (
                  <p className="text-sm text-slate-700 dark:text-slate-300">{existing?.itemsText || 'Menu not published yet.'}</p>
                ) : (
                  <>
                    <textarea
                      rows={3}
                      value={draftItems[meal.key]}
                      onChange={(e) => setDraftItems({ ...draftItems, [meal.key]: e.target.value })}
                      placeholder={`Enter ${meal.label.toLowerCase()} items...`}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                    <div className="flex justify-end">
                      <button type="button" onClick={() => saveMeal(meal.key)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">
                        <Save className="h-3.5 w-3.5" /> Save Menu
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      ) : tab === 'feedback' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {feedback.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No mess feedback, shortages, or kitchen issues reported yet.</div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Date · Meal</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Reported By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {feedback.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2.5 px-4 text-xs font-mono capitalize">{f.menuDate} · {f.mealType}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold capitalize">{f.entryType.replace('_', ' ')}{f.rating ? ` (${f.rating}/5)` : ''}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 dark:text-slate-300">{f.description}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">{f.reportedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <select value={mealType} onChange={(e) => setMealType(e.target.value as MessMealType)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs">
              {MEALS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
            <button type="button" onClick={saveMealAttendance} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">
              <Save className="h-3.5 w-3.5" /> Save Meal Attendance
            </button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            {students.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No students assigned to this hostel.</div>
            ) : (
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Room</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {students.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 px-4 font-medium">{s.fullName}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">{s.roomNumber}</td>
                      <td className="py-2.5 px-4">
                        <select value={mealMarks[s.id] || 'present'} onChange={(e) => setMealMarks({ ...mealMarks, [s.id]: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs">
                          <option value="present">Present</option>
                          <option value="absent">Absent</option>
                          <option value="skipped">Skipped</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      <Modal open={fbModal} onClose={() => setFbModal(false)} title="Log Mess Feedback / Issue" maxWidth="max-w-md">
        <form onSubmit={submitFeedback} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Entry Type</label>
              <select value={fbForm.entryType} onChange={(e) => setFbForm({ ...fbForm, entryType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="feedback">Quality Feedback</option>
                <option value="shortage">Food Shortage</option>
                <option value="kitchen_issue">Kitchen Problem</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Meal</label>
              <select value={fbForm.mealType} onChange={(e) => setFbForm({ ...fbForm, mealType: e.target.value as MessMealType })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                {MEALS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </div>
          </div>
          {fbForm.entryType === 'feedback' && (
            <div>
              <label className="block text-xs text-slate-500 mb-1">Quality Rating (1–5)</label>
              <input type="number" min={1} max={5} value={fbForm.rating} onChange={(e) => setFbForm({ ...fbForm, rating: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
          )}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Description *</label>
            <textarea required rows={3} value={fbForm.description} onChange={(e) => setFbForm({ ...fbForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFbModal(false)} className="px-3.5 py-2 text-xs text-slate-600">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Submit</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
