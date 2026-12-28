# UI and lint verification

## Coverage

An isolated Vite instance and Firebase emulators were used for browser testing. No production inventory, sales, staff or settings were changed.

- Opened all 20 store routes and 4 platform routes in both light and dark themes. Verified each page heading and the active theme.
- Opened and closed 10 creation/adjustment dialogs in each theme, using Tab, Shift+Tab and Escape.
- Opened GRN, PR, brand, category and stock detail dialogs in both themes and checked Escape dismissal. Also opened a sales receipt.
- Checked product selection with Enter and ArrowDown in Adjust stock.
- Checked custom supplier terms with Enter through the custom field and Set button to the warehouse address.
- Inspected screenshots of dark settings, platform onboarding, the stock dialog and the date-range picker.
- Checked Alt while an input was focused in the browser. The input retained focus in the Playwright page. Browser chrome and OS shortcuts cannot be fully controlled or verified from a web page.

## Changes

Dark modal scrims now use a dark overlay. Previously the dark palette's light slate text colors could make the overlay appear gray.

Bare left Alt is cancelled while the application receives the key events. Right Alt, AltGraph and key combinations remain available. Browsers or operating systems can still reserve shortcuts.

ESLint now passes. Existing intentional form resets, account synchronization and provider exports have narrowly scoped, explained rule exceptions. Permission callbacks and their dependencies were also stabilized.

## Automated checks

- Application tests: 118 passed.
- Firestore and Spark emulator tests: 66 passed.
- ESLint: 0 errors and 0 warnings.
- Vite build passed with a chunk-size warning.

## Limits

Route and dialog checks cover representative controls and keyboard paths. Every individual hover state, screen size, role-specific screen and browser/OS combination has not been exhaustively verified. The isolated fixtures do not represent every production data combination.

## Follow-up verification

- Compared published rules with the local file. Published rules denied GRN and Spot Purchase ledger writes in the emulator.
- Published only firestore.rules to inventory-management-sys-593b6 and verified the released content matches the local file. No indexes or documents were deployed.
- Current checks: 118 application tests, 45 rules tests and 24 Spark workflow tests passed. Spark coverage includes direct and linked PO, GRN, spot purchase, stock adjustment and checkout.
- In the existing store-admin browser session, checked category prices and inherited margin in both themes, the margin preview header and Escape dismissal. Checked the styled PO date calendar and arrow navigation in the purchase session.
- Single-date inputs retain date entry and use the app calendar for the calendar button and ArrowDown. Native browser calendar styling is otherwise limited.
- Live financial submissions were not repeated. Large bills above eight products use the callable checkout service. Its production deployment could not be verified.
- Follow-up isolated browser checks covered stock adjustment keyboard selection and empty-stock feedback, Spot Purchase item selection, the POS empty state, and PR dropdown submission. All 21 store routes were checked for heading, URL and theme in both themes. These route checks do not establish every interaction or visual state.

## Live test-store follow-up

- In Shree Anand Kirana Mart, created seven catalog products directly and submitted another product through the inventory operator. The store admin approved the proposed product, approved a proposed category and rejected a proposed brand with a reason.
- Submitted and approved PR-2026-00002 for nine products. The purchase executive could see the approved PR. Prepared a nine-line PO with the test supplier, awaiting user submission.
- Recorded a two-batch milk damage adjustment and a one-unit damaged discard. The ledger showed both batch breakdowns and the discard reduced physical stock once.
- Set and cleared a category margin override. The effective rule returned to the 12% store fallback.
- Added two found units of Tata Salt as a new batch, then saved a ₹25 selling price. The cashier saw two units at ₹25 in POS. A quantity exceeding available milk stock was blocked, and cashier unit price was read-only.
- A ₹78 milk price preview blocked saving because six undamaged units had a ₹72 printed MRP. No price change was made for that preview.
- A two-line ₹97 POS bill and a ₹240 Spot Purchase draft were prepared. Final financial actions were left for the user to submit. Live PO approval, linked GRN and completed receipt remain unverified.
- The production `salesAction` preflight returned 404. The Cloud Functions API list request returned 403 with the API disabled. The nine-line checkout is covered by isolated tests, but cannot be verified successfully in production until the backend is available.

## Bulk live follow-up

- Fixed regular linked PO creation in Firestore rules by evaluating spot-PO checks only for spot IDs. Published only the rules. The earlier smaller PO and the 25-line PO were submitted successfully.
- Shree Anand Kirana Mart: created 15 additional products and Anand Bulk Test Distributors. PR-2026-00003 and PO-2026-00002 covered 25 products and 125 units. The approved PO total was ₹5,500. GRN-2026-00001 recorded all 125 accepted units.
- Reviewed prices for 25 products. Tata Salt had two older low-MRP test units; marked those damaged through Adjust Stock and saved ₹75 for the new batch. All 25 products appeared in a cashier draft.
- The live 25-line checkout returned `internal [0]` and an uncertain-result warning. The production callable preflight returned 404. Billing is disabled and Cloud Functions, Cloud Build and Artifact Registry APIs are disabled for the project. A targeted read found no recorded sales in the test store. No successful live bulk receipt was verified. Keep the pending bill and retry the same operation after the backend is deployed.
- The isolated trusted-checkout test passed with 25 products, stock updates and idempotency. Final checks passed: 83 application tests, 45 rules tests, 25 Spark workflow tests, ESLint and production build. Build reports a bundle-size warning.
