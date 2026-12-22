import { BarChart3, Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { exportTableToCsv, exportTableToExcel, exportTableToPdf } from '../../lib/exportReports.ts';
import { EmptyState } from '../ui/EmptyState.tsx';

const REPORT_TYPES = [
  { key: 'students', label: 'Student Directory' },
  { key: 'admissions', label: 'Admissions' },
  { key: 'teachers', label: 'Teachers' },
  { key: 'staff', label: 'Staff Directory' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'fees', label: 'Fees & Payments' },
  { key: 'exams', label: 'Exam Results' },
  { key: 'homework', label: 'Homework Activity' },
  { key: 'activity', label: 'System Audit Log' },
];

export function ReportsModule({ schoolName }: { schoolName: string }) {
  const [selected, setSelected] = useState('students');
  const [data, setData] = useState<{ columns: string[]; rows: Array<Array<string | number>>; generatedAt: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (type: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<{ columns: string[]; rows: Array<Array<string | number>>; generatedAt: string }>(`/api/reports/${type}`);
      setData(res);
    } catch {
      setData({ columns: [], rows: [], generatedAt: new Date().toISOString() });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(selected); }, [load, selected]);

  const activeLabel = REPORT_TYPES.find((r) => r.key === selected)?.label || 'Report';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Reports & Analytics</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Live database reports ready to export as PDF, Excel, CSV, or print.</p>
        </div>
        {data && data.rows.length > 0 && (
          <div className="flex flex-wrap gap-2 no-print">
            <button type="button" onClick={() => exportTableToPdf(activeLabel, data.columns, data.rows, schoolName)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800"><Download className="h-4 w-4" /> PDF</button>
            <button type="button" onClick={() => exportTableToExcel(activeLabel, data.columns, data.rows)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"><FileSpreadsheet className="h-4 w-4" /> Excel</button>
            <button type="button" onClick={() => exportTableToCsv(activeLabel, data.columns, data.rows)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"><FileText className="h-4 w-4" /> CSV</button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"><Printer className="h-4 w-4" /> Print</button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 no-print">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.key}
            type="button"
            onClick={() => setSelected(rt.key)}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors ${
              selected === rt.key
                ? 'bg-[#0b1933] text-white border-[#0b1933] dark:bg-blue-700 dark:border-blue-700'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {rt.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Generating report from live database...</div>
      ) : !data || data.rows.length === 0 ? (
        <EmptyState icon={BarChart3} title={`No records for ${activeLabel}`} description="Records appear here automatically as soon as your school adds data in this module." />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="font-semibold text-sm">{activeLabel} ({data.rows.length} rows)</span>
            <span className="text-xs text-slate-400">Generated {new Date(data.generatedAt).toLocaleString()}</span>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
              <tr>{data.columns.map((c) => <th key={c} className="px-4 py-3 whitespace-nowrap">{c}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.rows.map((row, idx) => (
                <tr key={idx}>{row.map((cell, ci) => <td key={ci} className="px-4 py-2.5 whitespace-nowrap">{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
