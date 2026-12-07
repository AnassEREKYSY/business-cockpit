import type { AppData, Entry } from '../types';
import { cashDate } from './cash';
import { isoDate } from './format';
import { isTaxable, taxesOn } from './tax';
import { effectiveTax, vatRateOf } from './vat';

/*
 * Invoices as you think of them: one invoice = one month of work, issued at the end of the month,
 * paid about 30 days later (sometimes in several payments).
 * Revenue lines sharing an invoice number ("Facture 202604-12 …") are one invoice.
 * Three dates per invoice:
 *   - workMonth: the month the work was done (shown first, it is how you count);
 *   - issued: the invoice date (decides whether it carries VAT);
 *   - payments: the days the money arrived (URSSAF, VAT due and the ceilings count these).
 */

export type Payment = { date: string; ht: number; vat: number; id: string };

export type Invoice = {
  key: string;
  /** Invoice number, '' when the label has none. */
  number: string;
  label: string;
  workMonth: string;
  issued: string;
  due: string;
  ids: string[];
  ht: number;
  vat: number;
  vatRate: number;
  ttc: number;
  payments: Payment[];
  paidTtc: number;
  status: 'paid' | 'partial' | 'waiting' | 'late';
  /** Days from the invoice date to the last payment (null while not fully paid). */
  delay: number | null;
  taxable: boolean;
};

const NUMBER = /factur[e]?\s*n?[°º]?\s*([A-Z0-9][\w-]*\d)/i;
export const invoiceNumber = (label: string) => NUMBER.exec(label)?.[1] ?? '';

const days = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 86_400_000);

export const workMonthOf = (e: Pick<Entry, 'date' | 'workMonth'>) => e.workMonth || e.date.slice(0, 7);

