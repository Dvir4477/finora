import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toMinor, fromMinor, allocateEven, convert, currencyExponent, roundHalfAwayFromZero,
  addMonths, addDays, isLeapYear, budgetPeriod, daysBetween, nextPayday,
  buildInstallmentPlan, applyPartialRefund, remainingLiability, cancelPlan,
  occurrences, materialize, occurrenceId,
  periodTotals, savingsRate, accountBalance, plannedOutflows, dueOutflows, budgetPace, netWorth, unbalancedTransfers, safeToSpend, budgetUsage,
  spitzerPayment, loanSchedule, totalInterest, simulateEarlyRepayment,
  type Transaction,
} from '../src/index.ts';

// Deterministic random numbers, so a failing property case can be reproduced.
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}
const RUNS = 2000;

// ---------- money ----------
test('toMinor parses exactly, without floating point', () => {
  assert.equal(toMinor('1,250.90', 'ILS'), 125090);
  assert.equal(toMinor('0.1', 'ILS') + toMinor('0.2', 'ILS'), toMinor('0.3', 'ILS')); // 0.1 + 0.2 === 0.3 in agorot
  assert.equal(toMinor('-42', 'USD'), -4200);
  assert.equal(toMinor('500', 'JPY'), 500);
  assert.equal(toMinor('1.234', 'BHD'), 1234);
  assert.throws(() => toMinor('1.234', 'ILS'), /more than 2 decimals/);
  assert.throws(() => toMinor('abc', 'ILS'));
});

test('fromMinor round-trips', () => {
  assert.equal(fromMinor(125090, 'ILS'), '1250.90');
  assert.equal(fromMinor(-5, 'ILS'), '-0.05');
  assert.equal(fromMinor(500, 'JPY'), '500');
  const r = rng(1);
  for (let i = 0; i < RUNS; i++) {
    const v = Math.floor((r() - 0.5) * 1e12);
    assert.equal(toMinor(fromMinor(v, 'ILS'), 'ILS'), v);
  }
});

test('currency exponents follow ISO 4217', () => {
  assert.equal(currencyExponent('ILS'), 2);
  assert.equal(currencyExponent('JPY'), 0);
  assert.equal(currencyExponent('KWD'), 3);
});

test('rounding is half away from zero', () => {
  assert.equal(roundHalfAwayFromZero(2.5), 3);
  assert.equal(roundHalfAwayFromZero(-2.5), -3);
  assert.equal(roundHalfAwayFromZero(2.4), 2);
});

test('allocateEven: 1000.00 in 3 → 333.34 + 333.33 + 333.33', () => {
  assert.deepEqual(allocateEven(100000, 3), [33334, 33333, 33333]);
  assert.deepEqual(allocateEven(-100, 3), [-34, -33, -33]);
});

test('property: allocateEven always sums to the total, parts differ by at most 1', () => {
  const r = rng(2);
  for (let i = 0; i < RUNS; i++) {
    const total = Math.floor(r() * 1e9) * (r() < 0.2 ? -1 : 1);
    const n = 1 + Math.floor(r() * 60);
    const parts = allocateEven(total, n);
    assert.equal(parts.reduce((a, b) => a + b, 0), total);
    const abs = parts.map(Math.abs);
    assert.ok(Math.max(...abs) - Math.min(...abs) <= 1);
  }
});

test('convert uses the user rate exactly and rounds once', () => {
  assert.equal(convert(10000, 'USD', 'ILS', '3.6512'), 36512); // $100 → ₪365.12
  assert.equal(convert(1000, 'JPY', 'ILS', '0.0245'), 2450);   // ¥1000 → ₪24.50
  assert.equal(convert(1, 'USD', 'ILS', '3.655'), 4);           // 3.655 agorot → 4 (half away from zero)
  assert.throws(() => convert(100, 'USD', 'ILS', 'abc'));
});

