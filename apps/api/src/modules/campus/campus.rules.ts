export function hasAvailableCapacity(capacity: number, used: number): boolean {
  return Number.isInteger(capacity) && Number.isInteger(used) && capacity > 0 && used >= 0 && used < capacity;
}

export function buildTransportPassNumber(year: number, routeCode: string, suffix: string): string {
  const code = routeCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'RT';
  const suf = suffix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || '000001';
  return `BUS${year}-${code}-${suf}`;
}

export function parsePositiveOrZeroPaise(raw: string | undefined): bigint | null {
  if (raw === undefined || raw.trim() === '') return 0n;
  if (!/^\d+$/.test(raw.trim())) return null;
  return BigInt(raw.trim());
}
