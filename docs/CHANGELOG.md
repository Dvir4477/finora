# CHANGELOG

## 0.9.0 — 2026-12-08
- Dashboard: "Where the money went" donut with the top categories, and a recent-transactions card.
- New default category "Housing & rent"; existing users get it once (a deleted one is never brought back).
- KPIs compare this month so far with last month up to the same day (was: partial month vs. whole month).
- Phones: KPI cards in two columns; the cash-flow chart shows the last 6 months so labels fit.
- Fix: sparklines had gaps (dash animation with non-scaling strokes); they now fade in solid.
- Greeting follows the time of day (morning / afternoon / evening / night).

## 0.8.2 — 2026-12-07
- Pilot site is closed to visitors: only the sign-in screen (and legal pages) until the user is signed in, invited, active and has unlocked encryption.
- Fix: the recovery code could disappear before the user saw it (the app opened as soon as encryption was set up). The code now lives in the cloud provider and the app stays closed until the user confirms saving it.

## 0.8.1 — 2026-12-07
- Fix: Google sign-in popup showed the app instead of Firebase's sign-in page — the service worker's offline fallback now skips Firebase's reserved /__/ pages.

## 0.8.0 — 2026-12-07
- Pilot site with accounts on its own address: getfinora.web.app (Firebase Hosting, project `getfinora`, Firestore in eur3). The github.io site stays local-only.
- Invite-only sign-ups: admins manage invites and an on/off switch in the admin panel; rules require a verified e-mail on the invite list (tested).
- In-app feedback button for testers (1–5 stars, text, screen, version; no financial data) and a Feedback tab for admins with the average rating.
- Security headers on Firebase Hosting (CSP, HSTS, nosniff, referrer and permissions policy).
- CI deploys hosting, rules and indexes to Firebase when the FIREBASE_SERVICE_ACCOUNT secret exists.

## 0.7.0 — 2026-12-07
- Accounts (switched on only when the build has a Firebase config): e-mail + password with e-mail verification and reset, Google, e-mail magic link, Apple (behind a flag until an Apple Developer account exists).
- End-to-end encrypted sync: a random AES-256 data key per user, wrapped by an encryption passphrase (PBKDF2-SHA256, 600k) and by a one-time recovery code. Rows are encrypted on the device with the record id as associated data; last-write-wins per row; no echo of pulled rows. The server and admins only ever see ciphertext.
- Device ownership: a second account on the same device never absorbs the first one's data; sign-out can keep or remove local data.
- Admin panel (Firestore admins/{uid} only): stats, sign-ups chart, regions and languages, users (search, plan, block), support inbox with replies, announcements shown in the app.
- Support tickets for users; account deletion (cloud copy + login).
- Firestore security rules with emulator tests in CI (who can read/write what, blocked users, no self-promotion to admin or premium).

## 0.6.0 — 2026-12-07
- Import from bank and card files: CSV (UTF-8 or Windows-1255, any separator), XLSX (built-in reader, no dependency) and HTML "xls" exports. Header row and columns guessed and editable; debit/credit or one amount column; sign and date order options; preview with duplicates, errors and editable categories; categories learned from earlier choices, then keyword rules; one-step undo per import.
- Edit a transaction (amount, date, category, description, account); installments edit category/description for the whole plan; card purchases move their charge date with the purchase date.
- Transfers between accounts: two linked legs, never income or expense, deleted together.
- Categories: add, rename (built-in too), recolor, delete when unused.
- Settings screen; legal pages (privacy, terms, accessibility statement) as drafts with placeholders for lawyer review.
- App icons (192, 512, maskable, Apple touch) and favicon.
- End-to-end tests in a real browser (desktop and mobile) and axe accessibility checks in Hebrew/English, dark/light, run before every release.
- Database schema v4 (import batches).

## 0.5.0 — 2026-12-06 (design and motion)
- Logo, one stroke icon set across sidebar, mobile bar and buttons; animated active marker in the sidebar.
- Dashboard: income vs. expenses chart (12 months + forecast from known charges) with growing bars and a keyboard-accessible tooltip; KPIs with change vs. last month and self-drawing sparklines; savings-rate bar; "coming up" list; budget snapshot; month progress.
- Numbers count up to their value; cards rise in one after another; screen fade on navigation; cards lift on hover; buttons press in; skeleton while data loads; toast and confirmation pop; a new transaction flashes in the list.
- All motion is CSS or requestAnimationFrame, ≤ 0.9 s, and off when the system asks for reduced motion. No animation library added.

## 0.4.0 — 2026-12-06 (Phase 1 core complete)
- Credit cards (no card numbers; optional last 4 digits): billing day, charged-from account, limit use, next charge.
- Card purchases are charged to the bank on the next billing day; installments (2–36) create one charge per month, counted once; deleting one installment deletes the plan, undo restores it.
- Recurring payments: weekly to yearly, on an account or a card; deterministic ids (no duplicates across reloads/devices); planned until the date, then done; stopping keeps history.
- Monthly budget per category on purchase date; pace forecast for variable spending only (fixed charges counted once), labelled as an estimate.
- Backup to a JSON file and full restore with confirmation and validation; CSV export for Excel (BOM, formula-injection safe); backup reminder on the dashboard.
- Dashboard "charges due before payday" now includes card charges, installments and recurring payments.
- Mobile "More" menu reaches every screen. Database schema v3.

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