// ---------- dates ----------
test('leap years', () => {
  assert.ok(isLeapYear(2028));
  assert.ok(isLeapYear(2000));
  assert.ok(!isLeapYear(1900));
  assert.ok(!isLeapYear(2027));
});

test('addMonths clamps to month end and crosses years', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-11-15', 3), '2027-02-15');
  assert.equal(addMonths('2027-03-31', -1), '2027-02-28');
  assert.equal(addMonths('2027-02-28', 1, 31), '2027-03-31'); // anchor keeps the 31st
});

test('addDays across a year and a leap day', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(daysBetween('2026-12-06', '2027-01-01'), 26);
});

test('budget period for a month that starts on the 10th', () => {
  assert.deepEqual(budgetPeriod('2026-12-06', 10), { start: '2026-11-10', end: '2026-12-09' });
  assert.deepEqual(budgetPeriod('2026-12-10', 10), { start: '2026-12-10', end: '2027-01-09' });
  assert.deepEqual(budgetPeriod('2026-12-06'), { start: '2026-12-01', end: '2026-12-31' });
});

// ---------- installments ----------
test('1,200 ₪ in 12 installments → 12 × 100 ₪, one per month', () => {
  const p = buildInstallmentPlan({ totalMinor: 120000, count: 12, purchaseDate: '2026-11-20', firstChargeDate: '2026-12-10' });
  assert.equal(p.charges.length, 12);
  assert.ok(p.charges.every((c) => c.amountMinor === 10000));
  assert.equal(p.charges[0].chargeDate, '2026-12-10');
  assert.equal(p.charges[11].chargeDate, '2027-11-10'); // crosses the year
});

test('installments over several years, with a month-end charge day', () => {
  const p = buildInstallmentPlan({ totalMinor: 3600000, count: 36, purchaseDate: '2027-01-31', firstChargeDate: '2027-01-31' });
  assert.equal(p.charges[1].chargeDate, '2027-02-28');
  assert.equal(p.charges[2].chargeDate, '2027-03-31');
  assert.equal(p.charges[13].chargeDate, '2028-02-29');
  assert.equal(p.charges[35].chargeDate, '2029-12-31');
});

test('unequal installments must add up to the total', () => {
  assert.throws(() => buildInstallmentPlan({ totalMinor: 1000, count: 2, purchaseDate: '2026-01-01', firstChargeDate: '2026-01-01', amounts: [600, 300] }));
  const p = buildInstallmentPlan({ totalMinor: 1000, count: 2, purchaseDate: '2026-01-01', firstChargeDate: '2026-01-01', amounts: [700, 300] });
  assert.deepEqual(p.charges.map((c) => c.amountMinor), [700, 300]);
});

test('partial refund lowers future charges from the last one; past charges stay', () => {
  const p = buildInstallmentPlan({ totalMinor: 120000, count: 12, purchaseDate: '2026-01-01', firstChargeDate: '2026-01-10' });
  const { plan, creditMinor } = applyPartialRefund(p, 25000, '2026-03-31');
  assert.equal(creditMinor, 0);
  assert.equal(plan.totalMinor, 95000);
  assert.equal(plan.charges[11].amountMinor, 0);
  assert.equal(plan.charges[10].amountMinor, 0);
  assert.equal(plan.charges[9].amountMinor, 5000);
  assert.equal(plan.charges[0].amountMinor, 10000);
  assert.equal(remainingLiability(plan, '2026-03-31'), 95000 - 30000);
});

test('refund larger than what remains becomes a card credit', () => {
  const p = buildInstallmentPlan({ totalMinor: 30000, count: 3, purchaseDate: '2026-01-01', firstChargeDate: '2026-01-10' });
  const { creditMinor } = applyPartialRefund(p, 25000, '2026-01-31');
  assert.equal(creditMinor, 5000);
});

test('cancel keeps billed charges only', () => {
  const p = buildInstallmentPlan({ totalMinor: 60000, count: 6, purchaseDate: '2026-01-01', firstChargeDate: '2026-01-10' });
  assert.equal(cancelPlan(p, '2026-02-15').totalMinor, 20000);
});

