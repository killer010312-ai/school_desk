import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { neutralizeCsvCell } from '../shared/validators.ts';
import type { NotebookStroke } from '../shared/types.ts';

export function exportTableToPdf(
  title: string,
  columns: string[],
  rows: Array<Array<string | number>>,
  schoolName = 'SCHOOLDESK',
): void {
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait' });
  doc.setFontSize(15);
  doc.setTextColor(11, 25, 51);
  doc.text(schoolName, 14, 16);
  doc.setFontSize(11);
  doc.setTextColor(29, 78, 216);
  doc.text(title, 14, 23);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated ${new Date().toLocaleString()}`, 14, 29);

  autoTable(doc, {
    startY: 34,
    head: [columns],
    body: rows.map((r) => r.map((v) => String(v ?? ''))),
    styles: { fontSize: 8.5, cellPadding: 3 },
    headStyles: { fillColor: [11, 25, 51], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  doc.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
}

export function exportTableToExcel(
  filename: string,
  columns: string[],
  rows: Array<Array<string | number>>,
): void {
  const safeRows = rows.map((r) => r.map((cell) => (typeof cell === 'number' ? cell : neutralizeCsvCell(cell))));
  const ws = XLSX.utils.aoa_to_sheet([columns, ...safeRows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, `${filename.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xlsx`);
}

export function exportTableToCsv(
  filename: string,
  columns: string[],
  rows: Array<Array<string | number>>,
): void {
  const escape = (v: string | number) => {
    const safe = neutralizeCsvCell(v);
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const lines = [columns.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportNotebookPagesToPdf(
  notebookTitle: string,
  subjectName: string,
  pages: Array<{
    pageNumber: number;
    title: string;
    paperStyle: string;
    contentText: string;
    strokes: NotebookStroke[];
  }>,
  schoolName = 'SCHOOLDESK',
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  pages.forEach((page, index) => {
    if (index > 0) doc.addPage();

    // Header
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(`${schoolName} · ${subjectName}`, 44, 34);
    doc.setFontSize(16);
    doc.setTextColor(11, 25, 51);
    doc.text(`${notebookTitle} — ${page.title}`, 44, 58);

    // Subtle paper lines
    if (page.paperStyle === 'ruled') {
      doc.setDrawColor(219, 234, 254);
      doc.setLineWidth(0.6);
      for (let y = 96; y < pageH - 48; y += 24) {
        doc.line(44, y, pageW - 44, y);
      }
      doc.setDrawColor(252, 165, 165);
      doc.line(68, 76, 68, pageH - 44);
    } else if (page.paperStyle === 'grid' || page.paperStyle === 'graph') {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.4);
      for (let y = 80; y < pageH - 44; y += 20) doc.line(44, y, pageW - 44, y);
      for (let x = 44; x < pageW - 44; x += 20) doc.line(x, 80, x, pageH - 44);
    }

    // Text content
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(page.contentText || '', pageW - 120);
    doc.text(wrapped, 76, 92, { lineHeightFactor: 1.85 });

    // Structured handwriting strokes scaled onto the page
    for (const stroke of page.strokes || []) {
      if (stroke.tool === 'eraser' || !stroke.points || stroke.points.length < 2) continue;
      const hex = stroke.color.replace('#', '');
      const r = parseInt(hex.slice(0, 2), 16) || 15;
      const g = parseInt(hex.slice(2, 4), 16) || 23;
      const b = parseInt(hex.slice(4, 6), 16) || 42;
      doc.setDrawColor(r, g, b);
      doc.setLineWidth(stroke.tool === 'highlighter' ? stroke.size * 1.4 : Math.max(0.8, stroke.size * 0.7));
      for (let i = 1; i < stroke.points.length; i += 1) {
        const p0 = stroke.points[i - 1];
        const p1 = stroke.points[i];
        doc.line(44 + p0.x * 0.62, 76 + p0.y * 0.62, 44 + p1.x * 0.62, 76 + p1.y * 0.62);
      }
    }

    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Page ${page.pageNumber}`, pageW - 84, pageH - 24);
  });

  doc.save(`${notebookTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-notebook.pdf`);
}
