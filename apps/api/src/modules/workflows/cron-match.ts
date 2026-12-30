export interface LocalCronParts {
  minute: number;
  hour: number;
  dayOfMonth: number;
  month: number;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  bucketKey: string; // e.g. 2026-12-01T08:00
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getLocalCronParts(date: Date, timeZone = 'UTC'): LocalCronParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';

  const year = pick('year');
  const monthStr = pick('month');
  const dayStr = pick('day');
  const hourStr = pick('hour');
  const minuteStr = pick('minute');
  const dow = WEEKDAY_MAP[pick('weekday')] ?? date.getUTCDay();

  return {
    minute: Number(minuteStr),
    hour: Number(hourStr),
    dayOfMonth: Number(dayStr),
    month: Number(monthStr),
    dayOfWeek: dow,
    bucketKey: `${year}-${monthStr}-${dayStr}T${hourStr}:${minuteStr}`,
  };
}

function matchCronField(expr: string, value: number, min: number, max: number): boolean {
  const tokens = expr.split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return false;

  for (const token of tokens) {
    if (token === '*') return true;

    const [rangePart, stepPart] = token.split('/');
    const step = stepPart !== undefined ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) return false;

    let start = min;
    let end = max;
    if (rangePart !== '*') {
      if (rangePart.includes('-')) {
        const [a, b] = rangePart.split('-').map(Number);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a > b) return false;
        start = a;
        end = b;
      } else {
        const exact = Number(rangePart);
        if (!Number.isInteger(exact)) return false;
        start = exact;
        end = stepPart !== undefined ? max : exact;
      }
    }

    if (value >= start && value <= end && (value - start) % step === 0) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates a standard 5-field cron expression ("min hour dom month dow") in the given timezone.
 */
export function matchesCronExpression(
  cron: string,
  date: Date,
  timeZone = 'UTC',
): boolean {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return false;

  const p = getLocalCronParts(date, timeZone);
  return (
    matchCronField(fields[0], p.minute, 0, 59) &&
    matchCronField(fields[1], p.hour, 0, 23) &&
    matchCronField(fields[2], p.dayOfMonth, 1, 31) &&
    matchCronField(fields[3], p.month, 1, 12) &&
    matchCronField(fields[4], p.dayOfWeek, 0, 6)
  );
}

export function buildCronCorrelationId(versionId: string, bucketKey: string): string {
  return `cron:${versionId}:${bucketKey}`;
}
