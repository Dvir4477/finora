# KNOWN_ISSUES

- PWA icons are missing (public/README.txt).
- iOS Safari may evict IndexedDB for sites not added to the home screen; main.tsx requests persistent storage, but the backup reminder (Phase 1) is still needed.
- Planned savings in free-to-spend are 0 until goals exist (Phase 2).
- Accounts can't be renamed yet; foreign-currency accounts are not offered yet.
- No editing of a saved transaction yet (delete and re-add). Multi-select delete is not built.
- Import from bank/card files (CSV/XLSX mapping wizard) is not built yet.
- Card billing uses the billing day only; issuer-specific statement cut-off dates are not modelled.
- GitHub Pages shares one origin (dvir4477.github.io) across the owner's sites; move to a dedicated domain before real users.
- Partial-refund and installment-remainder rules are assumptions; check against real Israeli card statements.
- Loan interest per period uses floating point before rounding to the agora; results are exact to the agora per row, but may differ by an agora from a bank's own schedule.
