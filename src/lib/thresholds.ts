import type { AppData, TaxSettings } from '../types.js';
import { daysBetween, iso } from './calendar.js';
import { allTxns } from './finance.js';
import { cashed } from './cash.js';
import { isoDate } from './format.js';
import { isTaxable } from './tax.js';

/*
 * Ceilings to watch, on business turnover excl. tax (HT) cashed in during the calendar year:
 *   - micro-entreprise: 83 600 € (services, BIC or BNC) or 203 100 € (sales), for 2026 to 2028.
 *     Going over two years in a row ends the micro-entreprise regime on 1 January after the 2nd year;
 *   - franchise en base de TVA: 37 500 € / 41 250 € (services), 85 000 € / 93 500 € (sales), in 2026.
 *     Over the higher threshold, VAT is due from the day it is crossed.
 * The year the business starts, both are cut in proportion to the days left in the year.
 */

export const LIMITS = {
  services: { micro: 83_600, vat: 37_500, vatMajor: 41_250 },
  sales: { micro: 203_100, vat: 85_000, vatMajor: 93_500 },
} as const;

export const kindOf = (tax: TaxSettings): keyof typeof LIMITS => (tax.activity === 'bic_sales' ? 'sales' : 'services');

/** Share of the year the business was open, for a business started in `year`. */
function prorata(tax: TaxSettings, year: number): number {
  if (!tax.start || !tax.start.startsWith(String(year))) return 1;
  const days = daysBetween(iso(year, 1, 1), iso(year + 1, 1, 1));
  return (daysBetween(tax.start, iso(year + 1, 1, 1))) / days;
}

/** Business turnover excl. tax cashed in during `year`, up to today. */
export function turnover(data: AppData, year: number, today = isoDate()): number {
  const y = String(year);
  return cashed(allTxns(data, new Date(today + 'T12:00:00')), today)
    .filter((x) => isTaxable(x) && x.date.startsWith(y))
    .reduce((a, x) => a + x.amount, 0);
}

/** Day the running total of the year first went over `limit` ('' = not yet). */
export function crossedOn(data: AppData, year: number, limit: number, today = isoDate()): string {
  const y = String(year);
  let sum = 0;
  const list = cashed(allTxns(data, new Date(today + 'T12:00:00')), today)
    .filter((x) => isTaxable(x) && x.date.startsWith(y))
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const x of list) {
    sum += x.amount;
    if (sum > limit) return x.date;
  }
  return '';
}

export type Crossing = { date: string; label: string; total: number };

/** The payment that made the running total of the year go over `limit` (null = not yet). */
export function crossing(data: AppData, year: number, limit: number, today = isoDate()): Crossing | null {
  const y = String(year);
  let total = 0;
  const list = cashed(allTxns(data, new Date(today + 'T12:00:00')), today)
    .filter((x) => isTaxable(x) && x.date.startsWith(y))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const x of list) {
    total += x.amount;
    if (total > limit) return { date: x.date, label: x.label, total };
  }
  return null;
}

/** VAT franchise thresholds of a year: cut in proportion the year the business starts. */
export function vatThresholds(tax: TaxSettings, year: number) {
  const L = LIMITS[kindOf(tax)];
  const k = prorata(tax, year);
  return { base: Math.round(L.vat * k), major: Math.round(L.vatMajor * k), prorata: k };
}

export type VatStart = {
  /** First day VAT is due ('' = still in the franchise). */
  from: string;
  /** 'major': the higher threshold was crossed during the year, VAT from that payment.
   *  'previous': last year's turnover was over the threshold, VAT from 1 January. */
  why: 'major' | 'previous' | '';
  year: number;
  limit: number;
  crossing: Crossing | null;
};

/*
 * When the franchise en base de TVA ends (art. 293 B CGI, rules since 1 January 2025):
 *   - during a year, as soon as the turnover goes over the higher threshold (41 250 € for services),
 *     VAT is due on operations from that day: Cockpit starts VAT with the payment that crossed it;
 *   - on 1 January of year N if the turnover of N-1 was over the higher threshold, or over the base
 *     threshold two years in a row (N-1 and N-2).
 * The year the business starts, the thresholds are cut in proportion to the days of activity.
 * Turnover = business revenue excl. tax actually received, on the day it was received.
 */
export function vatStart(data: AppData, today = isoDate()): VatStart {
  const tax = data.profile.tax;
  const none: VatStart = { from: '', why: '', year: 0, limit: 0, crossing: null };
  if (!tax.start) return none;
  const first = Number(tax.start.slice(0, 4));
  const last = Number(today.slice(0, 4));
  const ca = (y: number) => (y < first ? 0 : turnover(data, y, today));
  for (let y = first; y <= last; y++) {
    if (y > first) {
      const p1 = vatThresholds(tax, y - 1);
      const p2 = vatThresholds(tax, y - 2);
      const n1 = ca(y - 1);
      if (n1 > p1.major || (n1 > p1.base && y - 2 >= first && ca(y - 2) > p2.base)) {
        return { from: iso(y, 1, 1), why: 'previous', year: y - 1, limit: n1 > p1.major ? p1.major : p1.base, crossing: null };
      }
    }
    const th = vatThresholds(tax, y);
    const c = crossing(data, y, th.major, today);
    if (c) return { from: c.date, why: 'major', year: y, limit: th.major, crossing: c };
  }
  return none;
}

export type Ceiling = { limit: number; used: number; pct: number; left: number };
export type Ceilings = {
  year: number;
  kind: keyof typeof LIMITS;
  turnover: number;
  /** Turnover at the end of the year if it keeps the pace of the year so far. */
  projected: number;
  micro: Ceiling;
  vat: Ceiling & { major: number; majorPct: number };
};

const ceiling = (limit: number, used: number): Ceiling => ({ limit, used, pct: limit ? (used / limit) * 100 : 0, left: Math.max(0, limit - used) });

export function ceilings(data: AppData, today = isoDate()): Ceilings {
  const tax = data.profile.tax;
  const year = Number(today.slice(0, 4));
  const kind = kindOf(tax);
  const L = LIMITS[kind];
  const k = prorata(tax, year);
  const used = turnover(data, year, today);
  const from = tax.start && tax.start.startsWith(String(year)) ? tax.start : iso(year, 1, 1);
  const elapsed = Math.max(1, daysBetween(from, today) + 1);
  const span = Math.max(1, daysBetween(from, iso(year + 1, 1, 1)));
  const vat = ceiling(Math.round(L.vat * k), used);
  const major = Math.round(L.vatMajor * k);
  return {
    year,
    kind,
    turnover: used,
    projected: (used / elapsed) * span,
    micro: ceiling(Math.round(L.micro * k), used),
    vat: { ...vat, major, majorPct: major ? (used / major) * 100 : 0 },
  };
}
