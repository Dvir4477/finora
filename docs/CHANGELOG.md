# CHANGELOG

## 0.3.0 — 2026-12-06
- Accounts screen (manual only): balance from opening balance + transactions, "available to spend" vs total.
- Balance adjustment: the user types the bank's balance; the difference is an 'adjustment' that never counts as income or expense.
- Add account (any type, negative opening balance allowed); delete only when the account has no transactions, never the last one.
- Payday setting; dashboard shows real "left to spend until payday" once balances are confirmed (otherwise a setup prompt, never an invented number).
- Engine: balance from an opening date, planned outflows before payday, nextPayday. Fixed a negative-zero result.
- Database schema v2: settings table (migration from v1 keeps all data).

## 0.2.0 — 2026-12-06
- Transactions screen: quick add (type, amount, category, account, date, description), keeps the last choices for fast entry.
- Search, type filter, list grouped by day, delete with 8-second undo.
- Data store (`@finora/data`): one set of save rules over IndexedDB (browser) or memory (tests); soft delete; validation by field. 6 tests.
- Dashboard switches from demo data to the user's own month once a real transaction exists.
- "New version available" banner: the offline cache no longer leaves users on an old version.
- Type check now blocks deploys.
- Mobile bottom navigation; address-based screens (#/transactions) so refresh and back work.

## 0.1.0 — 2026-12-06
- Calculation engine: money, dates, installments, recurring rules, ledger metrics, loans. 35 tests.
- App shell: 6-group navigation, Hebrew/English, dark/light, privacy mode, dashboard on demo data.
- Local database schema v1 (Dexie).
