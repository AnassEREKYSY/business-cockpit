import type { AppData } from '../types.js';
import { addDays, daysBetween, iso, nextWorkingDay } from './calendar.js';
import { isoDate } from './format.js';
import { ceilings, crossedOn, vatThresholds } from './thresholds.js';
import { periodRows } from './urssaf.js';
import { effectiveTax, vatRateOf, vatRows } from './vat.js';

/*
 * Reminders: everything with a deadline that Cockpit keeps an eye on.
 *   - URSSAF: each declaration, from the day it opens (1st of the month after the period) to its deadline;
 *   - VAT: each CA12 / CA3, the same way;
 *   - unpaid invoices: from their due date (or the payment term) until marked paid;
 *   - other taxes (CFE, income tax balance, property tax…): two weeks before their due date;
 *   - the income tax return, every spring;
 *   - ceilings: the micro-entreprise ceiling and the VAT franchise thresholds, once at 80, 90 and 100 %.
 *
 * A reminder repeats every `notify.every` days while it is not done, then 3 days and 1 day before the
 * deadline, on the day itself, and every `every` days once late. Each of those dates is a "sending":
 * the app shows the latest one, the email goes out once per sending.
 *
 * Pure and shared with the server (api/reminders.ts): no React, no browser APIs, .js imports.
 */

export type ReminderKind = 'urssaf' | 'vat' | 'invoice' | 'tax' | 'income' | 'micro' | 'vat-limit' | 'acre' | 'cfe';

export type Reminder = {
  key: string;
  kind: ReminderKind;
  opens: string;
  deadline: string;
  /** Estimated amount to pay, or the invoice amount (0 = unknown). */
  amount: number;
  /** Invoice label, tax name… */
  label: string;
  /** Period, for URSSAF and VAT. */
  start?: string;
  end?: string;
  form?: 'CA12' | 'CA3';
  /** Id of the entry or tax item. */
  ref?: string;
  /** Ceilings: share reached and the limit. */
  pct?: number;
  limit?: number;
  /** An event shown once (ceilings), not a deadline that repeats. */
  once?: boolean;
};

export type Stage = 'open' | 'reminder' | 'soon' | 'last-day' | 'today' | 'late' | 'event';

export type Notice = Reminder & {
  stage: Stage;
  /** Date of the latest sending, and its id (key@date). */
  fireDate: string;
  fireKey: string;
  daysLeft: number;
  read: boolean;
};

export type ReminderRow = { key: string; read_at?: string | null; done_at?: string | null; emailed_at?: string | null };
export type ReminderState = Map<string, ReminderRow>;

export const fireKeyOf = (key: string, date: string) => `${key}@${date}`;

/** Income tax return deadline by département (online), approximate: the official dates come out each April. */
export function incomeDeadline(year: number, dept: string): string {
  const d = dept.toUpperCase();
  const n = d === '2A' || d === '2B' ? 20 : Number.parseInt(d, 10);
  if (!Number.isFinite(n) || n <= 19) return iso(year, 5, 21);
  if (n <= 54) return iso(year, 5, 28);
  return iso(year, 6, 4);
}

