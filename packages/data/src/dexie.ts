/**
 * IndexedDB backend (browser). Schema version 1.
 * Version 2 adds settings. A schema change = a new db.version(n) block with an upgrade function; old versions are never edited.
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
    // v2 (0.3.0): settings table (payday and other financial settings that belong in backups).
    // Existing tables are unchanged, so no upgrade function is needed.
    this.version(2).stores({ settings: 'id' });
  }
}

export function dexieBackend(db: FinoraDB = new FinoraDB()): Backend {
  return {
    all: <T,>(t: TableName) => db.table(t).toArray() as Promise<T[]>,
    put: async <T,>(t: TableName, rows: T[]) => { await db.table(t).bulkPut(rows); },
  };
}
