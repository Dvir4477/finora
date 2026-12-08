/**
 * Dashboard. Every number comes from @finora/engine, the same functions the reports use.
 * With no transactions yet it shows clearly labelled demo data; after the first real
 * transaction it switches to the user's own data.
 */
import { useMemo, type CSSProperties } from 'react';
import { addDays, addMonths, daysBetween, dueOutflows, nextPayday, periodTotals, safeToSpend, savingsRate, type Transaction } from '@finora/engine';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { DEMO_TODAY, DEMO_PAYDAY, demoBalances, demoSeries, demoTransactions, demoUpcoming } from '../../lib/demo.ts';
import { todayLocal } from '../../lib/today.ts';
import { useBalances } from '../accounts/Accounts.tsx';
import { useMonthSpend } from '../budget/Budget.tsx';
import { CashflowChart, monthlySeries, type MonthPoint } from './CashflowChart.tsx';
import { RecentTransactions, WhereMoneyWent } from './WhereMoneyWent.tsx';
import { AnimatedNumber, Rise, Skeleton, Sparkline } from '../../ui/motion.tsx';
import { Icon } from '../../ui/Icon.tsx';

export function Dashboard() {
  const { t } = useSettings();
  const { transactions, ready } = useData();
  if (!ready) return <DashboardSkeleton />;

  if (transactions.length === 0) {
    return (
      <div className="flex flex-col gap-5">
        <Rise className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-warn px-4 py-3 text-sm">
          <span>{t('dash.demoBanner')}</span>
          <a href="#/transactions" className="font-semibold text-accent underline">{t('dash.goTx')}</a>
        </Rise>
        <DemoHero />
        <Kpis txs={demoTransactions} series={demoSeries} month="2026-12-01" asOf={DEMO_TODAY} />
        <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          <Rise index={6}><WhereMoneyWent txs={demoTransactions} month="2026-12-01" /></Rise>
          <Rise index={7}><DemoUpcoming /></Rise>
        </div>
        <CashflowChart series={demoSeries} />
        <p className="text-xs text-muted">{t('footer.demo')}</p>
      </div>
    );
  }

  return <RealDashboard />;
}

