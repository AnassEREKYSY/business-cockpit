/*
 * French calendar helpers, on YYYY-MM-DD strings (no time zone surprises).
 * A deadline that falls on a weekend or a public holiday moves to the next working day,
 * as URSSAF and the tax office do (31 Jan 2027 is a Sunday: the deadline is 1 Feb 2027).
 *
 * No relative imports here on purpose: the server function (api/reminders.ts) imports this file.
 */

const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const parse = (s: string) => s.split('-').map(Number) as [number, number, number];
const toDate = (s: string) => {
  const [y, m, d] = parse(s);
  return new Date(Date.UTC(y, m - 1, d));
};
const fromDate = (d: Date) => iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());

export function addDays(s: string, n: number): string {
  const d = toDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return fromDate(d);
}

/** Whole days from a to b (b − a). */
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86_400_000);

export const lastDayOfMonth = (y: number, m: number) => iso(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate());

/** Easter Sunday (anonymous Gregorian algorithm). */
function easter(y: number): string {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}

const holidayCache = new Map<number, Set<string>>();
/** Public holidays in mainland France. */
export function holidays(y: number): Set<string> {
  let set = holidayCache.get(y);
  if (set) return set;
  const e = easter(y);
  set = new Set([
    iso(y, 1, 1), iso(y, 5, 1), iso(y, 5, 8), iso(y, 7, 14), iso(y, 8, 15), iso(y, 11, 1), iso(y, 11, 11), iso(y, 12, 25),
    addDays(e, 1), addDays(e, 39), addDays(e, 50),
  ]);
  holidayCache.set(y, set);
  return set;
}

export function isWorkingDay(s: string): boolean {
  const wd = toDate(s).getUTCDay();
  return wd !== 0 && wd !== 6 && !holidays(parse(s)[0]).has(s);
}

/** The day itself if it is a working day, else the next working day. */
export function nextWorkingDay(s: string): string {
  let d = s;
  for (let i = 0; i < 10 && !isWorkingDay(d); i++) d = addDays(d, 1);
  return d;
}

/** The n-th working day after `s` (s itself not counted). */
export function nthWorkingDayAfter(s: string, n: number): string {
  let d = s;
  let count = 0;
  while (count < n) {
    d = addDays(d, 1);
    if (isWorkingDay(d)) count++;
  }
  return d;
}

/** Today in Paris, as YYYY-MM-DD (the server runs in UTC). */
export function parisToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
