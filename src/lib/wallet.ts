import type { AppData, TaxSettings, Txn } from '../types';
import { cashDate, cashed } from './cash';
import { isoDate } from './format';
import { isTaxable, rateOn } from './tax';
import { effectiveTax, vatRateOf } from './vat';

/*
 * Two wallets over the same months:
 *   - invoiced ("facturé"): every revenue line by its invoice date, paid or not;
 *   - cashed in ("encaissé"): the money that actually arrived, by the day it arrived.
 * Same breakdown for both, on business revenue excl. tax (HT):
 *   HT + VAT = incl. tax (TTC); HT − URSSAF − CFP − income tax (versement libératoire) = net.
 * Contributions use the rate of the day that counts (invoice date / cash date), so ACRE applies
 * exactly to what falls in its period. VAT and contributions are what to set aside.
 */

export type WalletLine = {
  id: string;
  label: string;
  /** Invoice date. */
  invoiced: string;
  /** Day the money arrived ('' = waiting). */
  cashedOn: string;
  due: string;
  status: 'paid' | 'waiting' | 'late';
  ht: number;
  vatRate: number;
  vat: number;
  contrib: number;
  taxable: boolean;
  recurring: boolean;
};

export type Wallet = {
  ht: number;
  vat: number;
  /** Part of HT that carries VAT, and its rate (the highest one used). */
  vatBase: number;
  vatRate: number;
  ttc: number;
  social: number;
  cfp: number;
  vl: number;
  contrib: number;
  net: number;
  /** VAT + contributions: money that is not yours. */
  keep: number;
  /** Revenue that is not business turnover (trading, rents…): no contributions. */
  untaxed: number;
  /** Effective rates on taxable revenue, for labels. */
  rates: { social: number; cfp: number; vl: number };
  acre: boolean;
  lines: WalletLine[];
};

function build(list: { t: Txn; on: string; line: Omit<WalletLine, 'ht' | 'vatRate' | 'vat' | 'contrib' | 'taxable'> }[], tax: TaxSettings, vatTax: TaxSettings): Wallet {
  const w: Wallet = { ht: 0, vat: 0, vatBase: 0, vatRate: 0, ttc: 0, social: 0, cfp: 0, vl: 0, contrib: 0, net: 0, keep: 0, untaxed: 0, rates: { social: 0, cfp: 0, vl: 0 }, acre: false, lines: [] };
  let taxableHt = 0;
  for (const { t, on, line } of list) {
    const taxable = isTaxable(t);
    const vatRate = vatRateOf(t, vatTax);
    const vat = (t.amount * vatRate) / 100;
    let contrib = 0;
    if (taxable) {
      const r = rateOn(tax, on);
      w.social += (t.amount * r.social) / 100;
      w.cfp += (t.amount * r.cfp) / 100;
      w.vl += (t.amount * r.vl) / 100;
      contrib = (t.amount * r.total) / 100;
      if (r.acre) w.acre = true;
      taxableHt += t.amount;
    } else w.untaxed += t.amount;
    w.ht += t.amount;
    w.vat += vat;
    if (vatRate > 0) {
      w.vatBase += t.amount;
      w.vatRate = Math.max(w.vatRate, vatRate);
    }
    w.lines.push({ ...line, ht: t.amount, vatRate, vat, contrib, taxable });
  }
  w.ttc = w.ht + w.vat;
  w.contrib = w.social + w.cfp + w.vl;
  w.net = w.ht - w.contrib;
  w.keep = w.vat + w.contrib;
  w.rates = taxableHt
    ? { social: (w.social / taxableHt) * 100, cfp: (w.cfp / taxableHt) * 100, vl: (w.vl / taxableHt) * 100 }
    : { social: rateOn(tax, isoDate()).social, cfp: tax.cfp, vl: tax.vl };
  w.lines.sort((a, b) => (b.cashedOn || b.invoiced).localeCompare(a.cashedOn || a.invoiced) || b.invoiced.localeCompare(a.invoiced));
  return w;
}

const inMonths = (d: string, from: string, to: string) => !!d && d.slice(0, 7) >= from && d.slice(0, 7) <= to;

/** Both wallets for the months `from` to `to` (YYYY-MM, inclusive). `txns` = allTxns(data). */
export function wallets(data: AppData, txns: Txn[], from: string, to: string, today = isoDate()) {
  const tax = data.profile.tax;
  const vatTax = effectiveTax(data, today);
  const base = (t: Txn) => {
    const c = cashDate(t);
    const late = !c && !!t.due && t.due < today;
    return { id: t.id, label: t.label, invoiced: t.invoiceDate ?? t.date, cashedOn: c, due: t.due ?? '', status: (c ? 'paid' : late ? 'late' : 'waiting') as WalletLine['status'], recurring: !!t.recurringId };
  };
  const revenue = txns.filter((t) => t.type === 'revenue');
  const invoiced = build(
    revenue.filter((t) => inMonths(t.date, from, to)).map((t) => ({ t, on: t.date, line: base(t) })),
    tax,
    vatTax,
  );
  const cash = build(
    cashed(revenue).filter((t) => inMonths(t.date, from, to)).map((t) => ({ t, on: t.date, line: base({ ...t, date: t.invoiceDate ?? t.date, paidOn: t.date }) })),
    tax,
    vatTax,
  );
  // Invoiced in these months and still waiting, and everything waiting overall.
  const waitingHere = invoiced.lines.filter((l) => l.status !== 'paid');
  const waitingAll = revenue.filter((t) => !cashDate(t));
  return {
    invoiced,
    cashed: cash,
    waiting: { ttc: waitingHere.reduce((a, l) => a + l.ht + l.vat, 0), count: waitingHere.length, late: waitingHere.filter((l) => l.status === 'late').length },
    waitingAll: { ht: waitingAll.reduce((a, t) => a + t.amount, 0), count: waitingAll.length },
  };
}
