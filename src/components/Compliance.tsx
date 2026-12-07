import { useState } from 'react';
import { fmtDate, isoDate, money, pct } from '../lib/format';
import { t, tn } from '../lib/i18n';
import { upcoming, type Notice } from '../lib/reminders';
import { reminderState } from '../lib/reminderStore';
import { titleOf } from '../lib/reminderText';
import { ceilings } from '../lib/thresholds';
import { effectiveTax } from '../lib/vat';
import { supabase } from '../lib/supabase';
import type { AppData, NotifySettings } from '../types';
import { KIND_META, NoticeItem, type GoTo } from './Notifications';
import { useToast } from './Toast';
import { Field, Seg } from './ui';

type Update = (fn: (d: AppData) => AppData) => void;

/* ---------------- Ceilings: micro-entreprise and VAT franchise ---------------- */

function Gauge({ label, used, limit, marks, note, cur, done = false }: { label: string; used: number; limit: number; marks?: { at: number; label: string }[]; note: string; cur: string; done?: boolean }) {
  const p = limit ? (used / limit) * 100 : 0;
  // done: the threshold is behind you (VAT already charged), nothing to warn about.
  const tone = done ? 'done' : p >= 100 ? 'bad' : p >= 80 ? 'warn' : 'ok';
  return (
    <div className={'gauge tone-' + tone}>
      <div className="gauge-top">
        <span className="gauge-k">{label}</span>
        <b className="gauge-v">{pct(p)}</b>
      </div>
      <div className="gauge-track" aria-hidden="true">
        <span style={{ width: `${Math.min(100, p)}%` }} />
        {marks?.map((m) => <i key={m.label} style={{ left: `${Math.min(100, (m.at / limit) * 100)}%` }} title={m.label} />)}
      </div>
      <div className="gauge-foot small">
        <span>{money(used, cur)} / {money(limit, cur)}</span>
        <span>{note}</span>
      </div>
    </div>
  );
}

