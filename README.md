# PulseStore Inventory Management System



React + Vite frontend with Firebase Authentication and Firestore. The manual walkthrough is [IMS_Pricing_Batch_Permissions_Test_Guide.md](IMS_Pricing_Batch_Permissions_Test_Guide.md).



## Project map



```text

public/                     Browser icon and public assets

src/

  main.jsx                  Starts React and imports the global stylesheet

  App.jsx                   Providers, routes, protected pages, global quick-create modals

  components/

    auth/                   Login and password reset

    layout/                 Sidebar and topbar

    dashboard/              Role dashboard

    products/               Catalog, categories, brands and inventory pages/forms

    purchases/              Suppliers, PR, PO and GRN pages/forms

    sales/                  Checkout, receipts/returns, register sessions and reports

    approvals/              Approval desk and request details

    staff/                  Users, roles and their forms/details

    settings/               Shop identity settings and the store margin fallback

    ui/                     Shared buttons, inputs, tables, dropdowns and pagination

    patterns/               Shared page headers, list toolbars/panels and directory cards

    common/                 Custom form dropdown and error boundary

  context/                  Auth, business data, Sales subscriptions and shop state/actions

  services/                 Firestore access, duplicate protection and product import

  data/                     Permission definitions, policies and static option/import lists

  config/                   Firebase initialization and page access configuration

  hooks/                    Shared React behavior: paging, focus, Escape and deletion

  utils/                    Validation, searching and sorting helpers

  styles/                   Central design tokens and shared Tailwind component styles



functions/                  Shared pure business logic and optional paid-backend entry points

docs/                       Historical security roadmap

firestore.rules             Database authorization and validation rules

firestore.indexes.json      Database query indexes

firebase.json               Firebase deployment file locations

index.html                  Browser entry point

package.json                Dependencies and development/build commands

package-lock.json           Exact dependency versions; keep this file

IMS_Pricing_Batch_Permissions_Test_Guide.md  Pricing, batch, permission and usage test guide

```



`node_modules/` contains installed dependencies. `dist/` is generated production output. Both are ignored by Git; neither is an extra copy of your application source to maintain. Source code stays grouped by feature, with shared behavior and appearance in separate folders so one fix applies to every screen.



Temporary Settings setup tools (product/supplier quick imports, incoming reset and legacy pricing preparation) and their dedicated handlers have been removed. Normal catalog, supplier and purchasing forms remain available. Existing Firebase records and archived financial snapshots are unchanged.



## Commands



```sh

npm install

npm run dev

npm run build

npm run preview

npm run lint

```



The optional `firebase:login` and `firebase:deploy` commands publish Firestore configuration. They are not required for ordinary frontend development. You can continue publishing rules manually in Firebase Console. Changing the local rules file alone does not change the live Firebase project.

## Where application data lives

React context and component state keep the currently loaded, permission-scoped records in browser memory (the JavaScript heap). They disappear when the page is closed or refreshed and are fetched again from Firestore. This app does not enable Firestore's persistent offline cache. Firebase Authentication uses browser-session persistence, which remembers the sign-in for that browser session; it does not store the inventory itself. Firestore is the durable source of truth, and Security Rules authorize each read and write independently.

The app subscribes only to collections needed by the signed-in user's permissions. A user's data is not automatically copied into `localStorage` by React state. Avoid logging record contents or tokens, and do not add sensitive data to public build artifacts.



Automated regression tests are in `tests/`, `functions/` and the relevant source utility folders. Downloaded emulator tools and temporary previews have been removed from the project. The retained automated tests are development checks, not an application backend.



## Startup and login flow



1. `index.html` loads `src/main.jsx`, which mounts `App` and imports `src/index.css`.

2. `App` provides `BrowserRouter -> AuthProvider -> ShopProvider -> DataProvider -> StoreShell`.

3. `StoreShell` displays the loading screen while the session is checked, then Login if there is no current user, or the signed-in layout and routes.

4. Login calls `AuthContext.login(email, password)`. Firebase Authentication checks the credentials. The app also reads `users/{uid}` and checks the profile/account status.

5. `onAuthStateChanged` watches the Firebase session. A profile `onSnapshot` listener maintains `currentUser`; another listener loads that user's `roles/{roleId}` document and keeps the permissions live.

6. Staff/role administrators additionally subscribe to permitted staff and role lists. Ordinary users do not automatically receive the complete staff directory or all roles.

7. `DataProvider` starts only the business collection listeners required by that user's permissions. `ShopProvider` separately listens to `shop_settings/default`.

## Email verification for provisioned accounts

