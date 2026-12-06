# TEST_REPORT

Generated from real runs on 2026-12-06 (v0.4.0). Not edited by hand.

## Calculation engine — `npm test -w @finora/engine`

```
# tests 40
# pass 40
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
ok 2 - categories and accounts keep the planned order, whatever order storage returns
ok 3 - an expense is stored negative, an income positive
ok 4 - validation rejects bad input with the field name
ok 5 - list is newest first; delete hides; restore brings back (undo)
ok 6 - subscribers hear every change
ok 7 - stored rows feed the engine directly and give the right month totals
ok 8 - add account validates and stores the opening balance and date
ok 9 - balance adjustment records the difference, never as income or expense
ok 10 - an account with transactions, or the last account, cannot be deleted
ok 11 - settings: payday round-trips
ok 12 - card validation: no full card numbers, sane billing day
ok 13 - a card purchase is charged to the bank on the next billing day
ok 14 - 1,200 ₪ in 12 installments: 12 monthly charges of 100 ₪, no double counting
ok 15 - deleting one installment deletes the whole plan; undo restores all
ok 16 - a card with purchases cannot be deleted; an empty one can
ok 17 - recurring rule creates past occurrences as confirmed and future ones as planned
ok 18 - syncing again, later, or after a deletion never duplicates or resurrects
ok 19 - recurring on a card is charged on the billing day; stopping keeps history
ok 20 - recurring validation
ok 21 - budgets: set, change, remove
ok 22 - backup round-trips exactly into an empty store
ok 23 - a bad file is rejected before anything is replaced
# tests 23
# pass 23
# fail 0
```

## App smoke test — `npm run smoke -w @finora/web`

Renders every built screen in Hebrew and English, dark and light, on empty, partial and full datasets (accounts, card with installments, recurring rent, budgets), plus CSV export and the update banner.

```
ok  he dark
ok  he light
ok  en dark
ok  en light
ok  csv export
ok  update banner
smoke: all renders passed
```

## Also run in CI on every push

Type check of all packages and the Vite production build (GitHub Actions, see the Actions tab).

## Live site check (built-in browser, v0.4.0)

Update banner applied the new version; IndexedDB migrated v2 → v3 with data kept; added a card, a ₪900 purchase in 3 installments (3 × ₪300 on Dec 10, Jan 10, Feb 10), card limit use 18%, dashboard due charges ₪300; deleting one installment removed all 3; test data removed afterwards.

## Not run yet

- Playwright end-to-end, axe-core accessibility, offline tests: Phase 1.
