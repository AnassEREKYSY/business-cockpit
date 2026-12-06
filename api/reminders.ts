/*
 * Reminder emails: GET or POST /api/reminders
 *
 * Called once a day by Vercel Cron (see vercel.json). For every Cockpit account it works out the
 * reminders (URSSAF, VAT, unpaid invoices, other taxes, income tax return, ceilings) with the same
 * code as the app, and emails the ones with a new sending today: when a declaration opens, every
 * few days while it is not marked paid, 3 days and 1 day before the deadline, on the day, then
 * while late. Each sending is emailed once (the `reminders` table remembers it).
 *
 * A signed-in user can also call it (POST, with their access token) to get a test email now.
 *
 * Environment (Vercel → Settings → Environment Variables):
 *   RESEND_API_KEY              required, from resend.com (free plan is enough)
 *   SUPABASE_SERVICE_ROLE_KEY   required, Supabase → Project Settings → API Keys → secret key (server only!)
 *   CRON_SECRET                 required for the daily run: any long random string (Vercel sends it to the cron)
 *   NOTIFY_FROM                 optional, e.g. "Cockpit <cockpit@your-domain.com>" (default: Resend's test sender)
 *   NOTIFY_LANG                 optional, 'fr' (default) or 'en'
 *   APP_URL                     optional, link in the emails (default: the Vercel production URL)
 *   VITE_SUPABASE_URL           already set for the app
 */
import { createClient } from '@supabase/supabase-js';
import { addDays, parisToday } from '../src/lib/calendar.js';
import { setLangQuiet, t } from '../src/lib/i18n.js';
import { notices, type Notice, type ReminderRow } from '../src/lib/reminders.js';
import { bodyOf, linkOf, titleOf, whenOf } from '../src/lib/reminderText.js';
import { normalizeTax } from '../src/lib/tax.js';
import type { AppData } from '../src/types.js';

type Row = Record<string, unknown>;
const env = (k: string) => process.env[k]?.trim() || '';
const str = (v: unknown) => (v == null ? '' : String(v));
const json = (body: unknown, status = 200) => Response.json(body, { status });
const connect = (url: string, key: string) =>
  createClient(url, key, { db: { schema: 'cockpit' }, auth: { persistSession: false, autoRefreshToken: false } });
type Db = ReturnType<typeof connect>;