The Super Admin store setup and the staff creation flow validate email syntax, then Firebase Authentication creates the account and sends a verification email. The profile is marked `emailVerificationRequired`; password sign-in stays blocked until the recipient opens the link. Existing profiles without that flag keep their current login behavior. Firebase does not provide a safe API to check whether an arbitrary address belongs to a Google account before sending mail; verification confirms that the person can receive and open mail at that address. This uses Firebase Authentication's built-in email action, not Cloud Functions, and works on Spark within Firebase's current address-verification email quota.



Firebase Auth uses browser session persistence. The sidebar width/compact preference is stored in localStorage. The business collection listeners update React state; they do not use localStorage as the database backup.



## Navigation, buttons and rendering



```mermaid

flowchart TD

  A[Click sidebar link] --> B[Router selects route in App.jsx]

  B --> C[ProtectedPage checks page access]

  C --> D[Feature component reads context and renders]

  D --> E[can checks which actions are visible]

  E --> F[Click action: component opens form or calls handler]

  F --> G[Context action checks permission and validates data]

  G --> H[Firestore SDK submits read or write]

  H --> I[Deployed Firestore rules authorize or reject]

  I --> J[Snapshot listener updates context state]

  J --> D

```



`App.jsx` does not receive every click. A sidebar navigation click changes the URL, so the router selects the route defined there. A page's Add/Edit button usually updates local component state to open its form. Sidebar/topbar quick-create buttons call the global handler in `App.jsx`. Both entry points use the same form and context actions.



Context is not a second rendering stage after the page: providers supply state and functions to their children. Pages call `useAuth()`, `useData()` and/or `useShop()` to read those values. A state change causes the affected context consumers to render again. Shared UI components control appearance; they do not replace business permission checks.



## What can() actually does



The frontend `can(permissionId)` function lives in `AuthContext.jsx`. `hasPermission` is an alias for that same function.



- No current user: false.

- Super Admin (`role_admin`): true.

- Other users: find their role, expand supported legacy permission aliases with `expandPermissions`, and check for the requested permission.



Sidebar/topbar visibility, `ProtectedPage`, individual buttons and business actions use these checks. A visible page does not imply permission to perform every action on it. For example, View, Propose, Create, Edit, Delete and Approve are distinct permissions.



Firebase never executes the React `can()` function and does not trust a boolean sent by the browser. The Firebase SDK sends authenticated requests with the user's identity token. The deployed `firestore.rules` independently use `request.auth.uid`, the stored user profile and its role permissions to authorize the operation. The rules contain a separate server-side `can()` helper plus data/transition validations. POS Billing includes only the product, active selling-price, and package-MRP reads a cashier needs to complete checkout; it does not grant purchase-cost access. Other React permission prerequisites must stay compatible with the Rules policy.



Thus a user changing the browser UI cannot grant themselves database permissions. This protection depends on the rules actually published in Firebase, not simply the rules file present in this repository.



## Example: proposing a brand



1. The page or quick-create menu checks whether Brand creation/proposal is available.

2. `AddBrandModal` collects and validates the fields, then calls `DataContext.addBrand`.

3. `addBrand` checks duplicates and `brands_create` / `brands_propose`.

4. Direct creation creates an ACTIVE brand. Proposal creates a PENDING_APPROVAL brand, an approval ticket and a limited peer-visible request summary. Duplicate identity records are maintained by `catalogIntegrity.js` in the same protected transaction.

5. Firebase rules check the authenticated actor, permitted operation and document contents.

6. On success, the action can update local state immediately; Firestore listeners also synchronize the data across authorized open sessions. On failure, the form receives an error.

7. The manager's approval action is a separate permission-checked write. The resulting snapshot updates the other users' screens.



Role/user actions primarily live in `AuthContext`; catalog, supplier, purchasing and stock actions primarily live in `DataContext`; shop settings actions live in `ShopContext`. Sales reads/actions are exposed by `SalesContext`; its financial and stock writes use `src/services/sparkGateway.js`, authenticated Firestore SDK transactions and deployed Firestore Rules.



## Does React download the whole database after login?



No single whole-database download happens. The app starts separate permission-dependent `onSnapshot` subscriptions. Each subscription receives the documents matching that collection/query, independently and asynchronously. Initial snapshots populate React state; subsequent snapshots reflect changes while the listener is active. Logout and relevant identity/permission changes clean up listeners and reset/reconfigure their state.



However, most current list subscriptions fetch the **complete permitted collection/query**, rather than only ten documents for the visible page. For example, a permitted product listener loads the product list; `usePaginatedList` sorts, filters and displays ten of those already-loaded products. Changing the table page does not fetch the next ten products from Firebase. This is client-side pagination.



Exceptions include approval queries constrained by type/requester, peer summaries restricted to pending proposal types, and receiving-only users' PO query restricted to open deliveries. Product costs use a separate `product_costs` subscription for users with the required permissions. Stock movements currently load the permitted ledger ordered by creation time, without a server-side page limit.



