/**
 * Income vs expenses by month: 12 months back (solid) and up to 3 ahead (dashed = forecast,
 * built only from known future charges: installments, recurring and card charges).
 * The time axis always runs left to right, in Hebrew too. Bars grow in; hover or focus shows the values.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import { addMonths, periodTotals, addDays, type Transaction } from '@finora/engine';
import { useSettings } from '../../app/settings.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { todayLocal } from '../../lib/today.ts';

export interface MonthPoint { month: number; incomeMinor: number; expenseMinor: number }

/** month = offset from the current month (0 = this month, -1 = last month, 1 = next). */
export function monthlySeries(txs: readonly Transaction[], back = 11, ahead = 3): MonthPoint[] {
  const first = `${todayLocal().slice(0, 7)}-01`;
  const out: MonthPoint[] = [];
  for (let m = -back; m <= ahead; m++) {
    const from = addMonths(first, m);
    const to = addDays(addMonths(from, 1), -1);
    const t = periodTotals(txs, { from, to, baseCurrency: 'ILS', includePlanned: true });
    out.push({ month: m, incomeMinor: t.incomeMinor, expenseMinor: t.expensesMinor });
  }
  // Drop empty future months at the end, so the forecast only shows what is known.
  while (out.length && out[out.length - 1].month > 0 && out[out.length - 1].incomeMinor === 0 && out[out.length - 1].expenseMinor === 0) out.pop();
  return out;
}

export function CashflowChart({ series }: { series: MonthPoint[] }) {
  const { t, lang, money, privacy } = useSettings();
  const [active, setActive] = useState<number | null>(null);
  const locale = LANGUAGES[lang].locale;
  const first = `${todayLocal().slice(0, 7)}-01`;
  const monthFmt = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }), [locale]);
  const longFmt = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }), [locale]);
  const compact = useMemo(() => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }), [locale]);
  const label = (m: number, long = false) => (long ? longFmt : monthFmt).format(new Date(`${addMonths(first, m)}T12:00:00Z`));
  const max = niceCeil(Math.max(1, ...series.flatMap((p) => [p.incomeMinor, p.expenseMinor])) * 1.05);
  const ticks = [1, 0.5].map((f) => (max * f) / 100);
  const focus = active === null ? null : series[active];

  return (
    <section className="card card-hover rise p-5 md:p-6" style={{ '--i': 5 } as CSSProperties} aria-labelledby="cf-title">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="cf-title" className="text-[17px] font-semibold">{t('chart.title')}</h2>
          <p className="text-xs text-muted">{t('chart.sub')}</p>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-muted">
          <Legend swatch="bg-[var(--inc)]" text={t('kpi.income')} />
          <Legend swatch="bg-[var(--exp)]" text={t('kpi.expenses')} />
          <Legend swatch="border-[1.5px] border-dashed border-muted" text={t('chart.forecast')} />
        </div>
      </div>

      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-48" aria-hidden="true" dir="ltr">
          {ticks.map((v, i) => (
            <div key={i} className="absolute inset-x-0 border-t border-dashed border-line" style={{ top: `${(1 - (v * 100) / max) * 100}%` }}>
              <span className="num absolute -top-2.5 start-0 bg-card pe-1 text-[10px] text-muted">{privacy ? '•••' : compact.format(v)}</span>
            </div>
          ))}
        </div>
        <div dir="ltr" className="flex h-48 items-end gap-1.5 border-b border-line ps-8 sm:gap-2" role="list" aria-label={t('chart.title')}>
          {series.map((p, i) => {
            const fc = p.month > 0;
            const style = (v: number, color: string): CSSProperties => ({
              height: `${(v / max) * 100}%`, '--i': i,
              background: fc ? 'transparent' : color, border: fc ? `1.5px dashed ${color}` : undefined,
            } as CSSProperties);
            const summary = `${label(p.month, true)}: ${t('kpi.income')} ${money(p.incomeMinor)}, ${t('kpi.expenses')} ${money(p.expenseMinor)}${fc ? ` (${t('chart.forecast')})` : ''}`;
            return (
              <div key={p.month} role="listitem" tabIndex={0} aria-label={summary}
                onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                className={`flex h-full flex-1 items-end justify-center gap-[3px] rounded-md outline-none transition-colors ${active === i ? 'bg-track' : ''} ${i < series.length - 6 ? 'max-sm:hidden' : ''}`}>
                <div className="bar w-[38%] max-w-4 rounded-t-[4px]" style={style(p.incomeMinor, 'var(--inc)')} />
                <div className="bar w-[38%] max-w-4 rounded-t-[4px]" style={style(p.expenseMinor, 'var(--exp)')} />
              </div>
            );
          })}
        </div>
        <div dir="ltr" className="mt-2 flex gap-1.5 ps-8 sm:gap-2" aria-hidden="true">
          {series.map((p, i) => (
            <div key={p.month} className={`flex-1 truncate text-center text-[10px] sm:text-[11px] ${p.month === 0 ? 'font-bold text-fg' : 'text-muted'} ${i < series.length - 6 ? 'max-sm:hidden' : ''}`}>{label(p.month)}</div>
          ))}
        </div>

        {focus && (
          <div className="pop pointer-events-none absolute -top-2 start-1/2 z-10 min-w-48 -translate-x-1/2 rounded-xl border border-line bg-card px-3 py-2 text-xs shadow-lg rtl:translate-x-1/2" role="status">
            <p className="mb-1 font-semibold">{label(focus.month, true)}{focus.month > 0 ? ` · ${t('chart.forecast')}` : ''}</p>
            <p className="flex justify-between gap-4"><span>{t('kpi.income')}</span><span className="num">{money(focus.incomeMinor)}</span></p>
            <p className="flex justify-between gap-4"><span>{t('kpi.expenses')}</span><span className="num">{money(focus.expenseMinor)}</span></p>
            <p className="mt-1 flex justify-between gap-4 border-t border-line pt-1 font-semibold"><span>{t('kpi.net')}</span><span className={`num ${focus.incomeMinor - focus.expenseMinor < 0 ? 'text-neg' : 'text-pos'}`}>{money(focus.incomeMinor - focus.expenseMinor)}</span></p>
          </div>
        )}
      </div>
    </section>
  );
}

/** Round up to 1, 2, 2.5 or 5 × 10^k, so axis labels are round numbers. */
function niceCeil(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

function Legend({ swatch, text }: { swatch: string; text: string }) {
  return <span className="flex items-center gap-1.5"><span className={`size-2.5 rounded-[3px] ${swatch}`} />{text}</span>;
}
