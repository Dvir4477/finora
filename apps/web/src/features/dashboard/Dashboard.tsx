/**
 * Dashboard (Phase 1 shell). Every number comes from @finora/engine,
 * the same functions the reports will use, so screens cannot disagree.
 * Until the data layer is wired, it runs on clearly labelled demo data.
 */
import { daysBetween, periodTotals, safeToSpend, savingsRate } from '@finora/engine';
import { useSettings } from '../../app/settings.tsx';
import { DEMO_TODAY, DEMO_PAYDAY, demoBalances, demoTransactions } from '../../lib/demo.ts';

export function Dashboard() {
  const { t, money } = useSettings();
  const days = daysBetween(DEMO_TODAY, DEMO_PAYDAY);
  const s = safeToSpend(demoBalances.balanceMinor, demoBalances.dueMinor, demoBalances.plannedSavingsMinor, days);
  const totals = periodTotals(demoTransactions, { from: '2026-12-01', to: '2026-12-31', baseCurrency: 'ILS' });
  const rate = savingsRate(totals);

  const kpis = [
    { key: 'kpi.income', value: money(totals.incomeMinor) },
    { key: 'kpi.expenses', value: money(totals.expensesMinor) },
    { key: 'kpi.net', value: money(totals.netMinor) },
    { key: 'kpi.savingsRate', value: rate === null ? t('kpi.noIncome') : `${Math.round(rate * 100)}%` },
  ];

  return (
    <div className="flex flex-col gap-5">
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

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.key} className="card flex flex-col gap-1 p-5">
            <p className="text-sm text-muted">{t(k.key)}</p>
            <p className="num text-2xl font-bold">{k.value}</p>
          </div>
        ))}
      </section>

      <p className="text-xs text-muted">{t('footer.demo')}</p>
    </div>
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
