/**
 * FINORA data store.
 *
 * All rules about saving data live here, once. They run on top of a small Backend
 * (read all rows of a table, write rows, replace a table), which has two implementations:
 *   - memoryBackend(): for tests and server-side rendering
 *   - dexieBackend():  IndexedDB in the browser (./dexie.ts)
 * So the tests exercise the same code the browser runs.
 *
 * Deletes are soft (deletedAt), so "undo", backups and future sync all work.
 */
import {
  parseDate, assertMinor, accountBalance, addDays, nextPayday, buildInstallmentPlan, occurrences, occurrenceId,
  type Frequency, type ISODate, type Minor, type Transaction,
} from '@finora/engine';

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

/** A credit card. No card number is ever stored: at most the last 4 digits, to tell cards apart. */
export interface CardRow extends Base {
  name: string;
  last4?: string;
  limitMinor: Minor;
  /** Day of the month the card is charged to the bank account (1–31, clamped to month end). */
  billingDay: number;
  /** The bank account the card is charged to. */
  accountId: string;
}

/** The purchase itself. Never counted in cash flow: its charges are. */
export interface InstallmentPlanRow extends Base {
  cardId: string;
  totalMinor: Minor;
  count: number;
  purchaseDate: ISODate;
  firstChargeDate: ISODate;
  categoryId: string;
  description?: string;
}

export interface RecurringRuleRow extends Base {
  type: 'income' | 'expense';
  /** Positive; the sign comes from `type`. */
  amountMinor: Minor;
  categoryId: string;
  accountId: string;
  cardId?: string;
  description?: string;
  frequency: Frequency;
  interval: number;
  startDate: ISODate;
  endDate?: ISODate;
}

/** One import run, so the whole file can be undone in one step. */
export interface ImportBatchRow extends Base { fileName: string; targetLabel: string; added: number; duplicates: number }

/** Standing monthly budget for one category. id = categoryId. */
export interface BudgetRow extends Base { categoryId: string; amountMinor: Minor }

export type TransactionRow = Transaction & Base & {
  description?: string;
  tags?: string[];
  cardId?: string;
  recurringRuleId?: string;
  installmentPlanId?: string;
  installmentN?: number;
  installmentCount?: number;
  importBatchId?: string;
  importHash?: string;
};

export const TABLES = ['accounts', 'categories', 'transactions', 'settings', 'cards', 'installmentPlans', 'recurringRules', 'budgets', 'importBatches'] as const;
export type TableName = (typeof TABLES)[number];

export interface Backend {
  all<T>(table: TableName): Promise<T[]>;
  put<T>(table: TableName, rows: T[]): Promise<void>;
  /** Replace every row of a table (restore from backup). */
  replaceAll<T>(table: TableName, rows: T[]): Promise<void>;
}

export interface NewTransaction {
  type: 'income' | 'expense';
  /** Positive amount; the store applies the sign. */
  amountMinor: Minor;
  txDate: ISODate;
  categoryId: string;
  /** Ignored when cardId is set: the card's bank account is used. */
  accountId: string;
  /** Paid by credit card: charged on the card's next billing day. */
  cardId?: string;
  /** Card installments (תשלומים), 2–36. */
  installments?: number;
  description?: string;
}

export interface NewAccount { name: string; type: AccountRow['type']; openingBalanceMinor: Minor; openingDate: ISODate }
export interface NewCard { name: string; last4?: string; limitMinor: Minor; billingDay: number; accountId: string }
export interface NewRecurringRule {
  type: 'income' | 'expense'; amountMinor: Minor; categoryId: string; accountId: string; cardId?: string; description?: string;
  frequency: Frequency; interval?: number; startDate: ISODate; endDate?: ISODate;
}

export type ErrorField = 'amount' | 'date' | 'category' | 'account' | 'type' | 'name' | 'accountHasTransactions' | 'lastAccount'
  | 'card' | 'last4' | 'billingDay' | 'installments' | 'cardHasTransactions' | 'frequency' | 'backup'
  | 'sameAccount' | 'color' | 'categoryInUse' | 'lastCategory' | 'notEditable' | 'import';

