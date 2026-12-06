# CHANGELOG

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
