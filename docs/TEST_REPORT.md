# TEST_REPORT

Generated from real runs on 2026-12-06 (v0.2.0) (Node v22.23.5). Not edited by hand.

## Calculation engine — `npm test -w @finora/engine`

```
# tests 35
# pass 35
# fail 0
```

```
ok 1 - toMinor parses exactly, without floating point
ok 2 - fromMinor round-trips
ok 3 - currency exponents follow ISO 4217
ok 4 - rounding is half away from zero
ok 5 - allocateEven: 1000.00 in 3 → 333.34 + 333.33 + 333.33
ok 6 - property: allocateEven always sums to the total, parts differ by at most 1
ok 7 - convert uses the user rate exactly and rounds once
ok 8 - leap years
ok 9 - addMonths clamps to month end and crosses years
ok 10 - addDays across a year and a leap day
ok 11 - budget period for a month that starts on the 10th
ok 12 - 1,200 ₪ in 12 installments → 12 × 100 ₪, one per month
ok 13 - installments over several years, with a month-end charge day
ok 14 - unequal installments must add up to the total
ok 15 - partial refund lowers future charges from the last one; past charges stay
ok 16 - refund larger than what remains becomes a card credit
ok 17 - cancel keeps billed charges only
ok 18 - property: installment charges always sum to the purchase
ok 19 - monthly rule on the 31st keeps the 31st where it exists
ok 20 - weekly, bimonthly, yearly and end dates
ok 21 - materialize is idempotent: a second run, or a second device, adds nothing
ok 22 - property: overlapping windows never create duplicate ids
ok 23 - a transfer is not income or expense, and does not change net worth
ok 24 - refund lowers expenses; planned rows excluded unless asked
ok 25 - charge date vs transaction date
ok 26 - a missing exchange rate is reported, never invented
ok 27 - deleted rows are ignored; unbalanced transfers are caught
ok 28 - savings rate is undefined without income; negative balances work
ok 29 - net worth counts card installments once, as remaining charges
ok 30 - safe to spend matches the dashboard mockup (₪4,280, ₪164 a day)
ok 31 - performance: 10,000 transactions over 3 years in well under a second
ok 32 - Spitzer: 100,000 ₪ at 6% over 12 months → 8,606.64 ₪ a month
ok 33 - equal principal and zero interest
ok 34 - early repayment shortens the loan and saves interest
ok 35 - property: every schedule repays the principal exactly
```

Property tests generate 2,000 random cases each (500 for loans, 300 rules × 3 windows for recurring), with a fixed seed so any failure can be reproduced.

## Type check — engine

```
exit code 0
```

## Data store — `npm test -w @finora/data`

```
ok 1 - init seeds categories and accounts once
ok 2 - an expense is stored negative, an income positive
ok 3 - validation rejects bad input with the field name
ok 4 - list is newest first; delete hides; restore brings back (undo)
ok 5 - subscribers hear every change
ok 6 - stored rows feed the engine directly and give the right month totals
# tests 6
# pass 6
# fail 0
```

## App smoke test — `npm run smoke -w @finora/web`

Renders the app to HTML in Hebrew and English, dark and light: demo dashboard on an empty store, real dashboard and transactions screen on a store with transactions, empty states, and a planned screen.

```
ok  he dark
ok  he light
ok  en dark
ok  en light
smoke: all renders passed
```

## Also run in CI on every push

Type check of all packages and the Vite production build (GitHub Actions, see the Actions tab).

## Not run yet

- Playwright end-to-end, axe-core accessibility, offline tests: Phase 1.
