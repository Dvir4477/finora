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
  { ...base, id: 'd2', type: 'expense', amountMinor: -336_500, txDate: '2026-12-01', chargeDate: '2026-12-01', categoryId: 'housing' },
  { ...base, id: 'd3', type: 'expense', amountMinor: -185_000, txDate: '2026-12-02', chargeDate: '2026-12-02', categoryId: 'home' },
  { ...base, id: 'd4', type: 'expense', amountMinor: -52_000, txDate: '2026-12-03', chargeDate: '2026-12-03', categoryId: 'groceries' },
  { ...base, id: 'd5', type: 'expense', amountMinor: -41_000, txDate: '2026-12-04', chargeDate: '2026-12-04', categoryId: 'dining' },
  { ...base, id: 'd6', type: 'expense', amountMinor: -27_500, txDate: '2026-12-05', chargeDate: '2026-12-05', categoryId: 'transport' },
  { ...base, id: 'd7', type: 'transfer', amountMinor: -200_000, txDate: '2026-12-05', chargeDate: '2026-12-05', transferGroupId: 'g1' },
  { ...base, id: 'd8', type: 'transfer', amountMinor: 200_000, txDate: '2026-12-05', chargeDate: '2026-12-05', transferGroupId: 'g1', accountId: 'savings' },
];
