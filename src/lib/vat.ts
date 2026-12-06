import type { AppData, TaxPayment, TaxSettings, Txn } from '../types.js';
import { addDays, iso, lastDayOfMonth, nextWorkingDay, nthWorkingDayAfter } from './calendar.js';
import { allTxns } from './finance.js';
import { isoDate } from './format.js';
import { isTaxable } from './tax.js';
import { cashed } from './cash.js';
import { vatStart, type VatStart } from './thresholds.js';

/*
 * VAT (TVA) for a micro-entrepreneur who lost the franchise en base.
 *
 * Amounts in the app are excl. tax (HT): the micro-entreprise turnover, URSSAF contributions and
 * ceilings are all counted on HT. VAT is added on top of business revenue dated on or after
 * `vat.from` (the day the franchise was lost), at `vat.rate` unless a line has its own rate
 * (0 % for a client abroad, for example).
 *
 * Declarations:
 *   - until 31 Dec 2026, the régime réel simplifié: one yearly CA12. The first year there are no
 *     acomptes (they are worked out from the previous year's VAT), so the VAT of 2026 is declared and
 *     paid with the CA12, by the 2nd working day after 1 May 2027 (4 May 2027);
 *   - from 1 Jan 2027 the régime simplifié is abolished (loi de finances 2025, art. 38): a CA3 every
 *     quarter (or every month on request), due mid-month after the period, on the day shown in the
 *     espace professionnel (between the 15th and the 24th).
 * With `basis: 'cash'` (services), VAT is due when the money comes in: invoices still waiting are left out.
 */

/** Year the régime simplifié (yearly CA12) ends: from 2027, CA3 only. */
const LAST_CA12_YEAR = 2026;

type Line = Pick<Txn, 'type' | 'category' | 'date' | 'amount'> & { vatRate?: number | null; invoiceDate?: string };

/** VAT rate in % of one line (0 when no VAT applies). */
export function vatRateOf(t: Line, tax: TaxSettings): number {
  if (!isTaxable(t)) return 0;
  if (t.vatRate !== null && t.vatRate !== undefined) return t.vatRate;
  const v = tax.vat;
  // Whether an invoice carries VAT depends on when the service was done (its invoice date), not on
  // when it was paid: the franchise ends for operations from the day the threshold is crossed.
  // When the VAT is due (declared and paid) follows the payment: see vatRows.
  return v.from && (t.invoiceDate ?? t.date) >= v.from ? v.rate : 0;
}

/** VAT amount of one line. */
export const vatOf = (t: Line, tax: TaxSettings) => (t.amount * vatRateOf(t, tax)) / 100;

export type VatTotals = { base: number; vat: number; ttc: number; lines: number };

/** VAT collected on a list of transactions: base (HT with VAT), VAT, and incl.-tax total. */
export function vatOn(list: Line[], tax: TaxSettings): VatTotals {
  const out = { base: 0, vat: 0, ttc: 0, lines: 0 };
  for (const t of list) {
    const r = vatRateOf(t, tax);
    if (!r) continue;
    out.base += t.amount;
    out.vat += (t.amount * r) / 100;
    out.lines += 1;
  }
  out.ttc = out.base + out.vat;
  return out;
}

export const vatActive = (tax: TaxSettings, on = isoDate()) => !!tax.vat.from && tax.vat.from <= on;

const cache = new WeakMap<AppData, Map<string, { tax: TaxSettings; start: VatStart | null }>>();

/**
 * Tax settings with the VAT start date in effect: worked out from the turnover when the VAT setting
 * is automatic (the day the franchise threshold was crossed, '' while under it), or the date typed.
 * Use this, not data.profile.tax, for anything about VAT.
 */
export function vatTax(data: AppData, today = isoDate()): { tax: TaxSettings; start: VatStart | null } {
  let byDay = cache.get(data);
  if (!byDay) cache.set(data, (byDay = new Map()));
  const hit = byDay.get(today);
  if (hit) return hit;
  const tax = data.profile.tax;
  let out: { tax: TaxSettings; start: VatStart | null };
  if (!tax.vat.auto) out = { tax, start: null };
  else {
    const start = vatStart(data, today);
    out = { tax: { ...tax, vat: { ...tax.vat, from: start.from } }, start };
  }
  byDay.set(today, out);
  return out;
}
export const effectiveTax = (data: AppData, today = isoDate()) => vatTax(data, today).tax;

export type VatPeriod = { start: string; end: string; deadline: string; opens: string; form: 'CA12' | 'CA3' };

const quarterEnd = (y: number, m: number) => lastDayOfMonth(y, Math.ceil(m / 3) * 3);

/** Every VAT period from the day VAT started until the one running today. */
export function vatPeriods(tax: TaxSettings, today = isoDate()): VatPeriod[] {
  const v = tax.vat;
  if (!v.from) return [];
  const out: VatPeriod[] = [];
  let start = v.from;
  for (let i = 0; i < 200 && start <= today; i++) {
    const [y, m] = start.split('-').map(Number);
    if (y <= LAST_CA12_YEAR) {
      const end = iso(y, 12, 31);
      const deadline = nthWorkingDayAfter(iso(y + 1, 5, 1), 2);
      // The CA12 can be filed from January; reminders start a month before the deadline.
      out.push({ start, end, deadline, opens: addDays(deadline, -30), form: 'CA12' });
      start = iso(y + 1, 1, 1);
      continue;
    }
    const end = v.monthly ? lastDayOfMonth(y, m) : quarterEnd(y, m);
    const [ey, em] = end.split('-').map(Number);
    const ny = em === 12 ? ey + 1 : ey;
    const nm = em === 12 ? 1 : em + 1;
    out.push({ start, end, deadline: nextWorkingDay(iso(ny, nm, v.day)), opens: iso(ny, nm, 1), form: 'CA3' });
    start = addDays(end, 1);
  }
  return out;
}

export type VatStatus = 'paid' | 'due' | 'late' | 'open';
export type VatRow = VatPeriod & { status: VatStatus; collected: VatTotals; payment?: TaxPayment };

/** Revenue lines that count for VAT in a period, by the chosen basis. */
function vatLines(data: AppData, today: string): Txn[] {
  const all = allTxns(data, new Date(today + 'T12:00:00'));
  return data.profile.tax.vat.basis === 'cash' ? cashed(all, today) : all;
}

/** Periods with the VAT collected and what was paid. */
export function vatRows(data: AppData, today = isoDate()): VatRow[] {
  const tax = effectiveTax(data, today);
  const lines = vatLines(data, today);
  const payments = data.taxPayments.filter((x) => x.kind === 'vat');
  return vatPeriods(tax, today).map((p) => {
    const collected = vatOn(lines.filter((x) => x.date >= p.start && x.date <= p.end), tax);
    const payment = payments.find((x) => x.periodEnd === p.end) ?? payments.find((x) => x.periodStart >= p.start && x.periodStart <= p.end);
    const status: VatStatus = payment ? 'paid' : p.end >= today ? 'open' : p.deadline >= today ? 'due' : 'late';
    return { ...p, status, collected, payment };
  });
}