function RealDashboard() {
  const { t, lang } = useSettings();
  const { transactions } = useData();
  const today = todayLocal();
  const from = `${today.slice(0, 7)}-01`;
  const series = useMemo(() => monthlySeries(transactions), [transactions]);
  const monthName = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${from}T12:00:00Z`));
  return (
    <div className="flex flex-col gap-5">
      <BackupReminder />
      <RealHero />
      <h2 className="rise text-sm font-semibold text-muted" style={{ '--i': 1 } as CSSProperties}>{t('dash.thisMonth', { month: monthName })}</h2>
      <Kpis txs={transactions} series={series} month={from} asOf={today} />
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <Rise index={6}><WhereMoneyWent txs={transactions} month={from} /></Rise>
        <Rise index={7}><BudgetSnapshot /></Rise>
      </div>
      <CashflowChart series={series} />
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <Rise index={8}><Upcoming /></Rise>
        <Rise index={9}><RecentTransactions txs={transactions} /></Rise>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <Skeleton className="h-44" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
      <Skeleton className="h-72" />
    </div>
  );
}

/** Data lives only in this browser: remind to back up when there is none, or it is over 14 days old. */
function BackupReminder() {
  const { t } = useSettings();
  const { lastBackupAt } = useData();
  const old = lastBackupAt ? Date.now() - Date.parse(lastBackupAt) > 14 * 86_400_000 : true;
  if (!old) return null;
  return (
    <Rise className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn px-4 py-3 text-sm">
      <span className="flex items-center gap-2"><Icon name="shield" className="text-warn" />{lastBackupAt ? t('io.remindOld') : t('io.remind')}</span>
      <a href="#/importExport" className="font-semibold text-accent underline">{t('io.remindLink')}</a>
    </Rise>
  );
}

/** "Left to spend until payday" on the user's own data: liquid balances − charges due before payday. */
function RealHero() {
  const { t } = useSettings();
  const { transactions, payDay } = useData();
  const today = todayLocal();
  const b = useBalances(today);
  if (!payDay || !b.allChecked) {
    return (
      <Rise className="card hero-glow flex flex-wrap items-center justify-between gap-4 p-6">
        <p className="text-sm">{t('hero.setup')}</p>
        <a href="#/accounts" className="flex h-11 items-center rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent no-underline">{t('hero.setupLink')}</a>
      </Rise>
    );
  }
  const payday = nextPayday(today, payDay);
  const days = daysBetween(today, payday);
  const due = dueOutflows(transactions, today, payday, b.liquidIds);
  const s = safeToSpend(b.liquidMinor, due, 0, days);
  return (
    <HeroLayout free={s.freeMinor} perDay={s.perDayMinor} days={days} monthProgress={monthProgress(today)} rows={[
      { label: t('hero.balance'), note: t('hero.balanceNote'), value: b.liquidMinor },
      { label: t('hero.due'), note: t('hero.dueNote'), value: -due, minus: true },
      { label: t('hero.savings'), note: t('hero.savingsNote'), value: 0, minus: true },
    ]} />
  );
}

function monthProgress(d: string) {
  const first = `${d.slice(0, 7)}-01`;
  const days = daysBetween(first, addDays(addMonths(first, 1), -1)) + 1;
  return { day: daysBetween(first, d) + 1, days };
}

function HeroLayout({ free, perDay, days, rows, monthProgress: mp }: { free: number; perDay: number | null; days: number; monthProgress: { day: number; days: number }; rows: { label: string; note?: string; value: number; minus?: boolean }[] }) {
  const { t, money } = useSettings();
  return (
    <Rise as="section" className="card hero-glow grid gap-7 p-6 md:grid-cols-2 md:p-7">
      <div className="flex flex-col justify-center gap-2" aria-labelledby="hero-label">
        <p id="hero-label" className="text-sm text-muted">{t('hero.label')}</p>
        <AnimatedNumber value={free} format={money} duration={900} className={`num text-5xl font-bold tracking-tight md:text-[52px] ${free < 0 ? 'text-neg' : ''}`} />
        <p className="text-sm">
          {perDay !== null && perDay > 0 && <>{t('hero.perDay', { amount: money(perDay) })} · </>}{t('hero.daysLeft', { count: days })}
        </p>
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-track" role="progressbar" aria-valuenow={mp.day} aria-valuemin={1} aria-valuemax={mp.days} aria-label={t('hero.monthProgress', { day: mp.day, days: mp.days })}>
            <div className="fill h-1.5 rounded-full bg-accent" style={{ width: `${(mp.day / mp.days) * 100}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted">{t('hero.monthProgress', { day: mp.day, days: mp.days })}</p>
        </div>
      </div>
      <dl className="flex flex-col gap-3 border-line md:border-s md:ps-7">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3">
            <dt><span className="text-sm">{r.label}</span>{r.note && <span className="block text-xs text-muted">{r.note}</span>}</dt>
            <dd className="num text-[15px] font-medium">{r.minus ? '−' : ''}{money(Math.abs(r.value))}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between border-t border-line pt-3 font-semibold">
          <dt>{t('hero.free')}</dt>
          <dd><AnimatedNumber value={free} format={money} duration={900} className={`num text-lg ${free < 0 ? 'text-neg' : 'text-accent'}`} /></dd>
        </div>
      </dl>
    </Rise>
  );
}

function DemoHero() {
  const { t } = useSettings();
  const days = daysBetween(DEMO_TODAY, DEMO_PAYDAY);
  const s = safeToSpend(demoBalances.balanceMinor, demoBalances.dueMinor, demoBalances.plannedSavingsMinor, days);
  return (
    <HeroLayout free={s.freeMinor} perDay={s.perDayMinor} days={days} monthProgress={monthProgress(DEMO_TODAY)} rows={[
      { label: t('hero.balance'), value: demoBalances.balanceMinor },
      { label: t('hero.due'), value: demoBalances.dueMinor, minus: true },
      { label: t('hero.savings'), value: demoBalances.plannedSavingsMinor, minus: true },
    ]} />
  );
}