export interface TransactionPatch { amountMinor?: Minor; txDate?: ISODate; categoryId?: string; description?: string; accountId?: string }
export interface NewTransfer { fromAccountId: string; toAccountId: string; amountMinor: Minor; date: ISODate; description?: string }
export interface NewCategory { name: string; kind: 'income' | 'expense'; color: string }
/** A row ready to import. amountMinor is signed from the account's view: negative = money out. */
export interface ImportItem { txDate: ISODate; chargeDate?: ISODate; description: string; amountMinor: Minor; categoryId: string; hash: string }
export interface ImportTarget { accountId?: string; cardId?: string }
export class ValidationError extends Error {
  constructor(public field: ErrorField, message: string) { super(message); }
}

const C = (id: string, kind: 'income' | 'expense', color: string) => ({ id, nameKey: `cat.${id}`, kind, color });
export const DEFAULT_CATEGORIES = [
  C('housing', 'expense', '#6366F1'), C('groceries', 'expense', '#10B981'), C('dining', 'expense', '#F59E0B'), C('transport', 'expense', '#3B82F6'),
  C('home', 'expense', '#8B5CF6'), C('health', 'expense', '#EC4899'), C('leisure', 'expense', '#14B8A6'),
  C('shopping', 'expense', '#F97316'), C('other', 'expense', '#64748B'),
  C('salary', 'income', '#22C55E'), C('otherIncome', 'income', '#84CC16'),
];
/** Default categories introduced after the first release (see init). */
const ADDED_LATER = ['housing'];
export const DEFAULT_ACCOUNTS = [
  { id: 'checking', nameKey: 'acc.checking', type: 'checking' as const },
  { id: 'cash', nameKey: 'acc.cash', type: 'cash' as const },
];
export const FREQUENCIES: readonly Frequency[] = ['weekly', 'monthly', 'bimonthly', 'quarterly', 'yearly'];

/** Built-in rows keep their planned order; user-created rows follow, by name. */
function byDefaultOrder<T extends { id: string; name?: string }>(defaults: readonly { id: string }[]) {
  const pos = new Map(defaults.map((d, i) => [d.id, i]));
  return (a: T, b: T) => (pos.get(a.id) ?? 1e6) - (pos.get(b.id) ?? 1e6) || (a.name ?? '').localeCompare(b.name ?? '');
}

const live = <T extends { deletedAt?: string }>(rows: T[]) => rows.filter((r) => !r.deletedAt);

