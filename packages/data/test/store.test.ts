import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodTotals, accountBalance } from '@finora/engine';
import { createStore, memoryBackend, ValidationError } from '../src/store.ts';

async function fresh() {
  const store = createStore(memoryBackend());
  await store.init();
  return store;
}
const expense = { type: 'expense' as const, amountMinor: 1850, txDate: '2026-12-06', categoryId: 'dining', accountId: 'checking' };

test('init seeds categories and accounts once', async () => {
  const backend = memoryBackend();
  const store = createStore(backend);
  await store.init();
  await store.init();
  assert.equal((await store.categories()).length, 11);
  assert.equal((await store.accounts()).length, 2);
});

test('existing users get categories added later, but a deleted one is not brought back', async () => {
  const backend = memoryBackend();
  const store = createStore(backend);
  await store.init();
  // Simulate a user from before "housing" existed.
  await backend.replaceAll('categories', (await backend.all<{ id: string }>('categories')).filter((c) => c.id !== 'housing'));
  await store.init();
  assert.ok((await store.categories()).some((c) => c.id === 'housing'));
  await store.deleteCategory('housing');
  await store.init();
  assert.equal((await store.categories()).some((c) => c.id === 'housing'), false);
});

test('categories and accounts keep the planned order, whatever order storage returns', async () => {
  const store = await fresh();
  assert.deepEqual((await store.categories()).map((c) => c.id).slice(0, 3), ['housing', 'groceries', 'dining']);
  assert.deepEqual((await store.accounts()).map((a) => a.id), ['checking', 'cash']);
});

test('an expense is stored negative, an income positive', async () => {
  const store = await fresh();
  const e = await store.addTransaction({ ...expense, description: '  קפה  ' });
  const i = await store.addTransaction({ type: 'income', amountMinor: 1860000, txDate: '2026-12-01', categoryId: 'salary', accountId: 'checking' });
  assert.equal(e.amountMinor, -1850);
  assert.equal(e.description, 'קפה');
  assert.equal(e.chargeDate, e.txDate);
  assert.equal(i.amountMinor, 1860000);
  assert.equal(e.currency, 'ILS');
});

test('validation rejects bad input with the field name', async () => {
  const store = await fresh();
  const field = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as ValidationError).field; } };
  assert.equal(await field(store.addTransaction({ ...expense, amountMinor: 0 })), 'amount');
  assert.equal(await field(store.addTransaction({ ...expense, amountMinor: 1.5 })), 'amount');
  assert.equal(await field(store.addTransaction({ ...expense, txDate: '2026-02-30' })), 'date');
  assert.equal(await field(store.addTransaction({ ...expense, categoryId: 'salary' })), 'category'); // income category on an expense
  assert.equal(await field(store.addTransaction({ ...expense, accountId: 'nope' })), 'account');
  assert.equal((await store.transactions()).length, 0);
});

test('list is newest first; delete hides; restore brings back (undo)', async () => {
  const store = await fresh();
  const a = await store.addTransaction({ ...expense, txDate: '2026-12-01' });
  const b = await store.addTransaction({ ...expense, txDate: '2026-12-05' });
  assert.deepEqual((await store.transactions()).map((t) => t.id), [b.id, a.id]);
  await store.deleteTransactions([b.id]);
  assert.deepEqual((await store.transactions()).map((t) => t.id), [a.id]);
  await store.restoreTransactions([b.id]);
  const back = await store.transactions();
  assert.equal(back.length, 2);
  assert.equal(back[0].rev, 3); // created, deleted, restored
});

test('subscribers hear every change', async () => {
  const store = await fresh();
  let calls = 0;
  const off = store.subscribe(() => calls++);
  const t = await store.addTransaction(expense);
  await store.deleteTransactions([t.id]);
  off();
  await store.restoreTransactions([t.id]);
  assert.equal(calls, 2);
});

test('stored rows feed the engine directly and give the right month totals', async () => {
  const store = await fresh();
  await store.addTransaction({ type: 'income', amountMinor: 1860000, txDate: '2026-12-01', categoryId: 'salary', accountId: 'checking' });
  await store.addTransaction({ ...expense, amountMinor: 52000, categoryId: 'groceries' });
  await store.addTransaction({ ...expense, amountMinor: 41000 });
  await store.addTransaction({ ...expense, amountMinor: 99900, txDate: '2026-11-30' }); // other month
  const t = periodTotals(await store.transactions(), { from: '2026-12-01', to: '2026-12-31', baseCurrency: 'ILS' });
  assert.equal(t.incomeMinor, 1860000);
  assert.equal(t.expensesMinor, 93000);
});

