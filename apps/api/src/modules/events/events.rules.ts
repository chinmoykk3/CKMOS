export const EVENT_TYPES = [
  'HOLIDAY',
  'EXAM',
  'SEMINAR',
  'FEST',
  'DEADLINE',
  'MEETING',
] as const;

export type CampusEventType = (typeof EVENT_TYPES)[number];

export function isValidEventDateRange(startIso: string, endIso: string): boolean {
  const s = Date.parse(`${startIso.slice(0, 10)}T00:00:00.000Z`);
  const e = Date.parse(`${endIso.slice(0, 10)}T00:00:00.000Z`);
  return !Number.isNaN(s) && !Number.isNaN(e) && e >= s;
}

export function canRsvpEvent(
  status: string,
  capacity: number | null | undefined,
  currentCount: number,
): boolean {
  if (status.toUpperCase() !== 'SCHEDULED') return false;
  if (capacity === null || capacity === undefined) return true;
  return currentCount < capacity;
}