export function createStore(backend: Backend, baseCurrency = 'ILS') {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const now = () => new Date().toISOString();
  const newId = () => crypto.randomUUID();
  const meta = () => { const t = now(); return { createdAt: t, updatedAt: t, rev: 1 }; };
  const touch = <T extends Base>(r: T, patch: Partial<T>): T => ({ ...r, ...patch, updatedAt: now(), rev: r.rev + 1 });

  const field = (f: ErrorField, msg: string) => new ValidationError(f, msg);
  const checkAmount = (v: number, positive = true) => {
    try { assertMinor(v); } catch { throw field('amount', 'amount must be whole minor units'); }
    if (positive && v <= 0) throw field('amount', 'amount must be positive');
  };
  const checkDate = (d: string) => { try { parseDate(d); } catch { throw field('date', 'invalid date'); } };

  async function find<T extends Base>(table: TableName, id: string | undefined): Promise<T | undefined> {
    return id === undefined ? undefined : live(await backend.all<T>(table)).find((r) => r.id === id);
  }
  async function category(id: string, kind: 'income' | 'expense') {
    const cat = await find<CategoryRow>('categories', id);
    if (!cat) throw field('category', 'unknown category');
    if (cat.kind !== kind) throw field('category', 'category does not match the transaction type');
    return cat;
  }

  /** Expand a selection to whole installment plans and both legs of a transfer: they never go alone. */
  async function withPlanSiblings(ids: readonly string[]) {
    const all = await backend.all<TransactionRow>('transactions');
    const want = new Set(ids);
    const picked = all.filter((r) => want.has(r.id));
    const plans = new Set(picked.filter((r) => r.installmentPlanId).map((r) => r.installmentPlanId!));
    const groups = new Set(picked.filter((r) => r.transferGroupId).map((r) => r.transferGroupId!));
    return { all, rows: all.filter((r) => want.has(r.id) || (r.installmentPlanId && plans.has(r.installmentPlanId)) || (r.transferGroupId && groups.has(r.transferGroupId))), plans };
  }

  async function setDeleted(ids: readonly string[], deleted: boolean) {
    const { rows, plans } = await withPlanSiblings(ids);
    const t = now();
    await backend.put('transactions', rows.map((r) => touch(r, { deletedAt: deleted ? t : undefined })));
    if (plans.size) {
      const planRows = (await backend.all<InstallmentPlanRow>('installmentPlans')).filter((p) => plans.has(p.id));
      await backend.put('installmentPlans', planRows.map((p) => touch(p, { deletedAt: deleted ? t : undefined })));
    }
    emit();
    return rows.length;
  }

  const store = {
    baseCurrency,

    /** Creates the built-in categories and accounts on first run. Safe to call every start. */
    async init() {
      const cats = await backend.all<{ id: string }>('categories');
      if (cats.length === 0) {
        await backend.put('categories', DEFAULT_CATEGORIES.map((c) => ({ ...c, ...meta() })));
      } else {
        // Built-in categories added in later versions reach existing users once. A row that exists
        // at all (even deleted) means the user already had it, so a deletion is never undone.
        const have = new Set(cats.map((c) => c.id));
        const missing = DEFAULT_CATEGORIES.filter((c) => ADDED_LATER.includes(c.id) && !have.has(c.id));
        if (missing.length) await backend.put('categories', missing.map((c) => ({ ...c, ...meta() })));
      }
      if ((await backend.all('accounts')).length === 0) {
        await backend.put('accounts', DEFAULT_ACCOUNTS.map((a) => ({ ...a, currency: baseCurrency, openingBalanceMinor: 0, ...meta() })));
      }
    },

    categories: async () => live(await backend.all<CategoryRow>('categories')).sort(byDefaultOrder(DEFAULT_CATEGORIES)),
    accounts: async () => live(await backend.all<AccountRow>('accounts')).sort(byDefaultOrder(DEFAULT_ACCOUNTS)),
    cards: async () => live(await backend.all<CardRow>('cards')).sort((a, b) => a.name.localeCompare(b.name)),
    recurringRules: async () => live(await backend.all<RecurringRuleRow>('recurringRules')).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    budgets: async () => live(await backend.all<BudgetRow>('budgets')),

    /** Live transactions, newest first. */
    async transactions(): Promise<TransactionRow[]> {
      return live(await backend.all<TransactionRow>('transactions'))
        .sort((a, b) => b.txDate.localeCompare(a.txDate) || b.createdAt.localeCompare(a.createdAt) || (b.installmentN ?? 0) - (a.installmentN ?? 0));
    },

    // ---------- transactions ----------

    async addTransaction(input: NewTransaction): Promise<TransactionRow> {
      if (input.type !== 'income' && input.type !== 'expense') throw field('type', 'type must be income or expense');
      checkAmount(input.amountMinor);
      checkDate(input.txDate);
      const cat = await category(input.categoryId, input.type);
      const card = input.cardId ? await find<CardRow>('cards', input.cardId) : undefined;
      if (input.cardId && !card) throw field('card', 'unknown card');
      if (card && input.type !== 'expense') throw field('card', 'only expenses can be paid by card');
      const acc = await find<AccountRow>('accounts', card ? card.accountId : input.accountId);
      if (!acc) throw field('account', 'unknown account');
      const count = input.installments ?? 1;
      if (!Number.isInteger(count) || count < 1 || count > 36) throw field('installments', 'installments must be 1–36');
      if (count > 1 && !card) throw field('installments', 'installments need a credit card');
      const description = input.description?.trim() || undefined;

      if (card && count > 1) {
        const firstChargeDate = nextPayday(input.txDate, card.billingDay);
        const plan = buildInstallmentPlan({ totalMinor: input.amountMinor, count, purchaseDate: input.txDate, firstChargeDate });
        const planRow: InstallmentPlanRow = { id: newId(), ...meta(), cardId: card.id, totalMinor: input.amountMinor, count,
          purchaseDate: input.txDate, firstChargeDate, categoryId: cat.id, description };
        // Each installment counts in its own month, on its charge date.
        const rows: TransactionRow[] = plan.charges.map((c) => ({
          id: newId(), ...meta(), type: 'expense', amountMinor: -c.amountMinor, currency: acc.currency,
          txDate: c.chargeDate, chargeDate: c.chargeDate, accountId: acc.id, categoryId: cat.id, status: 'confirmed',
          cardId: card.id, installmentPlanId: planRow.id, installmentN: c.n, installmentCount: count, description,
        }));
        await backend.put('installmentPlans', [planRow]);
        await backend.put('transactions', rows);
        emit();
        return rows[0];
      }

      const row: TransactionRow = {
        id: newId(), ...meta(),
        type: input.type,
        amountMinor: input.type === 'expense' ? -input.amountMinor : input.amountMinor,
        currency: acc.currency,
        txDate: input.txDate,
        // A card purchase leaves the bank account on the card's next billing day.
        chargeDate: card ? nextPayday(input.txDate, card.billingDay) : input.txDate,
        accountId: acc.id,
        categoryId: cat.id,
        status: 'confirmed',
        cardId: card?.id,
        description,
      };
      await backend.put('transactions', [row]);
      emit();
      return row;
    },

    /**
     * Edit a transaction. Rules: transfers and adjustments are not edited (delete and add again);
     * an installment can change category and description only, and the change applies to the whole plan;
     * a card purchase's charge date follows its new purchase date.
     */
    async updateTransaction(id: string, patch: TransactionPatch): Promise<void> {
      const all = await backend.all<TransactionRow>('transactions');
      const row = live(all).find((r) => r.id === id);
      if (!row) throw field('notEditable', 'unknown transaction');
      if (row.type !== 'income' && row.type !== 'expense') throw field('notEditable', 'only income and expenses can be edited');
      if (row.installmentPlanId && (patch.amountMinor !== undefined || patch.txDate !== undefined || patch.accountId !== undefined)) {
        throw field('installments', 'installments: only category and description can change');
      }
      const next: TransactionRow = { ...row };
      if (patch.amountMinor !== undefined) { checkAmount(patch.amountMinor); next.amountMinor = row.type === 'expense' ? -patch.amountMinor : patch.amountMinor; }
      if (patch.categoryId !== undefined) next.categoryId = (await category(patch.categoryId, row.type)).id;
      if (patch.description !== undefined) next.description = patch.description.trim() || undefined;
      const card = row.cardId ? await find<CardRow>('cards', row.cardId) : undefined;
      if (patch.txDate !== undefined) {
        checkDate(patch.txDate);
        next.txDate = patch.txDate;
        next.chargeDate = card ? nextPayday(patch.txDate, card.billingDay) : patch.txDate;
      }
      if (patch.accountId !== undefined && patch.accountId !== row.accountId) {
        if (row.cardId) throw field('card', 'a card purchase stays on its card');
        if (!(await find<AccountRow>('accounts', patch.accountId))) throw field('account', 'unknown account');
        next.accountId = patch.accountId;
      }
      const siblings = row.installmentPlanId ? live(all).filter((r) => r.installmentPlanId === row.installmentPlanId && r.id !== row.id) : [];
      await backend.put('transactions', [touch(row, next), ...siblings.map((r) => touch(r, { categoryId: next.categoryId, description: next.description }))]);
      emit();
    },

    /** Move money between two of the user's accounts: two linked legs that sum to zero. Never income or expense. */
    async addTransfer(input: NewTransfer): Promise<TransactionRow[]> {
      checkAmount(input.amountMinor);
      checkDate(input.date);
      if (input.fromAccountId === input.toAccountId) throw field('sameAccount', 'choose two different accounts');
      const from = await find<AccountRow>('accounts', input.fromAccountId);
      const to = await find<AccountRow>('accounts', input.toAccountId);
      if (!from || !to) throw field('account', 'unknown account');
      const groupId = newId();
      const description = input.description?.trim() || undefined;
      const leg = (acc: AccountRow, amount: number): TransactionRow => ({ id: newId(), ...meta(), type: 'transfer', amountMinor: amount,
        currency: acc.currency, txDate: input.date, chargeDate: input.date, accountId: acc.id, status: 'confirmed', transferGroupId: groupId, description });
      const rows = [leg(from, -input.amountMinor), leg(to, input.amountMinor)];
      await backend.put('transactions', rows);
      emit();
      return rows;
    },

    // ---------- categories ----------

    async addCategory(input: NewCategory): Promise<CategoryRow> {
      const name = input.name.trim();
      if (!name || name.length > 40) throw field('name', 'name must be 1–40 characters');
      if (input.kind !== 'income' && input.kind !== 'expense') throw field('type', 'kind must be income or expense');
      if (!/^#[0-9a-f]{6}$/i.test(input.color)) throw field('color', 'color must be #RRGGBB');
      const row: CategoryRow = { id: newId(), ...meta(), name, kind: input.kind, color: input.color };
      await backend.put('categories', [row]);
      emit();
      return row;
    },

    /** Rename or recolor. Renaming a built-in category replaces its translated name with the user's own. */
    async updateCategory(id: string, patch: { name?: string; color?: string }): Promise<void> {
      const cat = await find<CategoryRow>('categories', id);
      if (!cat) throw field('category', 'unknown category');
      const next: Partial<CategoryRow> = {};
      if (patch.name !== undefined) {
        const name = patch.name.trim();
        if (!name || name.length > 40) throw field('name', 'name must be 1–40 characters');
        next.name = name; next.nameKey = undefined;
      }
      if (patch.color !== undefined) {
        if (!/^#[0-9a-f]{6}$/i.test(patch.color)) throw field('color', 'color must be #RRGGBB');
        next.color = patch.color;
      }
      await backend.put('categories', [touch(cat, next)]);
      emit();
    },

    /** Only an unused category can be deleted, and each kind keeps at least one. */
    async deleteCategory(id: string): Promise<void> {
      const cats = live(await backend.all<CategoryRow>('categories'));
      const cat = cats.find((c) => c.id === id);
      if (!cat) throw field('category', 'unknown category');
      if (cats.filter((c) => c.kind === cat.kind).length === 1) throw field('lastCategory', 'keep at least one category of each kind');
      const used = live(await backend.all<TransactionRow>('transactions')).some((t) => t.categoryId === id)
        || live(await backend.all<RecurringRuleRow>('recurringRules')).some((r) => r.categoryId === id)
        || live(await backend.all<BudgetRow>('budgets')).some((b) => b.categoryId === id);
      if (used) throw field('categoryInUse', 'category is in use');
      await backend.put('categories', [touch(cat, { deletedAt: now() })]);
      emit();
    },

    // ---------- import ----------

    importBatches: async () => live(await backend.all<ImportBatchRow>('importBatches')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),

    /** Hashes of everything imported before (live rows), to skip duplicates. */
    async importedHashes(): Promise<Set<string>> {
      return new Set(live(await backend.all<TransactionRow>('transactions')).filter((t) => t.importHash).map((t) => t.importHash!));
    },

    /**
     * Import rows into an account or a card. Rows already imported (same hash) are skipped.
     * On a card: negative = purchase (charged on the billing day unless the file says otherwise), positive = refund.
     * On an account: negative = expense, positive = income.
     */
    async importTransactions(items: readonly ImportItem[], target: ImportTarget, fileName: string, targetLabel: string): Promise<{ batchId: string; added: number; duplicates: number }> {
      const card = target.cardId ? await find<CardRow>('cards', target.cardId) : undefined;
      if (target.cardId && !card) throw field('card', 'unknown card');
      const acc = await find<AccountRow>('accounts', card ? card.accountId : target.accountId);
      if (!acc) throw field('account', 'unknown account');
      const cats = new Map(live(await backend.all<CategoryRow>('categories')).map((c) => [c.id, c]));
      const seen = await store.importedHashes();
      const batchId = newId();
      const rows: TransactionRow[] = [];
      let duplicates = 0;
      for (const it of items) {
        if (seen.has(it.hash)) { duplicates++; continue; }
        seen.add(it.hash);
        checkDate(it.txDate);
        try { assertMinor(it.amountMinor); } catch { throw field('import', 'bad amount in import'); }
        if (it.amountMinor === 0) continue;
        const out = it.amountMinor < 0;
        const type: TransactionRow['type'] = out ? 'expense' : card ? 'refund' : 'income';
        const kind = out || card ? 'expense' : 'income';
        const cat = cats.get(it.categoryId);
        const categoryId = cat && cat.kind === kind ? cat.id : kind === 'expense' ? 'other' : 'otherIncome';
        rows.push({ id: newId(), ...meta(), type, amountMinor: it.amountMinor, currency: acc.currency, txDate: it.txDate,
          chargeDate: it.chargeDate ?? (card ? nextPayday(it.txDate, card.billingDay) : it.txDate), accountId: acc.id,
          categoryId, status: 'confirmed', cardId: card?.id, description: it.description.trim() || undefined, importBatchId: batchId, importHash: it.hash });
      }
      await backend.put('transactions', rows);
      await backend.put('importBatches', [{ id: batchId, ...meta(), fileName, targetLabel, added: rows.length, duplicates } satisfies ImportBatchRow]);
      emit();
      return { batchId, added: rows.length, duplicates };
    },

    /** Undo a whole import: its rows are deleted (softly); the batch is marked undone. */
    async undoImport(batchId: string): Promise<number> {
      const batch = await find<ImportBatchRow>('importBatches', batchId);
      if (!batch) throw field('import', 'unknown import');
      const t = now();
      const rows = live(await backend.all<TransactionRow>('transactions')).filter((r) => r.importBatchId === batchId);
      await backend.put('transactions', rows.map((r) => touch(r, { deletedAt: t })));
      await backend.put('importBatches', [touch(batch, { deletedAt: t })]);
      emit();
      return rows.length;
    },

    /** Soft delete. Deleting one installment deletes its whole plan. Returns how many rows were hidden. */
    deleteTransactions: (ids: readonly string[]) => setDeleted(ids, true),
    restoreTransactions: (ids: readonly string[]) => setDeleted(ids, false),

    // ---------- accounts ----------

    async addAccount(input: NewAccount): Promise<AccountRow> {
      const name = input.name.trim();
      if (!name || name.length > 60) throw field('name', 'name must be 1–60 characters');
      if (!(ACCOUNT_TYPES as readonly string[]).includes(input.type)) throw field('type', 'unknown account type');
      checkAmount(input.openingBalanceMinor, false);
      checkDate(input.openingDate);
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
      checkAmount(actualMinor, false);
      checkDate(asOf);
      const acc = await find<AccountRow>('accounts', accountId);
      if (!acc) throw field('account', 'unknown account');
      const txs = live(await backend.all<TransactionRow>('transactions'));
      const current = accountBalance(acc.openingBalanceMinor, txs, acc.id, asOf, acc.openingDate);
      const diff = actualMinor - current;
      await backend.put('accounts', [touch(acc, { balanceCheckedAt: asOf })]);
      if (diff === 0) { emit(); return null; }
      const row: TransactionRow = { id: newId(), ...meta(), type: 'adjustment', amountMinor: diff, currency: acc.currency,
        txDate: asOf, chargeDate: asOf, accountId: acc.id, status: 'confirmed' };
      await backend.put('transactions', [row]);
      emit();
      return row;
    },

    /** Only an account with no transactions or cards can be deleted, and never the last one. */
    async deleteAccount(accountId: string): Promise<void> {
      const accounts = live(await backend.all<AccountRow>('accounts'));
      const acc = accounts.find((a) => a.id === accountId);
      if (!acc) throw field('account', 'unknown account');
      if (accounts.length === 1) throw field('lastAccount', 'at least one account must remain');
      const used = live(await backend.all<TransactionRow>('transactions')).some((t) => t.accountId === accountId)
        || live(await backend.all<CardRow>('cards')).some((c) => c.accountId === accountId);
      if (used) throw field('accountHasTransactions', 'account has transactions or cards');
      await backend.put('accounts', [touch(acc, { deletedAt: now() })]);
      emit();
    },

    // ---------- cards ----------

    async addCard(input: NewCard): Promise<CardRow> {
      const name = input.name.trim();
      if (!name || name.length > 60) throw field('name', 'name must be 1–60 characters');
      const last4 = input.last4?.trim() || undefined;
      if (last4 && !/^\d{4}$/.test(last4)) throw field('last4', 'last4 must be exactly 4 digits');
      checkAmount(input.limitMinor, false);
      if (input.limitMinor < 0) throw field('amount', 'limit cannot be negative');
      if (!Number.isInteger(input.billingDay) || input.billingDay < 1 || input.billingDay > 31) throw field('billingDay', 'billing day must be 1–31');
      if (!(await find<AccountRow>('accounts', input.accountId))) throw field('account', 'unknown account');
      const row: CardRow = { id: newId(), ...meta(), name, last4, limitMinor: input.limitMinor, billingDay: input.billingDay, accountId: input.accountId };
      await backend.put('cards', [row]);
      emit();
      return row;
    },

    async deleteCard(cardId: string): Promise<void> {
      const card = await find<CardRow>('cards', cardId);
      if (!card) throw field('card', 'unknown card');
      const used = live(await backend.all<TransactionRow>('transactions')).some((t) => t.cardId === cardId)
        || live(await backend.all<RecurringRuleRow>('recurringRules')).some((r) => r.cardId === cardId);
      if (used) throw field('cardHasTransactions', 'card has transactions');
      await backend.put('cards', [touch(card, { deletedAt: now() })]);
      emit();
    },

    // ---------- recurring ----------

    async addRecurringRule(input: NewRecurringRule, today: ISODate): Promise<RecurringRuleRow> {
      if (input.type !== 'income' && input.type !== 'expense') throw field('type', 'type must be income or expense');
      checkAmount(input.amountMinor);
      checkDate(input.startDate);
      if (input.endDate) { checkDate(input.endDate); if (input.endDate < input.startDate) throw field('date', 'end before start'); }
      if (!FREQUENCIES.includes(input.frequency)) throw field('frequency', 'unknown frequency');
      const interval = input.interval ?? 1;
      if (!Number.isInteger(interval) || interval < 1 || interval > 12) throw field('frequency', 'interval must be 1–12');
      await category(input.categoryId, input.type);
      const card = input.cardId ? await find<CardRow>('cards', input.cardId) : undefined;
      if (input.cardId && (!card || input.type !== 'expense')) throw field('card', 'invalid card');
      const accountId = card ? card.accountId : input.accountId;
      if (!(await find<AccountRow>('accounts', accountId))) throw field('account', 'unknown account');
      const rule: RecurringRuleRow = { id: newId(), ...meta(), type: input.type, amountMinor: input.amountMinor, categoryId: input.categoryId,
        accountId, cardId: card?.id, description: input.description?.trim() || undefined, frequency: input.frequency, interval,
        startDate: input.startDate, endDate: input.endDate };
      await backend.put('recurringRules', [rule]);
      await store.syncRecurring(today);
      return rule;
    },

    /**
     * Create recurring occurrences up to `horizonDays` ahead and confirm the ones whose date has come.
     * Ids are deterministic (rule@date), so running this on every start, on several devices,
     * or after a deleted occurrence never creates duplicates or brings a deleted one back.
     */
    async syncRecurring(today: ISODate, horizonDays = 62): Promise<number> {
      const rules = live(await backend.all<RecurringRuleRow>('recurringRules'));
      const cards = new Map(live(await backend.all<CardRow>('cards')).map((c) => [c.id, c]));
      const accounts = new Map(live(await backend.all<AccountRow>('accounts')).map((a) => [a.id, a]));
      const all = await backend.all<TransactionRow>('transactions');
      const existing = new Set(all.map((t) => t.id));
      const until = addDays(today, horizonDays);
      const created: TransactionRow[] = [];
      for (const rule of rules) {
        const card = rule.cardId ? cards.get(rule.cardId) : undefined;
        const currency = accounts.get(rule.accountId)?.currency ?? baseCurrency;
        for (const date of occurrences({ id: rule.id, frequency: rule.frequency, interval: rule.interval, startDate: rule.startDate, endDate: rule.endDate }, rule.startDate, until)) {
          const id = occurrenceId(rule.id, date);
          if (existing.has(id)) continue;
          created.push({ id, ...meta(), type: rule.type, amountMinor: rule.type === 'expense' ? -rule.amountMinor : rule.amountMinor,
            currency, txDate: date, chargeDate: card ? nextPayday(date, card.billingDay) : date, accountId: rule.accountId,
            categoryId: rule.categoryId, status: date <= today ? 'confirmed' : 'planned', cardId: card?.id, recurringRuleId: rule.id,
            description: rule.description });
        }
      }
      const due = live(all).filter((t) => t.recurringRuleId && t.status === 'planned' && t.txDate <= today).map((t) => touch(t, { status: 'confirmed' }));
      if (created.length) await backend.put('transactions', created);
      if (due.length) await backend.put('transactions', due);
      if (created.length || due.length) emit();
      return created.length;
    },

    /** Stop a recurring payment: the rule and its future occurrences go; past ones stay as history. */
    async deleteRecurringRule(ruleId: string, today: ISODate): Promise<void> {
      const rule = await find<RecurringRuleRow>('recurringRules', ruleId);
      if (!rule) throw field('frequency', 'unknown rule');
      const t = now();
      const future = live(await backend.all<TransactionRow>('transactions')).filter((x) => x.recurringRuleId === ruleId && x.txDate > today);
      await backend.put('transactions', future.map((x) => touch(x, { deletedAt: t })));
      await backend.put('recurringRules', [touch(rule, { deletedAt: t })]);
      emit();
    },

    // ---------- budgets ----------

    /** Set a category's monthly budget; 0 removes it. */
    async setBudget(categoryId: string, amountMinor: Minor): Promise<void> {
      checkAmount(amountMinor, false);
      if (amountMinor < 0) throw field('amount', 'budget cannot be negative');
      await category(categoryId, 'expense');
      const existing = (await backend.all<BudgetRow>('budgets')).find((b) => b.id === categoryId);
      if (amountMinor === 0) {
        if (existing && !existing.deletedAt) await backend.put('budgets', [touch(existing, { deletedAt: now() })]);
      } else {
        await backend.put('budgets', [existing ? touch(existing, { amountMinor, deletedAt: undefined }) : { id: categoryId, categoryId, amountMinor, ...meta() }]);
      }
      emit();
    },

    // ---------- settings ----------

    async getSetting<T>(id: string): Promise<T | undefined> {
      return (await backend.all<SettingRow>('settings')).find((r) => r.id === id)?.value as T | undefined;
    },
    async setSetting(id: string, value: unknown): Promise<void> {
      await backend.put('settings', [{ id, value, updatedAt: now() }]);
      emit();
    },

    // ---------- backup ----------

    /** Everything, deleted rows included, so a restore is exact. */
    async exportBackup(): Promise<Backup> {
      const tables = {} as Record<TableName, unknown[]>;
      for (const t of TABLES) tables[t] = await backend.all(t);
      return { format: BACKUP_FORMAT, version: 1, exportedAt: now(), tables };
    },

    /** Replaces ALL data with the backup. The caller must have asked the user first. */
    async restoreBackup(raw: unknown): Promise<{ transactions: number }> {
      const b = parseBackup(raw);
      for (const t of TABLES) await backend.replaceAll(t, b.tables[t] ?? []);
      await store.init();
      emit();
      return { transactions: live((b.tables.transactions ?? []) as TransactionRow[]).length };
    },

    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    /** Rows were written behind the store's back (cloud sync): tell the screens to reload. */
    notifyExternalChange() { emit(); },
  };
  return store;
}

export type Store = ReturnType<typeof createStore>;

export const BACKUP_FORMAT = 'finora-backup';
export interface Backup { format: typeof BACKUP_FORMAT; version: 1; exportedAt: string; tables: Partial<Record<TableName, unknown[]>> }

/** Checks a backup's shape before anything is replaced. Throws ValidationError('backup'). */
export function parseBackup(raw: unknown): Backup {
  const bad = (why: string) => new ValidationError('backup', why);
  if (!raw || typeof raw !== 'object') throw bad('not a FINORA backup');
  const b = raw as Partial<Backup>;
  if (b.format !== BACKUP_FORMAT) throw bad('not a FINORA backup');
  if (b.version !== 1) throw bad('unsupported backup version');
  if (!b.tables || typeof b.tables !== 'object') throw bad('missing tables');
  for (const [name, rows] of Object.entries(b.tables)) {
    if (!(TABLES as readonly string[]).includes(name)) throw bad(`unknown table ${name}`);
    if (!Array.isArray(rows)) throw bad(`table ${name} is not a list`);
    for (const r of rows) if (!r || typeof r !== 'object' || typeof (r as { id?: unknown }).id !== 'string') throw bad(`a row in ${name} has no id`);
  }
  for (const r of (b.tables.transactions ?? []) as TransactionRow[]) {
    if (!Number.isSafeInteger(r.amountMinor) || typeof r.txDate !== 'string' || typeof r.chargeDate !== 'string') throw bad('a transaction is malformed');
  }
  return b as Backup;
}

/** In-memory backend: tests, server rendering, and a fallback when IndexedDB is unavailable. */
export function memoryBackend(): Backend {
  const tables = new Map<TableName, Map<string, unknown>>();
  const table = (t: TableName) => { if (!tables.has(t)) tables.set(t, new Map()); return tables.get(t)!; };
  return {
    // Sorted by id, as IndexedDB returns them, so tests see the same order the browser does.
    async all<T>(t: TableName) { return [...table(t).entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, r]) => structuredClone(r)) as T[]; },
    async put<T>(t: TableName, rows: T[]) { for (const r of rows) table(t).set((r as { id: string }).id, structuredClone(r)); },
    async replaceAll<T>(t: TableName, rows: T[]) { table(t).clear(); for (const r of rows) table(t).set((r as { id: string }).id, structuredClone(r)); },
  };
}
