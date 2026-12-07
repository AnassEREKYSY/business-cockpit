import type { AppData } from '../types';
import { addDays, daysBetween } from './calendar';
import { isoDate } from './format';
import { reminders, type Reminder, type ReminderState } from './reminders';
import { periodRows } from './urssaf';
import { vatRows } from './vat';

/*
 * The fiscal calendar of the coming months, in one list: URSSAF every quarter, VAT returns, CFE,
 * end of ACRE, income tax return, plus unpaid invoices. Future periods are found by looking at the
 * reminders as they will be on a later day (nothing is paid in the future, so they all show).
 */

export type Deadline = Reminder & { daysLeft: number; open: boolean; late: boolean };

const SCHEDULED = new Set(['urssaf', 'vat', 'cfe', 'acre', 'income', 'tax']);

export function deadlines(data: AppData, today = isoDate(), state: ReminderState = new Map(), months = 7): Deadline[] {
  const until = addDays(today, months * 31);
  const seen = new Map<string, Reminder>();
  for (const r of reminders(data, today, state)) if (!r.once || r.kind === 'acre') seen.set(r.key, r);
  // Look ahead: what the reminders will list in 3 and 6 months.
  for (const ahead of [92, 183]) {
    for (const r of reminders(data, addDays(today, ahead), state)) {
      if (!SCHEDULED.has(r.kind) || seen.has(r.key) || state.get(r.key)?.done_at) continue;
      seen.set(r.key, r);
    }
  }
  return [...seen.values()]
    .filter((r) => r.deadline <= until && (r.kind !== 'acre' || r.deadline >= today))
    .map((r) => {
      const d = daysBetween(today, r.deadline);
      return { ...r, daysLeft: d, open: r.opens <= today, late: d < 0 };
    })
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.key.localeCompare(b.key));
}

/** Money that is not yours yet to pay: URSSAF of periods not paid, VAT collected not paid. */
export function toSetAside(data: AppData, today = isoDate()) {
  const urssaf = periodRows(data, today).filter((r) => !r.payment && r.status !== 'upcoming');
  const vat = vatRows(data, today).filter((r) => r.status !== 'paid');
  const u = urssaf.reduce((a, r) => a + r.estimate.total, 0);
  const v = vat.reduce((a, r) => a + r.collected.vat, 0);
  return {
    urssaf: u,
    vat: v,
    total: u + v,
    urssafRows: urssaf,
    vatRows: vat,
  };
}
