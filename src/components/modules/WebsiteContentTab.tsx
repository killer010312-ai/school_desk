import { Award, Image as ImageIcon, Plus, Save, Trash2, Video } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, fileToDataUrl } from '../../lib/api.ts';
import {
  EMPTY_SITE_CONTENT,
  type PublicSiteContent,
  type SiteHighlight,
} from '../../shared/siteContent.ts';

export function WebsiteContentTab() {
  const [content, setContent] = useState<PublicSiteContent>({ ...EMPTY_SITE_CONTENT });
  const [highlights, setHighlights] = useState<SiteHighlight[]>([]);
  const [highlightForm, setHighlightForm] = useState({
    kind: 'achievement' as 'achievement' | 'gallery',
    title: '',
    subtitle: '',
    description: '',
    dateLabel: '',
    category: 'Academic',
    imageUrl: '',
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [c, h] = await Promise.all([
        apiRequest<PublicSiteContent>('/api/site/content'),
        apiRequest<SiteHighlight[]>('/api/site/highlights'),
      ]);
      setContent(c);
      setHighlights(h);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load website content.');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveContent(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await apiRequest('/api/site/content', { method: 'PUT', body: JSON.stringify(content) });
      setNotice('Public website content saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save website content.');
    } finally {
      setSaving(false);
    }
  }

  async function addHighlight(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/site/highlights', { method: 'POST', body: JSON.stringify(highlightForm) });
      setHighlightForm({
        kind: highlightForm.kind,
        title: '',
        subtitle: '',
        description: '',
        dateLabel: '',
        category: highlightForm.kind === 'gallery' ? 'Campus Life' : 'Academic',
        imageUrl: '',
      });
      setNotice('Published to the public school website.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish item.');
    }
  }

  async function deleteHighlight(id: number) {
    setError('');
    try {
      await apiRequest(`/api/site/highlights/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete item.');
    }
  }

  const achievements = highlights.filter((h) => h.kind === 'achievement');
  const gallery = highlights.filter((h) => h.kind === 'gallery');

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* School Introduction & Video Configuration */}
      <form
        onSubmit={saveContent}
        className="space-y-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
      >
        <div>
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Public Website Introduction &amp; Media
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Customize every section displayed on the public homepage. Changes appear immediately without editing code.
          </p>
        </div>

        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Video className="h-4 w-4 text-[#1d4ed8] dark:text-[#e0c37a]" />
            Hero Campus Loop Video Path
          </p>
          <input
            value={content.heroVideoUrl}
            onChange={(e) => setContent({ ...content, heroVideoUrl: e.target.value })}
            placeholder="/videos/school-campus-loop.mp4"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Place a licensed 5-second MP4 loop at <code className="font-mono">public/videos/school-campus-loop.mp4</code>. When absent or blocked, the hero seamlessly displays the aerial golden-hour campus photograph.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">School Overview</label>
            <textarea
              rows={3}
              value={content.overview}
              onChange={(e) => setContent({ ...content, overview: e.target.value })}
              placeholder="Introduce your residential academy..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Vision</label>
            <textarea
              rows={2}
              value={content.vision}
              onChange={(e) => setContent({ ...content, vision: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Mission</label>
            <textarea
              rows={2}
              value={content.mission}
              onChange={(e) => setContent({ ...content, mission: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Educational Philosophy</label>
            <textarea
              rows={2}
              value={content.philosophy}
              onChange={(e) => setContent({ ...content, philosophy: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Residential Learning Environment</label>
            <textarea
              rows={2}
              value={content.residentialLife}
              onChange={(e) => setContent({ ...content, residentialLife: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Academic Excellence</label>
            <textarea
              rows={2}
              value={content.academicExcellence}
              onChange={(e) => setContent({ ...content, academicExcellence: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Student Development</label>
            <textarea
              rows={2}
              value={content.studentDevelopment}
              onChange={(e) => setContent({ ...content, studentDevelopment: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Discipline &amp; Values</label>
            <textarea
              rows={2}
              value={content.disciplineValues}
              onChange={(e) => setContent({ ...content, disciplineValues: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Public Campus Address</label>
            <input
              value={content.contactAddress}
              onChange={(e) => setContent({ ...content, contactAddress: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Office Hours</label>
            <input
              value={content.officeHours}
              onChange={(e) => setContent({ ...content, officeHours: e.target.value })}
              placeholder="Mon–Fri, 8:00 AM – 4:00 PM"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Public Phone</label>
            <input
              value={content.contactPhone}
              onChange={(e) => setContent({ ...content, contactPhone: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Public Admissions Email</label>
            <input
              type="email"
              value={content.contactEmail}
              onChange={(e) => setContent({ ...content, contactEmail: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0b1933] hover:bg-[#1d4ed8] text-white text-sm font-semibold disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Website Content'}
          </button>
        </div>
      </form>

      {/* Achievements & Campus Gallery Publisher */}
      <form
        onSubmit={addHighlight}
        className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Publish Verified Achievement or Gallery Photo
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Only authentic items added by school administrators appear on the homepage.
            </p>
          </div>
          <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setHighlightForm({ ...highlightForm, kind: 'achievement', category: 'Academic' })}
              className={`px-3 py-1 rounded-md font-medium ${highlightForm.kind === 'achievement' ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500'}`}
            >
              Achievement
            </button>
            <button
              type="button"
              onClick={() => setHighlightForm({ ...highlightForm, kind: 'gallery', category: 'Campus Life' })}
              className={`px-3 py-1 rounded-md font-medium ${highlightForm.kind === 'gallery' ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500'}`}
            >
              Gallery Photo
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            required
            placeholder="Title"
            value={highlightForm.title}
            onChange={(e) => setHighlightForm({ ...highlightForm, title: e.target.value })}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            placeholder="Category (e.g., Academic, Sports)"
            value={highlightForm.category}
            onChange={(e) => setHighlightForm({ ...highlightForm, category: e.target.value })}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            placeholder="Year / Date label (e.g., 2026)"
            value={highlightForm.dateLabel}
            onChange={(e) => setHighlightForm({ ...highlightForm, dateLabel: e.target.value })}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            placeholder="Short subtitle / recipient"
            value={highlightForm.subtitle}
            onChange={(e) => setHighlightForm({ ...highlightForm, subtitle: e.target.value })}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm sm:col-span-2"
          />
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const dataUrl = await fileToDataUrl(file);
              setHighlightForm({ ...highlightForm, imageUrl: dataUrl });
            }}
            className="text-xs text-slate-500 self-center"
          />
          <textarea
            rows={2}
            placeholder="Description"
            value={highlightForm.description}
            onChange={(e) => setHighlightForm({ ...highlightForm, description: e.target.value })}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm sm:col-span-2 lg:col-span-3"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1d4ed8] hover:bg-blue-800 text-white text-sm font-medium"
          >
            <Plus className="h-4 w-4" />
            Publish {highlightForm.kind === 'achievement' ? 'Achievement' : 'Photo'}
          </button>
        </div>
      </form>

      {/* Published Items Lists */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h4 className="text-sm font-semibold flex items-center gap-2">
            <Award className="h-4 w-4 text-[#c9a24b]" />
            Published Achievements ({achievements.length})
          </h4>
          {achievements.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No achievements published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {achievements.map((a) => (
                <div key={a.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{a.title}</p>
                    <p className="text-xs text-slate-500">{a.category} {a.dateLabel ? `· ${a.dateLabel}` : ''}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteHighlight(a.id)}
                    aria-label={`Delete ${a.title}`}
                    className="p-1.5 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h4 className="text-sm font-semibold flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-[#1d4ed8] dark:text-[#e0c37a]" />
            Uploaded Gallery Photos ({gallery.length})
          </h4>
          {gallery.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No additional gallery photos uploaded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {gallery.map((g) => (
                <div key={g.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    {g.imageUrl && (
                      <img src={g.imageUrl} alt={g.title} className="h-10 w-14 object-cover rounded-md shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium truncate">{g.title}</p>
                      <p className="text-xs text-slate-500">{g.category}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteHighlight(g.id)}
                    aria-label={`Delete ${g.title}`}
                    className="p-1.5 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
