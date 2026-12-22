import {
  ChevronLeft,
  Download,
  Eraser,
  FilePlus2,
  Highlighter,
  Image as ImageIcon,
  NotebookPen,
  Paperclip,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  Save,
  Search,
  Sigma,
  Table2,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, fileToDataUrl, uploadFileRecord } from '../../lib/api.ts';
import { exportNotebookPagesToPdf } from '../../lib/exportReports.ts';
import type {
  Notebook,
  NotebookElement,
  NotebookPage,
  NotebookStroke,
  NotebookStrokePoint,
  Subject,
} from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

type PaperStyle = 'ruled' | 'plain' | 'grid' | 'dotted' | 'graph';
type ToolMode = 'type' | 'pen' | 'pencil' | 'highlighter' | 'eraser';

interface PageSummary {
  id: number;
  notebookId: number;
  pageNumber: number;
  title: string;
  paperStyle: PaperStyle;
  updatedAt: string;
}

const COVER_COLORS = ['#1d4ed8', '#0f766e', '#0b1933', '#b45309', '#be123c', '#4338ca'];
const INK_COLORS = ['#0f172a', '#1d4ed8', '#dc2626', '#0f766e', '#7c3aed', '#facc15'];

const PAPER_CLASS: Record<PaperStyle, string> = {
  ruled: 'notebook-paper-ruled',
  plain: '',
  grid: 'notebook-paper-grid',
  dotted: 'notebook-paper-dotted',
  graph: 'notebook-paper-graph',
};