So the accurate description is: **several live queries based on permission, often loading all matching records; ten-row UI pagination over the data already in memory**. Larger future datasets may benefit from server-side cursor pagination, but that is a separate behavior change and was not part of this cleanup.



## Shared styling



Change design tokens in `src/styles/theme.css` and shared component classes in `src/styles/components.css` / `navigation.css`. The [styling guide](src/styles/README.md) explains the reusable components and list-control sizing. Keep matching controls on shared styles instead of copying page-specific dimensions.



## Card directories



Categories, Subcategories and Brands reuse SearchInput, FilterSelect, SortSelect, ListToolbar and Pagination, with 15/30/60 cards per page. Roles uses the same controls with 9/18/36 cards per page. Search is case-insensitive; Subcategories also searches the parent name. Default sorting is A?Z. Parent/category, product-presence and system/custom-role filters are available where permitted. Pagination resets/clamps and scrolls to the top using the existing hook. No new toolbar or pagination CSS was added.



## Running locally on Windows

Open the project folder in VS Code and create a new terminal. Run `npm run dev`. The workspace terminal settings put the project launcher first on PATH, and the launcher uses npm in this project's `node_modules`. Node.js must be available on PATH.

For an existing PowerShell terminal, run `$env:Path = "$($PWD.Path);$env:Path"` once to apply the same setting. You can also run `.\npm.cmd run dev` directly.

For a fresh checkout, install the dependencies first with a working npm installation using `npm install`. The local launcher becomes available after `node_modules/npm` is installed.

## Firebase setup for this 3.0 project

This checkout has no Firebase project selected. The project alias and local Firebase credentials were removed so it cannot silently connect to the earlier 2.0 project. After creating the dedicated 3.0 Firebase project, enable the required Authentication providers, create Firestore, and copy its web app settings into a local `.env` based on `.env.example` (ignored by Git). Do not deploy until the Firebase CLI is explicitly pointed at the new 3.0 project and its ID is verified in the console.

`npm run firebase:deploy` publishes this checkout's Firestore rules and indexes to the currently selected Firebase CLI project. The included rules and Cloud Functions still need to be reviewed and configured for the new project before deployment. Keep the 2.0 project and account untouched.
### Implemented Sales behavior



- Scan barcode/SKU or search products; repeated scans increase quantity. Whole-unit packaged items reject fractional quantities; weight/volume units accept up to three decimals.

- The Spark implementation supports up to **8 distinct products per bill and 8 receipt-layer allocations per product** to stay within Firestore Rules transaction access limits. Split larger bills; this is a deliberate current implementation limit, not a Firebase plan upgrade requirement. Unit prices, tax, discounts, stock availability and permissions are rechecked against Firestore at completion. Money is stored in integer paise. Selling prices are treated as tax-inclusive using each product's configured GST percentage.

- Checkout atomically allocates a sequential yearly bill number, saves immutable purchase-time identity/price/shop snapshots, deducts aggregate product stock, creates ledger movements and updates register cash totals. Returns update only return accumulators/status on the original lines, not original sale amounts.

- Hold/resume bills without deducting or reserving stock. Held bills belong to their cashier; saved revisions prevent two tabs from completing the same held bill. Completion always checks current prices and stock again.

- Cash, UPI, card and Cash+UPI split allocations. UPI/card require external confirmation and a transaction reference. This is **manual payment recording**, not a payment gateway or bank reconciliation. Electronic refunds likewise must be carried out externally and recorded here.

- Repeated requests use stable operation IDs. An uncertain response preserves the exact request for Retry, including across reload in the same tab. Do not manually recreate a bill while an earlier payment result remains uncertain; resolve its Retry first.

- Sales History has search, date range, status/payment filters, sorting, pagination, receipt reprints and original-bill returns. Partial returns cannot exceed the remaining purchased quantity; cumulative paise rounding prevents repeated partial refunds from exceeding the original line value.

- Returns separately choose whether undamaged goods return to sellable stock. Damaged/expired goods must remain non-restocked. Staff need the Returns permission and a returnable product; Super Admin can record exceptions. Refunds require the performing user's open register session. Cash refunds cannot exceed the drawer's expected cash.

- One open register per cashier; opening cash, authorized cash in/out with reasons, closing count/difference explanation, and read-only session history. Checkout/refund and closure transactions conflict and retry safely against the same session.

- Reports show period sales, refunds, net sales, payment breakdown and product quantities/amounts; product report CSV export is included. Refunds count on the refund date. Net sales includes configured tax and does not mean profit.



### Permissions and boundaries