test('add account validates and stores the opening balance and date', async () => {
  const store = await fresh();
  const acc = await store.addAccount({ name: ' חיסכון לבית ', type: 'savings', openingBalanceMinor: 2500000, openingDate: '2026-12-01' });
  assert.equal(acc.name, 'חיסכון לבית');
  assert.equal(acc.balanceCheckedAt, '2026-12-01');
  const neg = await store.addAccount({ name: 'עו״ש משותף', type: 'joint', openingBalanceMinor: -120000, openingDate: '2026-12-01' });
  assert.equal(neg.openingBalanceMinor, -120000); // overdraft is allowed
  const field = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as ValidationError).field; } };
  assert.equal(await field(store.addAccount({ name: '  ', type: 'cash', openingBalanceMinor: 0, openingDate: '2026-12-01' })), 'name');
  assert.equal(await field(store.addAccount({ name: 'x', type: 'crypto' as never, openingBalanceMinor: 0, openingDate: '2026-12-01' })), 'type');
  assert.equal(await field(store.addAccount({ name: 'x', type: 'cash', openingBalanceMinor: 0.5, openingDate: '2026-12-01' })), 'amount');
  assert.equal((await store.accounts()).length, 4);
});

test('balance adjustment records the difference, never as income or expense', async () => {
  const store = await fresh();
  await store.addTransaction({ ...expense, amountMinor: 52000, txDate: '2026-12-03' });
  // The bank says 12,450.00; the app knows of −520.00 only.
  const adj = await store.reconcileAccount('checking', 1245000, '2026-12-06');
  assert.equal(adj?.type, 'adjustment');
  assert.equal(adj?.amountMinor, 1245000 + 52000);
  const txs = await store.transactions();
  const acc = (await store.accounts()).find((a) => a.id === 'checking')!;
  assert.equal(accountBalance(acc.openingBalanceMinor, txs, 'checking', '2026-12-06', acc.openingDate), 1245000);
  assert.equal(acc.balanceCheckedAt, '2026-12-06');
  const totals = periodTotals(txs, { from: '2026-12-01', to: '2026-12-31', baseCurrency: 'ILS' });
  assert.equal(totals.incomeMinor, 0);
  assert.equal(totals.expensesMinor, 52000);
  // Same balance again: nothing to record
  assert.equal(await store.reconcileAccount('checking', 1245000, '2026-12-06'), null);
});

test('an account with transactions, or the last account, cannot be deleted', async () => {
  const store = await fresh();
  await store.addTransaction(expense); // on checking
  const field = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as ValidationError).field; } };
  assert.equal(await field(store.deleteAccount('checking')), 'accountHasTransactions');
  await store.deleteAccount('cash');
  assert.deepEqual((await store.accounts()).map((a) => a.id), ['checking']);
  const [t] = await store.transactions();
  await store.deleteTransactions([t.id]);
  assert.equal(await field(store.deleteAccount('checking')), 'lastAccount');
});

test('settings: payday round-trips', async () => {
  const store = await fresh();
  assert.equal(await store.getSetting('payDay'), undefined);
  await store.setSetting('payDay', 10);
  assert.equal(await store.getSetting<number>('payDay'), 10);
});

// ---------- cards & installments ----------
async function withCard(billingDay = 10) {
  const store = await fresh();
  const card = await store.addCard({ name: 'ויזה', last4: '4417', limitMinor: 1500000, billingDay, accountId: 'checking' });
  return { store, card };
}

test('card validation: no full card numbers, sane billing day', async () => {
  const store = await fresh();
  const field = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as ValidationError).field; } };
  assert.equal(await field(store.addCard({ name: 'x', last4: '4580123412341234', limitMinor: 0, billingDay: 10, accountId: 'checking' })), 'last4');
  assert.equal(await field(store.addCard({ name: 'x', last4: '12a4', limitMinor: 0, billingDay: 10, accountId: 'checking' })), 'last4');
  assert.equal(await field(store.addCard({ name: 'x', limitMinor: 0, billingDay: 32, accountId: 'checking' })), 'billingDay');
  assert.equal(await field(store.addCard({ name: 'x', limitMinor: -1, billingDay: 2, accountId: 'checking' })), 'amount');
  assert.equal(await field(store.addCard({ name: 'x', limitMinor: 0, billingDay: 2, accountId: 'nope' })), 'account');
});