/** Three money KPIs for the month with the change from last month and an 8-month sparkline, plus the savings rate. */
function Kpis({ txs, series, month, asOf }: { txs: readonly Transaction[]; series: MonthPoint[]; month: string; asOf: string }) {
  const { t, money } = useSettings();
  const to = addDays(addMonths(month, 1), -1);
  const cur = periodTotals(txs, { from: month, to, baseCurrency: 'ILS' });
  // Fair comparison: this month so far against last month up to the same day (not a whole month).
  const prevFrom = addMonths(month, -1);
  const prevEnd = addDays(month, -1);
  const sameDay = addMonths(asOf, -1);
  let prev = periodTotals(txs, { from: prevFrom, to: sameDay < prevEnd ? sameDay : prevEnd, baseCurrency: 'ILS' });
  const rate = savingsRate(cur);
  const hist = series.filter((p) => p.month <= 0).slice(-8);
  const change = (a: number, b: number) => (b === 0 ? null : (a - b) / Math.abs(b));
  const kpis = [
    { key: 'kpi.income', value: cur.incomeMinor, chg: change(cur.incomeMinor, prev.incomeMinor), good: 1, spark: hist.map((p) => p.incomeMinor), color: 'var(--inc)' },
    { key: 'kpi.expenses', value: cur.expensesMinor, chg: change(cur.expensesMinor, prev.expensesMinor), good: -1, spark: hist.map((p) => p.expenseMinor), color: 'var(--exp)' },
    { key: 'kpi.net', value: cur.netMinor, chg: change(cur.netMinor, prev.netMinor), good: 1, spark: hist.map((p) => p.incomeMinor - p.expenseMinor), color: 'var(--info)' },
  ];
  return (
    <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {kpis.map((k, i) => (
        <Rise key={k.key} index={i + 2} className="card card-hover flex min-w-0 flex-col gap-1 p-4 sm:p-5">
          <p className="text-sm text-muted">{t(k.key)}</p>
          <AnimatedNumber value={k.value} format={money} className="num truncate text-lg font-bold sm:text-2xl" />
          <Change chg={k.chg} good={k.good} />
          <div className="mt-2"><Sparkline values={k.spark} color={k.color} /></div>
        </Rise>
      ))}
      <Rise index={5} className="card card-hover flex min-w-0 flex-col gap-1 p-4 sm:p-5">
        <p className="text-sm text-muted">{t('kpi.savingsRate')}</p>
        {rate === null ? <p className="text-sm text-muted">{t('kpi.noIncome')}</p> : (
          <>
            <AnimatedNumber value={Math.round(rate * 100)} format={(v) => `${v}%`} className="num text-lg font-bold sm:text-2xl" />
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-track">
              <div className={`fill h-2 rounded-full ${rate < 0 ? 'bg-neg' : 'bg-accent'}`} style={{ width: `${Math.max(0, Math.min(100, rate * 100))}%` }} />
            </div>
          </>
        )}
      </Rise>
    </section>
  );
}

function Change({ chg, good }: { chg: number | null; good: number }) {
  const { t } = useSettings();
  if (chg === null || !Number.isFinite(chg)) return <p className="text-xs text-muted">{t('kpi.noPrev')}</p>;
  const pct = Math.round(chg * 1000) / 10;
  const positive = pct === 0 ? null : (pct > 0) === (good > 0);
  return (
    <p className="flex items-center gap-1 text-xs">
      <span className={`num inline-flex items-center gap-0.5 font-semibold ${positive === null ? 'text-muted' : positive ? 'text-pos' : 'text-neg'}`}>
        {pct !== 0 && <Icon name={pct > 0 ? 'arrowUp' : 'arrowDown'} size={12} strokeWidth={2.4} />}
        {Math.abs(pct)}%
      </span>
      <span className="text-muted">{t('kpi.vsLastMonth')}</span>
    </p>
  );
}