/** Every reminder that is not done, opened or not. */
export function reminders(data: AppData, today = isoDate(), state: ReminderState = new Map()): Reminder[] {
  const tax = data.profile.tax;
  const out: Reminder[] = [];

  for (const r of periodRows(data, today)) {
    if (r.status === 'paid' || r.status === 'upcoming') continue;
    out.push({ key: `urssaf:${r.end}`, kind: 'urssaf', opens: addDays(r.end, 1), deadline: r.deadline, amount: r.estimate.total, label: '', start: r.start, end: r.end });
  }

  for (const r of vatRows(data, today)) {
    if (r.status === 'paid') continue;
    out.push({ key: `vat:${r.end}`, kind: 'vat', opens: r.opens, deadline: r.deadline, amount: r.collected.vat, label: '', start: r.start, end: r.end, form: r.form });
  }

  const vTax = effectiveTax(data, today);
  for (const e of data.entries) {
    if (e.type !== 'revenue' || e.paid || e.date > today) continue;
    const due = e.due || addDays(e.date, tax.notify.term);
    // What the client owes: incl. VAT.
    const ttc = e.amount * (1 + vatRateOf(e, vTax) / 100);
    out.push({ key: `invoice:${e.id}`, kind: 'invoice', opens: due, deadline: due, amount: ttc, label: e.label, ref: e.id });
  }

  for (const x of data.taxItems) {
    if (!x.dueDate || x.paidOn) continue;
    if (x.dueAmount === 0) continue;
    if (x.dueAmount !== null && x.paid >= x.dueAmount) continue;
    const estimate = x.dueAmount ?? (x.base !== null ? Math.max(0, (x.base * x.rate) / 100 - x.withheld) : 0);
    out.push({ key: `tax:${x.id}`, kind: 'tax', opens: addDays(x.dueDate, -14), deadline: x.dueDate, amount: Math.max(0, estimate - x.paid), label: x.name, ref: x.id });
  }

  // Income tax return: from the year after the business started.
  const y = Number(today.slice(0, 4));
  if (tax.start && Number(tax.start.slice(0, 4)) < y) {
    const deadline = incomeDeadline(y, tax.notify.dept);
    if (today <= addDays(deadline, 30)) out.push({ key: `income:${y}`, kind: 'income', opens: iso(y, 4, 10), deadline, amount: 0, label: String(y - 1) });
  }

  // End of ACRE: contributions jump (12.8 % → 25.6 % for a BNC). Shown a month before, once.
  if (tax.acreUntil && today <= addDays(tax.acreUntil, 15)) {
    out.push({ key: `acre:${tax.acreUntil}`, kind: 'acre', opens: addDays(tax.acreUntil, -30), deadline: tax.acreUntil, amount: 0, label: '', once: true });
  }

  // CFE: none the year the business starts; then an annual bill, due on 15 December (notice online mid-November).
  if (tax.start) {
    const first = Number(tax.start.slice(0, 4));
    for (const cy of [y - 1, y, y + 1]) {
      if (cy <= first) continue;
      const deadline = nextWorkingDay(iso(cy, 12, 15));
      if (deadline < addDays(today, -30)) continue;
      const recorded = data.taxItems.some((x) => x.year === cy && /\bcfe\b|cotisation fonci/i.test(x.name));
      if (!recorded) out.push({ key: `cfe:${cy}`, kind: 'cfe', opens: iso(cy, 11, 15), deadline, amount: 0, label: String(cy) });
    }
  }

  // Ceilings: only the highest level crossed this year shows.
  const levels = [100, 90, 80];
  const event = (kind: 'micro' | 'vat-limit', limit: number) => {
    for (const p of levels) {
      const on = crossedOn(data, y, (limit * p) / 100, today);
      if (on) {
        out.push({ key: `${kind}:${y}:${p}`, kind, opens: on, deadline: on, amount: 0, label: '', pct: p, limit, once: true });
        return;
      }
    }
  };
  // Limits of this year (cut in proportion the year the business starts).
  event('micro', ceilings(data, today).micro.limit);
  // The VAT franchise matters while VAT is worked out from the turnover, or not charged yet.
  if (tax.vat.auto || !tax.vat.from) event('vat-limit', vatThresholds(tax, y).major);

  return out.filter((r) => !state.get(r.key)?.done_at);
}

/** Sending dates of a reminder up to `today`, with the stage of each. */
export function schedule(r: Reminder, every: number, today: string): { date: string; stage: Stage }[] {
  if (r.once) return r.opens <= today ? [{ date: r.opens, stage: 'event' }] : [];
  const out = new Map<string, Stage>();
  const dl = r.deadline;
  const soon = addDays(dl, -3);
  for (let d = r.opens, i = 0; d < soon && i < 60; d = addDays(d, every), i++) out.set(d, d === r.opens ? 'open' : 'reminder');
  if (soon >= r.opens) out.set(soon, 'soon');
  const last = addDays(dl, -1);
  if (last >= r.opens) out.set(last, 'last-day');
  out.set(dl, 'today');
  for (let d = addDays(dl, every), i = 0; d <= today && i < 60; d = addDays(d, every), i++) out.set(d, 'late');
  return [...out.entries()].filter(([d]) => d <= today).sort(([a], [b]) => a.localeCompare(b)).map(([date, stage]) => ({ date, stage }));
}

const URGENCY: Record<Stage, number> = { late: 0, today: 1, 'last-day': 2, soon: 3, event: 4, reminder: 5, open: 6 };

/** Reminders opened and not done, with their latest sending, most urgent first. */
export function notices(data: AppData, today = isoDate(), state: ReminderState = new Map()): Notice[] {
  const every = data.profile.tax.notify.every;
  return reminders(data, today, state)
    .map((r): Notice | null => {
      const dates = schedule(r, every, today);
      const last = dates[dates.length - 1];
      if (!last) return null;
      const fireKey = fireKeyOf(r.key, last.date);
      const daysLeft = daysBetween(today, r.deadline);
      // The stage follows today, even between two sendings (a day after the deadline it is late).
      const stage: Stage = r.once ? 'event' : daysLeft < 0 ? 'late' : daysLeft === 0 ? 'today' : last.stage;
      return { ...r, stage, fireDate: last.date, fireKey, daysLeft, read: !!state.get(fireKey)?.read_at };
    })
    .filter((n): n is Notice => !!n)
    .sort((a, b) => URGENCY[a.stage] - URGENCY[b.stage] || a.deadline.localeCompare(b.deadline) || a.key.localeCompare(b.key));
}

/** Upcoming deadlines not opened yet (the next 60 days), for a calendar view. */
export function upcoming(data: AppData, today = isoDate(), state: ReminderState = new Map(), days = 60): Reminder[] {
  const until = addDays(today, days);
  return reminders(data, today, state)
    .filter((r) => !r.once && r.opens > today && r.deadline <= until)
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
}
