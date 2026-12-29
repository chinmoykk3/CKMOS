'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { queryAssistantApi, type AssistantQueryResponseView } from '@/lib/api';

interface MessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: AssistantQueryResponseView;
}

const SAMPLE_PROMPTS = [
  'What are the latest exam or timetable notices?',
  'Summarize recent fee or finance announcements.',
  'Are there any attendance updates?',
];

export default function AssistantPage() {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    const userMsg: MessageItem = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');

    const res = await queryAssistantApi(trimmed);
    if (res.ok) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.data.answer,
          meta: res.data,
        },
      ]);
    } else {
      setError(res.error);
    }
    setLoading(false);
  }

  return (
    <AppShell>
      <div className="ck-bento-wrap" style={{ maxWidth: 880 }}>
        <div className="ck-hero-header">
          <div className="ck-hero-meta">
            <span className="ck-label">AI Service · Permission-Filtered Retrieval</span>
            <span className="ck-badge">Read-Only Mode</span>
          </div>
          <h1 className="ck-headline" style={{ margin: 0 }}>
            University assistant.
          </h1>
          <p className="ck-card-context">
            Answers are strictly filtered by your tenant, role, and scope before reaching any model. Publish notices in{' '}
            <Link href="/notifications" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>
              Notifications
            </Link>{' '}
            to test live grounded citations right now.
          </p>
        </div>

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
