/**
 * "Where did the money go": this month's spending by category as a donut and a ranked list.
 * Expenses minus refunds, by purchase date; transfers, adjustments and planned rows are left out.
 */
import { useMemo, useState } from 'react';
import { addDays, addMonths, type Transaction } from '@finora/engine';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';

const TOP = 5;
const OTHER_COLOR = 'var(--muted)';

export function categorySpend(txs: readonly Transaction[], month: string) {
  const to = addDays(addMonths(month, 1), -1);
  const by = new Map<string, number>();
  for (const x of txs) {
    if ((x.type !== 'expense' && x.type !== 'refund') || x.txDate < month || x.txDate > to) continue;
    if ((x as { status?: string }).status === 'planned') continue;
    const k = x.categoryId ?? 'uncategorized';
    by.set(k, (by.get(k) ?? 0) - x.amountMinor);
  }
  return [...by].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

export function WhereMoneyWent({ txs, month }: { txs: readonly Transaction[]; month: string }) {
  const { t, money, privacy } = useSettings();
  const { categories } = useData();
  const [hover, setHover] = useState<number | null>(null);
  const rows = useMemo(() => {
    const all = categorySpend(txs, month);
    const top = all.slice(0, TOP).map(([id, v]) => {
      const c = categories.find((x) => x.id === id);
      return { id, value: v, name: c ? rowName(c, t) : t('where.uncategorized'), color: c?.color ?? OTHER_COLOR };
    });
    const rest = all.slice(TOP).reduce((s, [, v]) => s + v, 0);
    if (rest > 0) top.push({ id: 'other', value: rest, name: t('where.other'), color: OTHER_COLOR });
    return top;
  }, [txs, month, categories, t]);
  const total = rows.reduce((s, r) => s + r.value, 0);

  // Donut from stroke-dasharray on circles: no path maths, crisp at any size.
  const R = 42, C = 2 * Math.PI * R;
  let offset = 0;
  const arcs = rows.map((r, i) => {
    const len = total ? (r.value / total) * C : 0;
    const a = { ...r, i, len, offset };
    offset += len;
    return a;
  });
  const focus = hover === null ? null : rows[hover];

  return (
    <section className="card card-hover h-full p-5" aria-labelledby="where-title">
      <h2 id="where-title" className="text-[17px] font-semibold">{t('where.title')}</h2>
      <p className="mb-4 text-xs text-muted">{t('where.sub')}</p>
      {total === 0 ? <p className="rounded-xl bg-track px-4 py-6 text-center text-sm text-muted">{t('where.empty')}</p> : (
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
          <div className="relative size-40 shrink-0">
            <svg viewBox="0 0 100 100" className="size-40 -rotate-90" aria-hidden="true">
              <circle cx="50" cy="50" r={R} fill="none" stroke="var(--track)" strokeWidth="11" />
              {arcs.map((a) => (
                <circle key={a.id} cx="50" cy="50" r={R} fill="none" stroke={a.color} strokeWidth={hover === a.i ? 14 : 11}
                  strokeDasharray={`${Math.max(0, a.len - 0.6)} ${C}`} strokeDashoffset={-a.offset}
                  className="transition-[stroke-width] duration-200" onMouseEnter={() => setHover(a.i)} onMouseLeave={() => setHover(null)} />
              ))}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="max-w-24 truncate text-[11px] text-muted">{focus ? focus.name : t('where.total')}</span>
              <span className="num text-base font-bold">{privacy ? '•••' : money(focus ? focus.value : total)}</span>
              {focus && <span className="num text-[11px] text-muted">{Math.round((focus.value / total) * 100)}%</span>}
            </div>
          </div>
          <ul className="flex w-full min-w-0 flex-col gap-2.5">
            {rows.map((r, i) => (
              <li key={r.id} className={`flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-sm transition-colors ${hover === i ? 'bg-track' : ''}`}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <span className="num text-xs text-muted">{Math.round((r.value / total) * 100)}%</span>
                <span className="num w-24 text-end font-medium">{money(r.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The five most recent transactions (not planned, no adjustments). */
export function RecentTransactions({ txs }: { txs: readonly (Transaction & { description?: string })[] }) {
  const { t, money, lang } = useSettings();
  const { categories } = useData();
  const items = [...txs].filter((x) => x.type !== 'adjustment' && (x as { status?: string }).status !== 'planned' && !(x.type === 'transfer' && x.amountMinor > 0))
    .sort((a, b) => b.txDate.localeCompare(a.txDate)).slice(0, 5);
  const fmt = new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <section className="card card-hover h-full p-5" aria-labelledby="recent-title">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="recent-title" className="text-[17px] font-semibold">{t('recent.title')}</h2>
        <a href="#/transactions" className="text-sm text-accent">{t('bs.all')}</a>
      </div>
      <ul className="divide-y divide-line">
        {items.map((x) => {
          const cat = categories.find((c) => c.id === x.categoryId);
          const name = x.type === 'transfer' ? t('recent.transfer') : rowName(cat, t);
          return (
            <li key={x.id} className="flex items-center gap-3 py-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: cat?.color ?? 'var(--muted)' }} aria-hidden="true">{name.slice(0, 1)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{x.description || name}</p>
                <p className="truncate text-xs text-muted">{name} · {fmt.format(new Date(`${x.txDate}T12:00:00Z`))}</p>
              </div>
              <p className={`num text-sm font-semibold ${x.amountMinor > 0 ? 'text-pos' : ''}`}>{x.amountMinor > 0 ? '+' : '−'}{money(Math.abs(x.amountMinor))}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
