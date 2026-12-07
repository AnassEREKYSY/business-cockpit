import { useState } from 'react';
import { fmtDate, fmtMonth, pct } from '../lib/format';
import { Seg } from './ui';
import { locale, t, tn } from '../lib/i18n';
import { wallets, type Wallet, type WalletLine } from '../lib/wallet';
import { invoiceNumber } from '../lib/invoices';
import type { AppData, Txn } from '../types';

/* Two digital wallets: what you invoiced, and what actually reached your account. */

const IconChip = () => (
  <svg className="wallet-chip" viewBox="0 0 34 26" aria-hidden="true">
    <rect x="0.5" y="0.5" width="33" height="25" rx="5" />
    <path d="M0.5 9h10M0.5 17h10M23.5 9h10M23.5 17h10M11 0.5v25M23 0.5v25M11 13h12" />
  </svg>
);

function useMoney(cur: string) {
  return (n: number, cents = false) => {
    try {
      return new Intl.NumberFormat(locale(), { style: 'currency', currency: cur || 'EUR', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }).format(n);
    } catch {
      return `${Math.round(n)} ${cur}`;
    }
  };
}

function WalletCard({ kind, w, cur, onEdit }: { kind: 'invoiced' | 'cashed'; w: Wallet; cur: string; onEdit: (id: string) => void }) {
  const m = useMoney(cur);
  const [open, setOpen] = useState(false);
  const share = (x: number) => (w.ttc > 0 ? `${Math.max(0, (x / w.ttc) * 100)}%` : '0%');
  const isCash = kind === 'cashed';
  const empty = w.lines.length === 0;
  return (
    <div className={'wallet wallet-' + kind}>
      <div className="wallet-card">
        <div className="wallet-top">
          <IconChip />
          <span className="wallet-k">{isCash ? t('Cashed in') : t('Invoiced')}</span>
          <span className="wallet-count">{tn(new Set(w.lines.map((l) => invoiceNumber(l.label) || l.id)).size, '{n} invoice', '{n} invoices')}</span>
        </div>
        <div className="wallet-total">
          <span>{isCash ? t('Received on your account, incl. VAT') : t('Invoiced to clients, incl. VAT')}</span>
          <b>{m(w.ttc)}</b>
        </div>
        <div className="wallet-sub">
          <div><span>{t('Gross excl. tax')}</span><b>{m(w.ht)}</b></div>
          <div><span>{t('Net for you')}</span><b>{m(w.net)}</b></div>
          <div><span>{t('To set aside')}</span><b>{m(w.keep)}</b></div>
        </div>
        <div className="wallet-bar" aria-hidden="true">
          <span className="seg-net" style={{ width: share(w.net) }} />
          <span className="seg-urssaf" style={{ width: share(w.social + w.cfp) }} />
          <span className="seg-vl" style={{ width: share(w.vl) }} />
          <span className="seg-vat" style={{ width: share(w.vat) }} />
        </div>
      </div>

      <div className="wallet-rows">
        <div className="wrow"><span>{t('Gross excl. tax (HT)')}</span><b>{m(w.ht, true)}</b></div>
        <div className="wrow add"><span><i className="wdot vat" />{t('VAT collected')}{w.vat > 0 ? <em>{w.vatBase < w.ht - 0.5 ? t('{p} on {amount}', { p: pct(w.vatRate), amount: m(w.vatBase) }) : pct(w.vatRate)}</em> : null}</span><span>+ {m(w.vat, true)}</span></div>
        <div className="wrow sum"><span>{isCash ? t('Received incl. VAT (TTC)') : t('Invoiced incl. VAT (TTC)')}</span><b>{m(w.ttc, true)}</b></div>
        <div className="wrow sub"><span><i className="wdot urssaf" />{t('URSSAF social contributions')}<em>{pct(w.rates.social)}{w.acre ? ' · ACRE' : ''}</em></span><span>− {m(w.social, true)}</span></div>
        <div className="wrow sub"><span><i className="wdot urssaf" />{t('Training contribution (CFP)')}<em>{pct(w.rates.cfp)}</em></span><span>− {m(w.cfp, true)}</span></div>
        {w.vl > 0 && <div className="wrow sub"><span><i className="wdot vl" />{t('Income tax (versement libératoire)')}<em>{pct(w.rates.vl)}</em></span><span>− {m(w.vl, true)}</span></div>}
        <div className="wrow net"><span><i className="wdot net" />{t('Net in your pocket')}</span><b>{m(w.net, true)}</b></div>
        <div className="wrow keep"><span>{t('Not yours: VAT + contributions to set aside')}</span><b>{m(w.keep, true)}</b></div>
        {w.untaxed > 0 && <div className="small">{t('{amount} of trading, investment or rental income: no contributions on it.', { amount: m(w.untaxed) })}</div>}
      </div>

      <button type="button" className="wallet-toggle" onClick={() => setOpen(!open)} aria-expanded={open} disabled={empty}>
        <span>{empty ? (isCash ? t('Nothing received in this period') : t('Nothing invoiced in this period')) : open ? t('Hide the details') : tn(w.lines.length, 'See the {n} invoice', 'See the {n} invoices')}</span>
        {!empty && <span className={'wallet-caret' + (open ? ' up' : '')}>⌄</span>}
      </button>
      {open && (
        <div className="wallet-lines">
          {w.lines.map((l) => <WalletRow key={l.id + (l.cashedOn || '')} l={l} cur={cur} isCash={isCash} onEdit={onEdit} />)}
        </div>
      )}
    </div>
  );
}

