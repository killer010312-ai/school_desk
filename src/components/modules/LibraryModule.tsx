import { BookOpenCheck, Library, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { hasPermission } from '../../shared/rbac.ts';
import type { LibraryBook, LibraryTransaction, UserSession } from '../../shared/types.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';

export function LibraryModule({ user }: { user: UserSession }) {
  const canWrite = hasPermission(user.permissions, 'library', 'write');
  const [tab, setTab] = useState<'books' | 'loans'>('books');
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [loans, setLoans] = useState<LibraryTransaction[]>([]);
  const [bookModal, setBookModal] = useState(false);
  const [issueModal, setIssueModal] = useState<LibraryBook | null>(null);
  const [bookForm, setBookForm] = useState({ isbn: '', title: '', author: '', category: 'General', shelfLocation: '', totalCopies: 1 });
  const [issueForm, setIssueForm] = useState({ borrowerName: '', borrowerType: 'student', dueDate: '' });
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [b, l] = await Promise.all([
        apiRequest<LibraryBook[]>('/api/library/books'),
        apiRequest<LibraryTransaction[]>('/api/library/transactions'),
      ]);
      setBooks(b);
      setLoans(l);
    } catch {
      setBooks([]);
      setLoans([]);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function addBook(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/library/books', { method: 'POST', body: JSON.stringify({ ...bookForm, totalCopies: Number(bookForm.totalCopies) }) });
      setBookModal(false);
      setBookForm({ isbn: '', title: '', author: '', category: 'General', shelfLocation: '', totalCopies: 1 });
      loadAll();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to add book.'); }
  }

  async function issueBook(e: React.FormEvent) {
    e.preventDefault();
    if (!issueModal) return;
    setError('');
    try {
      await apiRequest('/api/library/issue', { method: 'POST', body: JSON.stringify({ bookId: issueModal.id, ...issueForm }) });
      setIssueModal(null);
      setIssueForm({ borrowerName: '', borrowerType: 'student', dueDate: '' });
      loadAll();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to issue book.'); }
  }

  async function returnBook(id: number) {
    await apiRequest(`/api/library/transactions/${id}/return`, { method: 'POST' });
    loadAll();
  }

  async function deleteBook(id: number) {
    await apiRequest(`/api/library/books/${id}`, { method: 'DELETE' });
    loadAll();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Library</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Book catalogue, copy availability, lending history, and overdue tracking.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['books', 'loans'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 text-sm font-medium rounded-md capitalize ${tab === t ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>
                {t === 'books' ? 'Catalogue' : 'Issued & Overdue'}
              </button>
            ))}
          </div>
          {canWrite && (
            <button type="button" onClick={() => setBookModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium">
              <Plus className="h-4 w-4" /> Add Book
            </button>
          )}
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {tab === 'books' ? (
        books.length === 0 ? (
          <EmptyState icon={Library} title="Library catalogue is empty" description="Add books with shelf locations and copy counts to begin issuing loans." actionLabel={canWrite ? 'Add Book' : undefined} onAction={canWrite ? () => setBookModal(true) : undefined} />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Title</th><th className="px-4 py-3">Author</th><th className="px-4 py-3">ISBN</th><th className="px-4 py-3">Shelf</th><th className="px-4 py-3">Copies</th>{canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {books.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-medium">{b.title}</td>
                    <td className="px-4 py-3 text-slate-500">{b.author || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs">{b.isbn || '—'}</td>
                    <td className="px-4 py-3">{b.shelfLocation || '—'}</td>
                    <td className="px-4 py-3 tabular-nums">{b.availableCopies} / {b.totalCopies}</td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button type="button" disabled={b.availableCopies < 1} onClick={() => setIssueModal(b)} className="px-2.5 py-1 rounded bg-teal-700 text-white text-xs font-medium disabled:opacity-40">Issue</button>
                        <button type="button" onClick={() => deleteBook(b.id)} aria-label="Delete book" className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"><Trash2 className="h-4 w-4" /></button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : loans.length === 0 ? (
        <EmptyState icon={BookOpenCheck} title="No active or past loans" description="Issued books and overdue return indicators will appear here." />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500">
              <tr><th className="px-4 py-3">Book</th><th className="px-4 py-3">Borrower</th><th className="px-4 py-3">Due Date</th><th className="px-4 py-3">Status</th>{canWrite && <th className="px-4 py-3 text-right">Action</th>}</tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loans.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-medium">{l.bookTitle}</td>
                  <td className="px-4 py-3">{l.borrowerName} <span className="text-xs text-slate-400 capitalize">({l.borrowerType})</span></td>
                  <td className="px-4 py-3 font-mono text-xs">{l.dueDate}</td>
                  <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded border text-xs font-medium capitalize ${l.status === 'overdue' ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300' : l.status === 'returned' ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300'}`}>{l.status}</span></td>
                  {canWrite && (
                    <td className="px-4 py-3 text-right">
                      {l.status !== 'returned' && (
                        <button type="button" onClick={() => returnBook(l.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
                          <RotateCcw className="h-3.5 w-3.5" /> Return
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={bookModal} title="Add Book to Catalogue" onClose={() => setBookModal(false)}>
        <form onSubmit={addBook} className="space-y-4">
          <input required placeholder="Book title" value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="Author" value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input placeholder="ISBN" value={bookForm.isbn} onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input placeholder="Shelf location" value={bookForm.shelfLocation} onChange={(e) => setBookForm({ ...bookForm, shelfLocation: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="number" min={1} value={bookForm.totalCopies} onChange={(e) => setBookForm({ ...bookForm, totalCopies: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBookModal(false)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">Save Book</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(issueModal)} title={`Issue Book — ${issueModal?.title || ''}`} onClose={() => setIssueModal(null)}>
        <form onSubmit={issueBook} className="space-y-4">
          <input required placeholder="Borrower name" value={issueForm.borrowerName} onChange={(e) => setIssueForm({ ...issueForm, borrowerName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <select value={issueForm.borrowerType} onChange={(e) => setIssueForm({ ...issueForm, borrowerType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
            <option value="student">Student</option><option value="teacher">Teacher</option><option value="staff">Staff</option>
          </select>
          <input type="date" required value={issueForm.dueDate} onChange={(e) => setIssueForm({ ...issueForm, dueDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setIssueModal(null)} className="px-4 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white">Issue Loan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