Existing permissions still control billing, discounts, price overrides, void/removal controls, history and returns. `reports_view` controls Sales Reports. The additional **Manage Register Cash Movements** checkbox (`register_manage`) grants cash in/out and viewing register sessions across cashiers; its prerequisite is billing. Existing staff roles are not silently modified: grant it explicitly only where needed.



A cashier without Sales History permission receives only their own Sales records for receipt access. Staff with Sales History or business-report permission can read broader Sales history. Held carts remain cashier-owned. Register viewers with `register_manage` or `reports_view` can inspect other sessions, but opening/closing/cash movements in this version operate on their own session. There is no manager-PIN approval flow or automatic payment-terminal integration in this implementation.



New PO-linked GRNs now create verified expiry/MRP batches and private receipt cost layers. Checkout allocates eligible stock according to the product's configured rotation (FEFO for expiry priority, FIFO for receipt priority). Aggregate legacy balances are not automatically allocated or sold through this new path. Offline checkout, loyalty, credit accounts and multi-store selling are not implemented. Sales subscriptions currently use the same full-query/client-pagination model as the rest of the app.





## Pricing policies and PO → GRN → checkout



The catalog creation/proposal/approval paths remain separate from pricing authority. The Spark preparation preserved stock balances, catalog identities and purchasing history; protected metadata and limited visibility prerequisites were added as described above. Shared dropdown, number input, modal focus and keyboard components are reused.



| Authority | Result |

| --- | --- |

| Catalog create/propose only | Normal catalog action; no margin controls or financial policy writes |

| Catalog approve only | Existing maker-checker approval; does not approve margin rules or selling prices |

| Manage margin policy only | Edit rules on existing ACTIVE categories, subcategories and products, and the Settings fallback; cannot create or approve catalog records |

| Both catalog and margin authority | Both independent actions; save the rule after the catalog item becomes ACTIVE |



Rules live in protected `margin_policies` records. Product override → subcategory → category → store fallback; blank inherits and 0% is explicit. A missing fallback is not assumed to be 8%: received stock requires a configured rule before checkout. Minimum margins are warnings/review thresholds, not automatic price changes. `margin_exceptions` separately authorizes a receipt-layer exception bound to its price, rule and validity date. The current UI offers a today-only exception in Stock Details.



- PO forms/details contain supplier, quantity, agreed unit cost, totals and optional delivery fields. New PO creation and review use the trusted gateway, preserving supplier assignment, PR reservation/rejection release and maker-checker checks. New PO submissions have retry identifiers. The last received cost is available as a restricted PO suggestion; it does not replace historical receipt costs.

- GRN groups record accepted quantity, printed MRP and expiry. Matching product/MRP/expiry reuses the physical batch, even across suppliers or receipt costs. Separate private receipt layers preserve each PO cost. Group quantities must sum to accepted quantity; accepted plus damaged cannot exceed the outstanding PO balance. Damaged quantities are not sellable and remain outstanding for replacement, as before.

- GRN immediately credits accepted physical quantity. It never requests warehouse approval or activates a retail price. New stock is priced against the existing approved selling price; missing price, MRP conflict, missing policy or low margin makes it pricing-pending. A pending request appears under Approvals → Pricing requests and contributes to the approval count. Expired/blocked stock is excluded.

- Product Details manages approved selling price, proposals, history and its margin exception rule. Price activation checks a version, shelf-label confirmation, maker-checker and remaining batch MRPs. Price depletion never automatically increases the retail price. Stock quantities/batches remain in Stock Overview; pricing review can inspect restricted receipt costs when permitted.

- Checkout rechecks approved price, stock, discounts, permissions and eligible batch layers atomically. One customer line can consume several batches at the same approved retail price. Cost allocation is private in `sale_costs`. Returns restore the original receipt/batch allocation when eligible; legacy sales without allocations cannot automatically restore sellable batches.

- Costs, MRP, selling prices and margin calculations have distinct permissions. Older PR reservations, PO dispatch jobs and history can contain embedded financial snapshots, so restricted users receive permission-filtered callable data instead of downloading those raw documents. Catalog approvals are still separate from pricing requests.



### Deployment and existing-data boundary



The canonical `firestore.rules` has been deployed for Spark. `src/services/sparkGateway.js` replaces mandatory callables for procurement, receiving, pricing and sales. Financial records are separate from operational receiving data because Firestore Rules cannot redact individual fields of a readable document. Client-side hiding alone would not protect costs.



Physical receiving updates accepted quantities immediately and creates cost-free receipt layers. Authorized pricing staff use **Review received stock pricing** in Stock Details to check the actual PO cost, recorded MRP, approved retail price and effective margin policy. Pricing eligibility is separate from accepting the physical delivery. Policy changes invalidate pricing eligibility until reviewed against the new policy; they never increase the selling price automatically. Margin-only authority remains separate from catalog creation and approval.



