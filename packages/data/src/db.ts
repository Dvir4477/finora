/**
 * Local database (IndexedDB through Dexie).
 * Schema version 1 matches DATABASE_SCHEMA.md. A schema change = a new db.version(n)
 * block with an upgrade function; old versions are never edited.
 * Demo mode opens a separate database ("finora-demo"), so demo data never mixes with real data.
 */
import Dexie, { type EntityTable } from 'dexie';
import type { Transaction, ISODate, Minor } from '@finora/engine';

interface Base { id: string; createdAt: string; updatedAt: string; deletedAt?: string; rev: number }

export interface AccountRow extends Base { name: string; type: 'checking' | 'cash' | 'savings' | 'joint' | 'investment' | 'wallet' | 'foreign' | 'custom'; currency: string; openingBalanceMinor: Minor; creditLimitMinor?: Minor; balanceCheckedAt?: ISODate }
export interface CategoryRow extends Base { nameKey?: string; name_he?: string; name_en?: string; parentId?: string; kind: 'income' | 'expense'; color: string; icon: string }
export type TransactionRow = Transaction & Base & { tags?: string[]; note?: string; recurringRuleId?: string; occurrenceDate?: ISODate; installmentPlanId?: string; importBatchId?: string; importHash?: string; fxRate?: string };
export interface CardRow extends Base { name: string; last4?: string; limitMinor: Minor; billingDay: number; accountId: string }
export interface InstallmentPlanRow extends Base { cardId: string; totalMinor: Minor; count: number; purchaseDate: ISODate; firstChargeDate: ISODate; description: string }
export interface RecurringRuleRow extends Base { frequency: string; interval: number; startDate: ISODate; endDate?: ISODate; template: Partial<Transaction> }
export interface BudgetRow extends Base { periodStart: ISODate; categoryId: string; amountMinor: Minor; rollover: boolean }
export interface FxRateRow { id: string; pair: string; date: ISODate; rate: string }
export interface ImportBatchRow { id: string; fileName: string; profileId?: string; rowCount: number; createdAt: string; undoneAt?: string }
export interface SettingRow { key: string; value: unknown }

export class FinoraDB extends Dexie {
  accounts!: EntityTable<AccountRow, 'id'>;
  categories!: EntityTable<CategoryRow, 'id'>;
  transactions!: EntityTable<TransactionRow, 'id'>;
  cards!: EntityTable<CardRow, 'id'>;
  installmentPlans!: EntityTable<InstallmentPlanRow, 'id'>;
  recurringRules!: EntityTable<RecurringRuleRow, 'id'>;
  budgets!: EntityTable<BudgetRow, 'id'>;
  fxRates!: EntityTable<FxRateRow, 'id'>;
  importBatches!: EntityTable<ImportBatchRow, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;

  constructor(name = 'finora') {
    super(name);
    this.version(1).stores({
      accounts: 'id, type, deletedAt',
      categories: 'id, parentId, kind',
      // &id unique; compound indexes keep month queries fast with 10,000+ rows
      transactions: 'id, chargeDate, txDate, accountId, categoryId, status, transferGroupId, installmentPlanId, importBatchId, importHash, [accountId+chargeDate], [categoryId+chargeDate]',
      cards: 'id, accountId',
      installmentPlans: 'id, cardId, purchaseDate',
      recurringRules: 'id',
      budgets: 'id, periodStart, categoryId, [periodStart+categoryId]',
      fxRates: 'id, pair, date, [pair+date]',
      importBatches: 'id, createdAt',
      settings: 'key',
    });
  }
}

export const openDb = (mode: 'real' | 'demo' = 'real') => new FinoraDB(mode === 'demo' ? 'finora-demo' : 'finora');
