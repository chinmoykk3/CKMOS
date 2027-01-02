'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import {
  addLibraryBookApi,
  fetchLibraryBooks,
  fetchLibraryLoans,
  issueLibraryLoanApi,
  returnLibraryLoanApi,
  type LibraryBookView,
  type LibraryLoanView,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { downloadCsv } from '@/lib/csv';

export default function LibraryPage() {
  const { session } = useAuth();
  const { confirm, toast } = useFeedback();
  const isAdmin = session?.portal === 'admin';

  const [books, setBooks] = useState<LibraryBookView[]>([]);
  const [loans, setLoans] = useState<LibraryLoanView[]>([]);
  const [query, setQuery] = useState('');
  const [loanFilter, setLoanFilter] = useState<'ALL' | 'ISSUED' | 'RETURNED'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin: add book form
  const [isbn, setIsbn] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState('CS');
  const [shelfCode, setShelfCode] = useState('');
  const [totalCopies, setTotalCopies] = useState('3');

  // Admin: issue book form
  const [issueBookId, setIssueBookId] = useState('');
  const [borrowerEmail, setBorrowerEmail] = useState('');
  const [borrowerName, setBorrowerName] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [bRes, lRes] = await Promise.all([
      fetchLibraryBooks(query),
      fetchLibraryLoans(loanFilter),
    ]);
    if (bRes.ok) {
      setBooks(bRes.data);
      if (!issueBookId && bRes.data.length > 0) setIssueBookId(bRes.data[0].id);
    } else setError(bRes.error);
    if (lRes.ok) setLoans(lRes.data);
    setLoading(false);
  }, [query, loanFilter, issueBookId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAddBook(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await addLibraryBookApi({
      isbn,
      title,
      author,
      category,
      shelfCode: shelfCode || undefined,
      totalCopies: Math.max(1, Number(totalCopies) || 1),
    });
    setSaving(false);
    if (res.ok) {
      setIsbn('');
      setTitle('');
      setAuthor('');
      setShelfCode('');
      setNotice(`Added "${res.data.title}" (${res.data.totalCopies} copies).`);
      await load();
    } else setError(res.error);
  }

  async function handleIssue(e: React.FormEvent) {
    e.preventDefault();
    if (!issueBookId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await issueLibraryLoanApi({
      bookId: issueBookId,
      borrowerEmail,
      borrowerName,
    });
    setSaving(false);
    if (res.ok) {
      setBorrowerEmail('');
      setBorrowerName('');
      setNotice(`Issued "${res.data.bookTitle}" to ${res.data.borrowerName} (due ${res.data.dueDate}).`);
      await load();
    } else setError(res.error);
  }

  async function handleReturn(loan: LibraryLoanView) {
    const confirmed = await confirm({
      eyebrow: 'Library · Check In Book',
      title: `Mark "${loan.bookTitle}" returned?`,
      detail: `${loan.borrowerName} (${loan.borrowerEmail}) · Due ${loan.dueDate}${loan.overdueDays > 0 ? ` · ${loan.overdueDays}d late` : ''}`,
      message: 'This increments available catalog stock and calculates any overdue fine in integer paise.',
      confirmLabel: 'Confirm return',
      cancelLabel: 'Cancel',
    });
    if (!confirmed) return;

    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await returnLibraryLoanApi(loan.id);
    setSaving(false);
    if (res.ok) {
      setNotice(`Returned "${res.data.bookTitle}" · fine: ${res.data.displayFine}.`);
      await load();
    } else setError(res.error);
  }

  function handleExportCatalog() {
    if (books.length === 0) return;
    downloadCsv(
      'ckmos-library-catalog.csv',
      ['Title', 'Author', 'ISBN', 'Category', 'Shelf', 'Available Copies', 'Total Copies'],
      books.map((b) => [
        b.title,
        b.author,
        b.isbn,
        b.category,
        b.shelfCode ?? '',
        b.availableCopies,
        b.totalCopies,
      ]),
    );
    toast(`Exported ${books.length} catalog title(s) to CSV.`, 'success', 'CSV exported');
  }

  function handleExportLoans() {
    if (loans.length === 0) return;
    downloadCsv(
      `ckmos-library-loans-${loanFilter.toLowerCase()}.csv`,
      ['Book Title', 'ISBN', 'Borrower', 'Email', 'Due Date', 'Overdue Days', 'Status', 'Fine'],
      loans.map((l) => [
        l.bookTitle,
        l.bookIsbn,
        l.borrowerName,
        l.borrowerEmail,
        l.dueDate,
        l.overdueDays,
        l.status,
        l.displayFine,
      ]),
    );
    toast(`Exported ${loans.length} loan record(s) to CSV.`, 'success', 'CSV exported');
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <div className="ck-label">
              Library &amp; Circulation · {isAdmin ? 'Catalog & Lending Console' : 'Catalog & My Loans'}
            </div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Library
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="search"
              className="ck-input"
              placeholder="Search title, author, or ISBN…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ minWidth: 240 }}
            />
            <Button variant="secondary" disabled={books.length === 0} onClick={handleExportCatalog}>
              Export catalog CSV
            </Button>
          </div>
        </div>

        {notice && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        {isAdmin && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 16,
              marginBottom: 16,
            }}
          >
            <section className="ck-card ck-card-compact">
              <div className="ck-label">Add Book to Catalog</div>
              <form onSubmit={(e) => void handleAddBook(e)} style={{ display: 'grid', gap: 8 }}>
                <input className="ck-input" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
                <input className="ck-input" placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} required />
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="ck-input ck-mono-id" placeholder="ISBN" value={isbn} onChange={(e) => setIsbn(e.target.value)} required style={{ flex: 1 }} />
                  <input className="ck-input" placeholder="Shelf" value={shelfCode} onChange={(e) => setShelfCode(e.target.value)} style={{ width: 90 }} />
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="ck-input" placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} style={{ flex: 1 }} />
                  <input className="ck-input ck-mono-id" type="number" min={1} max={500} value={totalCopies} onChange={(e) => setTotalCopies(e.target.value)} style={{ width: 80 }} />
                </div>
                <Button variant="primary" type="submit" disabled={saving}>Add book</Button>
              </form>
            </section>

            <section className="ck-card ck-card-compact">
              <div className="ck-label">Issue Book</div>
              <form onSubmit={(e) => void handleIssue(e)} style={{ display: 'grid', gap: 8 }}>
                <select className="ck-select" value={issueBookId} onChange={(e) => setIssueBookId(e.target.value)}>
                  {books.map((b) => (
                    <option key={b.id} value={b.id} disabled={b.availableCopies <= 0}>
                      {b.title} ({b.availableCopies}/{b.totalCopies} avail)
                    </option>
                  ))}
                </select>
                <input className="ck-input" placeholder="Borrower full name" value={borrowerName} onChange={(e) => setBorrowerName(e.target.value)} required />
                <input className="ck-input" type="email" placeholder="Borrower email" value={borrowerEmail} onChange={(e) => setBorrowerEmail(e.target.value)} required />
                <Button variant="primary" type="submit" disabled={saving || books.length === 0}>
                  Issue 14-day loan
                </Button>
              </form>
            </section>
          </div>
        )}

        <div style={{ display: 'grid', gap: 16 }}>
          <section className="ck-card ck-card-compact">
            <div className="ck-label">Catalog ({books.length})</div>
            {loading ? (
              <div className="ck-skeleton" style={{ height: 120, width: '100%' }} />
            ) : books.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>
                No books found in the catalog yet.
              </p>
            ) : (
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead>
                    <tr>
                      <th>Title / Author</th>
                      <th>ISBN</th>
                      <th>Category</th>
                      <th>Shelf</th>
                      <th>Copies</th>
                    </tr>
                  </thead>
                  <tbody>
                    {books.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{b.title}</div>
                          <div className="ck-meta" style={{ opacity: 0.72 }}>{b.author}</div>
                        </td>
                        <td className="ck-mono-id">{b.isbn}</td>
                        <td className="ck-mono-id">{b.category}</td>
                        <td className="ck-mono-id">{b.shelfCode ?? '—'}</td>
                        <td>
                          <span className={b.availableCopies > 0 ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>
                            {b.availableCopies} / {b.totalCopies}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="ck-card ck-card-compact">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div className="ck-label">{isAdmin ? 'All Loans' : 'My Loans'} ({loans.length})</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <select className="ck-select" value={loanFilter} onChange={(e) => setLoanFilter(e.target.value as 'ALL' | 'ISSUED' | 'RETURNED')}>
                  <option value="ALL">Status: ALL</option>
                  <option value="ISSUED">ISSUED</option>
                  <option value="RETURNED">RETURNED</option>
                </select>
                <Button variant="secondary" disabled={loans.length === 0} onClick={handleExportLoans}>
                  Export loans CSV
                </Button>
              </div>
            </div>
            {loans.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>
                No library loans recorded yet.
              </p>
            ) : (
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead>
                    <tr>
                      <th>Book</th>
                      <th>Borrower</th>
                      <th>Due Date</th>
                      <th>Status</th>
                      <th>Fine</th>
                      {isAdmin && <th>Action</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {loans.map((l) => (
                      <tr key={l.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{l.bookTitle}</div>
                          <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>{l.bookIsbn}</div>
                        </td>
                        <td>
                          <div>{l.borrowerName}</div>
                          <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>{l.borrowerEmail}</div>
                        </td>
                        <td className="ck-mono-id">
                          {l.dueDate}
                          {l.overdueDays > 0 ? ` (${l.overdueDays}d late)` : ''}
                        </td>
                        <td>
                          <span className={l.status === 'RETURNED' ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>
                            {l.status}
                          </span>
                        </td>
                        <td className="ck-mono-id">{l.displayFine}</td>
                        {isAdmin && (
                          <td>
                            {l.status === 'ISSUED' ? (
                              <Button variant="secondary" disabled={saving} onClick={() => void handleReturn(l)}>
                                Mark returned
                              </Button>
                            ) : '—'}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
