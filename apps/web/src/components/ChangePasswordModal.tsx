'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import { adminResetPasswordApi, changePasswordApi } from '@/lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  userEmail: string;
  isSuperAdmin: boolean;
  initialTab?: 'self' | 'admin';
}

function passwordStrength(pw: string): { label: string; color: string; pct: number } {
  if (!pw) return { label: '', color: 'var(--grey)', pct: 0 };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: 'Weak', color: 'var(--amber)', pct: 25 };
  if (score <= 3) return { label: 'Good', color: 'var(--yellow)', pct: 62 };
  return { label: 'Strong', color: 'var(--green)', pct: 100 };
}

export function ChangePasswordModal({
  open,
  onClose,
  userEmail,
  isSuperAdmin,
  initialTab = 'self',
}: Props) {
  const { toast } = useFeedback();
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<'self' | 'admin'>(initialTab);
  const [showPw, setShowPw] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Self password fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Admin reset fields
  const [targetEmail, setTargetEmail] = useState('');
  const [tempPassword, setTempPassword] = useState('');

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (open) {
      setTab(isSuperAdmin ? initialTab : 'self');
      setError(null);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTargetEmail('');
      setTempPassword('');
    }
  }, [open, initialTab, isSuperAdmin]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted || !open) return null;

  const strength = passwordStrength(tab === 'self' ? newPassword : tempPassword);

  async function handleSelfSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    setError(null);
    const res = await changePasswordApi({
      ...(currentPassword ? { currentPassword } : {}),
      newPassword,
    });
    setSaving(false);
    if (res.ok) {
      toast(`Password updated for ${res.data.email}.`, 'success', 'Security updated');
      onClose();
    } else {
      setError(res.error);
    }
  }

  async function handleAdminReset(e: React.FormEvent) {
    e.preventDefault();
    if (!targetEmail.trim() || tempPassword.length < 8) {
      setError('Provide a valid email and a temporary password of at least 8 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    const res = await adminResetPasswordApi({
      email: targetEmail.trim(),
      newPassword: tempPassword,
    });
    setSaving(false);
    if (res.ok) {
      toast(
        `Reset password for ${res.data.displayName} (${res.data.email}).`,
        'success',
        'Password reset',
      );
      onClose();
    } else {
      setError(res.error);
    }
  }

  return createPortal(
    <div
      className="ck-modal-backdrop ck-no-print"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ck-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ck-pw-title"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <span className="ck-label">Account Security · scrypt</span>
            <h2 id="ck-pw-title" className="ck-modal-title" style={{ marginTop: 4 }}>
              {tab === 'self' ? 'Change password' : 'Reset user password'}
            </h2>
          </div>
          <button
            type="button"
            className="ck-kbd ck-cmdk-esc"
            onClick={onClose}
            aria-label="Close password modal"
          >
            ESC
          </button>
        </div>

        {isSuperAdmin && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={tab === 'self' ? 'ck-btn ck-btn-primary' : 'ck-btn ck-btn-secondary'}
              style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={() => {
                setTab('self');
                setError(null);
              }}
            >
              My Password
            </button>
            <button
              type="button"
              className={tab === 'admin' ? 'ck-btn ck-btn-primary' : 'ck-btn ck-btn-secondary'}
              style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={() => {
                setTab('admin');
                setError(null);
              }}
            >
              Admin Reset User
            </button>
          </div>
        )}

        {error && (
          <div className="ck-notice ck-notice-warn" data-no-toast="true" style={{ marginBottom: 0 }} role="alert">
            <span>{error}</span>
          </div>
        )}

        {tab === 'self' ? (
          <form onSubmit={(e) => void handleSelfSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="ck-modal-detail ck-mono-id">{userEmail}</div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="ck-meta">Current password (blank if none set yet)</span>
              <input
                type={showPw ? 'text' : 'password'}
                className="ck-input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="ck-meta">New password (min 8 chars)</span>
              <input
                type={showPw ? 'text' : 'password'}
                className="ck-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="ck-meta">Confirm new password</span>
              <input
                type={showPw ? 'text' : 'password'}
                className="ck-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>

            {strength.pct > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, height: 6, borderRadius: 999, background: 'var(--grey)', overflow: 'hidden' }}>
                  <div style={{ width: `${strength.pct}%`, height: '100%', background: strength.color }} />
                </div>
                <span className="ck-meta" style={{ fontSize: '0.72rem', fontWeight: 600 }}>{strength.label}</span>
              </div>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
              <span>Show passwords</span>
            </label>

            <div className="ck-modal-actions">
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Updating…' : 'Update password'}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleAdminReset(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="ck-meta">
              Sets a new scrypt-hashed password for any student, faculty, or HOD account in this institution. Logged to AuditEvent.
            </span>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="ck-meta">Account email</span>
              <input
                type="email"
                className="ck-input"
                placeholder="student@ckmos.edu or faculty@ckmos.edu"
                value={targetEmail}
                onChange={(e) => setTargetEmail(e.target.value)}
                required
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="ck-meta">New temporary password (min 8 chars)</span>
              <input
                type={showPw ? 'text' : 'password'}
                className="ck-input"
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                minLength={8}
                required
              />
            </label>

            {strength.pct > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, height: 6, borderRadius: 999, background: 'var(--grey)', overflow: 'hidden' }}>
                  <div style={{ width: `${strength.pct}%`, height: '100%', background: strength.color }} />
                </div>
                <span className="ck-meta" style={{ fontSize: '0.72rem', fontWeight: 600 }}>{strength.label}</span>
              </div>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
              <span>Show password</span>
            </label>

            <div className="ck-modal-actions">
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Resetting…' : 'Reset password'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
