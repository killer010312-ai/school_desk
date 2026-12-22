import { CreditCard, Download, FileSpreadsheet, Plus, Printer, Receipt, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { exportTableToExcel, exportTableToPdf } from '../../lib/exportReports.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { FeeCategory, FeeInvoice, FeePayment, StudentRecord, UserSession } from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

interface FeesModuleProps {
  user: UserSession;
  schoolName: string;
  currency?: string;
}

export function FeesModule({ user, schoolName, currency = 'USD' }: FeesModuleProps) {
  const canWrite = hasPermission(user.permissions, 'fees', 'write') && user.roleKey !== 'student';
  const [tab, setTab] = useState<'invoices' | 'payments' | 'categories'>('invoices');
  const [invoices, setInvoices] = useState<FeeInvoice[]>([]);
  const [payments, setPayments] = useState<FeePayment[]>([]);
  const [categories, setCategories] = useState<FeeCategory[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);

  const [invoiceModal, setInvoiceModal] = useState(false);
  const [categoryModal, setCategoryModal] = useState(false);
  const [payInvoice, setPayInvoice] = useState<FeeInvoice | null>(null);
  const [receipt, setReceipt] = useState<FeePayment | null>(null);

  const [catForm, setCatForm] = useState({ name: '', description: '', defaultAmount: '', frequency: 'Term' });
  const [invForm, setInvForm] = useState({ studentId: '', categoryId: '', categoryName: 'Tuition', title: '', amount: '', discountAmount: '0', discountReason: '', dueDate: '' });
  const [payForm, setPayForm] = useState({ amount: '', paymentMethod: 'Cash', referenceNo: '', notes: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [inv, pay, cat] = await Promise.all([
        apiRequest<FeeInvoice[]>('/api/fees'),
        apiRequest<FeePayment[]>('/api/payments'),
        apiRequest<FeeCategory[]>('/api/fees/categories'),
      ]);
      setInvoices(inv);
      setPayments(pay);
      setCategories(cat);
      if (canWrite) {
        setStudents(await apiRequest<StudentRecord[]>('/api/students').catch(() => []));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load fee records.');
    }
  }, [canWrite]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const fmt = (n: number) => `${currency} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const totalCollected = invoices.reduce((sum, i) => sum + Number(i.paidAmount || 0), 0);
  const totalOutstanding = invoices.reduce((sum, i) => sum + Math.max(0, Number(i.amount) - Number(i.discountAmount) - Number(i.paidAmount)), 0);

  async function createCategory(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/fees/categories', {
        method: 'POST',
        body: JSON.stringify({ ...catForm, defaultAmount: Number(catForm.defaultAmount || 0) }),
      });
      setCategoryModal(false);
      setCatForm({ name: '', description: '', defaultAmount: '', frequency: 'Term' });
      setNotice('Fee category created.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create category.');
    }
  }

  async function createInvoice(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/fees', {
        method: 'POST',
        body: JSON.stringify({
          studentId: Number(invForm.studentId),
          categoryId: invForm.categoryId ? Number(invForm.categoryId) : null,
          categoryName: invForm.categoryName,
          title: invForm.title,
          amount: Number(invForm.amount),
          discountAmount: Number(invForm.discountAmount || 0),
          discountReason: invForm.discountReason,
          dueDate: invForm.dueDate,
        }),
      });
      setInvoiceModal(false);
      setInvForm({ studentId: '', categoryId: '', categoryName: 'Tuition', title: '', amount: '', discountAmount: '0', discountReason: '', dueDate: '' });
      setNotice('Fee invoice issued.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to issue invoice.');
    }
  }

  async function recordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payInvoice) return;
    setError('');
    try {
      const resp = await apiRequest<{ receiptNo: string }>(`/api/fees/${payInvoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ ...payForm, amount: Number(payForm.amount) }),
      });
      setPayInvoice(null);
      setPayForm({ amount: '', paymentMethod: 'Cash', referenceNo: '', notes: '' });
      setNotice(`Offline payment recorded. Receipt ${resp.receiptNo}.`);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.');
    }
  }

  async function deleteInvoice(id: number) {
    await apiRequest(`/api/fees/${id}`, { method: 'DELETE' });
    loadAll();
  }

  const statusStyle: Record<string, string> = {
    paid: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
    partial: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
    overdue: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900',
    pending: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Fees & Finance</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Manage fee categories, student invoices, offline payment recording, and receipts.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['invoices', 'payments', 'categories'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 text-sm font-medium rounded-md capitalize ${tab === t ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>
                {t}
              </button>
            ))}
          </div>
          {canWrite && (
            <>
              <button type="button" onClick={() => setCategoryModal(true)} className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
                New Category
              </button>
              <button type="button" onClick={() => setInvoiceModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium">
                <Plus className="h-4 w-4" />
                Issue Invoice
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Total Collected</p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">{fmt(totalCollected)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Outstanding Balance</p>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{fmt(totalOutstanding)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Total Invoices</p>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{invoices.length}</p>
        </div>
      </div>

      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">{notice}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'invoices' && (
        <div className="space-y-3">
          {invoices.length > 0 && (
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => exportTableToExcel('Fee Invoices', ['Invoice', 'Student', 'Category', 'Title', 'Amount', 'Discount', 'Paid', 'Due', 'Status'], invoices.map((i) => [i.invoiceNo, i.studentName || '', i.categoryName, i.title, i.amount, i.discountAmount, i.paidAmount, i.dueDate, i.status]))} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
                <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
              </button>
              <button type="button" onClick={() => exportTableToPdf('Fee Invoices', ['Invoice', 'Student', 'Title', 'Amount', 'Paid', 'Due', 'Status'], invoices.map((i) => [i.invoiceNo, i.studentName || '', i.title, fmt(i.amount - i.discountAmount), fmt(i.paidAmount), i.dueDate, i.status]), schoolName)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
                <Download className="h-3.5 w-3.5" /> PDF
              </button>
            </div>
          )}
          {invoices.length === 0 ? (
            <EmptyState icon={CreditCard} title="No fee invoices yet" description="Issue student invoices with optional discounts or scholarships to begin tracking payments." actionLabel={canWrite ? 'Issue Invoice' : undefined} onAction={canWrite ? () => setInvoiceModal(true) : undefined} />
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Fee</th>
                    <th className="px-4 py-3">Net Due</th>
                    <th className="px-4 py-3">Paid</th>
                    <th className="px-4 py-3">Due Date</th>
                    <th className="px-4 py-3">Status</th>
                    {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {invoices.map((inv) => {
                    const net = Math.max(0, Number(inv.amount) - Number(inv.discountAmount));
                    const bal = Math.max(0, net - Number(inv.paidAmount));
                    return (
                      <tr key={inv.id}>
                        <td className="px-4 py-3 font-mono text-xs">{inv.invoiceNo}</td>
                        <td className="px-4 py-3 font-medium">{inv.studentName}</td>
                        <td className="px-4 py-3">{inv.title} <span className="text-xs text-slate-400">({inv.categoryName})</span></td>
                        <td className="px-4 py-3 tabular-nums">{fmt(net)}</td>
                        <td className="px-4 py-3 tabular-nums">{fmt(inv.paidAmount)}</td>
                        <td className="px-4 py-3 font-mono text-xs">{inv.dueDate}</td>
                        <td className="px-4 py-3"><span className={`inline-block px-2 py-0.5 rounded border text-xs font-medium capitalize ${statusStyle[inv.status] || statusStyle.pending}`}>{inv.status}</span></td>
                        {canWrite && (
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                            {bal > 0 && (
                              <button type="button" onClick={() => { setPayInvoice(inv); setPayForm({ ...payForm, amount: String(bal) }); }} className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800">
                                Record Payment
                              </button>
                            )}
                            <button type="button" onClick={() => deleteInvoice(inv.id)} aria-label="Delete invoice" className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'payments' && (
        payments.length === 0 ? (
          <EmptyState icon={Receipt} title="No payments recorded" description="Offline payments recorded against student invoices will generate printable receipts here." />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Receipt No</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-xs">{p.receiptNo}</td>
                    <td className="px-4 py-3 font-medium">{p.studentName}</td>
                    <td className="px-4 py-3 tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">{fmt(p.amount)}</td>
                    <td className="px-4 py-3">{p.paymentMethod}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{new Date(p.paidAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => setReceipt(p)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
                        <Printer className="h-3.5 w-3.5" /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'categories' && (
        categories.length === 0 ? (
          <EmptyState icon={CreditCard} title="No fee categories" description="Define tuition, transport, library, or exam fee categories." actionLabel={canWrite ? 'New Category' : undefined} onAction={canWrite ? () => setCategoryModal(true) : undefined} />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="font-semibold text-slate-900 dark:text-white">{c.name}</p>
                <p className="text-xs text-slate-500 mt-1">{c.description || 'No description'}</p>
                <p className="mt-3 text-sm font-mono font-semibold text-blue-700 dark:text-blue-400">{fmt(c.defaultAmount)} · {c.frequency}</p>
              </div>
            ))}
          </div>
        )
      )}

      {/* Modals */}
      <Modal open={categoryModal} title="Create Fee Category" onClose={() => setCategoryModal(false)}>
        <form onSubmit={createCategory} className="space-y-4">
          <input required placeholder="Category name (e.g., Tuition Fee)" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <input placeholder="Description" value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input type="number" step="0.01" placeholder="Default amount" value={catForm.defaultAmount} onChange={(e) => setCatForm({ ...catForm, defaultAmount: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <select value={catForm.frequency} onChange={(e) => setCatForm({ ...catForm, frequency: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option>Monthly</option><option>Term</option><option>Annual</option><option>One-Time</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCategoryModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Save Category</button>
          </div>
        </form>
      </Modal>

      <Modal open={invoiceModal} title="Issue Fee Invoice" onClose={() => setInvoiceModal(false)}>
        <form onSubmit={createInvoice} className="space-y-4">
          <select required value={invForm.studentId} onChange={(e) => setInvForm({ ...invForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
            <option value="">Select student</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNo})</option>)}
          </select>
          <select value={invForm.categoryId} onChange={(e) => {
            const cat = categories.find((c) => String(c.id) === e.target.value);
            setInvForm({ ...invForm, categoryId: e.target.value, categoryName: cat?.name || 'Tuition', amount: cat ? String(cat.defaultAmount) : invForm.amount });
          }} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
            <option value="">Select category (optional)</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input required placeholder="Invoice title" value={invForm.title} onChange={(e) => setInvForm({ ...invForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input type="number" step="0.01" required placeholder="Amount" value={invForm.amount} onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="number" step="0.01" placeholder="Discount / Scholarship" value={invForm.discountAmount} onChange={(e) => setInvForm({ ...invForm, discountAmount: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <input type="date" required value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setInvoiceModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Issue Invoice</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(payInvoice)} title={`Record Offline Payment — ${payInvoice?.invoiceNo || ''}`} onClose={() => setPayInvoice(null)}>
        <form onSubmit={recordPayment} className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">Offline payment confirmation only (cash, check, or bank transfer reference).</p>
          <input type="number" step="0.01" min={0.01} required placeholder="Amount received" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
            <option>Cash</option><option>Bank Transfer</option><option>Check</option><option>Demand Draft</option>
          </select>
          <input placeholder="Reference / check number" value={payForm.referenceNo} onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayInvoice(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800">Save Payment</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(receipt)} title="Payment Receipt" onClose={() => setReceipt(null)} maxWidth="max-w-md">
        {receipt && (
          <div className="space-y-4 text-sm">
            <div className="text-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-display text-lg font-bold">{schoolName}</h3>
              <p className="font-mono text-xs text-slate-500 mt-1">{receipt.receiptNo}</p>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between"><span className="text-slate-500">Student</span><strong>{receipt.studentName}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Amount Paid</span><strong className="text-emerald-700 dark:text-emerald-400">{fmt(receipt.amount)}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Method</span><span>{receipt.paymentMethod}</span></div>
              {receipt.referenceNo && <div className="flex justify-between"><span className="text-slate-500">Reference</span><span className="font-mono">{receipt.referenceNo}</span></div>}
              <div className="flex justify-between"><span className="text-slate-500">Recorded By</span><span>{receipt.recordedByName}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Date</span><span>{new Date(receipt.paidAt).toLocaleString()}</span></div>
            </div>
            <button type="button" onClick={() => window.print()} className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white font-medium no-print">
              <Printer className="h-4 w-4" /> Print Receipt
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
