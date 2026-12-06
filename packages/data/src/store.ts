/**
 * FINORA data store.
 *
 * All rules about saving data live here, once. They run on top of a small Backend
 * (read all rows of a table, write rows), which has two implementations:
 *   - memoryBackend(): for tests and server-side rendering
 *   - dexieBackend():  IndexedDB in the browser (./dexie.ts)
 * So the tests exercise the same code the browser runs.
 *
 * Deletes are soft (deletedAt), so "undo" and future sync both work.
 */
import { parseDate, assertMinor, accountBalance, type ISODate, type Minor, type Transaction } from '@finora/engine';

export interface Base { id: string; createdAt: string; updatedAt: string; deletedAt?: string; rev: number }

export interface AccountRow extends Base {
  /** Translation key for built-in accounts; user accounts use `name`. */
  nameKey?: string;
  name?: string;
  type: 'checking' | 'cash' | 'savings' | 'joint' | 'investment' | 'wallet' | 'foreign' | 'custom';
  currency: string;
  openingBalanceMinor: Minor;
  /** Balance is counted from this date; earlier movements are already inside the opening balance. */
  openingDate?: ISODate;
  /** Last date the user confirmed the balance against the bank (opening or adjustment). */
  balanceCheckedAt?: ISODate;
  creditLimitMinor?: Minor;
}

export const ACCOUNT_TYPES = ['checking', 'cash', 'savings', 'joint', 'investment', 'wallet', 'custom'] as const;
/** Money available for everyday spending; savings and investments are not. */
export const LIQUID_TYPES: ReadonlySet<string> = new Set(['checking', 'cash', 'joint', 'wallet', 'custom']);

export interface SettingRow { id: string; value: unknown; updatedAt: string }

export interface CategoryRow extends Base {
  nameKey?: string;
  name?: string;
  parentId?: string;
  kind: 'income' | 'expense';
  color: string;
}

export type TransactionRow = Transaction & Base & {
  description?: string;
  tags?: string[];
  recurringRuleId?: string;
  installmentPlanId?: string;
  importBatchId?: string;
  importHash?: string;
};

export type TableName = 'accounts' | 'categories' | 'transactions' | 'settings';

export interface Backend {
  all<T>(table: TableName): Promise<T[]>;
  put<T>(table: TableName, rows: T[]): Promise<void>;
}

export interface NewTransaction {
  type: 'income' | 'expense';
  /** Positive amount; the store applies the sign. */
  amountMinor: Minor;
  txDate: ISODate;
  categoryId: string;
  accountId: string;
  description?: string;
}

export interface NewAccount {
  name: string;
  type: AccountRow['type'];
  openingBalanceMinor: Minor;
  openingDate: ISODate;
}

export type ErrorField = 'amount' | 'date' | 'category' | 'account' | 'type' | 'name' | 'accountHasTransactions' | 'lastAccount';
export class ValidationError extends Error {
  constructor(public field: ErrorField, message: string) { super(message); }
}

const C = (id: string, kind: 'income' | 'expense', color: string) => ({ id, nameKey: `cat.${id}`, kind, color });
export const DEFAULT_CATEGORIES = [
  C('groceries', 'expense', '#10B981'), C('dining', 'expense', '#F59E0B'), C('transport', 'expense', '#3B82F6'),
  C('home', 'expense', '#8B5CF6'), C('health', 'expense', '#EC4899'), C('leisure', 'expense', '#14B8A6'),
  C('shopping', 'expense', '#F97316'), C('other', 'expense', '#64748B'),
  C('salary', 'income', '#22C55E'), C('otherIncome', 'income', '#84CC16'),
];
export const DEFAULT_ACCOUNTS = [
  { id: 'checking', nameKey: 'acc.checking', type: 'checking' as const },
  { id: 'cash', nameKey: 'acc.cash', type: 'cash' as const },
];