/** Charges and income in the next 14 days, from installments, recurring payments and card charges. */
function Upcoming() {
  const { t, money, lang } = useSettings();
  const { transactions, categories, cards } = useData();
  const today = todayLocal();
  const until = addDays(today, 14);
  const items = transactions.filter((x) => x.chargeDate > today && x.chargeDate <= until && x.type !== 'adjustment')
    .sort((a, b) => a.chargeDate.localeCompare(b.chargeDate)).slice(0, 6);
  const fmt = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <section className="card card-hover h-full p-5" aria-labelledby="up-title">
      <h2 id="up-title" className="text-[17px] font-semibold">{t('up.title')}</h2>
      <p className="mb-3 text-xs text-muted">{t('up.sub')}</p>
      {items.length === 0 ? <p className="rounded-xl bg-track px-4 py-6 text-center text-sm text-muted">{t('up.empty')}</p> : (
        <ul className="divide-y divide-line">
          {items.map((x) => {
            const cat = categories.find((c) => c.id === x.categoryId);
            const card = x.cardId ? cards.find((c) => c.id === x.cardId) : undefined;
            return (
              <li key={x.id} className="flex items-center gap-3 py-2.5">
                <span className="num w-14 shrink-0 rounded-lg bg-track py-1.5 text-center text-xs font-semibold">{fmt.format(new Date(`${x.chargeDate}T12:00:00Z`))}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{x.description || rowName(cat, t)}</p>
                  <p className="truncate text-xs text-muted">{card ? card.name : rowName(cat, t)}{x.installmentN ? ` · ${x.installmentN}/${x.installmentCount}` : ''}</p>
                </div>
                <p className={`num text-sm font-semibold ${x.amountMinor > 0 ? 'text-pos' : ''}`}>{x.amountMinor > 0 ? '+' : '−'}{money(Math.abs(x.amountMinor))}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function DemoUpcoming() {
  const { t, money, lang } = useSettings();
  const fmt = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <section className="card card-hover p-5" aria-labelledby="up-demo">
      <h2 id="up-demo" className="text-[17px] font-semibold">{t('up.title')}</h2>
      <p className="mb-3 text-xs text-muted">{t('up.sub')}</p>
      <ul className="divide-y divide-line">
        {demoUpcoming.map((x) => (
          <li key={x.key} className="flex items-center gap-3 py-2.5">
            <span className="num w-14 shrink-0 rounded-lg bg-track py-1.5 text-center text-xs font-semibold">{fmt.format(new Date(`${addDays(DEMO_TODAY, x.days)}T12:00:00Z`))}</span>
            <p className="min-w-0 flex-1 truncate text-sm">{t(`up.demo.${x.key}`)}</p>
            <p className="num text-sm font-semibold">−{money(Math.abs(x.amountMinor))}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The budgeted categories, most used first. */
function BudgetSnapshot() {
  const { t, money } = useSettings();
  const { categories, budgets } = useData();
  const m = useMonthSpend();
  const rows = budgets.map((b) => {
    const cat = categories.find((c) => c.id === b.categoryId);
    const spent = m.spent.get(b.categoryId) ?? 0;
    return { b, cat, spent, ratio: spent / b.amountMinor };
  }).sort((a, z) => z.ratio - a.ratio).slice(0, 5);
  return (
    <section className="card card-hover h-full p-5" aria-labelledby="bs-title">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="bs-title" className="text-[17px] font-semibold">{t('budget.title')}</h2>
        <a href="#/budget" className="text-sm text-accent">{t('bs.all')}</a>
      </div>
      {rows.length === 0 ? <p className="rounded-xl bg-track px-4 py-6 text-center text-sm text-muted">{t('budget.noBudgets')}</p> : (
        <ul className="flex flex-col gap-4">
          {rows.map(({ b, cat, spent, ratio }) => (
            <li key={b.id}>
              <div className="mb-1.5 flex justify-between gap-3 text-sm">
                <span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: cat?.color }} aria-hidden="true" />{rowName(cat, t)}</span>
                <span className="num text-muted"><span className="text-fg">{money(spent)}</span> / {money(b.amountMinor)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-track">
                <div className={`fill h-2 rounded-full ${ratio > 1 ? 'bg-neg' : ratio >= 0.8 ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