The Settings fallback, category/subcategory overrides and product exceptions use the most specific configured rule. No arbitrary production margin threshold was inserted during setup; an authorized person must save the intended values.



Existing physical balances remain visible as **unallocated legacy**. Reconciliation of their actual MRP, expiry and receipt costs is deliberately pending owner instructions. Price activation is blocked while those balances are unresolved. Existing aggregate stock adjustments and the legacy Spot Purchase form do not create verified batch allocations; they must not be used to prepare batch-eligible stock during this pilot. Use the PO-linked GRN path for the new batch tests. Offline checkout, automatic shelf-label hardware updates, bulk stock migration and manufacturer-lot traceability are not included.



Prices/costs in these checks use comparable, tax-inclusive unit amounts. Extra freight, recoverable tax differences and supplier rebates are not automatically apportioned as landed cost. Verify the tax/cost basis before treating these margins as accounting profit.



### Targeted verification for this change



Run `node --test functions/pricing.test.js src/utils/*.test.js src/services/*.test.js functions/poDispatch.test.js` and `npm run build`. The new tests exercise hierarchy/blank/zero, permission separation, PR quantity review, PO reject/replacement without duplicate allocations, GRN totals, idempotency, batch matching/cost layers, existing-stock preservation, financial projections, price activation, exceptions, checkout and returns. They use a transaction-checking Firestore fake; they do not replace Firebase Rules emulator or live browser testing.



After deployment, the focused manual checks are:



1. With catalog-only, margin-only and combined roles, check the controls and denied actions above on an ACTIVE item. Confirm an ordinary catalog proposal still requires its existing independent checker.

2. Configure a fallback, a category rule, subcategory override and product override; clear each override to check inheritance and try explicit 0%.

3. Prepare a supplier PO with unit cost only. Reject it and prepare its replacement from the same PR; already allocated products must remain excluded.

4. Receive 480 accepted and 20 damaged out of 500. Split accepted groups 80/50/70/280 with MRP/expiry; compare physical stock, batch totals and private costs. Retry the same submission. Existing unallocated balances must be unchanged.

5. Test matching MRP/expiry at a different cost; then changed MRP or expiry. Inspect grouped physical batches and separate receipt cost layers.

6. Review low margin, no-price and lower-MRP stock. Check a maker cannot approve their proposal, shelf confirmation is required and an excessive price is blocked. Check the permitted today-only margin exception.

7. On reconciled **new** batches, sell across two layers at one approved price, reprint, partially refund, and compare remaining quantities and allocations. Confirm receiving-only and cashier roles cannot obtain private costs/margins.



The complete previously tested catalog/role/supplier approval suite has not been rerun manually, and no claim is made that all browser keyboard or deployed Rules behavior is verified. Existing shared keyboard components were not changed. Only the affected forms and authorization boundaries need focused live verification before broad use.



### Firestore rules verification — 9 December 2026



The canonical release file is `firestore.rules`. Verification includes **32 catalog/permission emulator tests, 8 Spark integration tests, 62 unit/service tests**, a production build. Unmodified context patterns still trigger strict ESLint rules for synchronous effect resets and mixed context/component exports; hook dependency warnings also remain. Spark integration tests use the real Firebase client SDK against the local emulator: delegated margin policy, PR/PO independent approval, cost-free receiving, idempotency, MRP protection, stock pricing review, checkout across batches, original-batch returns, protected cash sessions and denied bypasses. The 8-line checkout test spans all four sale guard shards.



Start the Firestore emulator on `127.0.0.1:8185` with project `demo-pulsestore-rules`, then run `npm run test:rules` and `npm run test:spark` **sequentially**: both reset the same demo database. The suites refuse non-localhost addresses. Run `node --test functions/pricing.test.js src/utils/*.test.js src/services/*.test.js functions/poDispatch.test.js` for unit/service checks, followed by `npm run build`. Emulator dependencies remain under `functions/` for tests, not runtime.



Live rules publication and non-destructive metadata preparation were verified separately. No live sale, GRN or margin threshold was created as a test. Existing stock is not reconciled into opening batches. The legacy Spot Purchase form remains outside the batch pilot. Shared keyboard components/layout were not redesigned; browser keyboard sequences and every production role/data combination have not been exhaustively verified. The verification record is `tests/firestore-rules-verification.json`.



### Firebase read reduction — 9 December 2026



Removed the 15-second receiving-data reload and 20-second availability scan introduced by the Spark adapter. Procurement views join permission-filtered live snapshots in memory. Availability uses existing catalog snapshots plus cost-free receipt, batch, version and approval listeners; no purchase costs or per-product fetch loop is needed for availability. Expiry reclassification at midnight is local only. Provider subscription identity changes only with account/permission changes. Sign out or refresh all previously open app tabs to stop their old timers.



