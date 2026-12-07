import { useState } from 'react';
import { CATEGORIES, TYPE_META, catLabel } from '../lib/constants';
import { parseAmount } from '../lib/finance';
import { isoDate, money } from '../lib/format';
import { isDay } from '../lib/store';
import type { AppData, Entry, EntryType, Recurring } from '../types';
import { DatePicker, MonthPicker } from './Calendar';
import { useToast } from './Toast';
import { removeRow } from '../lib/undo';
import { uid } from '../lib/format';
import { ClientSelect, ProjectSelect } from './pickers';
import { isTaxable, rateOn } from '../lib/tax';
import { effectiveTax, vatRateOf } from '../lib/vat';
import { pct } from '../lib/format';
import { Select } from './Select';
import { Field, Modal, Seg } from './ui';
import { t } from '../lib/i18n';

/* Edit forms for money rows, opened from Finances and from Data & profile. */

type Update = (fn: (d: AppData) => AppData) => void;

export const TYPES: EntryType[] = ['revenue', 'direct', 'opex'];
// Functions, not constants: the labels follow the current language.
export const typeOptions = () => TYPES.map((k) => ({ value: k, label: t(TYPE_META[k].label), color: TYPE_META[k].color }));
export const freqOptions = () => [
  { value: 'monthly' as const, label: t('Monthly') },
  { value: 'yearly' as const, label: t('Yearly') },
];
export const catOptions = (t: EntryType) => CATEGORIES[t].map((c) => ({ value: c, label: catLabel(c) }));

/* ---------------- Edit a recurring item ---------------- */

