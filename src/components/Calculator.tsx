import { useState } from 'react';
import { isoDate, money, pct } from '../lib/format';
import { locale, t } from '../lib/i18n';
import { rateOn } from '../lib/tax';
import { effectiveTax } from '../lib/vat';
import type { AppData } from '../types';
import { Field, Seg } from './ui';

/* Finance calculator: a simulator (excl. tax ↔ incl. tax ↔ net in your pocket) and a plain calculator. */

/** Safe arithmetic: numbers, + − × ÷, %, parentheses. No eval. Returns null when the expression is not valid. */
export function evaluate(expr: string): number | null {
  const src = expr.replace(/\s| | /g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.');
  if (!src || src.length > 200) return null;
  let i = 0;
  const peek = () => src[i];
  const num = (): number | null => {
    const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(src.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  // factor := ('+'|'-') factor | '(' expr ')' | number, then optional '%'
  const factor = (): number | null => {
    const c = peek();
    if (c === '-' || c === '+') {
      i++;
      const v = factor();
      return v === null ? null : c === '-' ? -v : v;
    }
    let v: number | null;
    if (c === '(') {
      i++;
      v = sum();
      if (peek() !== ')') return null;
      i++;
    } else v = num();
    if (v === null) return null;
    while (peek() === '%') {
      i++;
      v /= 100;
    }
    return v;
  };
  const product = (): number | null => {
    let v = factor();
    while (v !== null && (peek() === '*' || peek() === '/')) {
      const op = src[i++];
      const r = factor();
      if (r === null) return null;
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const sum = (): number | null => {
    let v = product();
    while (v !== null && (peek() === '+' || peek() === '-')) {
      const op = src[i++];
      // "1000 + 20%" means 1000 plus 20 % of 1000, like on a pocket calculator.
      const start = i;
      let r = product();
      if (r === null) return null;
      if (src[i - 1] === '%' && !src.slice(start, i).includes('(')) r = v * r;
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const out = sum();
  return out !== null && i === src.length && Number.isFinite(out) ? out : null;
}

type Mode = 'ht' | 'ttc' | 'net' | 'tjm';

export function FinanceCalculator({ data }: { data: AppData }) {
  const tax = data.profile.tax;
  const cur = data.profile.currency || 'EUR';
  const m = (n: number) => money(n, cur);
  const m2 = (n: number) => {
    try {
      return new Intl.NumberFormat(locale(), { style: 'currency', currency: cur, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
    } catch {
      return n.toFixed(2);
    }
  };
  const [tab, setTab] = useState<'sim' | 'calc'>('sim');
  const [mode, setMode] = useState<Mode>('ht');
  const [raw, setRaw] = useState('1000');
  const [days, setDays] = useState('20');
  const [withVat, setWithVat] = useState(() => !!effectiveTax(data).vat.from);
  const [expr, setExpr] = useState('');
  const [history, setHistory] = useState<{ e: string; v: number }[]>([]);

  const r = rateOn(tax, isoDate());
  const vatRate = withVat ? tax.vat.rate || 20 : 0;
  const n = evaluate(raw) ?? 0;
  const d = evaluate(days) ?? 0;
  const ht = mode === 'ht' ? n : mode === 'ttc' ? n / (1 + vatRate / 100) : mode === 'net' ? n / (1 - r.total / 100) : n * d;
  const vat = (ht * vatRate) / 100;
  const contrib = (ht * r.total) / 100;
  const net = ht - contrib;
  const result = evaluate(expr);

  const press = (k: string) => {
    if (k === 'C') return setExpr('');
    if (k === '⌫') return setExpr(expr.slice(0, -1));
    if (k === '=') {
      if (result === null) return;
      setHistory([{ e: expr, v: result }, ...history].slice(0, 8));
      setExpr(String(Math.round(result * 100) / 100));
      return;
    }
    setExpr(expr + k);
  };
  const keys = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '%', '0', ',', '='];

  return (
    <div className="card calc" style={{ gap: '1rem' }}>
      <div className="head">
        <div>
          <div className="card-title">{t('Calculator')}</div>
          <div className="small">{tab === 'sim' ? t('From any amount: excl. tax, VAT, incl. tax, contributions and what you keep.') : t('Type or tap. "1000 + 20%" adds 20 % of 1000.')}</div>
        </div>
        <Seg label={t('Calculator')} value={tab} onChange={setTab} options={[['sim', t('Simulator')], ['calc', t('Calculator')]]} />
      </div>

      {tab === 'sim' ? (
        <>
          <Seg label={t('I know')} value={mode} onChange={setMode} options={[['ht', t('Excl. tax')], ['ttc', t('Incl. tax')], ['net', t('Net wanted')], ['tjm', t('Day rate')]]} />
          <div className="form-grid">
            <Field label={mode === 'tjm' ? t('Day rate excl. tax') : mode === 'net' ? t('Net you want to keep') : mode === 'ttc' ? t('Amount incl. tax') : t('Amount excl. tax')}>
              <input className="input calc-input" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value)} />
            </Field>
            {mode === 'tjm' && (
              <Field label={t('Days')}>
                <input className="input calc-input" inputMode="decimal" value={days} onChange={(e) => setDays(e.target.value)} />
              </Field>
            )}
            <Field label={t('VAT')}>
              <Seg label={t('VAT')} value={withVat ? 'on' : 'off'} onChange={(v) => setWithVat(v === 'on')} options={[['on', pct(tax.vat.rate || 20)], ['off', t('No VAT')]]} />
            </Field>
          </div>
          <div className="calc-out">
            <div className="calc-row"><span>{t('Excl. tax (your turnover)')}</span><b>{m2(ht)}</b></div>
            {withVat && <div className="calc-row sub"><span>{t('VAT {p}, paid back to the State', { p: pct(vatRate) })}</span><span>+ {m2(vat)}</span></div>}
            {withVat && <div className="calc-row strong"><span>{t('Incl. tax, to invoice')}</span><b>{m2(ht + vat)}</b></div>}
            <div className="calc-row sub"><span>{t('URSSAF, CFP and income tax · {p}', { p: pct(r.total) })}{r.acre ? ' (ACRE)' : ''}</span><span>− {m2(contrib)}</span></div>
            <div className="calc-row total"><span>{t('Net in your pocket')}</span><b>{m2(net)}</b></div>
            {mode === 'tjm' && d > 0 && <div className="small">{t('That is {a} net per day, {b} per month of 20 days.', { a: m(net / d), b: m((net / d) * 20) })}</div>}
          </div>
        </>
      ) : (
        <div className="calc-pad-wrap">
          <div className="calc-screen">
            <input className="calc-expr" value={expr} onChange={(e) => setExpr(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && press('=')} placeholder="0" aria-label={t('Expression')} />
            <b className="calc-result">{expr ? (result === null ? '…' : (Math.round(result * 100) / 100).toLocaleString(locale())) : ''}</b>
          </div>
          <div className="calc-pad">
            {keys.map((k) => (
              <button key={k} type="button" className={'calc-key' + (k === '=' ? ' eq' : /[÷×−+%()C]/.test(k) ? ' op' : '')} onClick={() => press(k)}>{k}</button>
            ))}
          </div>
          {history.length > 0 && (
            <div className="calc-history">
              {history.map((h, i) => (
                <button key={i} type="button" className="calc-hist" onClick={() => setExpr(String(Math.round(h.v * 100) / 100))} title={t('Use this result')}>
                  <span className="ellipsis">{h.e}</span>
                  <b>{(Math.round(h.v * 100) / 100).toLocaleString(locale())}</b>
                </button>
              ))}
              <button type="button" className="link-btn small" onClick={() => { setRaw(String(Math.round((history[0].v) * 100) / 100)); setTab('sim'); }}>{t('Send the last result to the simulator')}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