Gateway reads are memoized only within an individual action; transaction reads remain authoritative and are never served from that memo. No persistent financial cache, quota/billing change, production-data write or Rules change is part of this fix. Initial login/reconnect and real document updates still require reads. Tests cover eight hours of idle subscription behavior, local midnight expiry, policy/price version invalidation, receiving joins, cleanup, and guards against reintroducing provider polling. Run `node --test src/services/liveInventory.test.js`.


### Pricing UI and interaction reads

Stock details use preloaded permission-filtered batch labels, receipt layers, approval metadata and protected PO quotes. Opening a batch card no longer calls the inventory gateway. Stock availability remains inside Stock Details rather than a main-list column. Initial login and actual changes still deliver Firestore snapshots.

A margin-policy save writes only three documents in one transaction: the private rule, its public version and the shared eligibility epoch. It does not loop over the catalog or rewrite every product binding. The applicable binding is checked and written when authorized stock pricing is reviewed. Global policy changes still invalidate prior pricing eligibility; they do not silently approve stock. Auth/role checks and authoritative transaction reads remain on mutations.

Controls reuse the existing form inputs, buttons and modal focus behavior. Category/Subcategory Save Changes remains the final action. Add Product groups tax and inventory policy together. GRN always presents one draft MRP/expiry row; zero-accepted lines submit no batch allocation. The additional-row control follows the table, without the allocation counter.

Local verification: 42 Firestore emulator tests, 70 unit/service tests, production build and eight isolated browser fixture pages. Browser checks cover category Enter focus, margin-button focus, default GRN rows, eight-row allocation/submission and no Firebase traffic from display interactions. The isolated sample-data fixture harness used no live Firebase credentials; it was removed during temporary-file cleanup after these checks. Shared keyboard components and existing maker-checker permissions were not changed. Existing context/fast-refresh lint diagnostics remain outside this UI change.

### Compact pricing controls and Settings cleanup

Company/shop details and the store margin fallback appear side by side on wide screens and stack on narrow screens. Pricing and margin administration are consistently located in details cards for products, categories and subcategories; catalog edit forms only edit catalog attributes. Current Stock was removed from the product edit form. Product selling-price and margin sections share a compact two-column layout. The reusable CompactNumberField uses 112px inputs with whole-unit spinner/wheel steps while accepting typed decimals. Its focused-wheel behavior is opt-in; other number inputs retain their existing behavior. GRN MRP/expiry rows have local compact spacing without changing global input dimensions.

The retired Settings imports, reset UI/services and legacy preparation action were removed from source. This does not remove or alter any live Firebase records. The historical local backup/archive remains intact.

Compact UI verification: 42 emulator tests, 59 active unit/service tests, nine desktop browser views and three mobile layouts passed. Dedicated tests for deleted setup tools were retired; their lower count does not indicate a failing test. Focused lint passed for the changed shared numeric controls, pricing controls and Settings page. No production reads/writes or Rules changes were used for this review.

### Detail-row alignment refinement

Pricing, margin policies and existing catalog facts now reuse DetailsList for identical label/value columns and horizontal separators. Proposed-price inputs, shelf confirmation and pricing actions occupy their own aligned rows; compact input sizing, one-unit wheel stepping and independent permissions remain unchanged. Settings uses equal-width stacked company and pricing sections instead of the small side card. Four desktop and four mobile fixture views, column-alignment checks, wheel/Enter interactions, focused lint and production build passed. This was a presentation-only change with no live Firebase requests or Rules changes.

### Direct selling-price management - 10 December 2026

Selling-price proposals, checker approval, rejection and shelf-label confirmation were removed from the UI and action handlers. Trusted staff use one Change selling price action, controlled by the owner-assigned Manage selling prices permission. Its stable stored permission ID remains pricing_approve for compatibility with existing role records; this no longer represents a runtime approval workflow. The old request permission and obsolete catalog-price permission are no longer offered in the role matrix. Catalog/role/user/procurement maker-checker paths remain unchanged. Existing price-proposal documents are retained as read-only history; no production records were deleted or migrated.

One active price per product remains the model. Changing above a remaining eligible batch's MRP is rejected; no staged price or automatic later switch was added. Existing unallocated balances block activation until reconciled. Changing a price does not modify quantities, historical purchase costs, pack MRPs, expiry dates or old bills. Trusted price saves attempt to apply/check the new price to tracked receipt stock. On Spark, a receiver records stock physically; pricing staff can use Apply active price to stock to validate receipt eligibility without a second person's approval. Unpriced, low-margin or otherwise invalid stock remains pending/blocked. Existing-stock opening-batch reconciliation remains separate and was not performed.

