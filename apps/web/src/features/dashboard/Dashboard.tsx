/**
 * Dashboard. Every number comes from @finora/engine, the same functions the reports will use.
 * With no transactions yet it shows clearly labelled demo data; after the first real
 * transaction it switches to the user's own data for the current month.
 */
import { addDays, addMonths, daysBetween, periodTotals, safeToSpend, savingsRate, type Transaction } from '@finora/engine';
import { useSettings } from '../../app/settings.tsx';
import { useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { DEMO_TODAY, DEMO_PAYDAY, demoBalances, demoTransactions } from '../../lib/demo.ts';
import { todayLocal } from '../transactions/Transactions.tsx';

export function Dashboard() {
  const { t, lang } = useSettings();
  const { transactions, ready } = useData();
  const demo = ready && transactions.length === 0;
  if (!ready) return null;

  if (demo) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-warn px-4 py-3 text-sm">
          <span>{t('dash.demoBanner')}</span>
          <a href="#/transactions" className="font-semibold text-accent underline">{t('dash.goTx')}</a>
        </div>
        <DemoHero />
        <Kpis txs={demoTransactions} from="2026-12-01" to="2026-12-31" />
        <p className="text-xs text-muted">{t('footer.demo')}</p>
      </div>
    );
  }

  const today = todayLocal();
  const from = `${today.slice(0, 7)}-01`;
  const to = addDays(addMonths(from, 1), -1);
  const monthName = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${from}T12:00:00Z`));
  return (
    <div className="flex flex-col gap-5">
      <h2 className="text-sm font-semibold text-muted">{t('dash.thisMonth', { month: monthName })}</h2>
      <Kpis txs={transactions} from={from} to={to} />
      <p className="rounded-xl bg-track px-4 py-3 text-sm text-muted">{t('dash.balanceLater')}</p>
    </div>
  );
}

function Kpis({ txs, from, to }: { txs: readonly Transaction[]; from: string; to: string }) {
  const { t, money } = useSettings();
  const totals = periodTotals(txs, { from, to, baseCurrency: 'ILS' });
  const rate = savingsRate(totals);
  const kpis = [
    { key: 'kpi.income', value: money(totals.incomeMinor) },
    { key: 'kpi.expenses', value: money(totals.expensesMinor) },
    { key: 'kpi.net', value: money(totals.netMinor) },
    { key: 'kpi.savingsRate', value: rate === null ? t('kpi.noIncome') : `${Math.round(rate * 100)}%` },
  ];
  return (
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {kpis.map((k) => (
        <div key={k.key} className="card flex flex-col gap-1 p-5">
          <p className="text-sm text-muted">{t(k.key)}</p>
          <p className="num text-2xl font-bold">{k.value}</p>
        </div>
      ))}
    </section>
  );
}

function DemoHero() {
  const { t, money } = useSettings();
  const days = daysBetween(DEMO_TODAY, DEMO_PAYDAY);
  const s = safeToSpend(demoBalances.balanceMinor, demoBalances.dueMinor, demoBalances.plannedSavingsMinor, days);
  return (
    <section className="card grid gap-7 p-7 md:grid-cols-2" aria-labelledby="hero-label">
      <div className="flex flex-col justify-center gap-2">
        <p id="hero-label" className="text-sm text-muted">{t('hero.label')}</p>
        <p className="num text-5xl font-bold tracking-tight">{money(s.freeMinor)}</p>
        <p className="text-sm">
          {s.perDayMinor !== null && t('hero.perDay', { amount: money(s.perDayMinor) })} · {t('hero.daysLeft', { count: days })}
        </p>
      </div>
      <dl className="flex flex-col gap-3 border-line md:border-s md:ps-7">
        <Row label={t('hero.balance')} value={money(demoBalances.balanceMinor)} />
        <Row label={t('hero.due')} value={'−' + money(demoBalances.dueMinor)} />
        <Row label={t('hero.savings')} value={'−' + money(demoBalances.plannedSavingsMinor)} />
        <div className="flex items-baseline justify-between border-t border-line pt-3 font-semibold">
          <dt>{t('hero.free')}</dt>
          <dd className="num text-lg text-accent">{money(s.freeMinor)}</dd>
        </div>
      </dl>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-sm">{label}</dt>
      <dd className="num text-[15px] font-medium">{value}</dd>
    </div>
  );
}
