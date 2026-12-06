# KNOWN_ISSUES

- apps/web has not been built with Vite yet, and its TypeScript has not been type-checked (no packages in the build environment). The render smoke test passes.
- PWA icons are missing (public/README.txt).
- iOS Safari may evict IndexedDB for sites not added to the home screen; main.tsx requests persistent storage, but the backup reminder (Phase 1) is still needed.
- `packages/data` is not wired to the UI; the dashboard runs on demo data and shows a "Demo data" badge.
- Partial-refund and installment-remainder rules are assumptions; check against real Israeli card statements.
- Loan interest per period uses floating point before rounding to the agora; results are exact to the agora per row, but may differ by an agora from a bank's own schedule.