async function rows(db: Db, table: string, userId: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select('*').eq('user_id', userId).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** The parts of AppData the reminders need, read with the service key for one user. */
async function loadUser(db: Db, profile: Row): Promise<{ data: AppData; state: Map<string, ReminderRow> }> {
  const uid = str(profile.user_id);
  const [entries, recurring, payments, items, reminders] = await Promise.all(
    ['entries', 'recurring', 'tax_payments', 'tax_items', 'reminders'].map((t) => rows(db, t, uid)),
  );
  const data = {
    profile: {
      name: str(profile.name), email: str(profile.email), company: str(profile.company), currency: str(profile.currency) || 'EUR',
      tax: normalizeTax(profile.tax),
    },
    entries: entries.map((x) => ({
      id: str(x.id), date: str(x.date), label: str(x.label), type: str(x.type), category: str(x.category), amount: Number(x.amount ?? 0),
      projectId: str(x.project_id), paid: x.paid !== false, due: str(x.due), clientId: str(x.client_id), vatRate: x.vat_rate == null ? null : Number(x.vat_rate),
      paidOn: str(x.paid_on),
    })),
    recurring: recurring.map((x) => ({
      id: str(x.id), label: str(x.label), type: str(x.type), category: str(x.category), amount: Number(x.amount ?? 0), frequency: str(x.frequency),
      start: str(x.start), end: str(x.end), projectId: str(x.project_id), clientId: str(x.client_id),
    })),
    taxPayments: payments.map((x) => ({
      id: str(x.id), kind: str(x.kind) === 'vat' ? 'vat' : 'urssaf', periodStart: str(x.period_start), periodEnd: str(x.period_end),
      revenue: Number(x.revenue ?? 0), amount: Number(x.amount ?? 0), paidOn: str(x.paid_on), notes: str(x.notes),
    })),
    taxItems: items.map((x) => ({
      id: str(x.id), scope: str(x.scope), year: Number(x.year), name: str(x.name), source: str(x.source), base: x.base == null ? null : Number(x.base),
      rate: Number(x.rate ?? 0), withheld: Number(x.withheld ?? 0), dueAmount: x.due_amount == null ? null : Number(x.due_amount),
      dueDate: str(x.due_date), paid: Number(x.paid ?? 0), paidOn: str(x.paid_on), notes: str(x.notes),
    })),
  } as unknown as AppData;
  const state = new Map(reminders.map((r) => [str(r.key), { key: str(r.key), read_at: r.read_at as string | null, done_at: r.done_at as string | null, emailed_at: r.emailed_at as string | null }]));
  return { data, state };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function email(list: Notice[], fresh: Set<string>, cur: string, appUrl: string, test: boolean) {
  const item = (n: Notice) => {
    const isNew = fresh.has(n.fireKey);
    const late = n.daysLeft < 0;
    const color = late ? '#b42318' : n.daysLeft <= 1 ? '#b8740f' : '#127a55';
    const link = linkOf(n);
    return `<tr><td style="padding:14px 16px;border-top:1px solid #e3e8e5">
      <div style="font:600 15px/1.35 system-ui,sans-serif;color:#0f1a15">${isNew ? '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + color + ';margin-right:6px"></span>' : ''}${esc(titleOf(n))}</div>
      <div style="font:600 13px/1.5 system-ui,sans-serif;color:${color};margin-top:2px">${esc(whenOf(n))}</div>
      <div style="font:400 13px/1.5 system-ui,sans-serif;color:#34423b;margin-top:4px">${esc(bodyOf(n, cur))}</div>
      ${link ? `<div style="margin-top:6px"><a href="${link}" style="font:600 13px system-ui,sans-serif;color:#127a55">${esc(link.replace(/^https:\/\//, ''))}</a></div>` : ''}
    </td></tr>`;
  };
  const sorted = [...list].sort((a, b) => Number(fresh.has(b.fireKey)) - Number(fresh.has(a.fireKey)));
  const intro = test
    ? t('This is a test: reminders from Cockpit will look like this.')
    : t('Here is what needs you. Mark things as paid in Cockpit and the reminders stop.');
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6f5;padding:24px">
    <table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;border:1px solid #e3e8e5;border-collapse:separate;overflow:hidden">
      <tr><td style="padding:20px 16px 12px"><div style="font:700 18px system-ui,sans-serif;color:#0f1a15;letter-spacing:-0.02em">Cockpit</div>
      <div style="font:400 13px/1.5 system-ui,sans-serif;color:#5f6d66;margin-top:4px">${esc(intro)}</div></td></tr>
      ${sorted.map(item).join('') || `<tr><td style="padding:14px 16px;border-top:1px solid #e3e8e5;font:400 14px system-ui,sans-serif;color:#34423b">${esc(t('Nothing to do right now.'))}</td></tr>`}
      ${appUrl ? `<tr><td style="padding:16px;border-top:1px solid #e3e8e5"><a href="${appUrl}" style="display:inline-block;background:#127a55;color:#fff;text-decoration:none;font:600 14px system-ui,sans-serif;padding:10px 16px;border-radius:10px">${esc(t('Open Cockpit'))}</a></td></tr>` : ''}
    </table></body></html>`;
  const text = [intro, '', ...sorted.map((n) => `• ${titleOf(n)}\n  ${whenOf(n)}\n  ${bodyOf(n, cur)}`), '', appUrl].join('\n');
  const top = sorted.find((n) => fresh.has(n.fireKey)) ?? sorted[0];
  const subject = test
    ? t('Cockpit · test email')
    : top
      ? `Cockpit · ${titleOf(top)} · ${whenOf(top).split(' · ')[0]}${fresh.size > 1 ? ` (+${fresh.size - 1})` : ''}`
      : 'Cockpit';
  return { html, text, subject };
}

async function send(to: string, mail: { html: string; text: string; subject: string }) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env('NOTIFY_FROM') || 'Cockpit <onboarding@resend.dev>', to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  if (!r.ok) throw new Error(`resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

async function handle(request: Request): Promise<Response> {
  const url = env('VITE_SUPABASE_URL');
  const service = env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY');
  if (!url || !service || !env('RESEND_API_KEY')) return json({ error: 'not_configured' }, 501);
  const db = connect(url, service);

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const isCron = !!env('CRON_SECRET') && token === env('CRON_SECRET');
  let onlyUser = '';
  if (!isCron) {
    if (!token) return json({ error: 'unauthorized' }, 401);
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) return json({ error: 'unauthorized' }, 401);
    onlyUser = data.user.id;
  }
  const test = !isCron && new URL(request.url).searchParams.get('test') === '1';

  setLangQuiet(env('NOTIFY_LANG') === 'en' ? 'en' : 'fr');
  const appUrl = env('APP_URL') || (env('VERCEL_PROJECT_PRODUCTION_URL') ? `https://${env('VERCEL_PROJECT_PRODUCTION_URL')}` : '');
  const today = parisToday();
  let q = db.from('profiles').select('*');
  if (onlyUser) q = q.eq('user_id', onlyUser);
  const { data: profiles, error } = await q;
  if (error) return json({ error: error.message }, 500);

  const report: { user: string; sent: number; to?: string; error?: string }[] = [];
  for (const profile of profiles ?? []) {
    const uid = str(profile.user_id);
    try {
      const { data, state } = await loadUser(db, profile);
      const n = data.profile.tax.notify;
      if (!n.email && !test) continue;
      const list = notices(data, today, state);
      // A sending is new if it is from the last 2 days (a missed run catches up) and was never emailed.
      const fresh = list.filter((x) => x.fireDate >= addDays(today, -2) && !state.get(x.fireKey)?.emailed_at);
      if (!fresh.length && !test) continue;
      let to = n.to || data.profile.email;
      if (!to) to = (await db.auth.admin.getUserById(uid)).data.user?.email ?? '';
      if (!to) throw new Error('no email address');
      await send(to, email(list, new Set(fresh.map((x) => x.fireKey)), data.profile.currency, appUrl, test));
      if (fresh.length && !test) {
        const now = new Date().toISOString();
        const { error: e } = await db.from('reminders').upsert(fresh.map((x) => ({ user_id: uid, key: x.fireKey, emailed_at: now })), { onConflict: 'user_id,key' });
        if (e) console.error('reminders upsert failed:', e.message);
      }
      report.push({ user: uid, sent: test ? list.length : fresh.length, to });
    } catch (e) {
      console.error('reminder email failed for', uid, e);
      report.push({ user: uid, sent: 0, error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (test) {
    const r = report[0];
    return r && !r.error ? json({ sent: r.sent, to: r.to }) : json({ error: r?.error ?? 'no_profile' }, 500);
  }
  return json({ today, report });
}

export const GET = handle;
export const POST = handle;
