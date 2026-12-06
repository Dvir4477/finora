/**
 * Ledger metrics: the single source of every number on the dashboard and in reports.
 *
 * Sign convention: amountMinor is signed from the account's point of view.
 *   income +, expense −, refund +, transfer legs − / + (same transferGroupId, sum 0),
 *   adjustment ± (fixes a balance; never counted as income or expense).
 */
import { inRange, type ISODate } from './dates.ts';
import { convert, sumMinor, type CurrencyCode, type Minor } from './money.ts';

export type TxType = 'income' | 'expense' | 'refund' | 'transfer' | 'adjustment';
export type TxStatus = 'planned' | 'confirmed';

export interface Transaction {
  id: string;
  type: TxType;
  amountMinor: Minor;
  currency: CurrencyCode;
  txDate: ISODate;
  chargeDate: ISODate;
  accountId: string;
  categoryId?: string;
  status: TxStatus;
  transferGroupId?: string;
  deletedAt?: string;
}

/** User-entered rates only: key "USD>ILS" → decimal string. Never invented. */
export type FxTable = Record<string, string>;

export interface PeriodOptions {
  from: ISODate;
  to: ISODate;
  baseCurrency: CurrencyCode;
  rates?: FxTable;
  /** Cash flow uses the charge date; budgets may use the purchase date. */
  dateBasis?: 'charge' | 'transaction';
  includePlanned?: boolean;
}

export interface PeriodTotals {
  incomeMinor: Minor;
  expensesMinor: Minor; // positive number: money spent, net of refunds
  netMinor: Minor;
  /** Transactions left out because no rate was entered for their currency. */
  missingRate: string[];
}

function inBase(tx: Transaction, base: CurrencyCode, rates: FxTable): Minor | null {
  if (tx.currency === base) return tx.amountMinor;
  const rate = rates[`${tx.currency}>${base}`];
  return rate ? convert(tx.amountMinor, tx.currency, base, rate) : null;
}

export function periodTotals(txs: readonly Transaction[], o: PeriodOptions): PeriodTotals {
  const rates = o.rates ?? {};
  let income = 0, expenses = 0;
  const missingRate: string[] = [];
  for (const tx of txs) {
    if (tx.deletedAt) continue;
    if (tx.status === 'planned' && !o.includePlanned) continue;
    const d = o.dateBasis === 'transaction' ? tx.txDate : tx.chargeDate;
    if (!inRange(d, o.from, o.to)) continue;
    if (tx.type === 'transfer' || tx.type === 'adjustment') continue;
    const v = inBase(tx, o.baseCurrency, rates);
    if (v === null) { missingRate.push(tx.id); continue; }
    if (tx.type === 'income') income += v;
    else if (tx.type === 'expense') expenses -= v; // v is negative
    else if (tx.type === 'refund') expenses -= v; // v is positive, lowers spending
  }
  return { incomeMinor: income, expensesMinor: expenses, netMinor: income - expenses, missingRate };
}

/** Savings rate as a ratio. null when income is zero or negative: the rate is undefined then. */
export function savingsRate(t: Pick<PeriodTotals, 'incomeMinor' | 'expensesMinor'>): number | null {
  if (t.incomeMinor <= 0) return null;
  return (t.incomeMinor - t.expensesMinor) / t.incomeMinor;
}

/**
 * Balance = opening balance + every confirmed movement from the opening date up to and including asOf.
 * Movements dated before the opening date are history the opening balance already includes.
 */
export function accountBalance(openingMinor: Minor, txs: readonly Transaction[], accountId: string, asOf: ISODate, openingDate?: ISODate): Minor {
  return openingMinor + sumMinor(txs.filter((t) => !t.deletedAt && t.accountId === accountId && t.status === 'confirmed'
    && t.chargeDate <= asOf && (!openingDate || t.chargeDate >= openingDate)).map((t) => t.amountMinor));
}

