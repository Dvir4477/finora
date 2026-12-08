/**
 * Demo data, kept apart from real data. The UI shows a "Demo data" badge whenever it is used.
 * Phase 1 replaces this with the Dexie database (packages/data); demo mode gets its own database.
 */
import type { Transaction } from '@finora/engine';

export const DEMO_TODAY = '2026-12-06';
export const DEMO_PAYDAY = '2027-01-01';

export const demoBalances = { balanceMinor: 1_245_000, dueMinor: 617_000, plannedSavingsMinor: 200_000 };

const base = { currency: 'ILS', accountId: 'checking', status: 'confirmed' as const };
export const demoTransactions: Transaction[] = [
  { ...base, id: 'd1', type: 'income', amountMinor: 1_860_000, txDate: '2026-12-01', chargeDate: '2026-12-01', categoryId: 'salary' },
  { ...base, id: 'd2', type: 'expense', amountMinor: -336_500, txDate: '2026-12-01', chargeDate: '2026-12-01', categoryId: 'housing', description: 'שכר דירה' },
  { ...base, id: 'd3', type: 'expense', amountMinor: -185_000, txDate: '2026-12-02', chargeDate: '2026-12-02', categoryId: 'home' },
  { ...base, id: 'd4', type: 'expense', amountMinor: -52_000, txDate: '2026-12-03', chargeDate: '2026-12-03', categoryId: 'groceries' },
  { ...base, id: 'd5', type: 'expense', amountMinor: -41_000, txDate: '2026-12-04', chargeDate: '2026-12-04', categoryId: 'dining' },
  { ...base, id: 'd6', type: 'expense', amountMinor: -27_500, txDate: '2026-12-05', chargeDate: '2026-12-05', categoryId: 'transport' },
  { ...base, id: 'd7', type: 'transfer', amountMinor: -200_000, txDate: '2026-12-05', chargeDate: '2026-12-05', transferGroupId: 'g1' },
  { ...base, id: 'd8', type: 'transfer', amountMinor: 200_000, txDate: '2026-12-05', chargeDate: '2026-12-05', transferGroupId: 'g1', accountId: 'savings' },
  // The same first days of last month, so "vs. same point last month" compares like with like.
  { ...base, id: 'p1', type: 'income', amountMinor: 1_860_000, txDate: '2026-11-01', chargeDate: '2026-11-01', categoryId: 'salary' },
  { ...base, id: 'p2', type: 'expense', amountMinor: -336_500, txDate: '2026-11-01', chargeDate: '2026-11-01', categoryId: 'housing', description: 'שכר דירה' },
  { ...base, id: 'p3', type: 'expense', amountMinor: -172_000, txDate: '2026-11-02', chargeDate: '2026-11-02', categoryId: 'home' },
  { ...base, id: 'p4', type: 'expense', amountMinor: -61_500, txDate: '2026-11-03', chargeDate: '2026-11-03', categoryId: 'groceries' },
  { ...base, id: 'p5', type: 'expense', amountMinor: -58_000, txDate: '2026-11-05', chargeDate: '2026-11-05', categoryId: 'dining' },
  { ...base, id: 'p6', type: 'expense', amountMinor: -24_000, txDate: '2026-11-06', chargeDate: '2026-11-06', categoryId: 'transport' },
];

/** 12 months of demo history + 3 forecast months, for the demo dashboard chart only (minor units). */
export const demoSeries = (() => {
  const inc = [1780000, 1780000, 1780000, 1820000, 1820000, 1820000, 1860000, 1860000, 1860000, 1860000, 1860000, 1860000, 1860000, 1860000, 1860000];
  const exp = [1690000, 1420000, 1510000, 1390000, 1680000, 1450000, 1520000, 1790000, 1610000, 1480000, 1560000, 1530000, 1580000, 1510000, 1540000];
  return inc.map((income, i) => ({ month: i - 11, incomeMinor: income, expenseMinor: exp[i] }));
})();

export const demoUpcoming = [
  { days: 1, key: 'home', amountMinor: -48600 },
  { days: 4, key: 'card', amountMinor: -321200 },
  { days: 6, key: 'savings', amountMinor: -200000 },
  { days: 9, key: 'transport', amountMinor: -31200 },
  { days: 12, key: 'leisure', amountMinor: -5500 },
];
