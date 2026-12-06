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
  assert.equal((await store.categories()).length, 10);
  assert.equal((await store.accounts()).length, 2);
});

test('categories and accounts keep the planned order, whatever order storage returns', async () => {
  const store = await fresh();
  assert.deepEqual((await store.categories()).map((c) => c.id).slice(0, 3), ['groceries', 'dining', 'transport']);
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
