import { fmtDate, isoDate, money } from '../lib/format';
import { locale, t, tn } from '../lib/i18n';
import { invoices, type Invoice } from '../lib/invoices';
import type { AppData, Client } from '../types';
import { invoiceColor } from './InvoiceBoard';

/*
 * One card per client, the way you work with them: who they are and who to talk to, the missions,
 * what you invoiced and received, how fast they pay, and the last invoices.
 */

const monthName = (k: string) => {
  const [y, m] = k.split('-').map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function ClientCards({ data, onOpen, onEdit }: { data: AppData; onOpen: (id: string) => void; onEdit: (c: Client) => void }) {
  const cur = data.profile.currency || 'EUR';
  const m = (n: number) => money(n, cur);
  const all = invoices(data);
  const projectClient = new Map(data.projects.map((p) => [p.id, p.clientId]));
  const entryClient = new Map(data.entries.map((e) => [e.id, e.clientId || projectClient.get(e.projectId) || '']));
  const clientOf = (i: Invoice) => entryClient.get(i.ids[0]) || '';
  const year = isoDate().slice(0, 4);
  const cards = data.clients
    .map((c) => ({ c, list: all.filter((i) => clientOf(i) === c.id) }))
    .sort((a, b) => b.list.reduce((s, i) => s + i.ht, 0) - a.list.reduce((s, i) => s + i.ht, 0));
  const orphans = all.filter((i) => !clientOf(i));
  if (!cards.length) return null;
  return (
    <div className="ccards">
      {cards.map(({ c, list }) => {
        const yearList = list.filter((i) => i.workMonth.startsWith(year));
        const invoiced = yearList.reduce((s, i) => s + i.ttc, 0);
        const received = list.flatMap((i) => i.payments).filter((p) => p.date.startsWith(year)).reduce((s, p) => s + p.ht + p.vat, 0);
        const waiting = list.filter((i) => i.status !== 'paid');
        const delays = list.map((i) => i.delay).filter((d): d is number => d !== null);
        const avg = delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : null;
        const missions = data.projects.filter((p) => p.clientId === c.id);
        const last = [...list].sort((a, b) => b.workMonth.localeCompare(a.workMonth)).slice(0, 4);
        const contact = c.contacts[0];
        return (
          <div key={c.id} className="ccard" style={{ ['--cc' as string]: c.color }}>
            <div className="ccard-head">
              <span className="ccard-dot" />
              <div>
                <button type="button" className="ccard-name" onClick={() => onOpen(c.id)}>{c.name}</button>
                <div className="small">
                  {missions.length ? missions.map((p) => p.name).join(' · ') : t('No mission yet')}
                  {contact ? ` · ${contact.name}${contact.role ? ` (${contact.role})` : ''}` : ''}
                </div>
              </div>
              <button type="button" className="btn sm ghost" onClick={() => onEdit(c)}>{t('Edit')}</button>
            </div>
            <div className="ccard-stats">
              <div><span>{t('Invoiced in {year}', { year })}</span><b>{m(invoiced)}</b></div>
              <div><span>{t('Received in {year}', { year })}</span><b>{m(received)}</b></div>
              <div className={waiting.length ? 'warn' : ''}><span>{t('Still to receive')}</span><b>{m(waiting.reduce((s, i) => s + i.ttc - i.paidTtc, 0))}</b></div>
              <div><span>{t('Pays after')}</span><b>{avg === null ? '—' : tn(avg, '{n} day', '{n} days')}</b></div>
            </div>
            {last.length > 0 && (
              <div className="ccard-inv">
                {last.map((i) => (
                  <div key={i.key} className="ccard-line">
                    <i className="jswatch" style={{ ['--inv' as string]: invoiceColor(i) }} />
                    <span className="ellipsis">{monthName(i.workMonth)}{i.number ? <span className="small"> · {i.number}</span> : null}</span>
                    <span className={'pay-chip ' + (i.status === 'paid' ? 'paid' : i.status === 'late' ? 'late' : 'waiting')}>
                      {i.status === 'paid' ? t('Received {date}', { date: fmtDate(i.payments[i.payments.length - 1].date, true) }) : i.due ? t('Due {date}', { date: fmtDate(i.due, true) }) : t('Waiting')}
                    </span>
                    <b>{m(i.ttc)}</b>
                  </div>
                ))}
              </div>
            )}
            {c.notes && <div className="ccard-notes small">{c.notes}</div>}
          </div>
        );
      })}
      {orphans.length > 0 && (
        <div className="small">{tn(orphans.length, '{n} invoice has no client: open it and pick one.', '{n} invoices have no client: open them and pick one.')}</div>
      )}
    </div>
  );
}
