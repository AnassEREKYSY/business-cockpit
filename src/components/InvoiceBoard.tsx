import { fmtDate, fmtMonth, isoDate, money, pct } from '../lib/format';
import { locale, t, tn } from '../lib/i18n';
import { cashByMonth, yearSummary, type Invoice } from '../lib/invoices';
import { periodLabel as periodText } from '../lib/reminderText';
import { periodRows } from '../lib/urssaf';
import { effectiveTax, vatRows } from '../lib/vat';
import type { AppData } from '../types';

/*
 * The business year at a glance, the way you count it:
 *   1. four numbers: invoiced, cashed in, still waiting, net in your pocket;
 *   2. every invoice on one line: month of work → invoice date → payment(s), on a time line;
 *   3. money in, month by month, each colour one invoice (so a month with two payments is obvious);
 *   4. URSSAF by quarter and VAT, from the same figures.
 */

// Jan → Dec, neighbours clearly different.
const PALETTE = ['#4b5bd6', '#c2417a', '#1b98a6', '#d9822b', '#d6457e', '#159aa8', '#7d8f1f', '#8b5cf6', '#2f6fd1', '#b45309', '#10a36f', '#e0a100'];
/** One colour per month of work, the same everywhere on the page. */
export const invoiceColor = (inv: Pick<Invoice, 'workMonth'>) => PALETTE[(Number(inv.workMonth.slice(5, 7)) - 1 + 12) % 12];

