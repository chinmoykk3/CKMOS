'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { fetchStaff, fetchStudents } from '@/lib/api';
import { type PortalKind, useAuth } from '@/lib/auth';

export interface PaletteRouteItem {
  href: string;
  label: string;
  group?: string;
}

interface CommandEntry {
  id: string;
  group: 'Pages' | 'Students' | 'Faculty' | 'Actions';
  label: string;
  meta: string;
  keywords?: string;
  badge?: string;
  onSelect: () => void;
}

const ROUTE_KEYWORDS: Record<string, string> = {
  '/': 'dashboard home overview metrics summary',
  '/faculty': 'teachers staff timetable auto generate leave assignments',
  '/timetable': 'schedule grid weekly pdf csv print classes rooms',
  '/departments': 'degrees programmes courses subjects hods crud',
  '/id-cards': 'digital badge verify qr print card',
  '/portal': 'student home results invoices timetable',
  '/students': 'directory enroll csv import promote graduation',
  '/admissions': 'applications intake checklist',
  '/attendance': 'batch mark heatmap 75% shortage',
  '/examinations': 'exams marks grades results publish',
  '/finance': 'fees invoices payments ledger paise razorpay stripe',
  '/reports': 'csv export audit analytics',
  '/workflows': 'automation dag react flow templates cron',
  '/approvals': 'inbox pending hod decisions',
  '/notifications': 'alerts notices announcements email sms',
  '/grievances': 'tickets helpdesk support complaint',
  '/library': 'books loans overdue fine',
  '/campus': 'hostel rooms beds transport bus pass',
  '/payroll': 'hr salary payslips monthly',
  '/placements': 'jobs drives offers interviews',
  '/calendar': 'events holidays seminars rsvp',
  '/assignments': 'lms coursework submissions grading',
  '/assistant': 'ai rag pgvector chat policy',
  '/documents': 'ocr review upload minio s3',
  '/webhooks': 'n8n hmac signing integration',
  '/ops': 'health queue redis bullmq metrics',
  '/audit': 'immutable logs trail security',
};

interface Props {
  routes: PaletteRouteItem[];
  portal: PortalKind;
  isHod: boolean;
  onLogout: () => void;
  onOpenPassword?: (tab: 'self' | 'admin') => void;
}