The frontend no longer listens for manual pricing requests or adds them to the Approvals desk. Historical proposal writes are denied by Rules; trusted direct price changes are no longer blocked by old self-authored proposals. Local verification: 43 emulator tests, 60 unit/service tests, direct-save browser/keyboard/permission/mobile checks and build. Rules-only publication does not create, delete or edit business documents.


### Existing stock details and positive purchase costs — 10 December 2026

Purchase-order entry, PO preparation from PR, spot purchase validation and the inventory handler reject blank, zero, negative, non-finite and excessive-precision purchase costs. Missing costs remain missing rather than becoming free stock. Spark receiving validates the protected PO cost map in Rules without exposing rates to receiving staff. Catalog creation can still use its existing zero-value financial placeholders; those are not valid receipt costs or checkout eligibility.

The owner-authorized demo setup populated only the 23 stocked products (597 units), using 23 MRP/expiry batches and 26 protected receipt-cost layers. Current retail prices, every product quantity, historical PO/GRN documents and stock ledger entries were preserved. The 39 zero-stock product/cost records were not changed. Category policies are shared and consequently also inherit to future receipts of zero-stock products.

Demo policies: store fallback 10%; Food & Grocery 10%; Dairy products 5%; Personal Care & Hygiene, Home Care and Snacks & Packaged Foods 15%; Milk subcategory 2%; Dove product override 10%. Demo costs for Amul Taaza milk, Mother Dairy toned milk and Dove are ₹28.50, ₹28.20 and ₹52 respectively. Other receipt costs and saved MRPs were reused as demo inputs. These are testing values, not verified supplier or printed-pack facts. Existing GRN expiry dates were retained. The stock card identifies the demo source for authorized cost viewers.

Protected openingCosts retain each receipt's demo cost independently of original PO costs; Dove's historical ₹1 practice PO is unchanged. Batch identity, expiry, MRP and receipt quantities remain separate. No new inward receipt or quantity delta was recorded. Read-back verification found 597 sellable units, zero pending/blocked/unallocated units, and zero deletes. The one-time setup scripts and before/after audit snapshots were archived outside the project during cleanup; the useful per-product cost/MRP/price reference remains at `docs/Existing_Stock_Demo_Values.csv`. No recurring query or polling was added.

Verification: 32 Rules tests, 14 actual-SDK Spark integration tests, 64 unit/service tests, focused service lint, production build and an isolated browser check of blank/zero/positive PR-to-PO costs passed. All sales/receiving test writes used the local emulator, not production. Rules were published to YOUR_2_0_FIREBASE_PROJECT_ID; live demo setup used one atomic 204-write transaction, followed by preservation checks.


### Targeted pricing metadata reads — 10 December 2026

GRN, selling-price changes, receipt-pricing review and checkout/refund now request only involved products, their category ancestors and applicable pricing-policy/version documents. They no longer scan the complete pricing_versions and categories collections on each such action. Explicit administrative whole-store availability remains a full projection; no display provider calls that action. Repeated raw document reads within one transaction attempt share its authoritative SDK read; retries get a new map. Account/role reads, Rules enforcement, eligibility version checks and mutation transactions remain in place. No browser-persistent financial cache or offline checkout was introduced.

The scoped-metadata test reads 13 specific document paths for one product with a two-level category hierarchy, independent of 500 unrelated categories. This is a metadata lookup count, not total billable reads: a full action also has business-document and security-rule reads. Source checks and existing tests continue to cover stable idle listeners and local-only details projections. The broader owner subscription set remains permission-scoped and preloaded so navigating loaded pages/cards stays immediate; additional sessions, reloads and real updates still consume quota.

Local verification: 67 unit/service tests, 14 SDK Spark integration tests and 32 Rules regression tests passed, as did focused service lint and production build. No live Firestore reads, business writes, Rules deployment or role edits were performed for this reduction. The user-facing manual plan is IMS_Pricing_Batch_Permissions_Test_Guide.md, covering usage comparison, role separation, existing/unpriced/zero-stock products, eight GRN rows, MRP/cost/date validation, margin hierarchy, POS/returns and current limitations.


### Project cleanup — 10 December 2026

Temporary design pages, isolated browser fixtures and dependencies, browser profile/cache, downloaded portable emulator/JRE archives, audit scripts/logs/snapshots, generated build output, an empty scratch file, an empty testHelpers folder and the superseded manual PR/PO/GRN guide were removed from the project. Recovery snapshots and the removed items were retained outside the workspace under `C:/Users/Admin/.codex/backups/Inventor_Management_System/`. The current manual guide is `IMS_Pricing_Batch_Permissions_Test_Guide.md`; the retained demo reference is `docs/Existing_Stock_Demo_Values.csv`.

