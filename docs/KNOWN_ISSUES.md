# KNOWN_ISSUES

- PWA icons are missing (public/README.txt).
- iOS Safari may evict IndexedDB for sites not added to the home screen; main.tsx requests persistent storage, but the backup reminder (Phase 1) is still needed.
- Planned savings in free-to-spend are 0 until goals exist (Phase 2).
- Accounts can't be renamed yet; foreign-currency accounts are not offered yet.
- No editing of a saved transaction yet (delete and re-add). Multi-select delete is not built.
- Import: old binary .xls (pre-2007) is not read; such files must be saved as .xlsx or CSV. Column guesses are not yet tuned on real Israeli bank files.
- Fonts load from Google Fonts (sends the visitor's IP to Google); self-host them before launch.
- Legal pages are drafts with placeholders; a lawyer must review them.
- Card billing uses the billing day only; issuer-specific statement cut-off dates are not modelled.
- GitHub Pages shares one origin (dvir4477.github.io) across the owner's sites; move to a dedicated domain before real users.
- Partial-refund and installment-remainder rules are assumptions; check against real Israeli card statements.
- Loan interest per period uses floating point before rounding to the agora; results are exact to the agora per row, but may differ by an agora from a bank's own schedule.