test('a card purchase is charged to the bank on the next billing day', async () => {
  const { store, card } = await withCard(10);
  const a = await store.addTransaction({ ...expense, amountMinor: 32000, txDate: '2026-12-03', cardId: card.id, accountId: 'cash' });
  assert.equal(a.chargeDate, '2026-12-10');
  assert.equal(a.txDate, '2026-12-03');
  assert.equal(a.accountId, 'checking'); // the card's account, not the one passed
  const b = await store.addTransaction({ ...expense, amountMinor: 5000, txDate: '2026-12-10', cardId: card.id });
  assert.equal(b.chargeDate, '2027-01-10'); // bought on billing day: next month
  const field = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as ValidationError).field; } };
  assert.equal(await field(store.addTransaction({ type: 'income', amountMinor: 1, txDate: '2026-12-03', categoryId: 'salary', accountId: 'checking', cardId: card.id })), 'card');
  assert.equal(await field(store.addTransaction({ ...expense, installments: 3 })), 'installments'); // no card
});

test('1,200 ₪ in 12 installments: 12 monthly charges of 100 ₪, no double counting', async () => {
  const { store, card } = await withCard(10);
  await store.addTransaction({ ...expense, amountMinor: 120000, txDate: '2026-12-03', cardId: card.id, installments: 12, description: 'מקרר' });
  const txs = await store.transactions();
  assert.equal(txs.length, 12);
  assert.ok(txs.every((t) => t.amountMinor === -10000 && t.installmentCount === 12 && t.description === 'מקרר'));
  assert.deepEqual(txs.map((t) => t.chargeDate).sort().slice(0, 2), ['2026-12-10', '2027-01-10']);
  assert.equal(txs.map((t) => t.chargeDate).sort().at(-1), '2027-11-10');
  // December counts 100 ₪, not 1,200 ₪
  assert.equal(periodTotals(txs, { from: '2026-12-01', to: '2026-12-31', baseCurrency: 'ILS' }).expensesMinor, 10000);
  assert.equal(periodTotals(txs, { from: '2026-12-01', to: '2026-12-31', baseCurrency: 'ILS', dateBasis: 'transaction' }).expensesMinor, 10000);
  // The bank balance only drops as each installment is charged
  assert.equal(accountBalance(0, txs, 'checking', '2026-12-09'), 0);
  assert.equal(accountBalance(0, txs, 'checking', '2027-01-10'), -20000);
});

test('deleting one installment deletes the whole plan; undo restores all', async () => {
  const { store, card } = await withCard(10);
  await store.addTransaction({ ...expense, amountMinor: 100000, txDate: '2026-12-03', cardId: card.id, installments: 3 });
  const [first] = await store.transactions();
  assert.equal(await store.deleteTransactions([first.id]), 3);
  assert.equal((await store.transactions()).length, 0);
  await store.restoreTransactions([first.id]);
  const back = await store.transactions();
  assert.equal(back.length, 3);
  assert.equal(back.reduce((s, t) => s + t.amountMinor, 0), -100000); // 333.34 + 333.33 + 333.33
});

test('a card with purchases cannot be deleted; an empty one can', async () => {
  const { store, card } = await withCard();
  const field = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as ValidationError).field; } };
  const t = await store.addTransaction({ ...expense, cardId: card.id });
  assert.equal(await field(store.deleteCard(card.id)), 'cardHasTransactions');
  assert.equal(await field(store.deleteAccount('checking')), 'accountHasTransactions');
  await store.deleteTransactions([t.id]);
  await store.deleteCard(card.id);
  assert.equal((await store.cards()).length, 0);
});

// ---------- recurring ----------
const rent = { type: 'expense' as const, amountMinor: 450000, categoryId: 'home', accountId: 'checking', description: 'שכירות', frequency: 'monthly' as const, startDate: '2026-11-01' };

test('recurring rule creates past occurrences as confirmed and future ones as planned', async () => {
  const store = await fresh();
  await store.addRecurringRule(rent, '2026-12-06');
  const txs = await store.transactions();
  // 1 Nov, 1 Dec confirmed; 1 Jan, 1 Feb planned (62-day horizon from 6 Dec = 6 Feb)
  assert.deepEqual(txs.map((t) => `${t.txDate}:${t.status}`).sort(), ['2026-11-01:confirmed', '2026-12-01:confirmed', '2027-01-01:planned', '2027-02-01:planned']);
  assert.ok(txs.every((t) => t.id.endsWith(t.txDate)));
});