function WalletRow({ l, cur, isCash, onEdit }: { l: WalletLine; cur: string; isCash: boolean; onEdit: (id: string) => void }) {
  const m = useMoney(cur);
  const year = String(new Date().getFullYear());
  const d = (s: string) => fmtDate(s, s.slice(0, 4) === year);
  const chip = l.status === 'paid'
    ? <span className="pay-chip paid">{isCash ? t('Invoiced {date}', { date: d(l.invoiced) }) : t('Received {date}', { date: d(l.cashedOn) })}</span>
    : l.status === 'late' ? <span className="pay-chip late">{t('Late · due {date}', { date: d(l.due) })}</span>
      : <span className="pay-chip waiting">{l.due ? t('Due {date}', { date: d(l.due) }) : t('Waiting')}</span>;
  return (
    <button type="button" className="wline" onClick={() => !l.recurring && onEdit(l.id)} disabled={l.recurring} title={l.recurring ? t('Recurring item') : t('Edit this invoice')}>
      <span className="wline-date">{d(isCash ? l.cashedOn : l.invoiced)}</span>
      <span className="wline-main">
        <b className="ellipsis">{l.label}</b>
        {chip}
      </span>
      <span className="wline-amounts">
        <b>{m(l.ht + l.vat, true)}</b>
        <span>{t('{ht} excl. tax', { ht: m(l.ht, true) })}{l.vat ? ` · ${t('VAT')} ${m(l.vat, true)}` : ''}</span>
      </span>
    </button>
  );
}

type Scope = 'year' | 'period' | 'all';
const SCOPE_KEY = 'cockpit.walletScope';

export function Wallets({ data, txns, from, to, label, first, onEdit }: { data: AppData; txns: Txn[]; from: string; to: string; label: string; first: string; onEdit: (id: string) => void }) {
  const cur = data.profile.currency || 'EUR';
  const m = useMoney(cur);
  // The wallets have their own range: the year so far by default, so they are never empty for nothing.
  const [scope, setScopeState] = useState<Scope>(() => {
    try {
      const v = localStorage.getItem(SCOPE_KEY);
      return v === 'period' || v === 'all' ? v : 'year';
    } catch {
      return 'year';
    }
  });
  const setScope = (s: Scope) => {
    setScopeState(s);
    try {
      localStorage.setItem(SCOPE_KEY, s);
    } catch {
      /* not remembered */
    }
  };
  const year = to.slice(0, 4);
  const range = scope === 'year' ? { from: `${year}-01`, to, label: to.slice(5) === '12' ? year : t('{year}, January to {month}', { year, month: fmtMonth(to) }) }
    : scope === 'all' ? { from: first, to, label: t('Since the start') }
      : { from, to, label };
  const w = wallets(data, txns, range.from, range.to);
  const gap = w.invoiced.ttc - w.cashed.ttc;
  return (
    <section className="wallets">
      <div className="wallets-head">
        <div>
          <div className="card-title">{t('Your wallets')}</div>
          <div className="small">{t('{period} · invoices count on their invoice date, money on the day it reached your account.', { period: range.label })}</div>
          <div style={{ marginTop: '0.5rem' }}>
            <Seg label={t('Wallet range')} value={scope} onChange={setScope} options={[['year', t('Year {year}', { year })], ['period', t('Period shown')], ['all', t('Since the start')]]} />
          </div>
        </div>
        <div className={'wallets-gap' + (w.waiting.late ? ' late' : '')}>
          {w.waiting.count > 0 ? (
            <>
              <span>{t('Invoiced, not received yet')}</span>
              <b>{m(w.waiting.ttc)}</b>
              <span className="small">{tn(w.waiting.count, '{n} invoice', '{n} invoices')}{w.waiting.late ? ` · ${tn(w.waiting.late, '{n} late', '{n} late')}` : ''}</span>
            </>
          ) : w.waitingAll.count > 0 ? (
            <>
              <span>{t('Still to receive (earlier invoices)')}</span>
              <b>{m(w.waitingAll.ht)}</b>
              <span className="small">{tn(w.waitingAll.count, '{n} invoice', '{n} invoices')} · {t('excl. tax')}</span>
            </>
          ) : (
            <>
              <span>{gap > 0.5 ? t('Gap invoiced − received') : t('Everything invoiced is received')}</span>
              <b>{gap > 0.5 ? m(gap) : '✓'}</b>
            </>
          )}
        </div>
      </div>
      <div className="wallets-grid">
        <WalletCard kind="invoiced" w={w.invoiced} cur={cur} onEdit={onEdit} />
        <WalletCard kind="cashed" w={w.cashed} cur={cur} onEdit={onEdit} />
      </div>
      <div className="wallets-legend small">
        <span><i className="wdot net" />{t('Net')}</span>
        <span><i className="wdot urssaf" />{t('URSSAF & CFP')}</span>
        <span><i className="wdot vl" />{t('Income tax')}</span>
        <span><i className="wdot vat" />{t('VAT')}</span>
        {w.waiting.count > 0 && w.waitingAll.count > w.waiting.count && <span className="wallets-all">{t('All periods: {amount} excl. tax still to receive', { amount: m(w.waitingAll.ht) })}</span>}
      </div>
    </section>
  );
}
