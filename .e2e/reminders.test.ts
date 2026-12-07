// Unit check of VAT, deadlines and reminders. Run: npx tsx .e2e/reminders.test.ts
import { nextWorkingDay, nthWorkingDayAfter } from '../src/lib/calendar';
import { evaluate } from '../src/components/Calculator';
import { notices, schedule, type Reminder } from '../src/lib/reminders';
import { emptyData } from '../src/lib/store';
import { normalizeTax } from '../src/lib/tax';
import { deadlineOf, periodRows } from '../src/lib/urssaf';
import { wallets } from '../src/lib/wallet';
import { deadlines, toSetAside } from '../src/lib/deadlines';
import { allTxns } from '../src/lib/finance';
import { effectiveTax, vatOn, vatPeriods, vatRows } from '../src/lib/vat';
import { vatStart, vatThresholds } from '../src/lib/thresholds';
import type { AppData, Entry } from '../src/types';

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : ' (want ' + JSON.stringify(want) + ')'}`);
};

eq('Q4 2026 URSSAF deadline moves off Sunday 31 Jan', deadlineOf('2026-12-31'), '2027-02-01');
eq('Q3 2026 URSSAF deadline moves off Saturday 31 Oct (1 Nov holiday)', deadlineOf('2026-09-30'), '2026-11-02');
eq('CA12 2026 due 2nd working day after 1 May', nthWorkingDayAfter('2027-05-01', 2), '2027-05-04');
eq('Easter Monday 2027 is not a working day', nextWorkingDay('2027-03-29'), '2027-03-30');

const tax = normalizeTax({ activity: 'bnc', start: '2026-04-01', acreUntil: '2027-03-31', vat: { from: '2026-11-01' } });
const entry = (id: string, date: string, amount: number, extra: Partial<Entry> = {}): Entry => ({ id, date, label: id, type: 'revenue', category: 'Client work', amount, projectId: '', paid: true, due: '', clientId: '', vatRate: null, ...extra });
const data: AppData = { ...emptyData(), profile: { ...emptyData().profile, tax }, entries: [entry('oct', '2026-10-15', 4000), entry('nov', '2026-11-20', 5000), entry('abroad', '2026-12-02', 1000, { vatRate: 0 }), entry('dec', '2026-12-10', 3000, { paid: false })] };

eq('VAT only from the November invoice, not on 0 % lines', vatOn(data.entries, tax), { base: 8000, vat: 1600, ttc: 9600, lines: 2 });
eq('VAT periods: CA12 for 2026, then quarterly CA3', vatPeriods(tax, '2027-04-10').map((p) => `${p.form} ${p.start}→${p.end} due ${p.deadline}`), [
  'CA12 2026-11-01→2026-12-31 due 2027-05-04',
  'CA3 2027-01-01→2027-03-31 due 2027-04-19',
  'CA3 2027-04-01→2027-06-30 due 2027-07-19',
]);

const r: Reminder = { key: 'urssaf:2026-12-31', kind: 'urssaf', opens: '2027-01-01', deadline: '2027-02-01', amount: 0, label: '' };
eq('URSSAF reminder schedule (every 7 days, D-3, D-1, D, then late)', schedule(r, 7, '2027-02-16').map((x) => `${x.date.slice(5)} ${x.stage}`), [
  '01-01 open', '01-08 reminder', '01-15 reminder', '01-22 reminder', '01-29 soon', '01-31 last-day', '02-01 today', '02-08 late', '02-15 late',
]);
const on = (today: string) => notices(data, today).map((n) => `${n.kind}:${n.stage}`);
eq('12 Jan 2027: Q4 URSSAF reminder, December invoice overdue (30-day term)', on('2027-01-12').filter((x) => !x.startsWith('urssaf:late')), ['invoice:late', 'urssaf:reminder']);
const paid: AppData = { ...data, taxPayments: [{ id: 'p', kind: 'urssaf', periodStart: '2026-10-01', periodEnd: '2026-12-31', revenue: 0, amount: 0, paidOn: '2027-01-10', notes: '' }] };
eq('Marked paid: the URSSAF reminder stops', notices(paid, '2027-01-12').some((n) => n.key === 'urssaf:2026-12-31'), false);

// Automatic VAT start: a services micro-entreprise started on 8 April 2026, payments as received.
const auto = normalizeTax({ activity: 'bnc', start: '2026-04-08', acreUntil: '2027-03-31' });
// The real invoices: issued at month end, paid about 30 days later (date = invoice, paidOn = money in).
const pay = (id: string, date: string, amount: number, paidOn = '') => entry(id, date, amount, { paid: !!paidOn, paidOn, label: id });
const real: AppData = { ...emptyData(), profile: { ...emptyData().profile, tax: auto }, entries: [
  pay('Avril 1', '2026-04-26', 3000, '2026-05-20'), pay('Avril 2', '2026-04-26', 2600, '2026-06-03'), pay('Mai', '2026-05-29', 6600, '2026-06-30'),
  pay('Juin', '2026-07-30', 8800, '2026-07-31'), pay('Juillet', '2026-07-31', 8570, '2026-08-31'), pay('Aout', '2026-08-31', 2370, '2026-10-01'),
  pay('Septembre', '2026-09-30', 8665, '2026-11-02'), pay('Octobre', '2026-10-30', 8650, '2026-11-30'), pay('Novembre', '2026-11-30', 7880),
] };
eq('2026 thresholds cut to 268 days of activity', vatThresholds(auto, 2026), { base: 27534, major: 30288, prorata: 268 / 365 });
const st = vatStart(real, '2026-12-06');
eq('VAT starts with the payment that crossed 30 288 €', [st.from, st.why, st.crossing?.label, st.crossing?.total], ['2026-10-01', 'major', 'Aout', 31940]);
eq('VAT only on invoices for work from 1 Oct (October, November), not August or September', real.entries.map((e) => vatOn([e], effectiveTax(real, '2026-12-06')).vat), [0, 0, 0, 0, 0, 0, 0, 1730, 1576]);
eq('2026 CA12: VAT of what was received (October invoice, paid 30 Nov)', vatRows(real, '2026-12-06').map((r) => [r.form, r.start, Math.round(r.collected.vat)]), [['CA12', '2026-10-01', 1730]]);
eq('Not crossed yet in August', vatStart(real, '2026-09-15').from, '');

// Invoiced vs cashed in: invoice at month end, paid 30 days later.
const cashData: AppData = { ...emptyData(), profile: { ...emptyData().profile, tax: auto }, entries: [
  entry('sep', '2026-09-30', 5000, { paidOn: '2026-10-30' }),
  entry('oct', '2026-10-31', 6000, { paidOn: '2026-11-30' }),
  entry('nov', '2026-11-30', 7000, { paid: false, due: '2026-12-30' }),
] };
const q = (end: string) => periodRows(cashData, '2026-12-06').find((r) => r.end === end)?.estimate.gross;
eq('URSSAF Q3 2026 counts nothing (the September invoice was paid in October)', q('2026-09-30'), 0);
eq('URSSAF Q4 2026 counts what was cashed in Oct–Dec', q('2026-12-31'), 11000);
const wl = wallets(cashData, allTxns(cashData, new Date('2026-12-06T12:00:00')), '2026-11', '2026-11', '2026-12-06');
eq('Wallet invoiced in November: the November invoice (waiting)', [wl.invoiced.ht, wl.invoiced.lines.map((l) => l.status)], [7000, ['waiting']]);
eq('Wallet cashed in November: the October invoice', [wl.cashed.ht, wl.cashed.lines.map((l) => l.id)], [6000, ['oct']]);
eq('Wallet net = HT − URSSAF − CFP − VL (ACRE 15,2 %)', Math.round(wl.cashed.net), Math.round(6000 * (1 - 0.152)));

// Calendar of the coming months, for the real invoices with VAT from 1 Oct 2026.
const cal: AppData = { ...real, taxPayments: [
  { id: 'q2', kind: 'urssaf', periodStart: '2026-04-13', periodEnd: '2026-06-30', revenue: 12200, amount: 1854, paidOn: '2026-07-31', notes: '' },
  { id: 'q3', kind: 'urssaf', periodStart: '2026-07-01', periodEnd: '2026-09-30', revenue: 17370, amount: 2640, paidOn: '2026-10-17', notes: '' },
], profile: { ...real.profile, tax: { ...real.profile.tax, vat: { ...real.profile.tax.vat, auto: false, from: '2026-10-01' } } } };
eq('Calendar on 7 Dec 2026', deadlines(cal, '2026-12-07').map((d) => `${d.deadline} ${d.kind}`).slice(0, 7), [
  '2026-12-30 invoice', '2027-02-01 urssaf', '2027-03-31 acre', '2027-04-19 vat', '2027-04-30 urssaf', '2027-05-04 vat', '2027-05-21 income',
]);
eq('No CFE in 2026 (year of creation), CFE due 15 Dec 2027', [deadlines(cal, '2026-12-07', new Map(), 13).some((d) => d.key === 'cfe:2026'), deadlines(cal, '2027-11-20').find((d) => d.kind === 'cfe')?.deadline], [false, '2027-12-15']);
const aside = toSetAside(cal, '2026-12-07');
eq('Money to keep aside: URSSAF Q4 estimate + VAT of the October invoice', [Math.round(aside.urssaf), Math.round(aside.vat)], [2992, 1730]);

eq('calculator: 1000 + 20%', evaluate('1000 + 20%'), 1200);
eq('calculator: (1 200,5 − 200) × 2', evaluate('(1 200,5 − 200) × 2'), 2001);
eq('calculator: rejects junk', evaluate('2+*3'), null);

if (fail) {
  console.log(`\n${fail} failed`);
  process.exit(1);
}
console.log('\nall passed');
