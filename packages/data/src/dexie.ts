/**
 * IndexedDB backend (browser).
 * A schema change = a new db.version(n) block; old versions are never edited, so existing data upgrades in place.
 * Demo mode opens a separate database ("finora-demo"), so demo data never mixes with real data.
 */
import Dexie from 'dexie';
import type { Backend, TableName } from './store.ts';

export class FinoraDB extends Dexie {
  constructor(name = 'finora') {
    super(name);
    this.version(1).stores({
      accounts: 'id, type, deletedAt',
      categories: 'id, kind, parentId',
      // Compound indexes keep month queries fast with 10,000+ rows.
      transactions: 'id, txDate, chargeDate, accountId, categoryId, status, transferGroupId, installmentPlanId, importBatchId, importHash, [accountId+chargeDate], [categoryId+chargeDate]',
    });
    // v2 (0.3.0): settings (payday and other financial settings that belong in backups).
    this.version(2).stores({ settings: 'id' });
    // v3 (0.4.0): cards, installment plans, recurring rules, budgets; transactions get cardId and recurringRuleId indexes.
    this.version(3).stores({
      transactions: 'id, txDate, chargeDate, accountId, categoryId, status, transferGroupId, installmentPlanId, importBatchId, importHash, cardId, recurringRuleId, [accountId+chargeDate], [categoryId+chargeDate]',
      cards: 'id, accountId',
      installmentPlans: 'id, cardId',
      recurringRules: 'id',
      budgets: 'id',
    });
  }
}

export function dexieBackend(db: FinoraDB = new FinoraDB()): Backend {
  return {
    all: <T,>(t: TableName) => db.table(t).toArray() as Promise<T[]>,
    put: async <T,>(t: TableName, rows: T[]) => { if (rows.length) await db.table(t).bulkPut(rows); },
    replaceAll: async <T,>(t: TableName, rows: T[]) => {
      await db.transaction('rw', db.table(t), async () => { await db.table(t).clear(); if (rows.length) await db.table(t).bulkPut(rows); });
    },
  };
}
