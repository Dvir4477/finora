# DECISIONS

| # | Date | Decision | Why | Status |
| --- | --- | --- | --- | --- |
| 1 | 2026-12-06 | Local-first PWA; no server in the MVP | Zero running cost for STANDARD; privacy | Proposed, awaiting owner approval |
| 2 | 2026-12-06 | Hebrew + English from day one; strings in JSON, formats via Intl | Global market | Approved by owner |
| 3 | 2026-12-06 | Money as integer minor units; dates as YYYY-MM-DD | No float or time-zone errors | Implemented |
| 4 | 2026-12-06 | No dependency for i18n (Intl.PluralRules + JSON) | Spec: no unneeded libraries | Implemented |
| 5 | 2026-12-06 | No Framer Motion in MVP; CSS transitions | Bundle size | Proposed |
| 6 | 2026-12-06 | Each major version served at its own path (/v1/) | Lifetime license keeps the bought version | Proposed |
| 7 | 2026-12-06 | No bank or card connection; no card numbers stored | No financial-information license or PCI scope needed | Per spec |
| 8 | 2026-12-06 | Remainder of an uneven split goes to the first installment | Matches common Israeli card practice; configurable later | Implemented |
| 9 | 2026-12-06 | Partial refund reduces future installments from the last one | Simple and predictable | Implemented; confirm with real card statements |
