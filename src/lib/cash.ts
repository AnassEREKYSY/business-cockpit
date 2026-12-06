import type { Txn } from '../types.js';

/*
 * Invoiced vs cashed in. A revenue line has two dates:
 *   - `date`: the invoice date (what you invoiced, the "facturé");
 *   - `paidOn`: the day the money arrived (the "encaissé"), '' while it is waiting.
 *     Older lines have no paidOn: they count as paid on their invoice date.
 * A micro-entrepreneur declares to URSSAF what was cashed in, VAT on services is due when the money
 * comes in, and the ceilings count cashed-in turnover: all of these use the cash date.
 * Costs have one date.
 */

type Line = Pick<Txn, 'type' | 'date' | 'paidOn'> & { paid?: boolean };

/** Day the money arrived ('' = not paid yet). Costs: their date. */
export const cashDate = (t: Line): string => (t.type !== 'revenue' ? t.date : t.paid === false ? '' : t.paidOn || t.date);

/** Day that decides a line's VAT: the cash date once paid, the invoice date while waiting. */
export const vatDate = (t: Line): string => cashDate(t) || t.date;

/** Money actually received (and costs), each dated on the day it was cashed. Waiting invoices are left out. */
export function cashed(list: Txn[]): Txn[] {
  const out: Txn[] = [];
  for (const t of list) {
    if (t.type !== 'revenue') {
      out.push(t);
      continue;
    }
    const d = cashDate(t);
    if (!d) continue;
    out.push(d === t.date ? t : { ...t, date: d, invoiceDate: t.date });
  }
  return out;
}

/** Days between invoice and payment (null while waiting). */
export function paymentDelay(t: Line): number | null {
  const d = cashDate(t);
  if (!d || t.type !== 'revenue') return null;
  return Math.round((Date.parse(d + 'T12:00:00') - Date.parse(t.date + 'T12:00:00')) / 86_400_000);
}
