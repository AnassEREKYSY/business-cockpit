import { addDays } from '../lib/calendar';
import { deadlines, toSetAside, type Deadline } from '../lib/deadlines';
import { fmtDate, isoDate, money, pct } from '../lib/format';
import { locale, t, tn } from '../lib/i18n';
import { reminderState } from '../lib/reminderStore';
import { bodyOf, linkOf, titleOf } from '../lib/reminderText';
import type { Notice } from '../lib/reminders';
import { rateOn, TAX_PRESETS } from '../lib/tax';
import { effectiveTax } from '../lib/vat';
import type { AppData, BusinessInfo, TaxSettings } from '../types';
import { KIND_META, useAct, type GoTo } from './Notifications';
import { Field } from './ui';

type Update = (fn: (d: AppData) => AppData) => void;

/*
 * Your business in plain words: what you are legally, the rules that apply (ACRE, versement
 * libératoire, VAT, quarterly URSSAF), what comes next, and what to keep aside.
 */

const regimeLabel = (tax: TaxSettings) =>
  tax.activity === 'custom' ? t('Custom rates') : t(TAX_PRESETS[tax.activity].label);

/* ---------- My business: the rules that apply to me ---------- */

export function BusinessStatus({ data, compact = false }: { data: AppData; compact?: boolean }) {
  const tax = data.profile.tax;
  const b = tax.business;
  const today = isoDate();
  const vat = effectiveTax(data, today).vat;
  const now = rateOn(tax, today);
  const after = rateOn(tax, addDays(tax.acreUntil || today, 1));
  const acreOn = !!tax.acreUntil && today <= tax.acreUntil;
  const rules: { k: string; v: string; s: string; tone: string }[] = [
    { k: t('Legal form'), v: t('Micro-entreprise'), s: regimeLabel(tax), tone: 'base' },
    {
      k: t('URSSAF contributions'),
      v: pct(now.total),
      s: acreOn ? t('With ACRE until {date}, then {p}', { date: fmtDate(tax.acreUntil), p: pct(after.total) }) : t('Declared and paid every {p}', { p: tax.period === 'month' ? t('month') : t('quarter') }),
      tone: 'urssaf',
    },
    {
      k: t('Income tax'),
      v: tax.vl > 0 ? t('Versement libératoire') : t('Usual income tax'),
      s: tax.vl > 0 ? t('{p} of turnover, paid with URSSAF: nothing more to pay on it', { p: pct(tax.vl) }) : t('Declared every spring with your income'),
      tone: 'tax',
    },
    {
      k: t('VAT'),
      v: vat.from ? t('{p} since {date}', { p: pct(vat.rate), date: fmtDate(vat.from, vat.from.slice(0, 4) === today.slice(0, 4)) }) : t('Franchise, no VAT'),
      s: vat.from ? t('2026: one yearly return (CA12) · from 2027: régime réel normal (CA3)') : t('Mention "TVA non applicable, art. 293 B du CGI" on invoices'),
      tone: 'vat',
    },
  ];
  return (
    <div className={'card biz' + (compact ? ' compact' : '')}>
      <div className="biz-head">
        <div>
          <div className="biz-name">{data.profile.company || data.profile.name || t('My business')}</div>
          <div className="small">
            {[b.title, b.siren && `SIREN ${b.siren.replace(/(\d{3})(?=\d)/g, '$1 ')}`, b.vatNumber && `${t('VAT no.')} ${b.vatNumber}`, tax.start && t('since {date}', { date: fmtDate(tax.start) })].filter(Boolean).join(' · ')}
          </div>
        </div>
      </div>
      <div className="biz-rules">
        {rules.map((r) => (
          <div key={r.k} className={'biz-rule tone-' + r.tone}>
            <span className="biz-k">{r.k}</span>
            <b>{r.v}</b>
            <span className="small">{r.s}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Fiscal calendar ---------- */

const dayNum = (d: string) => String(Number(d.slice(8, 10)));
const monthShort = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(locale(), { month: 'short' }).replace('.', '');

export function DeadlinesCard({ data, notices, update, go, months = 7, title, only }: { data: AppData; notices: Notice[]; update: Update; go: GoTo; months?: number; title?: string; only?: (d: Deadline) => boolean }) {
  const cur = data.profile.currency || 'EUR';
  const list = deadlines(data, isoDate(), reminderState(), months).filter((d) => !only || only(d));
  const byKey = new Map(notices.map((n) => [n.key, n]));
  const act = useAct(data, update, go);
  return (
    <div className="card deadlines" style={{ gap: '0.25rem' }}>
      <div className="head" style={{ marginBottom: '0.5rem' }}>
        <div>
          <div className="card-title">{title ?? t('My calendar')}</div>
          <div className="small">{t('URSSAF, VAT, taxes and invoices for the next {n} months. Cockpit reminds you in the app and by email until it is marked paid.', { n: months })}</div>
        </div>
      </div>
      {list.length === 0 && <div className="small">{t('Nothing planned.')}</div>}
      {list.map((d: Deadline) => {
        const n = byKey.get(d.key);
        const a = n ? act(n) : null;
        const tone = KIND_META[d.kind].tone;
        const badge = d.late ? <span className="pay-chip late">{tn(-d.daysLeft, '{n} day late', '{n} days late')}</span>
          : d.open ? <span className="pay-chip waiting">{d.daysLeft === 0 ? t('Today') : tn(d.daysLeft, '{n} day left', '{n} days left')}</span>
            : d.kind === 'invoice' ? <span className="pay-chip">{t('Expected {date}', { date: fmtDate(d.deadline, true) })}</span>
              : d.kind === 'acre' ? <span className="pay-chip">{tn(d.daysLeft, 'in {n} day', 'in {n} days')}</span>
                : <span className="pay-chip">{t('Opens {date}', { date: fmtDate(d.opens, true) })}</span>;
        const link = linkOf(d);
        return (
          <div key={d.key} className={'dl-row' + (d.late ? ' late' : d.open ? ' open' : '')}>
            <div className={'dl-date tone-' + tone}>
              <b>{dayNum(d.deadline)}</b>
              <span>{monthShort(d.deadline)}</span>
            </div>
            <div className="dl-main">
              <b>{titleOf(d)}</b>
              <span className="small">{bodyOf(d, cur)}</span>
            </div>
            <div className="dl-side">
              {d.amount > 0 && <b className="dl-amount">{money(d.amount, cur)}</b>}
              {badge}
              {(a || link) && (
                <span className="dl-actions">
                  {a && <button className="btn sm" onClick={a.run}>{a.label}</button>}
                  {link && d.open && <a className="btn sm ghost" href={link} target="_blank" rel="noreferrer">{t('Open site')}</a>}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Money to keep aside ---------- */

export function SetAsideCard({ data, go }: { data: AppData; go: GoTo }) {
  const cur = data.profile.currency || 'EUR';
  const today = isoDate();
  const s = toSetAside(data, today);
  const r = rateOn(data.profile.tax, today);
  const vat = effectiveTax(data, today).vat;
  return (
    <div className="card aside" style={{ gap: '0.75rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('Money that is not yours')}</div>
          <div className="small">{t('Already cashed in, to pay later. Keep it on a separate account.')}</div>
        </div>
      </div>
      <div className="aside-total">{money(s.total, cur)}</div>
      <div className="aside-rows">
        {s.urssafRows.map((x) => (
          <button key={x.end} type="button" className="aside-row" onClick={() => go('taxes')}>
            <i className="wdot urssaf" />
            <span>{t('URSSAF {period}', { period: `${fmtDate(x.start, true)} – ${fmtDate(x.end, true)}` })}<span className="small">{t('by {date}', { date: fmtDate(x.deadline) })}</span></span>
            <b>{money(x.estimate.total, cur)}</b>
          </button>
        ))}
        {s.vatRows.filter((x) => x.collected.vat > 0).map((x) => (
          <button key={x.end} type="button" className="aside-row" onClick={() => go('vat')}>
            <i className="wdot vat" />
            <span>{t('VAT {period}', { period: `${fmtDate(x.start, true)} – ${fmtDate(x.end, true)}` })}<span className="small">{x.form} · {t('by {date}', { date: fmtDate(x.deadline) })}</span></span>
            <b>{money(x.collected.vat, cur)}</b>
          </button>
        ))}
        {!s.urssafRows.length && !s.vatRows.some((x) => x.collected.vat > 0) && <div className="small">{t('Nothing to keep aside right now.')}</div>}
      </div>
      <div className="aside-rule small">
        {vat.from
          ? t('On each payment received: keep {p} of the amount excl. tax for URSSAF and tax, plus all the VAT.', { p: pct(r.total) })
          : t('On each payment received: keep {p} for URSSAF and tax.', { p: pct(r.total) })}
      </div>
    </div>
  );
}

/* ---------- Legal identity (Data & profile) ---------- */

export function BusinessForm({ data, update }: { data: AppData; update: Update }) {
  const b = data.profile.tax.business;
  const set = (patch: Partial<BusinessInfo>) =>
    update((d) => ({ ...d, profile: { ...d.profile, tax: { ...d.profile.tax, business: { ...d.profile.tax.business, ...patch } } } }));
  const field = (k: keyof BusinessInfo, label: string, placeholder = '') => (
    <Field label={label}>
      <input className="input" value={b[k]} placeholder={placeholder} onChange={(e) => set({ [k]: e.target.value } as Partial<BusinessInfo>)} />
    </Field>
  );
  return (
    <div className="card" style={{ gap: '0.875rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('My micro-entreprise')}</div>
          <div className="small">{t('What appears on your invoices. Rates, ACRE, versement libératoire and VAT are set in Taxes.')}</div>
        </div>
      </div>
      <div className="form-grid">
        {field('title', t('Activity on invoices'), 'Développeur Full-Stack Freelance')}
        {field('siren', 'SIREN', '123 456 789')}
        {field('siret', 'SIRET', '123 456 789 00012')}
        {field('vatNumber', t('Intra-community VAT number'), 'FR00123456789')}
        {field('ape', t('APE code'), '6201Z')}
        {field('address', t('Business address'))}
      </div>
    </div>
  );
}