export function CeilingsCard({ data }: { data: AppData }) {
  const c = ceilings(data);
  const cur = data.profile.currency || 'EUR';
  const vatFrom = effectiveTax(data).vat.from;
  const vatOn = !!vatFrom;
  const projOver = c.projected > c.micro.limit;
  return (
    <div className="card" style={{ gap: '1rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('Ceilings {year}', { year: c.year })}</div>
          <div className="small">{t('Business turnover excl. tax cashed in this year. Cockpit warns you at 80, 90 and 100 %.')}</div>
        </div>
        <div className="tax-now">
          <span className="small">{t('Year-end pace')}</span>
          <b style={{ color: projOver ? 'var(--red)' : undefined }}>{money(c.projected, cur)}</b>
        </div>
      </div>
      <div className="gauges">
        <Gauge
          label={t('Micro-entreprise ceiling')}
          used={c.turnover}
          limit={c.micro.limit}
          cur={cur}
          note={c.micro.left ? t('{amount} left', { amount: money(c.micro.left, cur) }) : t('Exceeded')}
        />
        <Gauge
          label={vatOn ? t('VAT franchise (VAT already charged)') : t('VAT franchise threshold')}
          used={c.turnover}
          limit={c.vat.major}
          marks={[{ at: c.vat.limit, label: t('Base threshold {amount}', { amount: money(c.vat.limit, cur) }) }]}
          cur={cur}
          done={vatOn}
          note={vatOn ? t('VAT since {date}', { date: fmtDate(vatFrom) }) : t('Base {a} · higher {b}', { a: money(c.vat.limit, cur), b: money(c.vat.major, cur) })}
        />
      </div>
      {projOver && <div className="small" style={{ color: 'var(--red)' }}>{t('At this pace you would end the year over the micro-entreprise ceiling. One year over is allowed; two in a row end the regime.')}</div>}
    </div>
  );
}

/* ---------------- Reminders on the Overview ---------------- */

export function RemindersCard({ notices, data, update, go }: { notices: Notice[]; data: AppData; update: Update; go: GoTo }) {
  const next = upcoming(data, isoDate(), reminderState()).slice(0, 4);
  if (!notices.length && !next.length) return null;
  const shown = notices.slice(0, 3);
  return (
    <div className="card reminders-card" style={{ gap: '0.75rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('Admin to do')}</div>
          <div className="small">{notices.length ? tn(notices.length, '{n} thing needs you: URSSAF, VAT, taxes, invoices.', '{n} things need you: URSSAF, VAT, taxes, invoices.') : t('Nothing urgent. Next deadlines below.')}</div>
        </div>
        <button className="link-btn small" onClick={() => go('taxes')}>{t('Open Taxes')}</button>
      </div>
      {shown.map((n) => <NoticeItem key={n.key} n={n} data={data} update={update} go={go} compact />)}
      {notices.length > shown.length && <div className="small">{t('{n} more in the bell, top right.', { n: notices.length - shown.length })}</div>}
      {next.length > 0 && (
        <div className="next-deadlines">
          {next.map((r) => (
            <div key={r.key} className="next-deadline">
              <span className={'notice-tag tone-' + KIND_META[r.kind].tone}>{t(KIND_META[r.kind].label)}</span>
              <span className="ellipsis">{titleOf(r)}</span>
              <span className="small">{fmtDate(r.deadline, true)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Reminder settings ---------------- */

export function NotifySettingsCard({ data, update, account }: { data: AppData; update: Update; account?: string }) {
  const n = data.profile.tax.notify;
  const set = (patch: Partial<NotifySettings>) =>
    update((d) => ({ ...d, profile: { ...d.profile, tax: { ...d.profile.tax, notify: { ...d.profile.tax.notify, ...patch } } } }));
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const to = n.to || data.profile.email || account || '';
  const test = async () => {
    if (!supabase) return toast(t('Emails need the Supabase set-up (see the README).'), { tone: 'danger' });
    setSending(true);
    try {
      const { data: s } = await supabase.auth.getSession();
      const r = await fetch('/api/reminders?test=1', { method: 'POST', headers: { Authorization: `Bearer ${s.session?.access_token ?? ''}` } });
      const body = (await r.json().catch(() => ({}))) as { error?: string; sent?: number; to?: string };
      if (r.ok) toast(t('Test email sent to {to}.', { to: body.to ?? to }), { tone: 'success' });
      else toast(body.error === 'not_configured' ? t('Email is not set up on the server yet: add RESEND_API_KEY in Vercel (see the README).') : t('The email could not be sent ({e}).', { e: body.error ?? r.status }), { tone: 'danger' });
    } catch {
      toast(t('The email could not be sent (offline?).'), { tone: 'danger' });
    } finally {
      setSending(false);
    }
  };
  const num = (v: string, min: number, max: number, fallback: number) => {
    const x = Math.round(Number(v));
    return Number.isFinite(x) && x >= min && x <= max ? x : fallback;
  };
  return (
    <div className="card" style={{ gap: '0.875rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('Reminders & notifications')}</div>
          <div className="small">{t('Cockpit reminds you in the app (the bell) and by email: when a declaration opens, every few days while it is not marked paid, 3 days and 1 day before the deadline, and on the day.')}</div>
        </div>
      </div>
      <div className="form-grid">
        <Field label={t('Email reminders')}>
          <Seg label={t('Email reminders')} value={n.email ? 'on' : 'off'} onChange={(v) => set({ email: v === 'on' })} options={[['on', t('On')], ['off', t('Off')]]} />
        </Field>
        <Field label={t('Send to')}>
          <input className="input" type="email" value={n.to} placeholder={to || t('Your email')} onChange={(e) => set({ to: e.target.value })} />
        </Field>
        <Field label={t('Remind me every (days)')}>
          <input className="input" inputMode="numeric" defaultValue={n.every} onBlur={(e) => set({ every: num(e.target.value, 1, 31, n.every) })} />
        </Field>
        <Field label={t('Invoice payment term (days)')}>
          <input className="input" inputMode="numeric" defaultValue={n.term} onBlur={(e) => set({ term: num(e.target.value, 0, 120, n.term) })} />
        </Field>
        <Field label={t('Your département (income tax deadline)')}>
          <input className="input" value={n.dept} placeholder="75, 69, 2A…" maxLength={3} onChange={(e) => set({ dept: e.target.value.toUpperCase() })} />
        </Field>
      </div>
      <div className="row" style={{ gap: '0.5rem', justifyContent: 'space-between' }}>
        <span className="small">{t('Emails go out once a day, around 8:00 (Paris time), only when something new needs you.')}</span>
        <button className="btn sm outline" onClick={() => void test()} disabled={sending}>{sending ? t('Sending…') : t('Send a test email')}</button>
      </div>
    </div>
  );
}