test('syncing again, later, or after a deletion never duplicates or resurrects', async () => {
  const store = await fresh();
  await store.addRecurringRule(rent, '2026-12-06');
  assert.equal(await store.syncRecurring('2026-12-06'), 0);
  const jan = (await store.transactions()).find((t) => t.txDate === '2027-01-01')!;
  await store.deleteTransactions([jan.id]); // the user skipped January
  assert.equal(await store.syncRecurring('2026-12-20'), 0);
  assert.ok(!(await store.transactions()).some((t) => t.txDate === '2027-01-01'));
  // Time passes: February becomes confirmed, March is created
  await store.syncRecurring('2027-02-02');
  const txs = await store.transactions();
  assert.equal(txs.find((t) => t.txDate === '2027-02-01')?.status, 'confirmed');
  assert.ok(txs.some((t) => t.txDate === '2027-03-01' && t.status === 'planned'));
});

test('recurring on a card is charged on the billing day; stopping keeps history', async () => {
  const { store, card } = await withCard(2);
  const rule = await store.addRecurringRule({ ...rent, amountMinor: 5500, categoryId: 'leisure', cardId: card.id, startDate: '2026-11-18', description: 'מנוי' }, '2026-12-06');
  const txs = await store.transactions();
  assert.equal(txs.find((t) => t.txDate === '2026-12-18')?.chargeDate, '2027-01-02');
  await store.deleteRecurringRule(rule.id, '2026-12-06');
  assert.deepEqual((await store.transactions()).map((t) => t.txDate), ['2026-11-18']);
  assert.equal((await store.recurringRules()).length, 0);
});

test('recurring validation', async () => {
  const store = await fresh();
  const field = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as ValidationError).field; } };
  assert.equal(await field(store.addRecurringRule({ ...rent, frequency: 'hourly' as never }, '2026-12-06')), 'frequency');
  assert.equal(await field(store.addRecurringRule({ ...rent, endDate: '2026-10-01' }, '2026-12-06')), 'date');
  assert.equal(await field(store.addRecurringRule({ ...rent, categoryId: 'salary' }, '2026-12-06')), 'category');
});

// ---------- budgets ----------
test('budgets: set, change, remove', async () => {
  const store = await fresh();
  await store.setBudget('groceries', 260000);
  await store.setBudget('groceries', 280000);
  await store.setBudget('dining', 60000);
  assert.deepEqual((await store.budgets()).map((b) => [b.categoryId, b.amountMinor]).sort(), [['dining', 60000], ['groceries', 280000]]);
  await store.setBudget('dining', 0);
  assert.deepEqual((await store.budgets()).map((b) => b.categoryId), ['groceries']);
  await assert.rejects(store.setBudget('salary', 100), ValidationError); // income category
});

// ---------- backup ----------
test('backup round-trips exactly into an empty store', async () => {
  const { store, card } = await withCard();
  await store.addTransaction({ ...expense, amountMinor: 90000, cardId: card.id, installments: 3 });
  await store.addRecurringRule(rent, '2026-12-06');
  await store.setBudget('groceries', 260000);
  await store.setSetting('payDay', 10);
  const backup = JSON.parse(JSON.stringify(await store.exportBackup()));

  const other = createStore(memoryBackend());
  await other.init();
  await other.addTransaction(expense); // will be replaced
  const res = await other.restoreBackup(backup);
  assert.equal(res.transactions, 7); // 3 installments + 4 rent
  assert.deepEqual((await other.transactions()).map((t) => t.id).sort(), (await store.transactions()).map((t) => t.id).sort());
  assert.equal((await other.cards())[0].last4, '4417');
  assert.equal(await other.getSetting('payDay'), 10);
  assert.equal((await other.budgets()).length, 1);
});

test('a bad file is rejected before anything is replaced', async () => {
  const store = await fresh();
  await store.addTransaction(expense);
  for (const bad of [null, {}, { format: 'other' }, { format: 'finora-backup', version: 9, tables: {} },
    { format: 'finora-backup', version: 1, tables: { transactions: [{ id: 'x', amountMinor: 1.5, txDate: 'a', chargeDate: 'b' }] } },
    { format: 'finora-backup', version: 1, tables: { hackers: [] } }]) {
    await assert.rejects(store.restoreBackup(bad), ValidationError);
  }
  assert.equal((await store.transactions()).length, 1);
});

