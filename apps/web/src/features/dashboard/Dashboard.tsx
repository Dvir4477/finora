/**
 * Dashboard. Every number comes from @finora/engine, the same functions the reports will use.
 * With no transactions yet it shows clearly labelled demo data; after the first real
 * transaction it switches to the user's own data for the current month.
 */
import { addDays, addMonths, daysBetween, dueOutflows, nextPayday, periodTotals, safeToSpend, savingsRate, type Transaction } from '@finora/engine';
import { useSettings } from '../../app/settings.tsx';
import { useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { DEMO_TODAY, DEMO_PAYDAY, demoBalances, demoTransactions } from '../../lib/demo.ts';
import { todayLocal } from '../transactions/Transactions.tsx';
import { useBalances } from '../accounts/Accounts.tsx';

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
      <BackupReminder />
      <RealHero />
      <h2 className="text-sm font-semibold text-muted">{t('dash.thisMonth', { month: monthName })}</h2>
      <Kpis txs={transactions} from={from} to={to} />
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

/** Data lives only in this browser: remind to back up when there is none, or it is over 14 days old. */
function BackupReminder() {
  const { t } = useSettings();
  const { lastBackupAt } = useData();
  const old = lastBackupAt ? Date.now() - Date.parse(lastBackupAt) > 14 * 86_400_000 : true;
  if (!old) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn px-4 py-3 text-sm">
      <span>{lastBackupAt ? t('io.remindOld') : t('io.remind')}</span>
      <a href="#/importExport" className="font-semibold text-accent underline">{t('io.remindLink')}</a>
    </div>
  );
}

/** "Left to spend until payday" on the user's own data: liquid balances − planned charges before payday. */
function RealHero() {
  const { t, money } = useSettings();
  const { transactions, payDay } = useData();
  const today = todayLocal();
  const b = useBalances(today);
  if (!payDay || !b.allChecked) {
    return (
      <section className="card flex flex-wrap items-center justify-between gap-4 p-6">
        <p className="text-sm">{t('hero.setup')}</p>
        <a href="#/accounts" className="flex h-11 items-center rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent no-underline">{t('hero.setupLink')}</a>
      </section>
    );
  }
  const payday = nextPayday(today, payDay);
  const days = daysBetween(today, payday);
  const due = dueOutflows(transactions, today, payday, b.liquidIds);
  const s = safeToSpend(b.liquidMinor, due, 0, days);
  return (
    <HeroLayout free={s.freeMinor} perDay={s.perDayMinor} days={days} rows={[
      { label: t('hero.balance'), note: t('hero.balanceNote'), value: money(b.liquidMinor) },
      { label: t('hero.due'), note: t('hero.dueNote'), value: '−' + money(due) },
      { label: t('hero.savings'), note: t('hero.savingsNote'), value: '−' + money(0) },
    ]} />
  );
}

function HeroLayout({ free, perDay, days, rows }: { free: number; perDay: number | null; days: number; rows: { label: string; note?: string; value: string }[] }) {
  const { t, money } = useSettings();
  return (
    <section className="card grid gap-7 p-7 md:grid-cols-2" aria-labelledby="hero-label">
      <div className="flex flex-col justify-center gap-2">
        <p id="hero-label" className="text-sm text-muted">{t('hero.label')}</p>
        <p className={`num text-5xl font-bold tracking-tight ${free < 0 ? 'text-neg' : ''}`}>{money(free)}</p>
        <p className="text-sm">
          {perDay !== null && perDay > 0 && <>{t('hero.perDay', { amount: money(perDay) })} · </>}{t('hero.daysLeft', { count: days })}
        </p>
      </div>
      <dl className="flex flex-col gap-3 border-line md:border-s md:ps-7">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3">
            <dt><span className="text-sm">{r.label}</span>{r.note && <span className="block text-xs text-muted">{r.note}</span>}</dt>
            <dd className="num text-[15px] font-medium">{r.value}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between border-t border-line pt-3 font-semibold">
          <dt>{t('hero.free')}</dt>
          <dd className={`num text-lg ${free < 0 ? 'text-neg' : 'text-accent'}`}>{money(free)}</dd>
        </div>
      </dl>
    </section>
  );
}

function DemoHero() {
  const { t, money } = useSettings();
  const days = daysBetween(DEMO_TODAY, DEMO_PAYDAY);
  const s = safeToSpend(demoBalances.balanceMinor, demoBalances.dueMinor, demoBalances.plannedSavingsMinor, days);
  return (
    <HeroLayout free={s.freeMinor} perDay={s.perDayMinor} days={days} rows={[
      { label: t('hero.balance'), value: money(demoBalances.balanceMinor) },
      { label: t('hero.due'), value: '−' + money(demoBalances.dueMinor) },
      { label: t('hero.savings'), value: '−' + money(demoBalances.plannedSavingsMinor) },
    ]} />
  );
}
