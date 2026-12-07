/**
 * IndexedDB backend (browser).
 * A schema change = a new db.version(n) block; old versions are never edited, so existing data upgrades in place.
 * Demo mode opens a separate database ("finora-demo"), so demo data never mixes with real data.
 */
import Dexie, { type Table } from 'dexie';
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
    // v4 (0.6.0): import batches, so a whole import can be undone.
    this.version(4).stores({ importBatches: 'id, createdAt' });
  }
}

export function dexieBackend(db: FinoraDB = new FinoraDB()): Backend {
  // Rows are validated by the store; here every table is a plain object table keyed by id.
  // (An explicit simple type also keeps TypeScript from expanding Dexie's deep generics.)
  const table = (t: TableName): Table<object, string> => db.table(t);
  return {
    all: async <T,>(t: TableName) => (await table(t).toArray()) as T[],
    put: async <T,>(t: TableName, rows: T[]) => { if (rows.length) await table(t).bulkPut(rows as object[]); },
    replaceAll: async <T,>(t: TableName, rows: T[]) => {
      const tbl = table(t);
      // Dexie's transaction() overloads are too deep for TypeScript; this is the one signature used.
      const tx = db.transaction.bind(db) as unknown as (mode: 'rw', scope: Table<object, string>, fn: () => Promise<void>) => Promise<void>;
      await tx('rw', tbl, async () => { await tbl.clear(); if (rows.length) await tbl.bulkPut(rows as object[]); });
    },
  };
}
