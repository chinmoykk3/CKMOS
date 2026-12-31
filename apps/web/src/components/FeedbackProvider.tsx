'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';

export type PopupVariant = 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface ToastAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface ToastOptions {
  title?: string;
  detail?: string;
  action?: ToastAction;
  durationMs?: number;
}

export interface ToastItem {
  id: number;
  variant: PopupVariant;
  title: string;
  message: string;
  detail?: string;
  action?: ToastAction;
  durationMs: number;
  remainingMs: number;
  startedAt: number | null;
  paused: boolean;
  count: number;
  bumpKey: number;
  closing: boolean;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'default';
  eyebrow?: string;
  requireMatch?: string;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
  previousFocus: HTMLElement | null;
}

export interface TrackTaskLabels<T> {
  loading: string;
  success: string | ((value: T) => string);
  error?: string | ((err: unknown) => string);
}

interface FeedbackContextValue {
  toast: (
    message: string,
    variant?: PopupVariant,
    optionsOrTitle?: string | ToastOptions,
  ) => number;
  updateToast: (
    id: number,
    patch: {
      message?: string;
      variant?: PopupVariant;
      title?: string;
      detail?: string;
      action?: ToastAction;
      durationMs?: number;
    },
  ) => void;
  trackTask: <T>(promise: Promise<T>, labels: TrackTaskLabels<T>) => Promise<T>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  dismissToast: (id: number) => void;
  clearToasts: () => void;
}

const DEFAULT_TITLES: Record<PopupVariant, string> = {
  success: 'Task completed',
  error: 'Action blocked',
  warning: 'Check required',
  info: 'Notice',
  loading: 'Working…',
};

const MAX_TOASTS = 4;
const EXIT_ANIM_MS = 190;
const DEDUPE_WINDOW_MS = 4500;
const SWIPE_DISMISS_PX = 84;

const FeedbackContext = createContext<FeedbackContextValue>({
  toast: () => 0,
  updateToast: () => undefined,
  trackTask: (promise) => promise,
  confirm: () => Promise.resolve(false),
  dismissToast: () => undefined,
  clearToasts: () => undefined,
});

function defaultDuration(variant: PopupVariant): number {
  if (variant === 'loading') return 0;
  if (variant === 'error' || variant === 'warning') return 6500;
  return 4400;
}

function normalizeOptions(optionsOrTitle?: string | ToastOptions): ToastOptions {
  if (!optionsOrTitle) return {};
  if (typeof optionsOrTitle === 'string') return { title: optionsOrTitle };
  return optionsOrTitle;
}

function extractNoticePayload(el: Element): { message: string; action?: ToastAction } {
  const clone = el.cloneNode(true) as HTMLElement;
  let action: ToastAction | undefined;

  const firstLink = el.querySelector('a[href]');
  if (firstLink instanceof HTMLAnchorElement) {
    const label = (firstLink.textContent ?? '').replace(/\s+/g, ' ').trim();
    const rawHref = firstLink.getAttribute('href') ?? '';
    if (label && label.length <= 28 && rawHref.startsWith('/')) {
      action = { label, href: rawHref };
    }
  }

  clone.querySelectorAll('button, a, svg').forEach((node) => node.remove());
  return {
    message: (clone.textContent ?? '').replace(/\s+/g, ' ').trim(),
    action,
  };
}

function VariantIcon({ variant }: { variant: PopupVariant }) {
  if (variant === 'loading') {
    return (
      <span className="ck-toast-loader" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    );
  }
  if (variant === 'success') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M3 8.5L6.3 11.8L13 4.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (variant === 'error') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M8 2.2L14.2 13.2H1.8L8 2.2Z"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path d="M8 6.3V9.3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        <circle cx="8" cy="11.3" r="0.9" fill="currentColor" />
      </svg>
    );
  }
  if (variant === 'warning') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.9" />
        <path d="M8 4.8V8.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        <circle cx="8" cy="11" r="0.9" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.9" />
      <circle cx="8" cy="5.2" r="0.9" fill="currentColor" />
      <path d="M8 7.6V11.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

interface ToastCardProps {
  item: ToastItem;
  onDismiss: (id: number) => void;
  onPause: (id: number) => void;
  onResume: (id: number) => void;
  onNavigate: (href: string) => void;
}