/** Planned (not yet confirmed) outflows with a charge date in (from, to]: what is still due before payday. */
export function plannedOutflows(txs: readonly Transaction[], from: ISODate, to: ISODate, accountIds?: ReadonlySet<string>): Minor {
  return 0 - sumMinor(txs.filter((t) => !t.deletedAt && t.status === 'planned' && t.amountMinor < 0 && t.type !== 'transfer'
    && t.chargeDate > from && t.chargeDate <= to && (!accountIds || accountIds.has(t.accountId))).map((t) => t.amountMinor));
}

/** Transfers must balance to zero per group; returns the ids of groups that do not. */
export function unbalancedTransfers(txs: readonly Transaction[]): string[] {
  const sums = new Map<string, number>();
  for (const t of txs) if (t.type === 'transfer' && !t.deletedAt) {
    if (!t.transferGroupId) return ['(transfer without group)'];
    sums.set(t.transferGroupId, (sums.get(t.transferGroupId) ?? 0) + t.amountMinor);
  }
  return [...sums].filter(([, s]) => s !== 0).map(([g]) => g);
}

export interface NetWorthInput {
  accountBalancesMinor: Minor[]; // cash, checking, savings (already in base currency)
  assetValuesMinor: Minor[];     // property, car, investments (user valuations)
  liabilitiesMinor: Minor[];     // loan balances, remaining card charges (positive numbers)
}

/** Net worth = assets − liabilities. Each item appears in exactly one list. */
export function netWorth(i: NetWorthInput): Minor {
  return sumMinor([...i.accountBalancesMinor, ...i.assetValuesMinor]) - sumMinor(i.liabilitiesMinor);
}

export function budgetUsage(spentMinor: Minor, plannedMinor: Minor): { ratio: number | null; remainingMinor: Minor; over: boolean } {
  return { ratio: plannedMinor > 0 ? spentMinor / plannedMinor : null, remainingMinor: plannedMinor - spentMinor, over: spentMinor > plannedMinor };
}

/**
 * "Left to spend until payday" = balances − charges due before payday − planned savings.
 * perDay is rounded down, so following it never overspends.
 */
export function safeToSpend(balanceMinor: Minor, dueMinor: Minor, plannedSavingsMinor: Minor, daysLeft: number): { freeMinor: Minor; perDayMinor: Minor | null } {
  const freeMinor = balanceMinor - dueMinor - plannedSavingsMinor;
  return { freeMinor, perDayMinor: daysLeft > 0 ? Math.floor(freeMinor / daysLeft) : null };
}

/**
 * Every outflow with a charge date in (from, to], planned or already recorded:
 * card purchases waiting for the billing day, installments, recurring bills.
 * Transfers and adjustments are not charges.
 */
export function dueOutflows(txs: readonly Transaction[], from: ISODate, to: ISODate, accountIds?: ReadonlySet<string>): Minor {
  return 0 - sumMinor(txs.filter((t) => !t.deletedAt && t.amountMinor < 0 && t.type !== 'transfer' && t.type !== 'adjustment'
    && t.chargeDate > from && t.chargeDate <= to && (!accountIds || accountIds.has(t.accountId))).map((t) => t.amountMinor));
}

/**
 * Budget pace: if spending continues at the same daily rate, where does the period end?
 * Returns null before day 3 of the period: too early for a fair projection.
 * The projection is an estimate and must be shown as one.
 */
export function budgetPace(spentMinor: Minor, budgetMinor: Minor, dayOfPeriod: number, daysInPeriod: number): { projectedMinor: Minor; overByMinor: Minor } | null {
  if (dayOfPeriod < 3 || daysInPeriod < dayOfPeriod || budgetMinor <= 0) return null;
  const projectedMinor = Math.round((spentMinor / dayOfPeriod) * daysInPeriod);
  return { projectedMinor, overByMinor: Math.max(0, projectedMinor - budgetMinor) };
}
