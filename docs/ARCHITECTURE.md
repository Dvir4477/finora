# ARCHITECTURE

Local-first. Each layer calls only the one below it:

UI (apps/web, React) → domain services → @finora/engine (pure) → @finora/data (Dexie / IndexedDB)

Cloud (Phase 3, PRO only): Supabase with RLS stores end-to-end encrypted sync operations and snapshots.
The server never sees financial fields. Payments: a Merchant of Record provider; its webhook issues signed licenses.

Full review and diagrams: see the "FINORA — Product & Architecture Review (Phase 0)" doc.
