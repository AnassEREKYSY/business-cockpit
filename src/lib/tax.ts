import type { BusinessInfo, NotifySettings, TaxActivity, TaxSettings, Txn, VatSettings } from '../types.js';

/*
 * Micro-entreprise (France) contributions on revenue, 2026 rates, as % of what is cashed in:
 *   - social contributions (URSSAF), halved during ACRE for businesses started before 1 July 2026
 *     (ACRE runs to the end of the 3rd calendar quarter after the start quarter),
 *   - contribution à la formation professionnelle (CFP),
 *   - versement libératoire de l'impôt sur le revenu (optional).
 * Every value stays editable in Data & profile: rates change every year.
 */
export const TAX_PRESETS: Record<Exclude<TaxActivity, 'custom'>, { label: string; social: number; acre: number; cfp: number; vl: number }> = {
  bic_services: { label: 'BIC · services (prestations de services)', social: 21.2, acre: 10.6, cfp: 0.1, vl: 1.7 },
  bnc: { label: 'BNC · professions libérales (SSI)', social: 25.6, acre: 12.8, cfp: 0.2, vl: 2.2 },
  bic_sales: { label: 'BIC · sales of goods (vente)', social: 12.3, acre: 6.2, cfp: 0.1, vl: 1.0 },
};

export const DEFAULT_VAT: VatSettings = { auto: true, from: '', rate: 20, basis: 'cash', day: 19, monthly: false };
export const DEFAULT_NOTIFY: NotifySettings = { email: true, every: 7, term: 30, dept: '', to: '' };
export const DEFAULT_BUSINESS: BusinessInfo = { title: '', siren: '', siret: '', vatNumber: '', ape: '', address: '' };

/** BNC (profession libérale non réglementée), started in April 2026 with ACRE (50 %, to 31 March 2027) and the versement libératoire. */
export const DEFAULT_TAX: TaxSettings = {
  activity: 'bnc', start: '2026-04-01', acreUntil: '2027-03-31', ...pick(TAX_PRESETS.bnc), period: 'quarter', firstEnd: '',
  vat: { ...DEFAULT_VAT }, notify: { ...DEFAULT_NOTIFY }, business: { ...DEFAULT_BUSINESS },
};

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const rate = (v: unknown, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 1000) / 1000 : fallback;
};
const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};
const ACTIVITIES = ['bic_services', 'bnc', 'bic_sales', 'custom'];

/** Tax settings with every field filled and a fixed key order (the sync compares them as JSON). */
export function normalizeTax(v: unknown): TaxSettings {
  const t = (v && typeof v === 'object' ? v : {}) as Partial<TaxSettings>;
  const d = DEFAULT_TAX;
  const vat = (t.vat && typeof t.vat === 'object' ? t.vat : {}) as Partial<VatSettings>;
  const n = (t.notify && typeof t.notify === 'object' ? t.notify : {}) as Partial<NotifySettings>;
  const b = (t.business && typeof t.business === 'object' ? t.business : {}) as Partial<BusinessInfo>;
  const txt = (v: unknown, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
  return {
    activity: ACTIVITIES.includes(t.activity as string) ? (t.activity as TaxSettings['activity']) : d.activity,
    start: t.start === '' ? '' : isDay(t.start) ? t.start : d.start,
    acreUntil: t.acreUntil === '' ? '' : isDay(t.acreUntil) ? t.acreUntil : d.acreUntil,
    social: rate(t.social, d.social), acre: rate(t.acre, d.acre), cfp: rate(t.cfp, d.cfp), vl: rate(t.vl, d.vl),
    period: t.period === 'month' ? 'month' : 'quarter', firstEnd: isDay(t.firstEnd) ? t.firstEnd : '',
    vat: {
      auto: vat.auto !== false,
      from: isDay(vat.from) ? vat.from : '',
      rate: rate(vat.rate, DEFAULT_VAT.rate),
      basis: vat.basis === 'invoice' ? 'invoice' : 'cash',
      day: int(vat.day, 1, 28, DEFAULT_VAT.day),
      monthly: vat.monthly === true,
    },
    notify: {
      email: n.email !== false,
      every: int(n.every, 1, 31, DEFAULT_NOTIFY.every),
      term: int(n.term, 0, 120, DEFAULT_NOTIFY.term),
      dept: typeof n.dept === 'string' ? n.dept.trim().toUpperCase().slice(0, 3) : '',
      to: typeof n.to === 'string' ? n.to.trim().slice(0, 200) : '',
    },
    business: {
      title: txt(b.title), siren: txt(b.siren, 20), siret: txt(b.siret, 30), vatNumber: txt(b.vatNumber, 20), ape: txt(b.ape, 10), address: txt(b.address, 200),
    },
  };
}

function pick(p: { social: number; acre: number; cfp: number; vl: number }) {
  return { social: p.social, acre: p.acre, cfp: p.cfp, vl: p.vl };
}

/** Last day of ACRE for a start date: end of the 3rd calendar quarter after the start quarter. */
export function acreEnd(start: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return '';
  const [y, m] = start.split('-').map(Number);
  const q = Math.floor((m - 1) / 3); // 0..3
  const endQ = q + 3; // 3 full quarters after the start quarter
  const ey = y + Math.floor(endQ / 4);
  const eq = endQ % 4;
  const lastMonth = eq * 3 + 3;
  const lastDay = new Date(ey, lastMonth, 0).getDate();
  return `${ey}-${String(lastMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

/** Revenue categories that are business turnover (taxed). Trading, investments and rents are not. */
const UNTAXED = new Set(['Trading', 'Investment', 'Real estate']);
export const isTaxable = (t: Pick<Txn, 'type' | 'category'>) => t.type === 'revenue' && !UNTAXED.has(t.category);

export type TaxRate = { social: number; cfp: number; vl: number; total: number; acre: boolean };

/** Rates that apply to revenue cashed in on `date`. */
export function rateOn(tax: TaxSettings, date: string): TaxRate {
  const acre = !!tax.acreUntil && date <= tax.acreUntil && (!tax.start || date >= tax.start);
  const social = acre ? tax.acre : tax.social;
  return { social, cfp: tax.cfp, vl: tax.vl, total: social + tax.cfp + tax.vl, acre };
}

export type TaxBreakdown = { gross: number; social: number; cfp: number; vl: number; total: number; net: number };

/** Taxes on a list of transactions: only taxable revenue counts. */
export function taxesOn(list: Txn[], tax: TaxSettings): TaxBreakdown {
  const out = { gross: 0, social: 0, cfp: 0, vl: 0, total: 0, net: 0 };
  for (const t of list) {
    if (!isTaxable(t)) continue;
    const r = rateOn(tax, t.date);
    out.gross += t.amount;
    out.social += (t.amount * r.social) / 100;
    out.cfp += (t.amount * r.cfp) / 100;
    out.vl += (t.amount * r.vl) / 100;
  }
  out.total = out.social + out.cfp + out.vl;
  out.net = out.gross - out.total;
  return out;
}

/** Tax on one revenue line (0 when not taxable). */
export const taxOf = (t: Pick<Txn, 'type' | 'category' | 'date' | 'amount'>, tax: TaxSettings) =>
  isTaxable(t) ? (t.amount * rateOn(tax, t.date).total) / 100 : 0;