const cents = (n: number, cur: string) => {
  try {
    return new Intl.NumberFormat(locale(), { style: 'currency', currency: cur || 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  } catch {
    return n.toFixed(2);
  }
};
/** "Octobre" / "Octobre 2026" (full month name). */
const monthName = (k: string, withYear = false) => {
  const [y, mo] = k.split('-').map(Number);
  const s = new Date(y, mo - 1, 1).toLocaleDateString(locale(), withYear ? { month: 'long', year: 'numeric' } : { month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
/** "Oct", "Juin", "Sept" for tight places. */
const monthShort = (k: string) => {
  const s = fmtMonth(k);
  return (s.charAt(0).toUpperCase() + s.slice(1)).replace(/\.$/, '');
};
const parse = (d: string) => Date.parse(d + 'T12:00:00');
const dayShort = (d: string) => fmtDate(d, true);

/* ---------- 1. The year in four numbers ---------- */

export function YearKpis({ data, list, year }: { data: AppData; list: Invoice[]; year: string }) {
  const cur = data.profile.currency || 'EUR';
  const m = (n: number) => money(n, cur);
  const s = yearSummary(data, list, year);
  const nextDue = list.filter((i) => i.status !== 'paid').map((i) => i.due).filter(Boolean).sort()[0];
  return (
    <div className="ykpis">
      <div className="ykpi ykpi-inv">
        <span className="ykpi-k">{t('Invoiced in {year}', { year })}</span>
        <b className="ykpi-v">{m(s.invoiced.ttc)}</b>
        <span className="ykpi-s">{t('{ht} excl. tax + {vat} VAT', { ht: m(s.invoiced.ht), vat: m(s.invoiced.vat) })}</span>
        <span className="ykpi-s">{tn(s.invoiced.count, '{n} invoice, by month of work', '{n} invoices, by month of work')}</span>
      </div>
      <div className="ykpi ykpi-cash">
        <span className="ykpi-k">{t('Cashed in in {year}', { year })}</span>
        <b className="ykpi-v">{m(s.cashed.ttc)}</b>
        <span className="ykpi-s">{t('{ht} excl. tax + {vat} VAT', { ht: m(s.cashed.ht), vat: m(s.cashed.vat) })}</span>
        <span className="ykpi-s">{t('Money that reached your account')}</span>
      </div>
      <div className={'ykpi ykpi-wait' + (s.waiting.late ? ' late' : '')}>
        <span className="ykpi-k">{t('Still to receive')}</span>
        <b className="ykpi-v">{m(s.waiting.ttc)}</b>
        <span className="ykpi-s">{s.waiting.count ? tn(s.waiting.count, '{n} invoice waiting', '{n} invoices waiting') : t('Everything is paid')}</span>
        {nextDue && <span className="ykpi-s">{s.waiting.late ? tn(s.waiting.late, '{n} late', '{n} late') : t('Expected by {date}', { date: fmtDate(nextDue) })}</span>}
      </div>
      <div className="ykpi ykpi-net">
        <span className="ykpi-k">{t('Net in your pocket')}</span>
        <b className="ykpi-v">{m(s.cashed.net)}</b>
        <span className="ykpi-s">{t('Cashed in excl. tax − {amount} URSSAF, CFP and income tax', { amount: m(s.cashed.contrib) })}</span>
        <span className="ykpi-s">{t('VAT is not yours: {amount} to pay back', { amount: m(s.cashed.vat) })}</span>
      </div>
    </div>
  );
}

/* ---------- 2. Every invoice on a time line ---------- */

export function InvoiceJourney({ data, list, year, onEdit }: { data: AppData; list: Invoice[]; year: string; onEdit: (id: string) => void }) {
  const cur = data.profile.currency || 'EUR';
  const today = isoDate();
  const rows = list
    .filter((i) => i.workMonth.startsWith(year) || i.payments.some((p) => p.date.startsWith(year)))
    .sort((a, b) => a.workMonth.localeCompare(b.workMonth) || a.issued.localeCompare(b.issued));
  if (!rows.length) {
    return (
      <div className="card">
        <div className="card-title">{t('Your invoices')}</div>
        <div className="small">{t('No invoice in {year}. Add one with "+ Add a transaction" (type Revenue).', { year })}</div>
      </div>
    );
  }
  // Time axis: from the first month of work to the last payment or due date.
  const starts = rows.map((i) => `${i.workMonth}-01`);
  const ends = rows.flatMap((i) => [i.issued, ...i.payments.map((p) => p.date), i.status !== 'paid' ? i.due || today : i.issued]);
  const a0 = starts.sort()[0];
  const lastEnd = ends.sort().pop() ?? today;
  const [ly, lm] = lastEnd.split('-').map(Number);
  const a1 = lm === 12 ? `${ly + 1}-01-01` : `${ly}-${String(lm + 1).padStart(2, '0')}-01`;
  const span = parse(a1) - parse(a0);
  const x = (d: string) => `${Math.max(0, Math.min(100, ((parse(d) - parse(a0)) / span) * 100))}%`;
  const ticks: string[] = [];
  for (let k = a0.slice(0, 7); `${k}-01` < a1; ) {
    ticks.push(k);
    const [y, mo] = k.split('-').map(Number);
    k = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  }
  const tot = rows.reduce((a, i) => ({ ht: a.ht + i.ht, vat: a.vat + i.vat, ttc: a.ttc + i.ttc }), { ht: 0, vat: 0, ttc: 0 });
  const todayIn = today >= a0 && today < a1;

  return (
    <div className="card journey" style={{ gap: '0.875rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('Your invoices, month by month')}</div>
          <div className="small">{t('One line per month of work: ○ invoice sent, ● money received. Click a line to change it.')}</div>
        </div>
      </div>
      <div className="journey-wrap">
        <div className="jrow jhead">
          <span>{t('Month of work')}</span>
          <span className="jtrack-head">
            {ticks.map((k) => (
              <i key={k} style={{ left: x(`${k}-01`), width: `${(100 / ticks.length).toFixed(3)}%` }}>{monthShort(k)}</i>
            ))}
          </span>
          <span>{t('Received')}</span>
          <span className="r">{t('Excl. tax')}</span>
          <span className="r">{t('VAT')}</span>
          <span className="r">{t('Incl. tax')}</span>
        </div>
        {rows.map((i) => {
          const color = invoiceColor(i);
          const last = i.payments[i.payments.length - 1]?.date;
          const endLine = i.status === 'paid' ? last : i.due && i.due > today ? i.due : today;
          return (
            <button type="button" key={i.key} className={'jrow jline status-' + i.status} onClick={() => onEdit(i.ids[0])} style={{ ['--inv' as string]: color }}>
              <span className="jwho">
                <i className="jswatch" />
                <span>
                  <b>{monthName(i.workMonth, i.workMonth.slice(0, 4) !== year)}</b>
                  <span className="small">{i.number ? t('Invoice {n}', { n: i.number }) : i.label} · {t('sent {date}', { date: dayShort(i.issued) })}</span>
                </span>
              </span>
              <span className="jtrack" aria-hidden="true">
                {ticks.map((k) => <em key={k} style={{ left: x(`${k}-01`) }} />)}
                {todayIn && <s className="jtoday" style={{ left: x(today) }} />}
                <span className="jwork" style={{ left: x(`${i.workMonth}-01`), width: `calc(${x(i.issued)} - ${x(`${i.workMonth}-01`)})` }} />
                <span className={'jbar' + (i.status === 'paid' ? '' : ' wait')} style={{ left: x(i.issued), width: `calc(${x(endLine)} - ${x(i.issued)})` }} />
                <span className="jdot sent" style={{ left: x(i.issued) }} title={t('Invoice sent {date}', { date: fmtDate(i.issued) })} />
                {i.payments.map((p) => <span key={p.id} className="jdot paid" style={{ left: x(p.date) }} title={t('Received {date}: {amount}', { date: fmtDate(p.date), amount: cents(p.ht + p.vat, cur) })} />)}
                {i.status !== 'paid' && i.due && <span className="jdot due" style={{ left: x(i.due) }} title={t('Due {date}', { date: fmtDate(i.due) })} />}
              </span>
              <span className="jpaid">
                {i.status === 'paid' ? (
                  <>
                    <b>{i.payments.map((p) => dayShort(p.date)).join(' + ')}</b>
                    <span className="small">{i.delay !== null ? tn(i.delay, '{n} day after the invoice', '{n} days after the invoice') : ''}</span>
                  </>
                ) : (
                  <>
                    <b className={i.status === 'late' ? 'late' : 'wait'}>{i.status === 'late' ? t('Late') : i.status === 'partial' ? t('Partly paid') : t('Waiting')}</b>
                    <span className="small">{i.due ? t('due {date}', { date: dayShort(i.due) }) : ''}</span>
                  </>
                )}
              </span>
              <span className="r num">{cents(i.ht, cur)}</span>
              <span className="r num">{i.vat ? <>{cents(i.vat, cur)}<span className="small" style={{ display: 'block' }}>{pct(i.vatRate)}</span></> : <span className="muted">—</span>}</span>
              <span className="r num"><b>{cents(i.ttc, cur)}</b></span>
            </button>
          );
        })}
        <div className="jrow jtotal">
          <span>{tn(rows.length, '{n} invoice', '{n} invoices')}</span>
          <span />
          <span />
          <span className="r num">{cents(tot.ht, cur)}</span>
          <span className="r num">{cents(tot.vat, cur)}</span>
          <span className="r num">{cents(tot.ttc, cur)}</span>
        </div>
      </div>
    </div>
  );
}

/* ---------- 3. Money in, month by month ---------- */

export function CashChart({ data, list, year }: { data: AppData; list: Invoice[]; year: string }) {
  const cur = data.profile.currency || 'EUR';
  const months = cashByMonth(list, year);
  if (!months.length) return null;
  const max = Math.max(1, ...months.map((x) => x.total));
  const k = (n: number) => {
    try {
      return new Intl.NumberFormat(locale(), { style: 'currency', currency: cur, notation: 'compact', maximumFractionDigits: 1 }).format(n);
    } catch {
      return String(Math.round(n));
    }
  };
  const thisMonth = isoDate().slice(0, 7);
  return (
    <div className="card cashchart" style={{ gap: '1rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('Money in, month by month')}</div>
          <div className="small">{t('Each colour is one invoice (its month of work). Striped: expected, not received yet. Amounts incl. VAT.')}</div>
        </div>
      </div>
      <div className="cbars" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
        {months.map((mo) => (
          <div key={mo.month} className={'cbar' + (mo.month === thisMonth ? ' now' : '')} title={mo.parts.map((p) => `${monthName(p.inv.workMonth)} : ${cents(p.ht + p.vat, cur)}${p.expected ? ` (${t('expected')})` : ''}`).join('\n') || t('Nothing received')}>
            <span className="cbar-v">{mo.total ? k(mo.total) : ''}</span>
            <div className="cbar-stack" style={{ height: `${(mo.total / max) * 100}%` }}>
              {mo.parts.map((p, i) => (
                <span key={i} className={'cseg' + (p.expected ? ' expected' : '')} style={{ flexGrow: p.ht + p.vat, ['--inv' as string]: invoiceColor(p.inv) }}>
                  {(p.ht + p.vat) / max > 0.12 && <em>{monthShort(p.inv.workMonth)}</em>}
                </span>
              ))}
            </div>
            <span className="cbar-k">{monthShort(mo.month)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- 4. URSSAF by quarter, and VAT ---------- */

export function UrssafYear({ data, list, year }: { data: AppData; list: Invoice[]; year: string }) {
  const cur = data.profile.currency || 'EUR';
  const today = isoDate();
  const rows = periodRows(data, today).filter((r) => r.end.startsWith(year) && r.status !== 'upcoming');
  const of = (start: string, end: string) => list.filter((i) => i.payments.some((p) => p.date >= start && p.date <= end));
  return (
    <div className="card" style={{ gap: '0.75rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('URSSAF {year}', { year })}</div>
          <div className="small">{t('Declared on what you cashed in during each quarter, not on what you invoiced.')}</div>
        </div>
      </div>
      <div className="qlist">
        {rows.map((r) => {
          const paid = r.payment;
          const due = paid ? paid.amount : r.estimate.total;
          const chip = paid ? <span className="pay-chip paid">{t('Paid {date}', { date: dayShort(paid.paidOn || r.deadline) })}</span>
            : r.status === 'late' ? <span className="pay-chip late">{t('Late')}</span>
              : r.status === 'due' ? <span className="pay-chip waiting">{t('To pay by {date}', { date: dayShort(r.deadline) })}</span>
                : <span className="pay-chip">{t('In progress · due {date}', { date: dayShort(r.deadline) })}</span>;
          return (
            <div key={r.end} className="qrow">
              <div className="qmain">
                <b>{periodText(r)}</b>
                <span className="qinv">
                  {of(r.start, r.end).map((i) => <i key={i.key} style={{ ['--inv' as string]: invoiceColor(i) }}>{monthShort(i.workMonth)}</i>)}
                  {!of(r.start, r.end).length && <span className="small">{t('Nothing received')}</span>}
                </span>
              </div>
              <div className="qnum">
                <span className="small">{t('Cashed in {amount}', { amount: money(r.estimate.gross, cur) })}</span>
                <b>{cents(due, cur)}</b>
                {chip}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function VatYear({ data, list, year }: { data: AppData; list: Invoice[]; year: string }) {
  const cur = data.profile.currency || 'EUR';
  const today = isoDate();
  const v = effectiveTax(data, today).vat;
  const rows = vatRows(data, today).filter((r) => r.end.startsWith(year) || r.start.startsWith(year));
  const withVat = list.filter((i) => i.vat > 0 && (i.workMonth.startsWith(year) || i.issued.startsWith(year)));
  if (!v.from) {
    return (
      <div className="card" style={{ gap: '0.5rem' }}>
        <div className="card-title">{t('VAT')}</div>
        <div className="small">{t('VAT franchise: no VAT on your invoices yet.')}</div>
      </div>
    );
  }
  return (
    <div className="card vat-year" style={{ gap: '0.75rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('VAT')}</div>
          <div className="small">{t('{rate} on invoices for work from {date}. Due when the money comes in.', { rate: pct(v.rate), date: fmtDate(v.from) })}</div>
        </div>
      </div>
      {withVat.length > 0 && (
        <div className="qlist">
          {withVat.map((i) => (
            <div key={i.key} className="qrow">
              <div className="qmain">
                <b><i className="jswatch" style={{ ['--inv' as string]: invoiceColor(i) }} />{monthName(i.workMonth, true)}</b>
                <span className="small">{i.number ? t('Invoice {n}', { n: i.number }) : i.label} · {t('{ht} excl. tax', { ht: cents(i.ht, cur) })}</span>
              </div>
              <div className="qnum">
                <span className="small">{i.status === 'paid' ? t('Received {date}', { date: dayShort(i.payments[i.payments.length - 1].date) }) : t('Not received yet')}</span>
                <b>{cents(i.vat, cur)}</b>
              </div>
            </div>
          ))}
        </div>
      )}
      {rows.map((r) => (
        <div key={r.end} className={'vat-decl status-' + r.status}>
          <div>
            <b>{r.form === 'CA12' ? t('Yearly VAT return (CA12) for {period}', { period: periodText(r) }) : t('VAT return (CA3) for {period}', { period: periodText(r) })}</b>
            <span className="small">{r.status === 'paid' ? t('Paid') : t('To file and pay by {date}', { date: fmtDate(r.deadline) })}{r.status === 'open' ? ` · ${t('period still running')}` : ''}</span>
          </div>
          <div className="r">
            <span className="small">{t('VAT received so far')}</span>
            <b>{cents(r.payment ? r.payment.amount : r.collected.vat, cur)}</b>
          </div>
        </div>
      ))}
      <div className="small">{t('2026: régime simplifié, one yearly return. From 1 January 2027: régime réel normal, a CA3 return during the year (check monthly or quarterly in your espace professionnel).')}</div>
    </div>
  );
}