Shared runtime modules in `functions/`, both dependency installations, Firebase configuration/rules/indexes, active logo/login artwork, useful docs and maintained automated tests remain. Build output is regenerated with `npm run build`. For Rules/Spark integration tests, install Java 21+ and use `npx --yes firebase-tools emulators:start --only firestore --project demo-pulsestore-rules` with the development emulator configuration in firebase.json (localhost:8185), then run the suites sequentially. This command targets a demo project, not production. No live Firebase data was read, changed or deleted for cleanup.


### Price Management and receipt drill-down — 10 December 2026

Items → Price Management provides Needs attention / Ready for sale / All products, local product/supplier/invoice/GRN search, category/subcategory/supplier/issue/stock filters, sorting and pagination. A shared local pricing projection distinguishes actual conflicts, simultaneous MRP/margin failures and awaiting-verification stock. Zero-stock unpriced products remain visible without inflating the urgent badge. Stock Overview retains physical replenishment cards and pipeline, adds an independent availability filter and matching quantities, and passes that filter into batch/receipt detail. Product cards show read-only pricing summaries with links instead of duplicate editing forms.

The shared BatchStockPanel expands each internal batch into its receipt sources, original/remaining quantities, dates and permitted document links. Per-batch availability counts can be mixed when receipt costs differ. Only Price Management shows permitted cost/margin details, Apply active price and receipt-specific exception actions. Price saves require a local per-receipt impact preview, with authoritative save/checkout checks unchanged. A price above remaining eligible MRP or unallocated stock blocks saving; low-margin consequences remain explicit. Price history now preserves the preceding active price even for an empty imported history. New GRNs preserve original receipt quantities and PO/GRN numbers in public source metadata. Older incomplete provenance is shown as unavailable, without a data backfill.

New pricing_view permission grants worklist access with products_view prerequisite; it does not grant financial fields, editing or catalog approval. Existing pricing/margin authorities retain page access and existing action IDs. Published Rules add only this view permission to permitted IDs and public stock reads. Catalog/user/role/procurement maker-checker paths were retained. A successful GRN reports accepted units and pricing-verification status in a persistent banner. Sidebar counts and dashboard/stock attention links derive unresolved work from existing snapshots, without a polling loop, notification collection or additional page/card-open reads.

Verification uses the local Firestore emulator and isolated browser fixtures outside this project. No live product, price, cost, quantity, PO, GRN or role records were changed for this feature. The manual guide has updated navigation and new PM1 cases. Existing GRN draft-reset effect lint diagnostics remain; the new modules pass focused lint. Rules were published separately; no Functions deployment or billing change is required.

Price Management verification: **78 unit/service tests, 16 Spark SDK integration tests and 32 Rules tests passed**. Desktop/mobile browser checks covered price preview, blocked MRP saves, keyboard focus, restricted views, filtered receipt sources and GRN confirmation. Focused lint passed for the new/shared view modules. Existing GRN initialization-effect lint diagnostics and the existing production bundle-size warning remain outside this feature. Temporary fixtures and emulator logs were kept outside the project.


### Products → Manage Pricing navigation cleanup

Manage Pricing is now the guarded nested route `/items/products/pricing`, opened beside Archived Products in the product catalog. The old `/items/pricing` URL redirects with its query context preserved. It is no longer a sidebar sibling. Products and its Manage Pricing button share the pending-product badge count. Only this nested flow has clickable Products/Manage Pricing ancestors in the topbar, including the selected product name; other pages retain their breadcrumb behavior. No breadcrumb is duplicated in the page body.

The pricing list drops its summary cards and category/subcategory/supplier/quantity dropdowns. It keeps broad local search, worklist status, pricing-issue filter and sorting. Search includes product identity, brand, category/subcategory, supplier and receipt/document references, with monetary search values gated by their visibility permissions. BatchStockPanel now renders one full-width grouped receipt table with visible batch metadata and source rows; accordion arrows, per-batch boxes and broken underlined document links were removed. Stock-only detail modals are wider; other catalog modals retain their width. Stock alerts use labeled rows and action buttons without duplicate pending links.

At the user's explicit choice, Unallocated stock stays in Stock Overview. It no longer creates a pricing work item or pricing badge; the authoritative check preventing price activation on incomplete stock is unchanged. No new inventory operation, notification collection, polling, live data changes or Rules changes were introduced. Existing cost/MRP/price/margin permissions and maker-checker paths are retained. Local checks: 84 unit/service tests, focused lint, build and isolated desktop/mobile navigation/search/privacy/price/GRN browser tests passed. The UI fixtures remain outside this project.