function ToastCard({ item, onDismiss, onPause, onResume, onNavigate }: ToastCardProps) {
  const [copied, setCopied] = useState(false);
  const [dragX, setDragX] = useState(0);
  const dragStartRef = useRef<number | null>(null);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(item.detail ? `${item.message} (${item.detail})` : item.message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable in insecure contexts
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a')) return;
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    dragStartRef.current = e.clientX;
    onPause(item.id);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null) return;
    const delta = Math.max(0, e.clientX - dragStartRef.current);
    setDragX(delta);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null) return;
    const delta = Math.max(0, e.clientX - dragStartRef.current);
    dragStartRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (delta >= SWIPE_DISMISS_PX) {
      onDismiss(item.id);
    } else {
      setDragX(0);
      onResume(item.id);
    }
  };

  const dragStyle: React.CSSProperties | undefined =
    dragX > 0
      ? {
          transform: `translateX(${dragX}px)`,
          opacity: Math.max(0.25, 1 - dragX / 180),
          transition: 'none',
        }
      : undefined;

  return (
    <div
      key={item.id}
      className={`ck-toast ck-toast-${item.variant}${item.closing ? ' ck-toast-closing' : ''}`}
      data-bump={item.bumpKey > 0 ? item.bumpKey % 2 : undefined}
      role={item.variant === 'error' ? 'alert' : 'status'}
      style={dragStyle}
      onMouseEnter={() => onPause(item.id)}
      onMouseLeave={() => onResume(item.id)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className="ck-toast-icon" aria-hidden="true">
        <VariantIcon variant={item.variant} />
      </div>

      <div className="ck-toast-body">
        <div className="ck-toast-head">
          <span className="ck-label">{item.title}</span>
          {item.count > 1 && (
            <span className="ck-toast-count" aria-label={`Repeated ${item.count} times`}>
              ×{item.count}
            </span>
          )}
        </div>
        <p className="ck-toast-msg">{item.message}</p>
        {item.detail && <div className="ck-toast-detail ck-mono-id">{item.detail}</div>}

        {(item.action || item.variant === 'error') && (
          <div className="ck-toast-actions">
            {item.action && (
              <button
                type="button"
                className="ck-toast-action-btn"
                onClick={() => {
                  const act = item.action;
                  if (!act) return;
                  if (act.onClick) act.onClick();
                  if (act.href) onNavigate(act.href);
                  onDismiss(item.id);
                }}
              >
                {item.action.label} →
              </button>
            )}
            {item.variant === 'error' && (
              <button
                type="button"
                className="ck-toast-copy-btn"
                onClick={() => void handleCopy()}
              >
                {copied ? 'Copied' : 'Copy error'}
              </button>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        className="ck-toast-close"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(item.id)}
      >
        ×
      </button>

      {item.durationMs > 0 && (
        <div
          key={`p-${item.bumpKey}`}
          className="ck-toast-progress"
          style={{
            animationDuration: `${item.durationMs}ms`,
            animationPlayState: item.paused || item.closing ? 'paused' : 'running',
          }}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [matchInput, setMatchInput] = useState('');

  const nextIdRef = useRef(1);
  const dismissTimersRef = useRef<Map<number, number>>(new Map());
  const removeTimersRef = useRef<Map<number, number>>(new Map());
  const recentRef = useRef<Map<string, { id: number; ts: number }>>(new Map());
  const toastsRef = useRef<ToastItem[]>([]);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const matchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    toastsRef.current = toasts;
  }, [toasts]);

  const clearTimerMap = (map: Map<number, number>) => {
    map.forEach((timerId) => window.clearTimeout(timerId));
    map.clear();
  };

  useEffect(() => {
    setMounted(true);
    return () => {
      clearTimerMap(dismissTimersRef.current);
      clearTimerMap(removeTimersRef.current);
    };
  }, []);

  const dismissToast = useCallback((id: number) => {
    const activeTimer = dismissTimersRef.current.get(id);
    if (activeTimer !== undefined) {
      window.clearTimeout(activeTimer);
      dismissTimersRef.current.delete(id);
    }
    if (removeTimersRef.current.has(id)) return;

    setToasts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, closing: true, paused: true } : item)),
    );

    const removeTimer = window.setTimeout(() => {
      removeTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, EXIT_ANIM_MS);
    removeTimersRef.current.set(id, removeTimer);
  }, []);

  const scheduleDismiss = useCallback(
    (id: number, delayMs: number) => {
      const existing = dismissTimersRef.current.get(id);
      if (existing !== undefined) window.clearTimeout(existing);
      if (delayMs <= 0) {
        dismissTimersRef.current.delete(id);
        return;
      }
      const timer = window.setTimeout(() => {
        dismissTimersRef.current.delete(id);
        dismissToast(id);
      }, delayMs);
      dismissTimersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  const pauseToast = useCallback((id: number) => {
    const existing = dismissTimersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      dismissTimersRef.current.delete(id);
    }
    const now = Date.now();
    setToasts((prev) =>
      prev.map((item) => {
        if (item.id !== id || item.paused || item.durationMs <= 0) return item;
        const elapsed = item.startedAt ? now - item.startedAt : 0;
        return {
          ...item,
          paused: true,
          startedAt: null,
          remainingMs: Math.max(400, item.remainingMs - elapsed),
        };
      }),
    );
  }, []);

  const resumeToast = useCallback(
    (id: number) => {
      const current = toastsRef.current.find((t) => t.id === id);
      if (!current || current.closing || !current.paused || current.durationMs <= 0) return;
      const remaining = Math.max(600, current.remainingMs);
      const now = Date.now();
      setToasts((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, paused: false, startedAt: now } : item,
        ),
      );
      scheduleDismiss(id, remaining);
    },
    [scheduleDismiss],
  );

  const clearToasts = useCallback(() => {
    toastsRef.current.forEach((item) => dismissToast(item.id));
  }, [dismissToast]);

  const toast = useCallback(
    (
      rawMessage: string,
      variant: PopupVariant = 'info',
      optionsOrTitle?: string | ToastOptions,
    ): number => {
      const message = rawMessage.replace(/\s+/g, ' ').trim();
      if (!message) return 0;

      const opts = normalizeOptions(optionsOrTitle);
      const durationMs = opts.durationMs ?? defaultDuration(variant);
      const now = Date.now();
      const key = `${variant}::${message}`;

      // Coalesce identical active toast by bumping its count badge and resetting timer
      const recent = recentRef.current.get(key);
      if (recent && now - recent.ts < DEDUPE_WINDOW_MS) {
        const live = toastsRef.current.find((t) => t.id === recent.id && !t.closing);
        if (live) {
          recentRef.current.set(key, { id: live.id, ts: now });
          setToasts((prev) =>
            prev.map((item) =>
              item.id === live.id
                ? {
                    ...item,
                    count: item.count + 1,
                    bumpKey: item.bumpKey + 1,
                    durationMs,
                    remainingMs: durationMs,
                    startedAt: durationMs > 0 ? now : null,
                    paused: false,
                    action: opts.action ?? item.action,
                    detail: opts.detail ?? item.detail,
                  }
                : item,
            ),
          );
          if (durationMs > 0) scheduleDismiss(live.id, durationMs);
          return live.id;
        }
      }

      if (recentRef.current.size > 40) {
        recentRef.current.forEach((entry, k) => {
          if (now - entry.ts > DEDUPE_WINDOW_MS * 2) recentRef.current.delete(k);
        });
      }

      const id = nextIdRef.current++;
      recentRef.current.set(key, { id, ts: now });

      const item: ToastItem = {
        id,
        variant,
        title: opts.title ?? DEFAULT_TITLES[variant],
        message,
        detail: opts.detail,
        action: opts.action,
        durationMs,
        remainingMs: durationMs,
        startedAt: durationMs > 0 ? now : null,
        paused: false,
        count: 1,
        bumpKey: 0,
        closing: false,
      };

      setToasts((prev) => {
        const active = prev.filter((t) => !t.closing);
        const next = [...prev, item];
        if (active.length >= MAX_TOASTS) {
          const oldest = active[0];
          if (oldest) {
            const oldTimer = dismissTimersRef.current.get(oldest.id);
            if (oldTimer !== undefined) {
              window.clearTimeout(oldTimer);
              dismissTimersRef.current.delete(oldest.id);
            }
            const oldRemove = removeTimersRef.current.get(oldest.id);
            if (oldRemove !== undefined) {
              window.clearTimeout(oldRemove);
              removeTimersRef.current.delete(oldest.id);
            }
            return next.filter((t) => t.id !== oldest.id);
          }
        }
        return next;
      });

      if (durationMs > 0) scheduleDismiss(id, durationMs);
      return id;
    },
    [scheduleDismiss],
  );

  const updateToast = useCallback(
    (
      id: number,
      patch: {
        message?: string;
        variant?: PopupVariant;
        title?: string;
        detail?: string;
        action?: ToastAction;
        durationMs?: number;
      },
    ) => {
      if (!id) return;
      const now = Date.now();
      setToasts((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const nextVariant = patch.variant ?? item.variant;
          const nextDuration =
            patch.durationMs !== undefined
              ? patch.durationMs
              : patch.variant
                ? defaultDuration(patch.variant)
                : item.durationMs;
          if (nextDuration > 0) {
            scheduleDismiss(id, nextDuration);
          } else {
            const existing = dismissTimersRef.current.get(id);
            if (existing !== undefined) {
              window.clearTimeout(existing);
              dismissTimersRef.current.delete(id);
            }
          }
          return {
            ...item,
            variant: nextVariant,
            title: patch.title ?? (patch.variant ? DEFAULT_TITLES[nextVariant] : item.title),
            message: patch.message ?? item.message,
            detail: patch.detail ?? item.detail,
            action: patch.action ?? item.action,
            durationMs: nextDuration,
            remainingMs: nextDuration,
            startedAt: nextDuration > 0 ? now : null,
            paused: false,
            closing: false,
            bumpKey: item.bumpKey + 1,
          };
        }),
      );
    },
    [scheduleDismiss],
  );

  const trackTask = useCallback(
    async <T,>(promise: Promise<T>, labels: TrackTaskLabels<T>): Promise<T> => {
      const id = toast(labels.loading, 'loading');
      try {
        const result = await promise;
        const msg =
          typeof labels.success === 'function' ? labels.success(result) : labels.success;
        updateToast(id, { variant: 'success', message: msg });
        return result;
      } catch (err) {
        const msg =
          typeof labels.error === 'function'
            ? labels.error(err)
            : labels.error ?? (err instanceof Error ? err.message : 'Something went wrong.');
        updateToast(id, { variant: 'error', message: msg });
        throw err;
      }
    },
    [toast, updateToast],
  );

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMatchInput('');
    return new Promise<boolean>((resolve) => {
      setPendingConfirm((prev) => {
        if (prev) prev.resolve(false);
        return { ...options, resolve, previousFocus };
      });
    });
  }, []);

  const settleConfirm = useCallback((accepted: boolean) => {
    setPendingConfirm((prev) => {
      if (prev) {
        prev.resolve(accepted);
        const focusBack = prev.previousFocus;
        window.setTimeout(() => focusBack?.focus(), 0);
      }
      return null;
    });
    setMatchInput('');
  }, []);

  // Scroll lock, focus management, focus trap, and Escape handling for confirm modal
  useEffect(() => {
    if (!pendingConfirm) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (pendingConfirm.requireMatch) {
      matchInputRef.current?.focus();
    } else if (pendingConfirm.tone === 'danger') {
      cancelBtnRef.current?.focus();
    } else {
      confirmBtnRef.current?.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        settleConfirm(false);
        return;
      }
      if (event.key === 'Tab' && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingConfirm, settleConfirm]);

  // Automatically surface theme-based popups for any inline task status/alert banner across all pages
  useEffect(() => {
    if (!mounted || typeof MutationObserver === 'undefined') return;

    const inspectNotice = (el: Element) => {
      if (!(el instanceof HTMLElement)) return;
      if (el.dataset.noToast === 'true') return;
      if (!el.classList.contains('ck-notice')) return;
      const role = el.getAttribute('role');
      if (role !== 'status' && role !== 'alert') return;

      const { message, action } = extractNoticePayload(el);
      if (!message) return;

      const isWarn = role === 'alert' || el.classList.contains('ck-notice-warn');
      toast(message, isWarn ? 'error' : 'success', action ? { action } : undefined);
    };

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            if (!(node instanceof HTMLElement)) return;
            if (node.classList.contains('ck-notice')) {
              inspectNotice(node);
            }
            node
              .querySelectorAll?.('.ck-notice[role="status"], .ck-notice[role="alert"]')
              .forEach((nested) => inspectNotice(nested));

            const parentNotice = node.parentElement?.closest?.(
              '.ck-notice[role="status"], .ck-notice[role="alert"]',
            );
            if (parentNotice) inspectNotice(parentNotice);
          });
        } else if (mutation.type === 'characterData') {
          const parentNotice = mutation.target.parentElement?.closest?.(
            '.ck-notice[role="status"], .ck-notice[role="alert"]',
          );
          if (parentNotice) inspectNotice(parentNotice);
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => observer.disconnect();
  }, [mounted, toast]);

  const confirmDisabled = Boolean(
    pendingConfirm?.requireMatch && matchInput.trim() !== pendingConfirm.requireMatch.trim(),
  );

  const value = useMemo<FeedbackContextValue>(
    () => ({ toast, updateToast, trackTask, confirm, dismissToast, clearToasts }),
    [toast, updateToast, trackTask, confirm, dismissToast, clearToasts],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {mounted &&
        createPortal(
          <>
            {toasts.length > 0 && (
              <div
                className="ck-toast-stack ck-no-print"
                aria-label="Notifications"
                aria-live="polite"
              >
                {toasts.filter((t) => !t.closing).length >= 2 && (
                  <div className="ck-toast-toolbar">
                    <button
                      type="button"
                      className="ck-toast-clear-btn"
                      onClick={clearToasts}
                    >
                      Clear all ({toasts.filter((t) => !t.closing).length})
                    </button>
                  </div>
                )}
                {toasts.map((item) => (
                  <ToastCard
                    key={item.id}
                    item={item}
                    onDismiss={dismissToast}
                    onPause={pauseToast}
                    onResume={resumeToast}
                    onNavigate={(href) => router.push(href)}
                  />
                ))}
              </div>
            )}

            {pendingConfirm && (
              <div
                className="ck-modal-backdrop ck-no-print"
                role="presentation"
                onClick={(event) => {
                  if (event.target === event.currentTarget) settleConfirm(false);
                }}
              >
                <div
                  ref={modalRef}
                  className={`ck-modal ${pendingConfirm.tone === 'danger' ? 'ck-modal-danger' : ''}`}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="ck-confirm-title"
                  aria-describedby="ck-confirm-message"
                >
                  <div className="ck-modal-header">
                    <div
                      className={`ck-modal-icon ${pendingConfirm.tone === 'danger' ? 'ck-modal-icon-danger' : ''}`}
                      aria-hidden="true"
                    >
                      <VariantIcon
                        variant={pendingConfirm.tone === 'danger' ? 'error' : 'info'}
                      />
                    </div>
                    <div className="ck-modal-head-copy">
                      <span className="ck-label">
                        {pendingConfirm.eyebrow ??
                          (pendingConfirm.tone === 'danger'
                            ? 'Confirm destructive action'
                            : 'Confirmation required')}
                      </span>
                      <h2 id="ck-confirm-title" className="ck-modal-title">
                        {pendingConfirm.title}
                      </h2>
                    </div>
                  </div>

                  {pendingConfirm.detail && (
                    <div className="ck-modal-detail ck-mono-id">{pendingConfirm.detail}</div>
                  )}

                  <p id="ck-confirm-message" className="ck-modal-message">
                    {pendingConfirm.message}
                  </p>

                  {pendingConfirm.requireMatch && (
                    <label className="ck-modal-match-wrap">
                      <span className="ck-meta">
                        Type <strong className="ck-mono-id">{pendingConfirm.requireMatch}</strong> to confirm:
                      </span>
                      <input
                        ref={matchInputRef}
                        type="text"
                        className="ck-input ck-mono-id"
                        value={matchInput}
                        onChange={(e) => setMatchInput(e.target.value)}
                        placeholder={pendingConfirm.requireMatch}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !confirmDisabled) {
                            e.preventDefault();
                            settleConfirm(true);
                          }
                        }}
                      />
                    </label>
                  )}

                  <div className="ck-modal-actions">
                    <button
                      ref={cancelBtnRef}
                      type="button"
                      className="ck-btn ck-btn-secondary"
                      onClick={() => settleConfirm(false)}
                    >
                      {pendingConfirm.cancelLabel ?? 'Cancel'}
                    </button>
                    <button
                      ref={confirmBtnRef}
                      type="button"
                      disabled={confirmDisabled}
                      className={`ck-btn ${pendingConfirm.tone === 'danger' ? 'ck-btn-danger' : 'ck-btn-primary'}`}
                      onClick={() => settleConfirm(true)}
                    >
                      {pendingConfirm.confirmLabel ?? 'Confirm'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>,
          document.body,
        )}
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  return useContext(FeedbackContext);
}