// ---------- edit, transfers, categories ----------
test('edit a transaction: amount, date, category, description, account', async () => {
  const store = await fresh();
  const t = await store.addTransaction({ ...expense, amountMinor: 1850 });
  await store.updateTransaction(t.id, { amountMinor: 2200, txDate: '2026-12-04', categoryId: 'groceries', description: ' מאפייה ', accountId: 'cash' });
  const [e] = await store.transactions();
  assert.deepEqual([e.amountMinor, e.txDate, e.chargeDate, e.categoryId, e.description, e.accountId, e.rev], [-2200, '2026-12-04', '2026-12-04', 'groceries', 'מאפייה', 'cash', 2]);
  await assert.rejects(store.updateTransaction(t.id, { categoryId: 'salary' }), ValidationError);
});

test('editing a card purchase date moves its charge date; installments edit as a plan', async () => {
  const { store, card } = await withCard(10);
  const p = await store.addTransaction({ ...expense, amountMinor: 5000, txDate: '2026-12-03', cardId: card.id });
  await store.updateTransaction(p.id, { txDate: '2026-12-12' });
  assert.equal((await store.transactions()).find((x) => x.id === p.id)?.chargeDate, '2027-01-10');
  await assert.rejects(store.updateTransaction(p.id, { accountId: 'cash' }), ValidationError);
  const first = await store.addTransaction({ ...expense, amountMinor: 90000, txDate: '2026-12-03', cardId: card.id, installments: 3 });
  await assert.rejects(store.updateTransaction(first.id, { amountMinor: 1000 }), ValidationError);
  await store.updateTransaction(first.id, { categoryId: 'shopping', description: 'ספה' });
  const plan = (await store.transactions()).filter((x) => x.installmentPlanId === first.installmentPlanId);
  assert.ok(plan.length === 3 && plan.every((x) => x.categoryId === 'shopping' && x.description === 'ספה'));
});

test('transfer between accounts: two legs, not income or expense, deleted together', async () => {
  const store = await fresh();
  const sav = await store.addAccount({ name: 'חיסכון', type: 'savings', openingBalanceMinor: 0, openingDate: '2026-12-01' });
  await assert.rejects(store.addTransfer({ fromAccountId: 'checking', toAccountId: 'checking', amountMinor: 1, date: '2026-12-05' }), ValidationError);
  const [out, inn] = await store.addTransfer({ fromAccountId: 'checking', toAccountId: sav.id, amountMinor: 200000, date: '2026-12-05', description: 'לקרן חירום' });
  assert.deepEqual([out.amountMinor, inn.amountMinor, out.transferGroupId === inn.transferGroupId], [-200000, 200000, true]);
  const txs = await store.transactions();
  const totals = periodTotals(txs, { from: '2026-12-01', to: '2026-12-31', baseCurrency: 'ILS' });
  assert.deepEqual([totals.incomeMinor, totals.expensesMinor], [0, 0]);
  assert.equal(accountBalance(0, txs, sav.id, '2026-12-31', '2026-12-01'), 200000);
  assert.equal(await store.deleteTransactions([out.id]), 2);
  await assert.rejects(store.updateTransaction(inn.id, { amountMinor: 5 }), ValidationError);
});

test('categories: add, rename built-in, recolor, delete only when unused', async () => {
  const store = await fresh();
  const pets = await store.addCategory({ name: 'חיות מחמד', kind: 'expense', color: '#A855F7' });
  await assert.rejects(store.addCategory({ name: 'x', kind: 'expense', color: 'red' }), ValidationError);
  await store.updateCategory('groceries', { name: 'סופרמרקט', color: '#00AA55' });
  const g = (await store.categories()).find((c) => c.id === 'groceries')!;
  assert.deepEqual([g.name, g.nameKey, g.color], ['סופרמרקט', undefined, '#00AA55']);
  await store.addTransaction({ ...expense, categoryId: pets.id });
  const field = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as ValidationError).field; } };
  assert.equal(await field(store.deleteCategory(pets.id)), 'categoryInUse');
  await store.deleteCategory('health');
  assert.ok(!(await store.categories()).some((c) => c.id === 'health'));
  await store.deleteCategory('otherIncome');
  assert.equal(await field(store.deleteCategory('salary')), 'lastCategory');
});
