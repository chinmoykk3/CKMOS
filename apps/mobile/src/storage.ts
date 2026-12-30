export type MobilePortal = 'student' | 'faculty';

export interface MobileSession {
  token: string;
  portal: MobilePortal;
  tenantSlug: string;
  apiBaseUrl: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    roles: string[];
    studentId?: string;
    staffId?: string;
    registrationNumber?: string;
    departmentCode?: string | null;
    isHod?: boolean;
  };
}

const SESSION_KEY = 'ckmos_mobile_session_v1';
let memoryFallback: string | null = null;

/**
 * Persists session strictly in platform Keychain / Keystore via expo-secure-store when installed.
 * Falls back to volatile in-memory storage in preview contexts (never unencrypted AsyncStorage).
 */
async function getSecureStore(): Promise<{
  getItemAsync: (k: string) => Promise<string | null>;
  setItemAsync: (k: string, v: string) => Promise<void>;
  deleteItemAsync: (k: string) => Promise<void>;
} | null> {
  try {
    // Dynamic require prevents bundling failure when expo-secure-store is not yet installed
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-secure-store');
    return mod?.getItemAsync ? mod : null;
  } catch {
    return null;
  }
}

export async function loadSession(): Promise<MobileSession | null> {
  const store = await getSecureStore();
  const raw = store ? await store.getItemAsync(SESSION_KEY) : memoryFallback;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as MobileSession;
    return parsed?.token && parsed?.user?.email ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveSession(session: MobileSession): Promise<void> {
  const raw = JSON.stringify(session);
  const store = await getSecureStore();
  if (store) {
    await store.setItemAsync(SESSION_KEY, raw);
  } else {
    memoryFallback = raw;
  }
}

export async function clearSession(): Promise<void> {
  const store = await getSecureStore();
  if (store) {
    await store.deleteItemAsync(SESSION_KEY);
  }
  memoryFallback = null;
}