export function RecurringModal({ item, data, update, onClose }: { item: Recurring; data: AppData; update: Update; onClose: () => void }) {
  // Snapshot at opening: only the fields changed here are written back.
  const [orig] = useState(item);
  const [f, setF] = useState({ ...item, amount: String(item.amount) });
  const amount = parseAmount(f.amount);
  const endBeforeStart = !!f.end && isDay(f.end) && isDay(f.start) && f.end < f.start;
  const valid = !!f.label.trim() && !!amount && isDay(f.start) && (!f.end || isDay(f.end)) && !endBeforeStart;
  const projects = data.projects.filter((p) => p.status !== 'Done' || p.id === f.projectId);

  const toastR = useToast();
  const remove = () => {
    const { restore } = removeRow(data, 'recurring', item.id);
    update((d) => removeRow(d, 'recurring', item.id).data);
    toastR(<>{t('Deleted with its history:')} <b>{item.label}</b></>, { undo: () => update(restore) });
    onClose();
  };
  const save = () => {
    if (!valid || !amount) return;
    const next: Recurring = { ...f, label: f.label.trim(), amount };
    const changed = Object.fromEntries(
      (Object.keys(next) as (keyof Recurring)[]).filter((k) => next[k] !== orig[k]).map((k) => [k, next[k]]),
    ) as Partial<Recurring>;
    update((d) => ({ ...d, recurring: d.recurring.map((r) => (r.id === item.id ? { ...r, ...changed } : r)) }));
    onClose();
  };

  return (
    <Modal title={t('Edit recurring item')} onClose={onClose}>
      <form className="section" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="form-grid">
          <Field label={t('Name')}><input className="input" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
          <Field label={t('Type')}>
            <Select value={f.type} onChange={(t) => setF({ ...f, type: t, category: CATEGORIES[t].includes(f.category) ? f.category : CATEGORIES[t][0] })} options={typeOptions()} ariaLabel={t('Type')} />
          </Field>
          <Field label={t('Category')}>
            <Select value={f.category} onChange={(category) => setF({ ...f, category })} options={catOptions(f.type)} ariaLabel={t('Category')} />
          </Field>
          <Field label={t('Amount excl. tax ({currency})', { currency: data.profile.currency })}>
            <input className="input" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </Field>
          <Field label={t('Frequency')}>
            <Select value={f.frequency} onChange={(frequency) => setF({ ...f, frequency })} options={freqOptions()} ariaLabel={t('Frequency')} />
          </Field>
          <Field label={t('Project (optional)')}>
            <ProjectSelect projects={projects} clients={data.clients} value={f.projectId} onChange={(projectId) => setF({ ...f, projectId })} />
          </Field>
          <Field label={t('Client (optional)')}>
            <ClientSelect data={data} update={update} value={f.clientId} onChange={(clientId) => setF({ ...f, clientId })} inherited={data.clients.find((c) => c.id === data.projects.find((p) => p.id === f.projectId)?.clientId)} />
          </Field>
          <Field label={t('Start date')}>
            <DatePicker value={f.start} onChange={(start) => setF({ ...f, start })} clearable={false} ariaLabel={t('Start date')} />
          </Field>
          <Field label={t('End date (optional)')}>
            <DatePicker value={f.end} onChange={(end) => setF({ ...f, end })} min={isDay(f.start) ? f.start : undefined} placeholder={t('No end date')} ariaLabel={t('End date')} />
          </Field>
        </div>
        {f.amount.trim() && !amount && <div className="small" style={{ color: 'var(--red)' }}>{t('Invalid amount. Examples: 1200 · 1 200 · 1200.50')}</div>}
        {endBeforeStart && <div className="small" style={{ color: 'var(--red)' }}>{t('The end date can’t be before the start date.')}</div>}
        <div className="small">
          {t('Every billing date between the start and the end counts in your finances, past months included. If the price changed at some point, set an end date here and add a new item from the change date, so the old months keep the old price.')}
        </div>
        <div className="modal-foot">
          <button className="btn sm danger" type="button" onClick={remove}>{t('Delete')}</button>
          <div className="row" style={{ gap: '0.5rem' }}>
            <button className="btn sm ghost" type="button" onClick={onClose}>{t('Cancel')}</button>
            <button className="btn sm" type="submit" disabled={!valid}>{t('Save')}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

/* ---------------- Edit a one-off transaction ---------------- */

/** A blank transaction, opened in EntryModal to create one. */
export const newEntry = (type: EntryType = 'revenue'): Entry => ({
  id: uid(), date: isoDate(), label: '', type, category: CATEGORIES[type][0], amount: 0, projectId: '', paid: true, due: '', clientId: '',
});

export function EntryModal({ entry, data, update, onClose }: { entry: Entry; data: AppData; update: Update; onClose: () => void }) {
  const [orig] = useState(entry);
  const [f, setF] = useState({ ...entry, amount: entry.amount ? String(entry.amount) : '' });
  const [creating] = useState(() => !data.entries.some((e) => e.id === entry.id));
  const toast = useToast();
  const amount = parseAmount(f.amount);
  const timeOk = !f.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(f.time);
  const valid = !!amount && isDay(f.date) && timeOk && (!f.due || isDay(f.due));
  const projects = data.projects.filter((p) => p.status !== 'Done' || p.id === f.projectId);
  const revenue = f.type === 'revenue';
  const projectClient = (id: string) => data.projects.find((p) => p.id === id)?.clientId ?? '';
  const vTax = effectiveTax(data);
  const vatS = vTax.vat;
  // VAT applies to business revenue from the VAT start date, unless the line has its own rate.
  const showVat = revenue && isTaxable(f) && (!!vatS.from || (f.vatRate !== null && f.vatRate !== undefined));
  const autoRate = isDay(f.date) && vatS.from && f.date >= vatS.from ? vatS.rate : 0;
  const vatR = isDay(f.date) ? vatRateOf({ ...f, amount: amount ?? 0 }, vTax) : 0;
  const vatOptions = [
    { value: 'auto', label: t('Automatic ({p})', { p: pct(autoRate) }) },
    ...[20, 10, 5.5].filter((x) => x !== autoRate).map((x) => ({ value: String(x), label: pct(x) })),
    { value: '0', label: t('0 % · exempt or client abroad') },
  ];

  const save = () => {
    if (!valid || !amount) return;
    const paidNow = !revenue || f.paid;
    const next: Entry = { ...f, time: f.time || '', label: f.label.trim() || catLabel(f.category), amount, paid: paidNow, due: revenue ? f.due : '', paidOn: revenue && paidNow ? (f.paidOn && isDay(f.paidOn) ? f.paidOn : f.date) : '' };
    if (creating) {
      update((d) => ({ ...d, entries: [...d.entries, next] }));
      toast(<>{t('Transaction added ({type}):', { type: t(TYPE_META[next.type].label) })} <b>{next.label}</b> · {money(amount, data.profile.currency)}</>, {
        undo: () => update((d) => ({ ...d, entries: d.entries.filter((e) => e.id !== next.id) })),
      });
      onClose();
      return;
    }
    const changed = Object.fromEntries(
      (Object.keys(next) as (keyof Entry)[]).filter((k) => next[k] !== orig[k]).map((k) => [k, next[k]]),
    ) as Partial<Entry>;
    update((d) => ({ ...d, entries: d.entries.map((e) => (e.id === entry.id ? { ...e, ...changed } : e)) }));
    onClose();
  };
  const remove = () => {
    const { restore } = removeRow(data, 'entries', entry.id);
    update((d) => removeRow(d, 'entries', entry.id).data);
    toast(<>{t('Deleted:')} <b>{entry.label}</b></>, { undo: () => update(restore) });
    onClose();
  };

  return (
    <Modal title={creating ? t('New transaction') : t('Edit transaction')} onClose={onClose}>
      <form className="section" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="form-grid">
          <Field label={revenue ? t('Invoice date') : t('Date')}><DatePicker value={f.date} onChange={(date) => setF({ ...f, date })} clearable={false} ariaLabel={revenue ? t('Invoice date') : t('Date')} /></Field>
          {revenue && (
            <Field label={t('Month of work')}>
              <MonthPicker value={f.workMonth || (isDay(f.date) ? f.date.slice(0, 7) : '')} onChange={(workMonth) => setF({ ...f, workMonth: isDay(f.date) && workMonth === f.date.slice(0, 7) ? '' : workMonth })} ariaLabel={t('Month of work')} />
            </Field>
          )}
          <Field label={t('Time (optional)')}>
            <div className="row" style={{ gap: '0.375rem', flexWrap: 'nowrap' }}>
              <input className="input" type="time" value={f.time || ''} onChange={(e) => setF({ ...f, time: e.target.value })} aria-label={t('Time of day')} />
              {f.time && <button type="button" className="icon-btn" onClick={() => setF({ ...f, time: '' })} title={t('Clear')} aria-label={t('Clear the time')}>×</button>}
            </div>
          </Field>
          <Field label={t('Label')}><input className="input" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
          <Field label={t('Type')}>
            <Select value={f.type} onChange={(t) => setF({ ...f, type: t, category: CATEGORIES[t].includes(f.category) ? f.category : CATEGORIES[t][0] })} options={typeOptions()} ariaLabel={t('Type')} />
          </Field>
          <Field label={t('Category')}>
            <Select value={f.category} onChange={(category) => setF({ ...f, category })} options={catOptions(f.type)} ariaLabel={t('Category')} />
          </Field>
          <Field label={t('Project (optional)')}>
            <ProjectSelect projects={projects} clients={data.clients} value={f.projectId} onChange={(projectId) => setF({ ...f, projectId, clientId: projectClient(projectId) === f.clientId ? '' : f.clientId })} />
          </Field>
          <Field label={t('Client (optional)')}>
            <ClientSelect data={data} update={update} value={f.clientId} onChange={(clientId) => setF({ ...f, clientId: clientId === projectClient(f.projectId) ? '' : clientId })} inherited={data.clients.find((c) => c.id === projectClient(f.projectId))} />
          </Field>
          <Field label={t('Amount excl. tax ({currency})', { currency: data.profile.currency })}>
            <input className="input" inputMode="decimal" autoFocus={creating} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="0" />
          </Field>
          {showVat && (
            <Field label={t('VAT')}>
              <Select value={f.vatRate === null || f.vatRate === undefined ? 'auto' : String(f.vatRate)} onChange={(v) => setF({ ...f, vatRate: v === 'auto' ? null : Number(v) })} options={vatOptions} ariaLabel={t('VAT')} />
            </Field>
          )}
          {revenue && (
            <Field label={t('Payment')}>
              <Seg label={t('Payment')} value={f.paid ? 'paid' : 'unpaid'} onChange={(v) => setF({ ...f, paid: v === 'paid', paidOn: v === 'paid' ? f.paidOn || (creating ? f.date : isoDate()) : '' })} options={[['paid', t('Paid')], ['unpaid', t('Waiting')]]} />
            </Field>
          )}
          {revenue && f.paid && (
            <Field label={t('Cashed in on')}>
              <DatePicker value={f.paidOn || f.date} onChange={(paidOn) => setF({ ...f, paidOn })} min={isDay(f.date) ? f.date : undefined} clearable={false} ariaLabel={t('Cashed in on')} />
            </Field>
          )}
          {revenue && !f.paid && (
            <Field label={t('Payment due')}>
              <DatePicker value={f.due} onChange={(due) => setF({ ...f, due })} min={isDay(f.date) ? f.date : undefined} placeholder={t('No due date')} ariaLabel={t('Payment due')} />
            </Field>
          )}
        </div>
        {f.amount.trim() && !amount && <div className="small" style={{ color: 'var(--red)' }}>{t('Invalid amount. Examples: 1200 · 1 200 · 1200.50')}</div>}
        {!timeOk && <div className="small" style={{ color: 'var(--red)' }}>{t('Invalid time. Example: 14:30')}</div>}
        {amount && isTaxable(f) && isDay(f.date) && (() => {
          const r = rateOn(data.profile.tax, f.date);
          const tx = (amount * r.total) / 100;
          return (
            <div className="tax-preview">
              <span>{t('Taxes {p}', { p: pct(r.total) })}{r.acre ? ' (ACRE)' : ''}</span>
              <b>− {money(tx, data.profile.currency)}</b>
              <span>{t('Net')}</span>
              <b>{money(amount - tx, data.profile.currency)}</b>
            </div>
          );
        })()}
        {amount && showVat && vatR > 0 && (
          <div className="tax-preview vat">
            <span>{t('Excl. tax')}</span>
            <b>{money(amount, data.profile.currency)}</b>
            <span>{t('VAT {p}', { p: pct(vatR) })}</span>
            <b>+ {money((amount * vatR) / 100, data.profile.currency)}</b>
            <span>{t('Incl. tax (to invoice)')}</span>
            <b>{money(amount * (1 + vatR / 100), data.profile.currency)}</b>
            <button type="button" className="link-btn small" title={t('Turn the amount typed into the amount excl. tax')} onClick={() => setF({ ...f, amount: String(Math.round((amount / (1 + vatR / 100)) * 100) / 100) })}>
              {t('I typed the incl.-tax amount')}
            </button>
          </div>
        )}
        {amount && f.type === 'revenue' && !isTaxable(f) && <div className="small">{t('Not business turnover: no URSSAF contributions are counted on this category.')}</div>}
        <div className="modal-foot">
          {creating ? <span /> : <button className="btn sm danger" type="button" onClick={remove}>{t('Delete')}</button>}
          <div className="row" style={{ gap: '0.5rem' }}>
            <button className="btn sm ghost" type="button" onClick={onClose}>{t('Cancel')}</button>
            <button className="btn sm" type="submit" disabled={!valid}>{creating ? t('Add') : t('Save')}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
