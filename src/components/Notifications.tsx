import { useEffect, useRef, useState } from 'react';
import { t, tn } from '../lib/i18n';
import { isoDate } from '../lib/format';
import { markDone, markRead } from '../lib/reminderStore';
import { bodyOf, linkOf, titleOf, whenOf } from '../lib/reminderText';
import type { Notice, ReminderKind } from '../lib/reminders';
import type { AppData } from '../types';
import { useToast } from './Toast';

type Update = (fn: (d: AppData) => AppData) => void;
export type GoTo = (where: 'taxes' | 'vat' | 'fin' | 'personal') => void;

export const KIND_META: Record<ReminderKind, { label: string; tone: string }> = {
  urssaf: { label: 'URSSAF', tone: 'urssaf' },
  vat: { label: 'VAT', tone: 'vat' },
  invoice: { label: 'Invoice', tone: 'invoice' },
  tax: { label: 'Tax', tone: 'tax' },
  income: { label: 'Income tax', tone: 'tax' },
  micro: { label: 'Ceiling', tone: 'limit' },
  'vat-limit': { label: 'Ceiling', tone: 'limit' },
  acre: { label: 'ACRE', tone: 'urssaf' },
  cfe: { label: 'CFE', tone: 'tax' },
};

export const IconBell = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
);

/** What the main button of a reminder does: mark the invoice paid, open the right page, or just "done". */
export function useAct(data: AppData, update: Update, go: GoTo) {
  const toast = useToast();
  return (n: Notice): { label: string; run: () => void } => {
    if (n.kind === 'invoice') {
      return {
        label: t('Mark paid'),
        run: () => {
          const e = data.entries.find((x) => x.id === n.ref);
          update((d) => ({ ...d, entries: d.entries.map((x) => (x.id === n.ref ? { ...x, paid: true, paidOn: isoDate() } : x)) }));
          toast(<>{t('Marked paid:')} <b>{e?.label ?? n.label}</b></>, {
            tone: 'success',
            undo: e ? () => update((d) => ({ ...d, entries: d.entries.map((x) => (x.id === e.id ? { ...x, paid: false, paidOn: '' } : x)) })) : undefined,
          });
        },
      };
    }
    if (n.kind === 'urssaf') return { label: t('Record payment'), run: () => go('taxes') };
    if (n.kind === 'vat') return { label: t('Record payment'), run: () => go('vat') };
    if (n.kind === 'tax') return { label: t('Open'), run: () => go(data.taxItems.find((x) => x.id === n.ref)?.scope === 'personal' ? 'personal' : 'taxes') };
    return {
      label: n.once ? t('Got it') : t('Done'),
      run: () => {
        void markDone(n.key);
        toast(t('Marked done'), { undo: () => void markDone(n.key, false) });
      },
    };
  };
}

export function NoticeItem({ n, data, update, go, compact = false, onAct }: { n: Notice; data: AppData; update: Update; go: GoTo; compact?: boolean; onAct?: () => void }) {
  const act = useAct(data, update, go)(n);
  const cur = data.profile.currency || 'EUR';
  const link = linkOf(n);
  const meta = KIND_META[n.kind];
  const urgent = n.stage === 'late' || n.stage === 'today' || n.stage === 'last-day';
  return (
    <div className={'notice' + (n.read ? '' : ' unread') + (urgent ? ' urgent' : '') + (compact ? ' compact' : '')}>
      <span className={'notice-tag tone-' + meta.tone}>{t(meta.label)}</span>
      <div className="notice-main">
        <b className="notice-title">{titleOf(n)}</b>
        <span className={'notice-when' + (n.daysLeft < 0 ? ' late' : urgent ? ' soon' : '')}>{whenOf(n)}</span>
        {!compact && <span className="notice-body">{bodyOf(n, cur)}</span>}
      </div>
      <div className="notice-actions">
        <button className="btn sm" onClick={() => { void markRead([n.fireKey]); act.run(); onAct?.(); }}>{act.label}</button>
        {link && !compact && <a className="btn sm ghost" href={link} target="_blank" rel="noreferrer" onClick={() => void markRead([n.fireKey])}>{t('Open site')}</a>}
        {!compact && !n.once && n.kind !== 'invoice' && act.label !== t('Done') && (
          <button className="link-btn small" onClick={() => void markDone(n.key)} title={t('Hide it: already done somewhere else')}>{t('Already done')}</button>
        )}
      </div>
    </div>
  );
}

/** Bell in the top bar, with the list of active reminders. */
export function NotificationBell({ list, unread, data, update, go }: { list: Notice[]; unread: number; data: AppData; update: Update; go: GoTo }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('.toast, .toasts') && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const urgent = list.filter((n) => n.stage === 'late' || n.stage === 'today' || n.stage === 'last-day').length;
  return (
    <div className="bell" ref={ref}>
      <button className={'bell-btn' + (unread ? ' has' : '')} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={tn(unread, '{n} new reminder', '{n} new reminders')} title={t('Reminders')}>
        <IconBell />
        {unread > 0 && <span className={'bell-badge' + (urgent ? ' urgent' : '')}>{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="bell-pop" role="dialog" aria-label={t('Reminders')}>
          <div className="bell-head">
            <div>
              <b>{t('Reminders')}</b>
              <span className="small">{list.length ? tn(list.length, '{n} thing to do', '{n} things to do') : t('Nothing to do')}</span>
            </div>
            {unread > 0 && <button className="link-btn small" onClick={() => void markRead(list.map((n) => n.fireKey))}>{t('Mark all read')}</button>}
          </div>
          <div className="bell-list">
            {list.map((n) => <NoticeItem key={n.key} n={n} data={data} update={update} go={(w) => { setOpen(false); go(w); }} />)}
            {list.length === 0 && (
              <div className="bell-empty">
                <span className="bell-empty-icon"><IconBell size={20} /></span>
                <b>{t('All clear')}</b>
                <span className="small">{t('URSSAF, VAT, taxes and unpaid invoices: Cockpit tells you here, and by email, as soon as something needs you.')}</span>
              </div>
            )}
          </div>
          <div className="bell-foot">
            <button className="link-btn small" onClick={() => { setOpen(false); go('taxes'); }}>{t('Reminder settings')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
