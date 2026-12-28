# Inventory corrections and verification

Application changes remain local. Firestore rules were released to inventory-management-sys-593b6 and the published source was verified against the local file. No GitHub push or production inventory writes were performed.

| Area | Implementation and verification |
| --- | --- |
| POS | Fixed product selling price; discounts and price overrides rejected. Batch eligibility, expiry and MRP checked. Emulator checkout tests passed. |
| Margin | Product 0 is explicit, blank inherits subcategory, category then store. Other scopes require positive margins. Rules and scope index reject stale bindings. Emulator tests passed. |
| Store identity | Store name and store margin use shared store records. Contact details remain separate. |
| Add user | Empty password with example placeholder, updated help text and store name from settings. |
| Theme | Browser-local preference survives refresh. Dark date picker and shared styles adjusted. |
| Catalog details | Category, subcategory and brand product lists read approved selling prices. |
| Adjust stock | Wider dialog, batch details, up to four batches per transaction, before/after preview and sticky footer. Reason and quantity validated. |
| Margin review | Escape closes the dialog; separators use the shared border styling. |
| GRN | No batch quantity auto-fill change. |
| Customer returns | No new return feature added. |

## Checks

- 118 application unit tests passed.
- 66 Firestore emulator tests passed, including transaction, permission and stale-policy checks.
- Vite production build passed with a chunk-size warning.
- Isolated browser checks covered dark/light adjustment dialogs, two-batch preview and save, arrow/Enter selection, Escape, margin review and theme refresh.
- ESLint passes with zero errors and warnings. See UI_VERIFICATION.md for browser coverage and scoped lint exceptions.

## Rollout notes

Firestore rules are deployed. The previous rules were saved in .tmp/firebase-review/deployed-firestore.rules. Read-only production checks found 43 ready legacy layers matching their current policy. Legacy approvals remain subject to current policy checks; stale approvals require review. No production data migration was performed. Application hosting and GitHub were not updated. Latest UI verification covered all store and platform routes in both themes, representative dialogs and keyboard paths. See UI_VERIFICATION.md for remaining coverage limits.
