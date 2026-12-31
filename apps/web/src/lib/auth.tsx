'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type PortalKind = 'admin' | 'faculty' | 'student';

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  studentId?: string;
  staffId?: string;
  registrationNumber?: string;
  departmentCode?: string | null;
  isHod?: boolean;
}

export interface CkmosSession {
  token: string;
  portal: PortalKind;
  user: SessionUser;
  tenantSlug: string;
}

export const SESSION_STORAGE_KEY = 'ckmos_session_v1';

export const PORTAL_HOME: Record<PortalKind, string> = {
  admin: '/',
  faculty: '/faculty',
  student: '/portal',
};

const FACULTY_ALLOWED_PREFIXES = [
  '/faculty',
  '/timetable',
  '/students',
  '/attendance',
  '/examinations',
  '/reports',
  '/grievances',
  '/library',
  '/campus',
  '/payroll',
  '/id-cards',
  '/placements',
  '/calendar',
  '/assignments',
  '/notifications',
  '/assistant',
];

const STUDENT_ALLOWED_PREFIXES = ['/portal', '/timetable', '/grievances', '/library', '/campus', '/id-cards', '/placements', '/calendar', '/assignments', '/notifications', '/assistant'];

export function canAccessRoute(portal: PortalKind, pathname: string, isHod = false): boolean {
  if (portal === 'admin') return true;
  if (portal === 'faculty') {
    if (isHod && (pathname === '/approvals' || pathname.startsWith('/approvals/'))) {
      return true;
    }
    return FACULTY_ALLOWED_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  }
  return STUDENT_ALLOWED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function getStoredSession(): CkmosSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CkmosSession;
    if (!parsed?.token || !parsed?.portal || !parsed?.user?.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getStoredAuthToken(): string | null {
  return getStoredSession()?.token ?? null;
}

interface AuthContextValue {
  session: CkmosSession | null;
  hydrated: boolean;
  setSession: (session: CkmosSession) => void;
  clearSession: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  hydrated: false,
  setSession: () => undefined,
  clearSession: () => undefined,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSessionState] = useState<CkmosSession | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSessionState(getStoredSession());
    setHydrated(true);
  }, []);

  const setSession = useCallback((next: CkmosSession) => {
    setSessionState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
    }
  }, []);

  const clearSession = useCallback(() => {
    setSessionState(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ session, hydrated, setSession, clearSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