test('property: installment charges always sum to the purchase', () => {
  const r = rng(3);
  for (let i = 0; i < RUNS; i++) {
    const total = 1 + Math.floor(r() * 5e7);
    const count = 1 + Math.floor(r() * 36);
    const p = buildInstallmentPlan({ totalMinor: total, count, purchaseDate: '2026-01-15', firstChargeDate: '2026-02-' + String(1 + Math.floor(r() * 28)).padStart(2, '0') });
    assert.equal(p.charges.reduce((s, c) => s + c.amountMinor, 0), total);
  }
});

// ---------- recurring ----------
test('monthly rule on the 31st keeps the 31st where it exists', () => {
  const rule = { id: 'rent', frequency: 'monthly' as const, startDate: '2027-01-31' };
  assert.deepEqual(occurrences(rule, '2027-01-01', '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
});

test('weekly, bimonthly, yearly and end dates', () => {
  assert.equal(occurrences({ id: 'w', frequency: 'weekly', interval: 2, startDate: '2026-12-01' }, '2026-12-01', '2026-12-31').length, 3);
  assert.deepEqual(occurrences({ id: 'b', frequency: 'bimonthly', startDate: '2026-01-15', endDate: '2026-06-30' }, '2026-01-01', '2026-12-31'), ['2026-01-15', '2026-03-15', '2026-05-15']);
  assert.deepEqual(occurrences({ id: 'y', frequency: 'yearly', startDate: '2024-02-29' }, '2024-01-01', '2028-12-31'), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
});

test('materialize is idempotent: a second run, or a second device, adds nothing', () => {
  const rule = { id: 'salary', frequency: 'monthly' as const, startDate: '2026-01-10' };
  const first = materialize(rule, '2026-01-01', '2026-12-31', new Set());
  assert.equal(first.length, 12);
  const again = materialize(rule, '2026-01-01', '2026-12-31', new Set(first.map((o) => o.id)));
  assert.equal(again.length, 0);
  const otherDevice = materialize(rule, '2026-06-01', '2026-12-31', new Set());
  assert.ok(otherDevice.every((o) => first.some((f) => f.id === o.id)));
  assert.equal(occurrenceId('salary', '2026-03-10'), 'salary@2026-03-10');
});

test('property: overlapping windows never create duplicate ids', () => {
  const r = rng(4);
  const freqs = ['daily', 'weekly', 'monthly', 'bimonthly', 'quarterly', 'yearly'] as const;
  for (let i = 0; i < 300; i++) {
    const rule = { id: 'r' + i, frequency: freqs[Math.floor(r() * freqs.length)], interval: 1 + Math.floor(r() * 3), startDate: addDays('2025-01-01', Math.floor(r() * 400)) };
    const seen = new Set<string>();
    for (const [a, b] of [['2025-01-01', '2026-06-30'], ['2026-01-01', '2027-12-31'], ['2025-06-01', '2027-06-01']]) {
      for (const o of materialize(rule, a, b, seen)) { assert.ok(!seen.has(o.id)); seen.add(o.id); }
    }
    assert.equal(seen.size, occurrences(rule, '2025-01-01', '2027-12-31').length);
  }
});

// ---------- ledger ----------
const tx = (p: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'amountMinor'>): Transaction => ({
  currency: 'ILS', txDate: '2026-12-05', chargeDate: '2026-12-05', accountId: 'checking', status: 'confirmed', ...p,
});
const DEC = { from: '2026-12-01', to: '2026-12-31', baseCurrency: 'ILS' };

test('a transfer is not income or expense, and does not change net worth', () => {
  const txs = [
    tx({ id: 's', type: 'income', amountMinor: 1860000 }),
    tx({ id: 'f', type: 'expense', amountMinor: -52000 }),
    tx({ id: 't1', type: 'transfer', amountMinor: -200000, transferGroupId: 'g1' }),
    tx({ id: 't2', type: 'transfer', amountMinor: 200000, transferGroupId: 'g1', accountId: 'savings' }),
  ];
  const t = periodTotals(txs, DEC);
  assert.equal(t.incomeMinor, 1860000);
  assert.equal(t.expensesMinor, 52000);
  assert.equal(t.netMinor, 1808000);
  assert.deepEqual(unbalancedTransfers(txs), []);
  const before = netWorth({ accountBalancesMinor: [accountBalance(0, txs.slice(0, 2), 'checking', '2026-12-31'), 0], assetValuesMinor: [], liabilitiesMinor: [] });
  const after = netWorth({ accountBalancesMinor: [accountBalance(0, txs, 'checking', '2026-12-31'), accountBalance(0, txs, 'savings', '2026-12-31')], assetValuesMinor: [], liabilitiesMinor: [] });
  assert.equal(before, after);
});

test('refund lowers expenses; planned rows excluded unless asked', () => {
  const txs = [
    tx({ id: 'e', type: 'expense', amountMinor: -30000 }),
    tx({ id: 'r', type: 'refund', amountMinor: 10000 }),
    tx({ id: 'p', type: 'expense', amountMinor: -99900, status: 'planned' }),
  ];
  assert.equal(periodTotals(txs, DEC).expensesMinor, 20000);
  assert.equal(periodTotals(txs, { ...DEC, includePlanned: true }).expensesMinor, 119900);
});

test('charge date vs transaction date', () => {
  const txs = [tx({ id: 'c', type: 'expense', amountMinor: -10000, txDate: '2026-11-28', chargeDate: '2026-12-10' })];
  assert.equal(periodTotals(txs, DEC).expensesMinor, 10000);
  assert.equal(periodTotals(txs, { ...DEC, dateBasis: 'transaction' }).expensesMinor, 0);
});

test('a missing exchange rate is reported, never invented', () => {
  const txs = [tx({ id: 'usd', type: 'expense', amountMinor: -5000, currency: 'USD' })];
  const t = periodTotals(txs, DEC);
  assert.deepEqual(t.missingRate, ['usd']);
  assert.equal(t.expensesMinor, 0);
  assert.equal(periodTotals(txs, { ...DEC, rates: { 'USD>ILS': '3.6' } }).expensesMinor, 18000);
});

test('deleted rows are ignored; unbalanced transfers are caught', () => {
  const txs = [tx({ id: 'd', type: 'expense', amountMinor: -500, deletedAt: '2026-12-06' }), tx({ id: 'x', type: 'transfer', amountMinor: -100, transferGroupId: 'bad' })];
  assert.equal(periodTotals(txs, DEC).expensesMinor, 0);
  assert.deepEqual(unbalancedTransfers(txs), ['bad']);
});

test('savings rate is undefined without income; negative balances work', () => {
  assert.equal(savingsRate({ incomeMinor: 0, expensesMinor: 100 }), null);
  assert.equal(savingsRate({ incomeMinor: 1000, expensesMinor: 750 }), 0.25);
  assert.equal(accountBalance(-50000, [tx({ id: 'e', type: 'expense', amountMinor: -10000 })], 'checking', '2026-12-31'), -60000);
});

test('net worth counts card installments once, as remaining charges', () => {
  const p = buildInstallmentPlan({ totalMinor: 120000, count: 12, purchaseDate: '2026-11-20', firstChargeDate: '2026-12-10' });
  const nw = netWorth({ accountBalancesMinor: [1245000], assetValuesMinor: [5000000], liabilitiesMinor: [remainingLiability(p, '2026-12-06')] });
  assert.equal(nw, 1245000 + 5000000 - 120000);
});

test('safe to spend matches the dashboard mockup (₪4,280, ₪164 a day)', () => {
  const s = safeToSpend(1245000, 617000, 200000, daysBetween('2026-12-06', '2027-01-01'));
  assert.equal(s.freeMinor, 428000);
  assert.equal(s.perDayMinor, 16461); // rounded down: ₪164.61
  assert.deepEqual(budgetUsage(41000, 60000), { ratio: 41000 / 60000, remainingMinor: 19000, over: false });
});

test('performance: 10,000 transactions over 3 years in well under a second', () => {
  const r = rng(5);
  const txs: Transaction[] = Array.from({ length: 10_000 }, (_, i) => {
    const d = addDays('2024-01-01', Math.floor(r() * 1095));
    const inc = r() < 0.1;
    return tx({ id: 't' + i, type: inc ? 'income' : 'expense', amountMinor: inc ? 1 + Math.floor(r() * 2e6) : -(1 + Math.floor(r() * 2e5)), txDate: d, chargeDate: d });
  });
  const t0 = performance.now();
  for (let m = 0; m < 36; m++) {
    const from = addMonths('2024-01-01', m);
    periodTotals(txs, { from, to: addDays(addMonths(from, 1), -1), baseCurrency: 'ILS' });
  }
  const ms = performance.now() - t0;
  const all = periodTotals(txs, { from: '2024-01-01', to: '2026-12-31', baseCurrency: 'ILS' });
  assert.equal(all.netMinor, txs.reduce((s, x) => s + x.amountMinor, 0));
  assert.ok(ms < 1000, `36 monthly totals took ${ms.toFixed(0)} ms`);
});

// ---------- loans ----------
test('Spitzer: 100,000 ₪ at 6% over 12 months → 8,606.64 ₪ a month', () => {
  assert.equal(spitzerPayment(10000000, '6', 12), 860664);
  const rows = loanSchedule({ principalMinor: 10000000, annualRatePct: '6', months: 12, firstPaymentDate: '2027-01-01', method: 'spitzer' });
  assert.equal(rows.length, 12);
  assert.equal(rows.at(-1)!.balanceMinor, 0);
  assert.equal(rows.reduce((s, x) => s + x.principalMinor, 0), 10000000);
});

test('equal principal and zero interest', () => {
  const eq = loanSchedule({ principalMinor: 1200000, annualRatePct: '12', months: 12, firstPaymentDate: '2027-01-15', method: 'equalPrincipal' });
  assert.equal(eq[0].principalMinor, 100000);
  assert.equal(eq[0].interestMinor, 12000);
  assert.ok(eq[0].paymentMinor > eq[11].paymentMinor);
  const zero = loanSchedule({ principalMinor: 100000, annualRatePct: '0', months: 3, firstPaymentDate: '2027-01-15', method: 'spitzer' });
  assert.equal(totalInterest(zero), 0);
  assert.equal(zero.reduce((s, x) => s + x.principalMinor, 0), 100000);
});

test('early repayment shortens the loan and saves interest', () => {
  const input = { principalMinor: 50000000, annualRatePct: '4.5', months: 240, firstPaymentDate: '2027-01-01', method: 'spitzer' as const };
  const { rows, interestSavedMinor } = simulateEarlyRepayment(input, 24, 5000000);
  assert.ok(rows.length < 240);
  assert.ok(interestSavedMinor > 0);
  assert.equal(rows.at(-1)!.balanceMinor, 0);
  assert.equal(rows.reduce((s, x) => s + x.principalMinor, 0), 50000000);
});

test('property: every schedule repays the principal exactly', () => {
  const r = rng(6);
  for (let i = 0; i < 500; i++) {
    const principal = 100000 + Math.floor(r() * 2e8);
    const months = 1 + Math.floor(r() * 360);
    const rate = (r() * 15).toFixed(2);
    for (const method of ['spitzer', 'equalPrincipal'] as const) {
      const rows = loanSchedule({ principalMinor: principal, annualRatePct: rate, months, firstPaymentDate: '2027-01-31', method });
      assert.equal(rows.reduce((s, x) => s + x.principalMinor, 0), principal);
      assert.equal(rows.at(-1)!.balanceMinor, 0);
      assert.ok(rows.every((x) => x.interestMinor >= 0 && x.principalMinor >= 0));
    }
  }
});

test('nextPayday: later this month, next month, month-end clamping', () => {
  assert.equal(nextPayday('2026-12-06', 10), '2026-12-10');
  assert.equal(nextPayday('2026-12-10', 10), '2027-01-10'); // payday itself: salary already in
  assert.equal(nextPayday('2026-12-20', 1), '2027-01-01');
  assert.equal(nextPayday('2027-01-31', 31), '2027-02-28');
  assert.equal(nextPayday('2027-02-15', 31), '2027-02-28');
  assert.equal(nextPayday('2027-02-28', 31), '2027-03-31');
  assert.throws(() => nextPayday('2026-12-06', 0));
});

test('balance counts only movements from the opening date', () => {
  const txs = [
    tx({ id: 'old', type: 'expense', amountMinor: -9999, chargeDate: '2026-11-30' }),
    tx({ id: 'new', type: 'expense', amountMinor: -1000, chargeDate: '2026-12-02' }),
    tx({ id: 'adj', type: 'adjustment', amountMinor: 250, chargeDate: '2026-12-03' }),
  ];
  assert.equal(accountBalance(100000, txs, 'checking', '2026-12-31', '2026-12-01'), 99250);
  assert.equal(accountBalance(100000, txs, 'checking', '2026-12-02', '2026-12-01'), 99000);
});

test('planned outflows due before payday', () => {
  const txs = [
    tx({ id: 'p1', type: 'expense', amountMinor: -48600, status: 'planned', chargeDate: '2026-12-07' }),
    tx({ id: 'p2', type: 'expense', amountMinor: -321200, status: 'planned', chargeDate: '2026-12-10' }),
    tx({ id: 'late', type: 'expense', amountMinor: -5500, status: 'planned', chargeDate: '2026-12-11' }),
    tx({ id: 'in', type: 'income', amountMinor: 1000, status: 'planned', chargeDate: '2026-12-08' }),
    tx({ id: 'done', type: 'expense', amountMinor: -700, chargeDate: '2026-12-08' }),
  ];
  assert.equal(plannedOutflows(txs, '2026-12-06', '2026-12-10'), 369800);
  assert.equal(plannedOutflows(txs, '2026-12-06', '2026-12-10', new Set(['cash'])), 0);
});

test('due outflows include recorded card charges waiting for the billing day', () => {
  const txs = [
    tx({ id: 'card', type: 'expense', amountMinor: -32000, txDate: '2026-12-03', chargeDate: '2026-12-10' }),
    tx({ id: 'bill', type: 'expense', amountMinor: -48600, status: 'planned', chargeDate: '2026-12-07' }),
    tx({ id: 'past', type: 'expense', amountMinor: -999, chargeDate: '2026-12-05' }),
    tx({ id: 'adj', type: 'adjustment', amountMinor: -5000, chargeDate: '2026-12-08' }),
    tx({ id: 'tr', type: 'transfer', amountMinor: -7000, chargeDate: '2026-12-08', transferGroupId: 'g' }),
    tx({ id: 'after', type: 'expense', amountMinor: -100, chargeDate: '2026-12-11' }),
  ];
  assert.equal(dueOutflows(txs, '2026-12-06', '2026-12-10'), 80600);
  assert.equal(dueOutflows([], '2026-12-06', '2026-12-10'), 0);
  assert.ok(!Object.is(dueOutflows([], '2026-12-06', '2026-12-10'), -0));
});

test('budget pace projects the month and the overrun', () => {
  assert.equal(budgetPace(41000, 60000, 2, 31), null); // too early
  assert.deepEqual(budgetPace(41000, 60000, 6, 31), { projectedMinor: 211833, overByMinor: 151833 });
  assert.deepEqual(budgetPace(10000, 60000, 15, 30), { projectedMinor: 20000, overByMinor: 0 });
});
