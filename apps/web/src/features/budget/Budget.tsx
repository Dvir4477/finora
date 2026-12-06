/**
 * Monthly budget by category. Spending follows the purchase date (installments: each charge's month).
 * Shows budget, spent, planned, left, and a pace projection that is labelled as an estimate.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { addDays, addMonths, budgetPace, daysBetween, fromMinor, toMinor } from '@finora/engine';
import type { CategoryRow } from '@finora/data';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { todayLocal } from '../../lib/today.ts';

export function useMonthSpend() {
  const { transactions } = useData();
  const today = todayLocal();
  const from = `${today.slice(0, 7)}-01`;
  const to = addDays(addMonths(from, 1), -1);
  return useMemo(() => {
    const spent = new Map<string, number>();
    const planned = new Map<string, number>();
    /** Recurring payments and installments: known amounts, counted once, never projected forward. */
    const fixed = new Map<string, number>();
    const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
    for (const x of transactions) {
      if (x.txDate < from || x.txDate > to || !x.categoryId) continue;
      if (x.type !== 'expense' && x.type !== 'refund') continue;
      add(x.status === 'planned' ? planned : spent, x.categoryId, -x.amountMinor);
      if (x.recurringRuleId || x.installmentPlanId) add(fixed, x.categoryId, -x.amountMinor);
    }
    return { spent, planned, fixed, from, to, day: daysBetween(from, today) + 1, days: daysBetween(from, to) + 1 };
  }, [transactions, from, to, today]);
}

export function Budget() {
  const { t, money, lang } = useSettings();
  const { categories, budgets } = useData();
  const m = useMonthSpend();
  const budgetBy = new Map(budgets.map((b) => [b.categoryId, b.amountMinor]));
  const expenseCats = categories.filter((c) => c.kind === 'expense');
  const totalBudget = budgets.reduce((s, b) => s + b.amountMinor, 0);
  const totalSpent = expenseCats.reduce((s, c) => s + (budgetBy.has(c.id) ? m.spent.get(c.id) ?? 0 : 0), 0);
  const month = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m.from}T12:00:00Z`));

  return (
    <div className="flex flex-col gap-5">
      <p className="rounded-xl border border-line bg-track px-4 py-3 text-sm">{t('budget.note')}</p>
      <section className="grid gap-4 sm:grid-cols-3">
        <Stat label={t('budget.total')} value={money(totalBudget)} />
        <Stat label={t('budget.spent')} value={money(totalSpent)} />
        <Stat label={t('budget.left')} value={money(totalBudget - totalSpent)} negative={totalBudget - totalSpent < 0} />
      </section>
      <section className="card rise p-5" aria-labelledby="budget-month">
        <h2 id="budget-month" className="mb-1 text-lg font-semibold">{t('dash.thisMonth', { month })}</h2>
        {budgets.length === 0 && <p className="mb-2 text-sm text-muted">{t('budget.noBudgets')}</p>}
        <ul className="divide-y divide-line">
          {expenseCats.map((c) => <BudgetRowItem key={c.id} cat={c} budget={budgetBy.get(c.id) ?? 0} spent={m.spent.get(c.id) ?? 0} planned={m.planned.get(c.id) ?? 0} fixed={m.fixed.get(c.id) ?? 0} day={m.day} days={m.days} />)}
        </ul>
      </section>
    </div>
  );
}

function BudgetRowItem({ cat, budget, spent, planned, fixed, day, days }: { cat: CategoryRow; budget: number; spent: number; planned: number; fixed: number; day: number; days: number }) {
  const { t, money } = useSettings();
  const { store } = useData();
  const [value, setValue] = useState(budget ? fromMinor(budget, store.baseCurrency) : '');
  const [error, setError] = useState(false);
  useEffect(() => { setValue(budget ? fromMinor(budget, store.baseCurrency) : ''); }, [budget, store.baseCurrency]);
  const name = rowName(cat, t);
  const ratio = budget > 0 ? spent / budget : null;
  const pct = ratio === null ? 0 : Math.min(100, Math.round(ratio * 100));
  const color = ratio === null ? 'bg-muted' : ratio > 1 ? 'bg-neg' : ratio >= 0.8 && fixed < spent ? 'bg-warn' : 'bg-accent';
  // Only variable spending is projected; fixed charges (already counted in `fixed`) use up budget once.
  const variableSpent = spent - (fixed - planned);
  const pace = budget > 0 ? budgetPace(variableSpent, budget - fixed, day, days) : null;

  async function save(e: FormEvent) {
    e.preventDefault();
    let minor = 0;
    if (value.trim()) { try { minor = toMinor(value, store.baseCurrency); } catch { setError(true); return; } }
    setError(false);
    await store.setBudget(cat.id, Math.max(0, minor));
  }

  return (
    <li className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm font-medium"><span className="size-2.5 rounded-full" style={{ background: cat.color }} aria-hidden="true" />{name}</span>
          <span className="num text-sm">{money(spent)}{budget > 0 && <span className="text-muted"> / {money(budget)}</span>}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-track"><div className={`fill h-2 rounded-full ${color}`} style={{ width: `${pct}%` }} /></div>
        <p className="mt-1 text-xs text-muted">
          {budget === 0 ? t('budget.none') : spent > budget ? <span className="text-neg">{t('budget.over', { amount: money(spent - budget) })}</span> : `${t('budget.left')}: ${money(budget - spent)}`}
          {planned > 0 && ` · ${t('budget.planned', { amount: money(planned) })}`}
        </p>
        {pace && pace.overByMinor > 0 && spent <= budget && <p className="mt-0.5 text-xs text-warn">{t('budget.pace', { amount: money(pace.overByMinor) })}</p>}
      </div>
      <form onSubmit={save} className="flex gap-2">
        <input value={value} onChange={(e) => setValue(e.target.value)} onBlur={(e) => e.currentTarget.form?.requestSubmit()} inputMode="decimal" dir="ltr"
          aria-label={t('budget.set', { name })} aria-invalid={error} className="input num w-32" placeholder="0.00" />
        <button type="submit" className="sr-only">{t('budget.save')}</button>
      </form>
    </li>
  );
}

function Stat({ label, value, negative }: { label: string; value: string; negative?: boolean }) {
  return (
    <div className="card card-hover rise p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className={`num text-2xl font-bold ${negative ? 'text-neg' : ''}`}>{value}</p>
    </div>
  );
}
