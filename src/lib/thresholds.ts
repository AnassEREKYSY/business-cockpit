import type { AppData, TaxSettings } from '../types.js';
import { daysBetween, iso } from './calendar.js';
import { allTxns } from './finance.js';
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
  return allTxns(data, new Date(today + 'T12:00:00'))
    .filter((x) => x.paid !== false && isTaxable(x) && x.date.startsWith(y))
    .reduce((a, x) => a + x.amount, 0);
}

/** Day the running total of the year first went over `limit` ('' = not yet). */
export function crossedOn(data: AppData, year: number, limit: number, today = isoDate()): string {
  const y = String(year);
  let sum = 0;
  const list = allTxns(data, new Date(today + 'T12:00:00'))
    .filter((x) => x.paid !== false && isTaxable(x) && x.date.startsWith(y))
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const x of list) {
    sum += x.amount;
    if (sum > limit) return x.date;
  }
  return '';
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