export function CommandPalette({ routes, portal, isHod, onLogout, onOpenPassword }: Props) {
  const router = useRouter();
  const { session } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [studentHits, setStudentHits] = useState<CommandEntry[]>([]);
  const [staffHits, setStaffHits] = useState<CommandEntry[]>([]);
  const [searching, setSearching] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const canSearchPeople = portal === 'admin' || portal === 'faculty';

  useEffect(() => {
    setMounted(true);
  }, []);

  const closePalette = useCallback(() => {
    setOpen(false);
    setQuery('');
    setStudentHits([]);
    setStaffHits([]);
    setActiveIndex(0);
    const back = prevFocusRef.current;
    prevFocusRef.current = null;
    window.setTimeout(() => back?.focus(), 0);
  }, []);

  const openPalette = useCallback(() => {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
    setActiveIndex(0);
  }, []);

  // Global Ctrl+K / Cmd+K (and "/" when outside inputs)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isK = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey);
      if (isK) {
        event.preventDefault();
        if (open) closePalette();
        else openPalette();
        return;
      }
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        closePalette();
        return;
      }
      if (!open && event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName ?? '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
          return;
        }
        event.preventDefault();
        openPalette();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, openPalette, closePalette]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Live debounced directory search (Admin / HOD / Faculty only — students never trigger 403)
  useEffect(() => {
    if (!open || !canSearchPeople) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setStudentHits([]);
      setStaffHits([]);
      setSearching(false);
      return;
    }

    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void Promise.all([
        fetchStudents({ search: trimmed, limit: 5 }),
        portal === 'admin' || isHod
          ? fetchStaff({ search: trimmed, limit: 5 })
          : Promise.resolve(null),
      ]).then(([stuRes, stfRes]) => {
        if (!active) return;
        if (stuRes.ok) {
          setStudentHits(
            stuRes.data.data.map((s) => ({
              id: `stu-${s.id}`,
              group: 'Students',
              label: s.fullName,
              meta: `${s.registrationNumber} · ${s.departmentCode} · Sem ${s.semester}`,
              badge: s.status,
              onSelect: () => {
                closePalette();
                router.push(`/students/${s.id}`);
              },
            })),
          );
        } else {
          setStudentHits([]);
        }

        if (stfRes && stfRes.ok) {
          setStaffHits(
            stfRes.data.data.map((m) => ({
              id: `stf-${m.id}`,
              group: 'Faculty',
              label: m.fullName,
              meta: `${m.employeeCode} · ${m.departmentCode} · ${m.designation}`,
              badge: m.isActive ? 'ACTIVE' : 'INACTIVE',
              onSelect: () => {
                closePalette();
                router.push('/faculty');
              },
            })),
          );
        } else {
          setStaffHits([]);
        }
        setSearching(false);
      });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query, canSearchPeople, portal, isHod, router, closePalette]);

  const staticEntries = useMemo<CommandEntry[]>(() => {
    const pageItems: CommandEntry[] = routes.map((r) => ({
      id: `page-${r.href}`,
      group: 'Pages',
      label: r.label,
      meta: r.href,
      keywords: ROUTE_KEYWORDS[r.href] ?? '',
      onSelect: () => {
        closePalette();
        router.push(r.href);
      },
    }));

    const actions: CommandEntry[] = [
      {
        id: 'act-verify-id',
        group: 'Actions',
        label: 'Verify a Digital ID Card',
        meta: '/id-cards/verify',
        keywords: 'public check card qr matrix',
        onSelect: () => {
          closePalette();
          router.push('/id-cards/verify');
        },
      },
    ];

    if (portal === 'admin' || isHod) {
      actions.push({
        id: 'act-auto-tt',
        group: 'Actions',
        label: 'Auto-Generate Weekly Timetable',
        meta: 'Conflict-free scheduler on /faculty',
        keywords: 'schedule generator clash room lunch',
        badge: 'FAST',
        onSelect: () => {
          closePalette();
          router.push('/faculty');
        },
      });
    }

    if (portal === 'admin') {
      actions.push({
        id: 'act-promote',
        group: 'Actions',
        label: 'Promote Student Batch',
        meta: 'Dry-run promotion on /students',
        keywords: 'semester graduate cohort bulk',
        onSelect: () => {
          closePalette();
          router.push('/students');
        },
      });
    }

    if (onOpenPassword) {
      actions.push({
        id: 'act-change-pw',
        group: 'Actions',
        label: 'Change my password',
        meta: 'Account security · scrypt',
        keywords: 'password security login credentials',
        onSelect: () => {
          closePalette();
          onOpenPassword('self');
        },
      });
      if (portal === 'admin' && session?.user.roles?.includes('SUPER_ADMIN')) {
        actions.push({
          id: 'act-reset-pw',
          group: 'Actions',
          label: 'Reset a user password',
          meta: 'Admin · reset student, faculty, or HOD password',
          keywords: 'password reset admin unlock account',
          onSelect: () => {
            closePalette();
            onOpenPassword('admin');
          },
        });
      }
    }

    actions.push({
      id: 'act-logout',
      group: 'Actions',
      label: 'Sign out',
      meta: session?.user.email ?? '',
      keywords: 'logout switch account exit',
      onSelect: () => {
        closePalette();
        onLogout();
      },
    });

    return [...pageItems, ...actions];
  }, [routes, portal, isHod, router, closePalette, onLogout, onOpenPassword, session?.user.email, session?.user.roles]);

  const filteredEntries = useMemo<CommandEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const matchedStatic = !q
      ? staticEntries
      : staticEntries.filter(
          (entry) =>
            entry.label.toLowerCase().includes(q) ||
            entry.meta.toLowerCase().includes(q) ||
            (entry.keywords ?? '').toLowerCase().includes(q),
        );

    return [...matchedStatic.filter((e) => e.group === 'Pages'), ...studentHits, ...staffHits, ...matchedStatic.filter((e) => e.group === 'Actions')];
  }, [query, staticEntries, studentHits, staffHits]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filteredEntries.length]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filteredEntries.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % filteredEntries.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filteredEntries.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + filteredEntries.length) % filteredEntries.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = filteredEntries[activeIndex];
      if (target) target.onSelect();
    }
  };

  // Group entries preserving display order
  const groups = useMemo(() => {
    const order: CommandEntry['group'][] = ['Pages', 'Students', 'Faculty', 'Actions'];
    let runningIdx = 0;
    return order
      .map((name) => {
        const items = filteredEntries
          .filter((entry) => entry.group === name)
          .map((entry) => ({ entry, idx: runningIdx++ }));
        return { name, items };
      })
      .filter((g) => g.items.length > 0);
  }, [filteredEntries]);

  return (
    <>
      <button
        type="button"
        className="ck-cmdk-trigger ck-no-print"
        onClick={openPalette}
        aria-label="Open quick search command palette"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="7" cy="7" r="4.8" stroke="currentColor" strokeWidth="1.8" />
          <path d="M10.8 10.8L14 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <span className="ck-cmdk-trigger-text">Quick jump…</span>
        <kbd className="ck-kbd">Ctrl K</kbd>
      </button>

      {mounted &&
        open &&
        createPortal(
          <div
            className="ck-cmdk-backdrop ck-no-print"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget) closePalette();
            }}
          >
            <div
              className="ck-cmdk-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Quick search command palette"
            >
              <div className="ck-cmdk-head">
                <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="7" cy="7" r="4.8" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M10.8 10.8L14 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <input
                  ref={inputRef}
                  type="text"
                  className="ck-cmdk-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder={
                    canSearchPeople
                      ? 'Jump to a page, student, faculty, or action…'
                      : 'Jump to a page or action…'
                  }
                  aria-label="Search pages, people, and actions"
                />
                <button
                  type="button"
                  className="ck-kbd ck-cmdk-esc"
                  onClick={closePalette}
                  aria-label="Close command palette"
                >
                  ESC
                </button>
              </div>

              <div ref={listRef} className="ck-cmdk-list" role="listbox">
                {groups.length === 0 ? (
                  <div className="ck-cmdk-empty">
                    {searching ? 'Searching directory…' : `No matches for "${query.trim()}".`}
                  </div>
                ) : (
                  groups.map((group) => (
                    <div key={group.name} className="ck-cmdk-group">
                      <div className="ck-cmdk-group-label ck-label">
                        {group.name}
                        {group.name === 'Students' && searching ? ' · searching…' : ''}
                      </div>
                      {group.items.map(({ entry, idx }) => {
                        const selected = idx === activeIndex;
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            data-idx={idx}
                            className={`ck-cmdk-item${selected ? ' ck-cmdk-item-active' : ''}`}
                            onMouseEnter={() => setActiveIndex(idx)}
                            onClick={entry.onSelect}
                          >
                            <div className="ck-cmdk-item-main">
                              <span className="ck-cmdk-item-label">{entry.label}</span>
                              <span className="ck-cmdk-item-meta ck-mono-id">{entry.meta}</span>
                            </div>
                            {entry.badge && (
                              <span className="ck-badge ck-badge-mint" style={{ fontSize: '0.62rem' }}>
                                {entry.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>

              <div className="ck-cmdk-footer ck-meta">
                <span>
                  <kbd className="ck-kbd">↑↓</kbd> Navigate · <kbd className="ck-kbd">↵</kbd> Open ·{' '}
                  <kbd className="ck-kbd">ESC</kbd> Close
                </span>
                <span>{filteredEntries.length} result(s)</span>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
