# FINANCIAL_ENGINE

`packages/engine` is the only place numbers are computed. Pure functions, no UI, no storage, no dependencies.

| Module | Responsibility | Key rule |
| --- | --- | --- |
| money.ts | parse, format, split, convert | Integers of minor units; one rounding rule: half away from zero |
| dates.ts | calendar math, budget periods | `YYYY-MM-DD` strings, UTC day numbers, month-end clamping with anchor day |
| installments.ts | card installment plans, refunds, cancel | Plan is not counted; charges are; charges always sum to the plan |
| recurring.ts | recurring rules | Deterministic id `ruleId@date`: no duplicates across reloads, devices, sync |
| ledger.ts | period totals, balances, net worth, budget use, safe-to-spend | Transfers and adjustments are never income or expense; missing FX rates are reported, never invented |
| loans.ts | Spitzer and equal-principal schedules, early repayment | Last row settles the balance exactly; CPI-linked loans are not modelled |

## Formulas

- Net cash flow = Σ income − Σ expenses (expenses net of refunds; transfers excluded)
- Savings rate = (income − expenses) / income; undefined (null) when income ≤ 0
- Net worth = Σ account balances + Σ asset valuations − Σ liabilities (card debt = remaining future installments, counted once)
- Safe to spend = balances − charges due before payday − planned savings; per day = floor(free / days left)
- Spitzer payment = P · r / (1 − (1 + r)^−n), r = annual rate / 12
- Currency conversion: amount × user-entered rate, in BigInt, rounded once

## Sign convention

`amountMinor` is signed from the account's view: income +, expense −, refund +, transfer legs − / + with one `transferGroupId` summing to 0.
