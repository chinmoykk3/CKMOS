'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import {
  deleteKnowledgeSourceApi,
  fetchKnowledgeSources,
  ingestKnowledgeSourceApi,
  queryAssistantApi,
  type AssistantQueryResponseView,
  type KnowledgeSourceView,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface MessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: AssistantQueryResponseView;
}

const SAMPLE_PROMPTS = [
  'What is the minimum attendance requirement for exams?',
  'Summarize recent fee or finance announcements.',
  'What are the latest exam or timetable notices?',
];

export default function AssistantPage() {
  const { session } = useAuth();
  const { confirm, toast } = useFeedback();
  const isAdmin = session?.portal === 'admin';

  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Admin knowledge base state
  const [sources, setSources] = useState<KnowledgeSourceView[]>([]);
  const [kbOpen, setKbOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('POLICY');
  const [confidentiality, setConfidentiality] = useState('internal');
  const [allowedRoles, setAllowedRoles] = useState('ALL');
  const [content, setContent] = useState('');
  const [ingesting, setIngesting] = useState(false);
  const [kbFeedback, setKbFeedback] = useState<string | null>(null);

  const loadSources = useCallback(async () => {
    if (!isAdmin) return;
    const res = await fetchKnowledgeSources();
    if (res.ok) setSources(res.data);
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) void loadSources();
  }, [isAdmin, loadSources]);

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed },
    ]);
    setQuestion('');

    const res = await queryAssistantApi(trimmed);
    if (res.ok) {
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: res.data.answer, meta: res.data },
      ]);
    } else {
      setError(res.error);
    }
    setLoading(false);
  }

  async function handleIngest(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || content.trim().length < 10) {
      setError('Provide a policy title and at least 10 characters of text.');
      return;
    }
    setIngesting(true);
    setError(null);
    setKbFeedback(null);
    const rolesList = allowedRoles === 'ALL' ? [] : [allowedRoles];
    const res = await ingestKnowledgeSourceApi({
      title: title.trim(),
      category,
      confidentiality,
      allowedRoles: rolesList,
      content: content.trim(),
    });
    if (res.ok) {
      setKbFeedback(`Indexed "${res.data.title}" (${res.data.chunkCount} pgvector chunk(s)).`);
      setTitle('');
      setContent('');
      await loadSources();
    } else {
      setError(res.error);
    }
    setIngesting(false);
  }

  async function handleDelete(id: string) {
    const source = sources.find((s) => s.id === id);
    const confirmed = await confirm({
      eyebrow: 'Knowledge Base · Delete Source',
      title: source ? `Delete "${source.title}"?` : 'Delete knowledge source?',
      detail: source?.category,
      message: 'This document and its indexed chunks will be removed from the assistant search index.',
      confirmLabel: 'Delete source',
      cancelLabel: 'Keep source',
      tone: 'danger',
    });
    if (!confirmed) return;
    const res = await deleteKnowledgeSourceApi(id);
    if (res.ok) {
      toast(
        source ? `Removed "${source.title}" from the knowledge base.` : 'Knowledge source removed.',
        'success',
        'Source deleted',
      );
      await loadSources();
    } else {
      setError(res.error);
    }
  }

  return (
    <AppShell>
      <div className="ck-bento-wrap" style={{ maxWidth: 920 }}>
        <div className="ck-hero-header">
          <div className="ck-hero-meta">
            <span className="ck-label">AI Service · pgvector RAG &amp; Permission Filter</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="ck-badge">Read-Only Mode</span>
              {isAdmin && (
                <Button variant="secondary" onClick={() => setKbOpen((v) => !v)}>
                  {kbOpen ? 'Hide knowledge base' : `Manage knowledge base (${sources.length})`}
                </Button>
              )}
            </div>
          </div>
          <h1 className="ck-headline" style={{ margin: 0 }}>
            University assistant.
          </h1>
          <p className="ck-card-context">
            Answers use real <span className="ck-mono-id">pgvector</span> similarity search over approved institutional documents and{' '}
            <Link href="/notifications" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>
              notices
            </Link>
            , filtered by your role before reaching any model.
          </p>
        </div>

        {isAdmin && kbOpen && (
          <section className="ck-card ck-card-compact" style={{ marginBottom: 20, gap: 14 }}>
            <div className="ck-label">Admin · Ingest Policy / Handbook into pgvector</div>
            <form onSubmit={handleIngest} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
                <input
                  type="text"
                  className="ck-input"
                  placeholder="Title (e.g. Attendance Policy 2026-27)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  style={{ flex: 1, minWidth: 220 }}
                />
                <select className="ck-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="POLICY">POLICY</option>
                  <option value="HANDBOOK">HANDBOOK</option>
                  <option value="CALENDAR">CALENDAR</option>
                  <option value="FAQ">FAQ</option>
                  <option value="CIRCULAR">CIRCULAR</option>
                </select>
                <select className="ck-select" value={confidentiality} onChange={(e) => setConfidentiality(e.target.value)}>
                  <option value="public">Public</option>
                  <option value="internal">Internal</option>
                  <option value="confidential">Confidential</option>
                </select>
                <select className="ck-select" value={allowedRoles} onChange={(e) => setAllowedRoles(e.target.value)}>
                  <option value="ALL">All roles</option>
                  <option value="FACULTY">Faculty only</option>
                  <option value="STUDENT">Students only</option>
                  <option value="SUPER_ADMIN">Admin only</option>
                </select>
              </div>
              <textarea
                rows={3}
                placeholder="Paste approved policy text to chunk, embed (64-dim local vector), and index in PostgreSQL pgvector…"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                style={{
                  width: '100%',
                  border: 'var(--border)',
                  borderRadius: 12,
                  padding: 10,
                  background: 'var(--ivory)',
                  color: 'var(--ink)',
                  fontFamily: 'var(--font-head)',
                  fontSize: '0.875rem',
                }}
              />
              <div>
                <Button type="submit" variant="primary" disabled={ingesting}>
                  {ingesting ? 'Indexing…' : 'Index into pgvector'}
                </Button>
              </div>
            </form>

            {kbFeedback && (
              <div className="ck-notice" style={{ background: 'var(--mint)', marginBottom: 0 }}>
                <span>{kbFeedback}</span>
              </div>
            )}

            {sources.length > 0 && (
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Category</th>
                      <th>Access</th>
                      <th className="num">Chunks</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {sources.map((s) => (
                      <tr key={s.id}>
                        <td style={{ fontWeight: 600 }}>{s.title}</td>
                        <td className="ck-mono-id">{s.category}</td>
                        <td>
                          <span className="ck-badge">
                            {s.allowedRoles.length === 0 ? 'ALL ROLES' : s.allowedRoles.join(', ')}
                          </span>
                        </td>
                        <td className="num">{s.chunkCount}</td>
                        <td className="num">
                          <Button variant="secondary" onClick={() => void handleDelete(s.id)}>
                            Remove
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <div className="ck-filter-bar">
          {SAMPLE_PROMPTS.map((prompt) => (
            <Button
              key={prompt}
              variant="secondary"
              disabled={loading}
              onClick={() => void ask(prompt)}
            >
              {prompt}
            </Button>
          ))}
        </div>

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }}>
          {messages.length === 0 ? (
            <div className="ck-card ck-card-compact">
              <div className="ck-label">Ready</div>
              <p className="ck-card-context">
                Ask a question above. No fabricated policies are returned — ungrounded queries clearly state when no approved sources matched your permissions.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`ck-card ck-card-compact ${msg.role === 'user' ? 'ck-card-dark' : ''}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className="ck-label">{msg.role === 'user' ? 'You' : 'CKMOS Assistant'}</span>
                  {msg.meta && (
                    <span className={msg.meta.grounded ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>
                      {msg.meta.grounded ? 'GROUNDED' : 'NO MATCHING SOURCES'}
                    </span>
                  )}
                </div>
                <p style={{ margin: 0, lineHeight: 1.5 }}>{msg.text}</p>
                {msg.meta && msg.meta.citations.length > 0 && (
                  <div style={{ borderTop: 'var(--border)', paddingTop: 10 }}>
                    <div className="ck-label" style={{ marginBottom: 6 }}>Sources</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {msg.meta.citations.map((c) => (
                        <span key={c.chunk_id} className="ck-badge">
                          {c.title}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
          {loading && <div className="ck-skeleton" style={{ height: 86, width: '100%' }} />}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
          style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
        >
          <input
            type="text"
            className="ck-input"
            aria-label="Ask university assistant"
            placeholder="Ask about university policies, notices, exams, or fees…"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            style={{ flex: 1, minWidth: 240 }}
          />
          <Button type="submit" variant="primary" disabled={loading || !question.trim()}>
            {loading ? 'Searching…' : 'Ask'}
          </Button>
        </form>
      </div>
    </AppShell>
  );
}