/** Every invoice (revenue lines grouped by invoice number), newest work month first. */
export function invoices(data: AppData, today = isoDate()): Invoice[] {
  const vTax = effectiveTax(data, today);
  const groups = new Map<string, Entry[]>();
  for (const e of data.entries) {
    if (e.type !== 'revenue') continue;
    const n = invoiceNumber(e.label);
    const key = n ? `n:${n}` : `id:${e.id}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const out: Invoice[] = [];
  for (const [key, lines] of groups) {
    lines.sort((a, b) => a.date.localeCompare(b.date) || (cashDate(a) || '9').localeCompare(cashDate(b) || '9'));
    const first = lines[0];
    let ht = 0;
    let vat = 0;
    let rate = 0;
    const payments: Payment[] = [];
    for (const e of lines) {
      const r = vatRateOf(e, vTax);
      const v = (e.amount * r) / 100;
      ht += e.amount;
      vat += v;
      rate = Math.max(rate, r);
      const c = cashDate(e);
      if (c) payments.push({ date: c, ht: e.amount, vat: v, id: e.id });
    }
    payments.sort((a, b) => a.date.localeCompare(b.date));
    const paidTtc = payments.reduce((a, p) => a + p.ht + p.vat, 0);
    const ttc = ht + vat;
    const full = paidTtc >= ttc - 0.005;
    const due = lines.map((e) => e.due).filter(Boolean).sort().pop() ?? '';
    const status: Invoice['status'] = full ? 'paid' : payments.length ? 'partial' : due && due < today ? 'late' : 'waiting';
    const number = key.startsWith('n:') ? key.slice(2) : '';
    // "Facture 202604-12 · Avril 2026 (1/2)" → "Avril 2026"
    const label = number ? first.label.replace(NUMBER, '').replace(/^[\s·:–-]+/, '').replace(/\s*\(\d+\/\d+\)\s*$/, '').trim() : first.label;
    out.push({
      key, number, label, workMonth: workMonthOf(first), issued: first.date, due, ids: lines.map((e) => e.id),
      ht, vat, vatRate: rate, ttc, payments, paidTtc, status,
      delay: full && payments.length ? days(first.date, payments[payments.length - 1].date) : null,
      taxable: lines.some((e) => isTaxable(e)),
    });
  }
  return out.sort((a, b) => b.workMonth.localeCompare(a.workMonth) || b.issued.localeCompare(a.issued));
}

/** Years with an invoice (work month) or a payment, most recent first. */
export function businessYears(list: Invoice[], today = isoDate()): string[] {
  const ys = new Set<string>([today.slice(0, 4)]);
  for (const i of list) {
    ys.add(i.workMonth.slice(0, 4));
    i.payments.forEach((p) => ys.add(p.date.slice(0, 4)));
  }
  return [...ys].sort().reverse();
}

export type YearSummary = {
  year: string;
  invoiced: { ht: number; vat: number; ttc: number; count: number };
  cashed: { ht: number; vat: number; ttc: number; count: number; contrib: number; social: number; cfp: number; vl: number; net: number };
  waiting: { ttc: number; count: number; late: number };
};

/** One business year: invoiced by work month, cashed in by payment date, and what is still owed. */
export function yearSummary(data: AppData, list: Invoice[], year: string): YearSummary {
  const tax = data.profile.tax;
  const inv = list.filter((i) => i.workMonth.startsWith(year));
  const pays = list.flatMap((i) => i.payments.filter((p) => p.date.startsWith(year)).map((p) => ({ p, i })));
  // Contributions on what was cashed in, at the rate of each payment day (ACRE).
  const tx = taxesOn(
    pays.filter(({ i }) => i.taxable).map(({ p }) => ({ id: p.id, label: '', projectId: '', clientId: '', type: 'revenue' as const, category: 'Service provision', date: p.date, amount: p.ht })),
    tax,
  );
  const cashedHt = pays.reduce((a, { p }) => a + p.ht, 0);
  const waiting = list.filter((i) => i.status !== 'paid');
  return {
    year,
    invoiced: { ht: sum(inv, (i) => i.ht), vat: sum(inv, (i) => i.vat), ttc: sum(inv, (i) => i.ttc), count: inv.length },
    cashed: {
      ht: cashedHt,
      vat: pays.reduce((a, { p }) => a + p.vat, 0),
      ttc: pays.reduce((a, { p }) => a + p.ht + p.vat, 0),
      count: new Set(pays.map(({ i }) => i.key)).size,
      contrib: tx.total, social: tx.social, cfp: tx.cfp, vl: tx.vl,
      net: cashedHt - tx.total,
    },
    waiting: { ttc: sum(waiting, (i) => i.ttc - i.paidTtc), count: waiting.length, late: waiting.filter((i) => i.status === 'late').length },
  };
}

const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

export type CashMonth = { month: string; parts: { inv: Invoice; ht: number; vat: number; expected: boolean }[]; total: number };

/** Money in, month by month, split by invoice; invoices still waiting show on their due month as expected. */
export function cashByMonth(list: Invoice[], year: string, today = isoDate()): CashMonth[] {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const map = new Map<string, CashMonth>(months.map((m) => [m, { month: m, parts: [], total: 0 }]));
  for (const inv of list) {
    for (const p of inv.payments) map.get(p.date.slice(0, 7))?.parts.push({ inv, ht: p.ht, vat: p.vat, expected: false });
    if (inv.status !== 'paid') {
      const left = inv.ttc - inv.paidTtc;
      const k = (inv.due && inv.due >= today ? inv.due : today).slice(0, 7);
      const share = inv.ttc ? left / inv.ttc : 0;
      map.get(k)?.parts.push({ inv, ht: inv.ht * share, vat: inv.vat * share, expected: true });
    }
  }
  const out = [...map.values()];
  out.forEach((m) => (m.total = m.parts.reduce((a, p) => a + p.ht + p.vat, 0)));
  // Hide the empty months before the first activity of the year.
  const first = out.findIndex((m) => m.total > 0);
  return first < 0 ? [] : out.slice(first);
}
