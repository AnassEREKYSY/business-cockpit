import type { Notice, Reminder } from './reminders.js';
import { fmtDate, fmtMonth, money } from './format.js';
import { t, tn } from './i18n.js';

/* Words for reminders, in the app and in emails (the server sets the language before calling). */

/** "Oct – Dec 2026", "Nov 2026", or "1 Nov – 31 Dec 2026" for an uneven period. */
export function periodLabel(p: { start: string; end: string }) {
  const sm = p.start.slice(0, 7);
  const em = p.end.slice(0, 7);
  const fullStart = p.start.endsWith('-01');
  if (sm === em && fullStart) return fmtMonth(sm, true);
  const y = p.end.slice(0, 4);
  const from = fullStart ? fmtMonth(sm) + (p.start.slice(0, 4) !== y ? ` ${p.start.slice(0, 4)}` : '') : fmtDate(p.start, p.start.slice(0, 4) === y);
  return `${from} – ${fmtMonth(em)} ${y}`;
}

/** Short title of a reminder. */
export function titleOf(r: Reminder): string {
  const period = r.start && r.end ? periodLabel({ start: r.start, end: r.end }) : '';
  switch (r.kind) {
    case 'urssaf':
      return t('URSSAF declaration · {period}', { period });
    case 'vat':
      return r.form === 'CA12' ? t('VAT return (CA12) · {period}', { period }) : t('VAT return (CA3) · {period}', { period });
    case 'invoice':
      return t('Unpaid invoice · {label}', { label: r.label });
    case 'tax':
      return r.label;
    case 'income':
      return t('Income tax return (income {year})', { year: r.label });
    case 'micro':
      return r.pct === 100 ? t('Micro-entreprise ceiling exceeded') : t('{p} % of the micro-entreprise ceiling', { p: r.pct ?? 0 });
    case 'vat-limit':
      return r.pct === 100 ? t('VAT threshold exceeded: VAT is now due') : t('{p} % of the VAT threshold', { p: r.pct ?? 0 });
    case 'acre':
      return t('End of ACRE');
    case 'cfe':
      return t('CFE {year} (business property tax)', { year: r.label });
  }
}

/** When it is due, in words. */
export function whenOf(n: Pick<Notice, 'deadline' | 'daysLeft' | 'once'>): string {
  if (n.once) return fmtDate(n.deadline);
  if (n.daysLeft < 0) return tn(-n.daysLeft, '{n} day late', '{n} days late') + ' · ' + fmtDate(n.deadline);
  if (n.daysLeft === 0) return t('Last day today');
  if (n.daysLeft === 1) return t('Last day tomorrow') + ' · ' + fmtDate(n.deadline);
  return tn(n.daysLeft, '{n} day left', '{n} days left') + ' · ' + t('until {date}', { date: fmtDate(n.deadline) });
}

/** One sentence: what to do. */
export function bodyOf(r: Reminder, currency: string): string {
  const m = (x: number) => money(x, currency);
  switch (r.kind) {
    case 'urssaf':
      return r.amount
        ? t('Declare your revenue and pay about {amount} on autoentrepreneur.urssaf.fr.', { amount: m(r.amount) })
        : t('Declare your revenue on autoentrepreneur.urssaf.fr, even if it is 0.');
    case 'vat':
      return r.amount
        ? t('Declare and pay about {amount} of VAT collected, minus the VAT on your purchases, in your espace professionnel on impots.gouv.fr.', { amount: m(r.amount) })
        : t('File your VAT return in your espace professionnel on impots.gouv.fr, even if nothing is due.');
    case 'invoice':
      return t('{amount} not received yet. Send the client a reminder, then mark it paid in Cockpit.', { amount: m(r.amount) });
    case 'tax':
      return r.amount ? t('About {amount} to pay. Mark it paid in Taxes once done.', { amount: m(r.amount) }) : t('Check the amount on your tax notice, then mark it paid in Taxes.');
    case 'income':
      return t('Declare your income on impots.gouv.fr, with your micro-entreprise turnover (form 2042-C-PRO). The deadline depends on your département: check it on impots.gouv.fr.');
    case 'micro':
      return r.pct === 100
        ? t('Your turnover this year is over {limit}. Two years in a row over the ceiling end the micro-entreprise regime.', { limit: m(r.limit ?? 0) })
        : t('Your turnover this year has reached {p} % of the {limit} ceiling.', { p: r.pct ?? 0, limit: m(r.limit ?? 0) });
    case 'vat-limit':
      return r.pct === 100
        ? t('Your turnover went over {limit}: invoices from that day carry VAT. Cockpit adds it from that date. Tell your tax office (SIE) and add VAT to your invoices.', { limit: m(r.limit ?? 0) })
        : t('Your turnover this year has reached {p} % of the {limit} VAT threshold.', { p: r.pct ?? 0, limit: m(r.limit ?? 0) });
    case 'acre':
      return t('From the next day your URSSAF contributions go back to the full rate: about twice as much on each euro cashed in. Keep more aside.');
    case 'cfe':
      return t('The notice is in your espace professionnel on impots.gouv.fr from mid-November. No CFE the year the business starts. Add it in Taxes once you know the amount.');
  }
}

/** Link to act on it, outside Cockpit. */
export function linkOf(r: Reminder): string {
  if (r.kind === 'urssaf' || r.kind === 'micro' || r.kind === 'acre') return 'https://autoentrepreneur.urssaf.fr';
  if (r.kind === 'cfe') return 'https://www.impots.gouv.fr/professionnel';
  if (r.kind === 'vat' || r.kind === 'income' || r.kind === 'tax' || r.kind === 'vat-limit') return 'https://www.impots.gouv.fr/professionnel';
  return '';
}