/** Built-in rows keep their planned order; user-created rows follow, by name. */
function byDefaultOrder<T extends { id: string; name?: string }>(defaults: readonly { id: string }[]) {
  const pos = new Map(defaults.map((d, i) => [d.id, i]));
  return (a: T, b: T) => (pos.get(a.id) ?? 1e6) - (pos.get(b.id) ?? 1e6) || (a.name ?? '').localeCompare(b.name ?? '');
}

export function createStore(backend: Backend, baseCurrency = 'ILS') {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const now = () => new Date().toISOString();
  const newId = () => crypto.randomUUID();
  const meta = () => { const t = now(); return { createdAt: t, updatedAt: t, rev: 1 }; };

  async function setDeleted(ids: readonly string[], deleted: boolean) {
    const want = new Set(ids);
    const rows = (await backend.all<TransactionRow>('transactions')).filter((r) => want.has(r.id));
    const t = now();
    await backend.put('transactions', rows.map((r) => ({ ...r, deletedAt: deleted ? t : undefined, updatedAt: t, rev: r.rev + 1 })));
    emit();
  }

  return {
    baseCurrency,

    /** Creates the built-in categories and accounts on first run. Safe to call every start. */
    async init() {
      if ((await backend.all('categories')).length === 0) {
        await backend.put('categories', DEFAULT_CATEGORIES.map((c) => ({ ...c, ...meta() })));
      }
      if ((await backend.all('accounts')).length === 0) {
        await backend.put('accounts', DEFAULT_ACCOUNTS.map((a) => ({ ...a, currency: baseCurrency, openingBalanceMinor: 0, ...meta() })));
      }
    },

    categories: () => backend.all<CategoryRow>('categories').then((r) => r.filter((c) => !c.deletedAt).sort(byDefaultOrder(DEFAULT_CATEGORIES))),
    accounts: () => backend.all<AccountRow>('accounts').then((r) => r.filter((a) => !a.deletedAt).sort(byDefaultOrder(DEFAULT_ACCOUNTS))),

    /** Live transactions, newest first. */
    async transactions(): Promise<TransactionRow[]> {
      const all = await backend.all<TransactionRow>('transactions');
      return all.filter((t) => !t.deletedAt).sort((a, b) => b.txDate.localeCompare(a.txDate) || b.createdAt.localeCompare(a.createdAt));
    },

    async addTransaction(input: NewTransaction): Promise<TransactionRow> {
      if (input.type !== 'income' && input.type !== 'expense') throw new ValidationError('type', 'type must be income or expense');
      try { assertMinor(input.amountMinor); } catch { throw new ValidationError('amount', 'amount must be a whole number of minor units'); }
      if (input.amountMinor <= 0) throw new ValidationError('amount', 'amount must be positive');
      try { parseDate(input.txDate); } catch { throw new ValidationError('date', 'invalid date'); }
      const cat = (await backend.all<CategoryRow>('categories')).find((c) => c.id === input.categoryId && !c.deletedAt);
      if (!cat) throw new ValidationError('category', 'unknown category');
      if (cat.kind !== input.type) throw new ValidationError('category', 'category does not match the transaction type');
      const acc = (await backend.all<AccountRow>('accounts')).find((a) => a.id === input.accountId && !a.deletedAt);
      if (!acc) throw new ValidationError('account', 'unknown account');

      const row: TransactionRow = {
        id: newId(), ...meta(),
        type: input.type,
        amountMinor: input.type === 'expense' ? -input.amountMinor : input.amountMinor,
        currency: acc.currency,
        txDate: input.txDate,
        chargeDate: input.txDate,
        accountId: acc.id,
        categoryId: cat.id,
        status: 'confirmed',
        description: input.description?.trim() || undefined,
      };
      await backend.put('transactions', [row]);
      emit();
      return row;
    },

    async addAccount(input: NewAccount): Promise<AccountRow> {
      const name = input.name.trim();
      if (!name || name.length > 60) throw new ValidationError('name', 'name must be 1–60 characters');
      if (!(ACCOUNT_TYPES as readonly string[]).includes(input.type)) throw new ValidationError('type', 'unknown account type');
      try { assertMinor(input.openingBalanceMinor); } catch { throw new ValidationError('amount', 'opening balance must be whole minor units'); }
      try { parseDate(input.openingDate); } catch { throw new ValidationError('date', 'invalid date'); }
      const row: AccountRow = { id: newId(), ...meta(), name, type: input.type, currency: baseCurrency,
        openingBalanceMinor: input.openingBalanceMinor, openingDate: input.openingDate, balanceCheckedAt: input.openingDate };
      await backend.put('accounts', [row]);
      emit();
      return row;
    },

    /**
     * Balance adjustment (התאמת יתרה): the user types the real balance from the bank;
     * the difference is recorded as an 'adjustment' movement, which changes the balance
     * but is never counted as income or expense. Returns null when nothing differs.
     */
    async reconcileAccount(accountId: string, actualMinor: Minor, asOf: ISODate): Promise<TransactionRow | null> {
      try { assertMinor(actualMinor); } catch { throw new ValidationError('amount', 'balance must be whole minor units'); }
      try { parseDate(asOf); } catch { throw new ValidationError('date', 'invalid date'); }
      const acc = (await backend.all<AccountRow>('accounts')).find((a) => a.id === accountId && !a.deletedAt);
      if (!acc) throw new ValidationError('account', 'unknown account');
      const txs = (await backend.all<TransactionRow>('transactions')).filter((t) => !t.deletedAt);
      const current = accountBalance(acc.openingBalanceMinor, txs, acc.id, asOf, acc.openingDate);
      const diff = actualMinor - current;
      const t = now();
      await backend.put('accounts', [{ ...acc, balanceCheckedAt: asOf, updatedAt: t, rev: acc.rev + 1 }]);
      if (diff === 0) { emit(); return null; }
      const row: TransactionRow = { id: newId(), ...meta(), type: 'adjustment', amountMinor: diff, currency: acc.currency,
        txDate: asOf, chargeDate: asOf, accountId: acc.id, status: 'confirmed' };
      await backend.put('transactions', [row]);
      emit();
      return row;
    },

    /** Only an account with no transactions can be deleted, and never the last one. */
    async deleteAccount(accountId: string): Promise<void> {
      const accounts = (await backend.all<AccountRow>('accounts')).filter((a) => !a.deletedAt);
      const acc = accounts.find((a) => a.id === accountId);
      if (!acc) throw new ValidationError('account', 'unknown account');
      if (accounts.length === 1) throw new ValidationError('lastAccount', 'at least one account must remain');
      const used = (await backend.all<TransactionRow>('transactions')).some((t) => !t.deletedAt && t.accountId === accountId);
      if (used) throw new ValidationError('accountHasTransactions', 'account has transactions');
      const t = now();
      await backend.put('accounts', [{ ...acc, deletedAt: t, updatedAt: t, rev: acc.rev + 1 }]);
      emit();
    },

    async getSetting<T>(id: string): Promise<T | undefined> {
      return (await backend.all<SettingRow>('settings')).find((r) => r.id === id)?.value as T | undefined;
    },
    async setSetting(id: string, value: unknown): Promise<void> {
      await backend.put('settings', [{ id, value, updatedAt: now() }]);
      emit();
    },

    deleteTransactions: (ids: readonly string[]) => setDeleted(ids, true),
    restoreTransactions: (ids: readonly string[]) => setDeleted(ids, false),

    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}

export type Store = ReturnType<typeof createStore>;

/** In-memory backend: tests, server rendering, and a fallback when IndexedDB is unavailable. */
export function memoryBackend(): Backend {
  const tables = new Map<TableName, Map<string, unknown>>();
  const table = (t: TableName) => { if (!tables.has(t)) tables.set(t, new Map()); return tables.get(t)!; };
  return {
    // Sorted by id, as IndexedDB returns them, so tests see the same order the browser does.
    async all<T>(t: TableName) { return [...table(t).entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, r]) => structuredClone(r)) as T[]; },
    async put<T>(t: TableName, rows: T[]) { for (const r of rows) table(t).set((r as { id: string }).id, structuredClone(r)); },
  };
}
