/**
 * Derives the CKMOS API base URL from Expo/Metro's bundle scriptURL so physical phones
 * on the same Wi-Fi automatically connect to the developer machine instead of localhost.
 */
export function deriveApiBaseUrlFromScriptUrl(
  scriptUrl: string | undefined | null,
  apiPort = 4000,
  fallback = 'http://localhost:4000/api/v1',
): string {
  if (!scriptUrl || typeof scriptUrl !== 'string') return fallback;
  const match = scriptUrl.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/:?#]+)/);
  const host = match?.[1]?.trim();
  if (!host || host === 'localhost' || host === '127.0.0.1') return fallback;
  // IPv6 literal safety
  const formattedHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  return `http://${formattedHost}:${apiPort}/api/v1`;
}

export function detectDefaultApiBaseUrl(): string {
  const fallback = 'http://localhost:4000/api/v1';
  try {
    // Dynamic require keeps this module runnable in plain Node tests without React Native
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native');
    const scriptUrl: string | undefined = rn?.NativeModules?.SourceCode?.scriptURL;
    return deriveApiBaseUrlFromScriptUrl(scriptUrl, 4000, fallback);
  } catch {
    return fallback;
  }
}