export function NotebookModule({ schoolName }: { schoolName: string }) {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [nbForm, setNbForm] = useState({ title: '', subjectId: '', coverColor: '#1d4ed8', paperStyle: 'ruled' as PaperStyle });

  const [activeNb, setActiveNb] = useState<Notebook | null>(null);
  const [pageList, setPageList] = useState<PageSummary[]>([]);
  const [activePage, setActivePage] = useState<NotebookPage | null>(null);

  const [title, setTitle] = useState('');
  const [paperStyle, setPaperStyle] = useState<PaperStyle>('ruled');
  const [contentText, setContentText] = useState('');
  const [elements, setElements] = useState<NotebookElement[]>([]);
  const [strokes, setStrokes] = useState<NotebookStroke[]>([]);
  const [redoStack, setRedoStack] = useState<NotebookStroke[]>([]);

  const [tool, setTool] = useState<ToolMode>('type');
  const [inkColor, setInkColor] = useState('#0f172a');
  const [brushSize, setBrushSize] = useState(3);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving'>('saved');

  const [tableModal, setTableModal] = useState(false);
  const [formulaModal, setFormulaModal] = useState(false);
  const [formulaInput, setFormulaInput] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<NotebookStroke | null>(null);
  const autosaveTimer = useRef<number | null>(null);

  const loadNotebooks = useCallback(async () => {
    try {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const [nbs, subs] = await Promise.all([
        apiRequest<Notebook[]>(`/api/notebooks${qs}`),
        apiRequest<Subject[]>('/api/subjects').catch(() => []),
      ]);
      setNotebooks(nbs);
      setSubjects(subs);
    } catch {
      setNotebooks([]);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(loadNotebooks, 180);
    return () => clearTimeout(t);
  }, [loadNotebooks]);

  const loadPage = useCallback(async (nbId: number, pageId: number) => {
    const page = await apiRequest<NotebookPage>(`/api/notebooks/${nbId}/pages/${pageId}`);
    setActivePage(page);
    setTitle(page.title);
    setPaperStyle(page.paperStyle);
    setContentText(page.contentText || '');
    setElements(page.elements || []);
    setStrokes(page.strokes || []);
    setRedoStack([]);
    setSaveState('saved');
  }, []);

  const openNotebook = useCallback(async (nb: Notebook) => {
    setActiveNb(nb);
    const pages = await apiRequest<PageSummary[]>(`/api/notebooks/${nb.id}/pages`);
    setPageList(pages);
    if (pages.length > 0) {
      await loadPage(nb.id, pages[0].id);
    }
  }, [loadPage]);

  async function createNotebook(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiRequest<{ id: number }>('/api/notebooks', {
      method: 'POST',
      body: JSON.stringify({
        title: nbForm.title,
        subjectId: nbForm.subjectId ? Number(nbForm.subjectId) : null,
        coverColor: nbForm.coverColor,
        paperStyle: nbForm.paperStyle,
      }),
    });
    setCreateOpen(false);
    setNbForm({ title: '', subjectId: '', coverColor: '#1d4ed8', paperStyle: 'ruled' });
    await loadNotebooks();
    const fresh = await apiRequest<Notebook[]>('/api/notebooks');
    const created = fresh.find((n) => n.id === res.id);
    if (created) openNotebook(created);
  }

  async function deleteNotebook(id: number) {
    await apiRequest(`/api/notebooks/${id}`, { method: 'DELETE' });
    if (activeNb?.id === id) {
      setActiveNb(null);
      setActivePage(null);
    }
    loadNotebooks();
  }

  async function addNewPage() {
    if (!activeNb) return;
    await saveCurrentPage();
    const res = await apiRequest<PageSummary>(`/api/notebooks/${activeNb.id}/pages`, {
      method: 'POST',
      body: JSON.stringify({ paperStyle }),
    });
    const updatedList = await apiRequest<PageSummary[]>(`/api/notebooks/${activeNb.id}/pages`);
    setPageList(updatedList);
    await loadPage(activeNb.id, res.id);
  }

  const saveCurrentPage = useCallback(async () => {
    if (!activeNb || !activePage) return;
    setSaveState('saving');
    try {
      await apiRequest(`/api/notebooks/${activeNb.id}/pages/${activePage.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title,
          paperStyle,
          contentText,
          elements,
          strokes,
        }),
      });
      setSaveState('saved');
      setPageList((prev) => prev.map((p) => (p.id === activePage.id ? { ...p, title, paperStyle } : p)));
    } catch {
      setSaveState('dirty');
    }
  }, [activeNb, activePage, contentText, elements, paperStyle, strokes, title]);

  // Autosave debounced 1.2s after edits
  useEffect(() => {
    if (saveState !== 'dirty' || !activeNb || !activePage) return;
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(() => {
      saveCurrentPage();
    }, 1200);
    return () => {
      if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    };
  }, [saveState, activeNb, activePage, saveCurrentPage]);

  // Render structured handwriting strokes to canvas
  const redrawCanvas = useCallback((strokeList: NotebookStroke[], preview?: NotebookStroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const drawOne = (st: NotebookStroke) => {
      if (!st.points || st.points.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (st.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.lineWidth = Math.max(12, st.size * 4);
      } else if (st.tool === 'highlighter') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.3;
        ctx.strokeStyle = st.color;
        ctx.lineWidth = Math.max(14, st.size * 4);
      } else if (st.tool === 'pencil') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.72;
        ctx.strokeStyle = st.color;
        ctx.lineWidth = Math.max(1.2, st.size * 0.85);
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.strokeStyle = st.color;
        ctx.lineWidth = st.size;
      }

      ctx.beginPath();
      ctx.moveTo(st.points[0].x, st.points[0].y);
      if (st.points.length === 1) {
        ctx.lineTo(st.points[0].x + 0.5, st.points[0].y + 0.5);
      } else {
        for (let i = 1; i < st.points.length; i += 1) {
          ctx.lineTo(st.points[i].x, st.points[i].y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    strokeList.forEach(drawOne);
    if (preview) drawOne(preview);
  }, []);

  useEffect(() => {
    redrawCanvas(strokes);
  }, [strokes, activePage, redrawCanvas]);

  function getCanvasPoint(e: React.PointerEvent<HTMLCanvasElement>): NotebookStrokePoint {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX * 10) / 10,
      y: Math.round((e.clientY - rect.top) * scaleY * 10) / 10,
      p: e.pressure || 0.5,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (tool === 'type') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    const stroke: NotebookStroke = {
      tool,
      color: tool === 'highlighter' && inkColor === '#0f172a' ? '#facc15' : inkColor,
      size: brushSize,
      points: [pt],
    };
    drawingRef.current = stroke;
    redrawCanvas(strokes, stroke);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const pt = getCanvasPoint(e);
    drawingRef.current.points.push(pt);
    redrawCanvas(strokes, drawingRef.current);
  }

  function handlePointerUp() {
    if (!drawingRef.current) return;
    const finished = drawingRef.current;
    drawingRef.current = null;
    setStrokes((prev) => [...prev, finished]);
    setRedoStack([]);
    setSaveState('dirty');
  }

  function undoStroke() {
    if (strokes.length === 0) return;
    const last = strokes[strokes.length - 1];
    setStrokes((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);
    setSaveState('dirty');
  }

  function redoStroke() {
    if (redoStack.length === 0) return;
    const last = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setStrokes((prev) => [...prev, last]);
    setSaveState('dirty');
  }

  async function insertImageElement(file: File) {
    const url = await fileToDataUrl(file, 2 * 1024 * 1024);
    setElements((prev) => [...prev, { id: `img-${Date.now()}`, type: 'image', content: url, caption: file.name }]);
    setSaveState('dirty');
  }

  function insertTableElement() {
    setElements((prev) => [
      ...prev,
      {
        id: `tbl-${Date.now()}`,
        type: 'table',
        content: '',
        rows: [
          ['Topic', 'Key Concept', 'Example'],
          ['', '', ''],
          ['', '', ''],
        ],
      },
    ]);
    setTableModal(false);
    setSaveState('dirty');
  }

  function insertFormulaElement() {
    if (!formulaInput.trim()) return;
    setElements((prev) => [...prev, { id: `frm-${Date.now()}`, type: 'formula', content: formulaInput.trim() }]);
    setFormulaInput('');
    setFormulaModal(false);
    setSaveState('dirty');
  }

  async function attachFileToPage(file: File) {
    if (!activeNb || !activePage) return;
    const doc = await uploadFileRecord(file, 'notebook_page', activePage.id);
    setActivePage((prev) =>
      prev ? { ...prev, attachments: [...prev.attachments, { ...doc, entityType: 'notebook_page', entityId: activePage.id, createdAt: new Date().toISOString() }] } : prev,
    );
  }

  async function exportCurrentPagePdf() {
    if (!activeNb || !activePage) return;
    exportNotebookPagesToPdf(
      activeNb.title,
      activeNb.subjectName || 'General',
      [{ pageNumber: activePage.pageNumber, title, paperStyle, contentText, strokes }],
      schoolName,
    );
  }

  async function exportFullNotebookPdf() {
    if (!activeNb) return;
    await saveCurrentPage();
    const res = await apiRequest<{
      title: string;
      subjectName: string;
      pages: Array<{ pageNumber: number; title: string; paperStyle: string; contentText: string; strokes: NotebookStroke[] }>;
    }>(`/api/notebooks/${activeNb.id}/export`);
    exportNotebookPagesToPdf(res.title, res.subjectName, res.pages, schoolName);
  }

  // Library View
  if (!activeNb) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">My Digital Notebooks</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Unlimited pages with baseline-aligned typing, stylus/touch handwriting, images, tables, formulas, and PDF export.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium"
          >
            <Plus className="h-4 w-4" /> New Notebook
          </button>
        </div>

        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notebooks or page text..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm"
          />
        </div>

        {notebooks.length === 0 ? (
          <EmptyState
            icon={NotebookPen}
            title="Create your first digital notebook"
            description="Organize class notes by subject with lined, grid, graph, dotted, or plain paper and smooth handwriting."
            actionLabel="New Notebook"
            onAction={() => setCreateOpen(true)}
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {notebooks.map((nb) => (
              <div
                key={nb.id}
                className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
              >
                <button type="button" onClick={() => openNotebook(nb)} className="text-left flex-1">
                  <div className="h-24 p-4 flex flex-col justify-between text-white" style={{ backgroundColor: nb.coverColor }}>
                    <span className="text-xs font-medium opacity-85">{nb.subjectName || 'General'}</span>
                    <h3 className="font-display text-lg font-bold truncate">{nb.title}</h3>
                  </div>
                  <div className="p-4 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize">{nb.paperStyle} paper · {nb.pageCount} page{nb.pageCount === 1 ? '' : 's'}</span>
                    <span>{new Date(nb.updatedAt).toLocaleDateString()}</span>
                  </div>
                </button>
                <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                  <button type="button" onClick={() => openNotebook(nb)} className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
                    Open Notebook
                  </button>
                  <button type="button" onClick={() => deleteNotebook(nb.id)} aria-label="Delete notebook" className="p-1 text-slate-400 hover:text-red-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <Modal open={createOpen} title="Create New Notebook" onClose={() => setCreateOpen(false)}>
          <form onSubmit={createNotebook} className="space-y-4">
            <input required placeholder="Notebook title (e.g., Physics Class Notes)" value={nbForm.title} onChange={(e) => setNbForm({ ...nbForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <select value={nbForm.subjectId} onChange={(e) => setNbForm({ ...nbForm, subjectId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="">General Subject</option>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={nbForm.paperStyle} onChange={(e) => setNbForm({ ...nbForm, paperStyle: e.target.value as PaperStyle })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="ruled">Ruled Paper</option>
                <option value="plain">Plain Paper</option>
                <option value="grid">Grid Paper</option>
                <option value="dotted">Dotted Paper</option>
                <option value="graph">Graph Paper</option>
              </select>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 mb-2">Cover Color</p>
              <div className="flex gap-2">
                {COVER_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select color ${hex}`}
                    onClick={() => setNbForm({ ...nbForm, coverColor: hex })}
                    className={`h-8 w-8 rounded-lg ${nbForm.coverColor === hex ? 'ring-2 ring-offset-2 ring-blue-600' : ''}`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
              <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Create Notebook</button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // Active Notebook Editor
  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={async () => { await saveCurrentPage(); setActiveNb(null); setActivePage(null); loadNotebooks(); }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" /> Library
          </button>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">{activeNb.title}</h2>
            <p className="text-[11px] text-slate-500">
              {saveState === 'saving' ? 'Saving...' : saveState === 'dirty' ? 'Unsaved changes' : 'All changes saved'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={paperStyle}
            onChange={(e) => { setPaperStyle(e.target.value as PaperStyle); setSaveState('dirty'); }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="ruled">Ruled</option>
            <option value="plain">Plain</option>
            <option value="grid">Grid</option>
            <option value="dotted">Dotted</option>
            <option value="graph">Graph</option>
          </select>
          <button type="button" onClick={saveCurrentPage} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-medium hover:bg-blue-800">
            <Save className="h-3.5 w-3.5" /> Save
          </button>
          <button type="button" onClick={exportCurrentPagePdf} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
            <Download className="h-3.5 w-3.5" /> Page PDF
          </button>
          <button type="button" onClick={exportFullNotebookPdf} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
            <Download className="h-3.5 w-3.5" /> All PDF
          </button>
        </div>
      </div>

      {/* Editor Layout: Page Index + Canvas Surface */}
      <div className="grid lg:grid-cols-[220px_1fr] gap-4">
        {/* Pages sidebar */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2 h-fit">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Pages ({pageList.length})</span>
            <button
              type="button"
              onClick={addNewPage}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              <FilePlus2 className="h-3.5 w-3.5" /> Add Page
            </button>
          </div>
          <div className="max-h-[540px] overflow-y-auto space-y-1">
            {pageList.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={async () => { await saveCurrentPage(); await loadPage(activeNb.id, p.id); }}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors ${
                  activePage?.id === p.id
                    ? 'bg-blue-700 text-white font-medium'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="font-mono opacity-75 mr-1.5">{p.pageNumber}.</span>
                <span className="truncate">{p.title}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Drawing & Typing Surface */}
        <div className="space-y-3 min-w-0">
          {/* Toolstrip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1">
              {([
                ['type', 'Type', Type],
                ['pen', 'Pen', PenTool],
                ['pencil', 'Pencil', Pencil],
                ['highlighter', 'Highlight', Highlighter],
                ['eraser', 'Eraser', Eraser],
              ] as const).map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTool(mode)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    tool === mode
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                {INK_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Ink ${hex}`}
                    onClick={() => setInkColor(hex)}
                    className={`h-5 w-5 rounded-full border border-slate-300 ${inkColor === hex ? 'ring-2 ring-offset-1 ring-blue-600' : ''}`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                aria-label="Brush size"
                className="w-16"
              />
              <button type="button" onClick={undoStroke} disabled={strokes.length === 0} aria-label="Undo" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"><Undo2 className="h-4 w-4" /></button>
              <button type="button" onClick={redoStroke} disabled={redoStack.length === 0} aria-label="Redo" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"><Redo2 className="h-4 w-4" /></button>

              <span className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              <label className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Insert Image">
                <ImageIcon className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) insertImageElement(f); }} />
              </label>
              <button type="button" onClick={() => setTableModal(true)} title="Insert Table" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"><Table2 className="h-4 w-4 text-slate-600 dark:text-slate-300" /></button>
              <button type="button" onClick={() => setFormulaModal(true)} title="Insert Formula" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"><Sigma className="h-4 w-4 text-slate-600 dark:text-slate-300" /></button>
              <label className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Attach File or PDF">
                <Paperclip className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) attachFileToPage(f); }} />
              </label>
            </div>
          </div>

          {/* Paper Sheet */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
            <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <input
                value={title}
                onChange={(e) => { setTitle(e.target.value); setSaveState('dirty'); }}
                placeholder="Page title"
                className="flex-1 bg-transparent font-display text-lg font-bold text-slate-900 dark:text-white focus:outline-none"
              />
              <span className="font-mono text-xs text-slate-400">Page {activePage?.pageNumber || 1}</span>
            </div>

            <div className={`relative min-h-[640px] ${PAPER_CLASS[paperStyle]}`}>
              {/* Baseline-aligned text editor matching 32px ruled spacing */}
              <textarea
                value={contentText}
                onChange={(e) => { setContentText(e.target.value); setSaveState('dirty'); }}
                placeholder={tool === 'type' ? 'Start typing directly on the lines...' : 'Switch to Type mode to edit text.'}
                className={`relative z-10 w-full min-h-[640px] bg-transparent resize-none focus:outline-none text-[15px] leading-[32px] pt-[5px] pr-6 pb-8 text-slate-900 dark:text-slate-100 ${
                  paperStyle === 'ruled' ? 'pl-[78px]' : 'pl-6'
                } ${tool !== 'type' ? 'pointer-events-none' : ''}`}
              />

              {/* Pointer-event handwriting canvas overlay */}
              <canvas
                ref={canvasRef}
                width={1000}
                height={640}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`absolute inset-0 w-full h-full z-20 touch-none ${
                  tool === 'type' ? 'pointer-events-none' : 'cursor-crosshair'
                }`}
              />
            </div>
          </div>

          {/* Inserted Elements & Attachments */}
          {(elements.length > 0 || (activePage?.attachments || []).length > 0) && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Inserted Elements & Attachments</h3>
              {elements.map((el) => (
                <div key={el.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 relative">
                  <button
                    type="button"
                    onClick={() => { setElements((prev) => prev.filter((x) => x.id !== el.id)); setSaveState('dirty'); }}
                    className="absolute top-2 right-2 p-1 text-slate-400 hover:text-red-600"
                    aria-label="Remove element"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  {el.type === 'image' && (
                    <div>
                      <img src={el.content} alt={el.caption || 'Inserted diagram'} className="max-h-64 rounded" />
                      {el.caption && <p className="text-xs text-slate-500 mt-1">{el.caption}</p>}
                    </div>
                  )}
                  {el.type === 'formula' && (
                    <div className="font-mono text-base px-2 py-1 text-blue-800 dark:text-blue-300 bg-blue-50/50 dark:bg-blue-950/30 rounded">
                      {el.content}
                    </div>
                  )}
                  {el.type === 'table' && el.rows && (
                    <table className="w-full text-xs border-collapse">
                      <tbody>
                        {el.rows.map((row, ri) => (
                          <tr key={ri}>
                            {row.map((cell, ci) => (
                              <td key={ci} className="border border-slate-300 dark:border-slate-700 p-1">
                                <input
                                  value={cell}
                                  onChange={(e) => {
                                    const nextRows = el.rows!.map((r, rIdx) =>
                                      rIdx === ri ? r.map((c, cIdx) => (cIdx === ci ? e.target.value : c)) : r,
                                    );
                                    setElements((prev) => prev.map((x) => (x.id === el.id ? { ...x, rows: nextRows } : x)));
                                    setSaveState('dirty');
                                  }}
                                  className="w-full bg-transparent focus:outline-none px-1 py-0.5"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))}
              {(activePage?.attachments || []).length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {activePage!.attachments.map((att) => (
                    <a key={att.id} href={`/api/files/${att.id}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-blue-700 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800">
                      <Paperclip className="h-3.5 w-3.5" /> {att.originalName}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <Modal open={tableModal} title="Insert Study Table" onClose={() => setTableModal(false)} maxWidth="max-w-sm">
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">Insert an editable 3-column table below the active notebook page.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTableModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="button" onClick={insertTableElement} className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Insert Table</button>
          </div>
        </div>
      </Modal>

      <Modal open={formulaModal} title="Insert Formula" onClose={() => setFormulaModal(false)} maxWidth="max-w-sm">
        <div className="space-y-4">
          <input value={formulaInput} onChange={(e) => setFormulaInput(e.target.value)} placeholder="e.g., E = mc², x = (-b ± √(b² - 4ac)) / 2a" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormulaModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="button" onClick={insertFormulaElement} className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Insert Formula</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
