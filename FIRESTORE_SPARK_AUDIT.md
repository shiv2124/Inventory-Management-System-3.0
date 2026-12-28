# PulseStore — Firestore Spark audit

26 December 2026. Roman Hindi mein local source aur isolated emulator ka review.

## Seedha jawab

Ek button ka ek read hona zaroori nahi hai. App pehle documents padhti hai, phir transaction likhti hai. Firestore rules har request ko allow ya deny karte hain. Rules agar doosre documents ko `get`, `exists`, `getAfter` ya `existsAfter` se dekhte hain, toh unke dependent reads bhi lag sakte hain. Ek hi document ko ek request mein baar baar dekhna har baar naya billed read nahi hota.

Neeche ke emulator numbers **SDK operations ke estimates** hain. Ye production billing counters nahi hain. Rules ke dependent reads, index reads, listeners, Firebase Auth, network aur Admin SDK operations in numbers mein shamil nahi hain. Failed attempts ke completed reads count hue hain, failed writes count nahi hue. Transaction retries ka read dobara count hota hai. SDK cache ke kaaran kuch getDoc calls server tak nahi jaate, isliye numbers ko exact billed reads na samjhein.

Pasted rules aur local firestore.rules line-by-line same mile. Live console par published version verify nahi kiya. Is audit mein production data, rules ya billing settings change nahi kiye.

## Spark ki limit kaise lagti hai

| Cheez | Free quota |
|---|---|
| Document reads | 50,000 per day |
| Document writes | 20,000 per day |
| Document deletes | 20,000 per day |
| Stored data | 1 GiB |
| Outbound transfer | 10 GiB per month |

Daily quota lagbhag midnight Pacific time reset hota hai, India midnight par nahi. Ek project mein ek free database eligible hai. Saare stores aur users usi database ka quota share karte hain. Quota users ke hisaab se alag nahi banta. Billing enable kiye bina extra quota assume na karein. TTL deletes, managed backups, restore aur PITR ke liye billing chahiye.

Official docs [quotas](https://firebase.google.com/docs/firestore/quotas), [pricing](https://firebase.google.com/docs/firestore/pricing), [rules conditions](https://firebase.google.com/docs/firestore/security/rules-conditions), [transactions](https://firebase.google.com/docs/firestore/manage-data/transactions).

## Counting ka simple tareeka

- Ek document get = aam taur par 1 read. Missing document ka get bhi budget mein 1 maan kar estimate karein.
- 100 products ki query mein 100 returned documents = 100 document reads. Empty query ka minimum 1 read. Kuch queries mein index entries ke additional charges hote hain.
- Standard queries mein aam taur par har 1,000 index entries ke batch par 1 read charge hota hai. Ek ya zero range-field wali queries ko index-entry read charge se exemption mil sakti hai. `__name__` aur orderBy ke rules bhi range-field counting mein matter karte hain. Offset se skip kiye documents bhi charge ho sakte hain. Query Explain se query ka index behavior check karein.
- Ek document create ya update = 1 write. 100 docs ka ek batch = 100 writes. Batch network round trips kam karta hai, quota count nahi.
- Ek document delete = 1 delete. Archive/activate/deactivate status update hai toh 1 write, delete nahi. Child collections parent delete se automatically delete nahi hoti.
- Transaction mein jo docs read hote hain wo count hote hain. Conflict se callback retry hua toh reads repeat ho sakte hain. Successful commit ke writes count hote hain.
- Live listener ka initial result read hota hai. Added/updated result aur kuch removals bhi count ho sakte hain. Reconnect par query dobara charge ho sakti hai. Offline cache aur reconnect settings ka effect hota hai.
- Rules request.auth, request.resource.data, resource.data, field comparisons aur type checks apne aap additional document read nahi banate. Rules ke dependent get/exists/getAfter alag matter hain. Denied request par bhi dependent reads lag sakte hain.
- Rules ke dependent reads mein same dependent document ek request mein ek baar charge hota hai. Har helper invocation ko ek naya billed read mat giniye. Alag requests mein dobara charge ho sakta hai.
- Rules ki access-call limit single-document/query request par 10 aur atomic batch/transaction par 20 hai, aur har operation ki 10 limit bhi apply hoti hai. Cached calls limit mein count nahi hote. Ye daily quota nahi hai. 1,000 evaluated expressions per request ek aur alag limit hai.
- Firebase Authentication account creation/sign-in, Firestore profile document writes se alag service hai. Admin SDK rules bypass karta hai, lekin uske Firestore operations usage mein aate hain.

## Rules asal mein kya check karte hain

Source [firestore.rules](firestore.rules) mein line 61 ka storeAccess user profile aur store status padhta hai. Non-owner permission check line 123 role document padhta hai. Owner ke liye role lookup aksar skip hota hai. Typical staff authorization ka dependent set `users/UID`, `stores/STORE`, aur permission ke liye `stores/STORE/roles/ROLE` hai. Isliye ek simple operation ke liye 2–3 dependent docs ka conservative estimate rakhein, **har write par fixed extra 3 ka promise nahi**. Atomic request mein caching aur additional paths dono result badalte hain.

Rules input ke fields, value ranges, active status, store isolation, permissions, ownership, immutable fields aur allowed status transition check karte hain. Kuch flows mein related documents ke before/after states bhi match karte hain. Rules khud koi business document create, update ya delete nahi karte.

| Feature aur operation | App ke main docs / extra operations | Rules mein kya check hota hai |
|---|---|---|
| Login / refresh | Auth ke baad users/UID, store, role aur settings/listeners | Signed-in profile, active store, role; super admin ka alag access |
| Store create | Auth account; store, private store_accounts, store admin user, membership, role, role_usage, role_keys, margin policy aur versions ke documents | Super admin, valid margin/name, after-state store, profile/membership/role bootstrap consistency |
| Store rename | Store doc aur shop_settings save flow mein batch; private shop profile alag update ho sakti hai | Owner/super admin, allowed fields, store boundary |
| Store deactivate / activate / delete | Lifecycle UI /api/manage-store use karti hai. Server IAM/Admin SDK path ke actual reads aur writes rules ke counts se alag hain. Delete mein nested docs aur Auth users ka cleanup lag sakta hai | Server endpoint ko token/permission verify karna hota hai; Admin SDK rules bypass karta hai |
| User create | Auth account, role_usage read, user profile + membership + role_usage write | Staff permission, valid profile, role, membership aur count ka after-state |
| User edit / activate / deactivate | Profile read, membership aur profile write; role change par purane/naye role_usage reads/writes | Same store, allowed fields, valid role, matching membership |
| User delete | /api/delete-staff server path; profile, membership, role usage aur Auth cleanup ho sakta hai | Server authorization alag; client rules Admin SDK par apply nahi |
| Role create / edit | roles query for duplicate permissions, role + name claim reads, role/role_keys writes; new role par role_usage write | Permission subset, protected roles, name claim, role usage |
| Role delete | Role usage/assignment restrictions, role deletion | Owner/manage permission, protected role aur assigned users ki checks |
| Category / subcategory create | unique_keys claim read/write, category write; proposal mein approvals + catalog_requests bhi ho sakte hain | Root/child parent active, permission, unique name/parent identity |
| Category / subcategory edit / archive / restore | Category update; name/parent change par identity claim transaction. Delete alag document delete | Active parent, allowed changes, identity aur root/subcategory permission |
| Brand create / edit / archive / delete | Brand doc, identity claim on create/rename; proposal/approval docs as applicable | Parent/category reference, uniqueness, create/edit/delete/approve permission |
| Product create / edit | Product + private product_costs when applicable; name/SKU/barcode claims, setup checks, optional approval/summary | Active category/brand, identity, valid product, stock/cost field restrictions |
| Product archive / restore | products status update, physical stock delete nahi hota | Permission, allowed status and unchanged protected fields |
| Product delete | Product aur related records ka cleanup/guards path; count dependent on existing references | Owner/permission, stock/history aur allowed document changes |
| Supplier create / edit | suppliers + unique_keys claim; GSTIN ho toh extra claim | Supplier permission, phone/GSTIN format, uniqueness |
| Supplier deactivate / reactivate / delete | Status update 1 main write, ya delete; linked orders may block UI | suppliers_manage/owner, allowed write/delete |
| Proposal submit | approvals doc + catalog_requests summary for catalog types; unique claims on catalog proposal | Submitter identity, type, status, target and permission |
| Approve / reject proposal | Approval update, target doc aur summary/claim updates action par depend karte hain | Maker-checker, approval type, permitted fields, target consistency |
| PR create | counters/pr transaction read+write, purchase_requisitions create | pr_create, item list, quantity, createdBy, pending status |
| PR review / reject / request changes | Gateway profile/role reads, PR read/update | pr_approve, maker-checker, permitted status and review fields |
| PR resubmit | PR update; items and status change | Original requester, changes requested status, valid PR |
| PO create / direct PO | Supplier, products, counter, optional PR reads; purchase_orders + purchase_order_receiving + counter + product/PR updates | Supplier/order validity, cost permission, PR reservation links via getAfter |
| PO approve / reject | PO and receiving projection read/write, product incoming quantities as needed | po_approve, maker-checker, valid status |
| GRN receive | PO/public projection, product/stock/batch, receipt, counter, pricing request and ledger docs; accepted products ke baad pricing review alag chal sakta hai | grn_create/verify, linked PO, accepted/rejected/missing totals, batch and stock consistency |
| Spot purchase | Supplier/product/stock reads; PO, GRN, batch, receipt, ledger and counter writes | spot_purchase + cost/MRP permissions, linked spot receipt and supplier, stock checks |
| Price save / approve | retail_prices, pricing_versions, policy/stock reads; stock_approvals, pricing_rule_bindings, spark_sale_guards updates | Pricing authority, version/price consistency, active policy and batch MRP/cost checks |
| Margin set / clear | margin_policies + scope version + __epoch update, impacted products/stock read for validation | margin_manage, valid scope, product override 0 allowed, category/store >0, version/epoch consistency |
| Stock adjustment found / damage / discard | products, batch_stock, receipt_stock, batch_labels read; movement and changed stock docs write. New found batch also product_costs and labels | stock_adjust, linked movement, batch quantities, signed delta and no negative stock |
| POS sale | Product, price/version, policy, receipt layers, guard, register, operation and counter reads. Sales, sale_items, stock docs, register writes; ledger/cost projections after commit | pos_billing, selling_price_view, active store, open register, approved batch guard, price/MRP/margin, totals and stock proof |
| Hold / resume / discard bill | held_carts and operation docs; no stock deduction on hold. Resume reads draft | POS permission, own cashier, revision checks |
| Register open / cash in-out / close | register_owners, register_sessions, register_movements and operation docs | POS permission, own open session, non-negative amounts, matching totals/status |
| Refund | Original sale, allocated stock and register reads; sales_refunds, sale totals and optional original batch stock update | sales_returns, original sale link, quantity/refund bounds, register and stock proof |
| Reports / history / ledger | Primarily collection listeners/queries; no writes just for viewing | sales_view/reports_view/stock_ledger_view or allowed scoped access |
| Shop settings | shop_settings + stores name in batch; margin policy separate | Owner/admin, allowed fields, same store |

Yeh table main paths batati hai. Har action mein saare listed docs zaroor nahi padhe jaate. Permission, legacy data, duplicate identity, batch count, status aur retry se count badalta hai. Exact branch ke liye source ke matching rule aur handler ko dekhein. Rules ke line numbers local file ke liye hain.

## Kuch exact app-path examples

- PR create normal path mein counter transaction 1 read + 1 write aur PR 1 write hai. Iske alawa rules, live listeners aur pehle ka form data alag hai.
- Existing catalog setup par unique create mein setup marker 1 read, identity keys K ke liye transaction K reads, K claim writes aur W entity/approval/summary writes. Existing conflicting claim par entity aur kabhi approval summary bhi read hoti hai. Setup first time ho toh categories, brands, products, suppliers, approvals, unique_keys ki full queries aur backfill writes lagte hain.
- Product ke name, SKU aur barcode teeno hon toh K aam taur par 3. Category ka parent+name ek key mein hai. Supplier name+GSTIN ho toh aam taur par K=2. Edit par key change ho ya na ho, commitUnique path check karein.
- Role create mein roles query (R documents), role read 1, name claim read 1; role, claim, usage = 3 writes. Edit par usage create nahi hota. Duplicate conflict mein extra reads ho sakte hain.
- Staff createStaffProfile mein role_usage 1 read, user + membership + usage 3 writes. Staff role change mein old user 1 read, distinct old/new role_usage 1–2 reads aur badle usage + user + membership writes. Activation same role ho toh usage delta zero.
- Single stock adjustment 4 reads, new batch par product_costs 1 extra read. Normally receipt_stock, batch_stock, movement 3 writes, physical delta par product 1 extra. New batch par labels aur product_costs 2 extra writes. Damage mark mein physical delta zero ho sakta hai. Multi-batch same product 4 reads, 3 writes + physical delta par product 1. Rules extra hain.
- Margin save ka simple write set 3 docs hai. App products/categories/policies read karke affected stock validate karti hai; stock ke hisaab se aur reads ho sakte hain. Isko sirf 3 reads mat maan lijiye.

## Har operation par rules ka dependency map

Neeche store ke andar ke paths short form mein hain. A ka matlab profile + store + zarurat par role hai. Owner ke permission shortcut mein role read skip ho sakta hai. Extra paths conditional hain aur same request mein repeat hone par deduplicate ho sakte hain. Ye maximum billed-read guarantee nahi hai.

| Request | Main authorization ke baad doosre docs jo rules dekh sakte hain | App writes ka matlab |
|---|---|---|
| Store create | Super admin profile, new store after-state, admin profile/membership, initial policy/version aur role bootstrap | Har created doc 1 write; Auth account Firestore write nahi |
| Store profile edit | A, stores/STORE; store_accounts/STORE ke allowed fields | Shop settings + store name, aur shop profile flow ke docs |
| Store suspend/restore | Server endpoint ke IAM reads/writes | Status update aur lifecycle processing ka count actual server code/data par depend |
| Store delete | Server endpoint, recursive collection enumeration | Har deleted document alag delete; Auth delete alag |
| Staff create | A, target role, membership after-state, role_usage | 3 writes normal profile/membership/usage |
| Staff edit / suspend / restore | A, target user aur membership after-state, role_usage if role changes | 2 profile/membership writes, role change par usage writes |
| Staff delete | Server endpoint, profile/membership/usage | Firestore aur Auth cleanup separately |
| Role create / edit | A, role_keys claim, role_usage, target role | Role + claim, create par usage bhi |
| Role delete | A, role_usage / assigned count | Role delete; linked claims ka cleanup alag ho sakta hai |
| Category / subcategory create | A, unique_keys after-state, parent category | K identity claims + category; proposal par approvals/catalog_requests bhi |
| Category / subcategory edit | A, parent, changed identity claim | Category update + claim writes jab identity check lage |
| Category / subcategory archive / restore | A, active parent, permitted status | Normally category status write |
| Category / subcategory delete | A, root/child permission aur existing references ke app checks | Target delete; cascade ko automatic na samjhein |
| Brand create / edit | A, category reference, unique_keys after-state | K claim writes + brand write; proposal/approval extra |
| Brand archive / restore / delete | A, permission aur linked references ke app checks | Status write ya target delete |
| Product create / edit | A, categories, brands, unique_keys after-state, product_costs authorization | Product + cost if applicable + K claims; proposal/summary extra |
| Product archive / restore | A, old/new status | 1 product update |
| Product delete | A, stockQuantity/incomingQty existing resource | App transaction 1 product read, product aur product_costs 2 deletes |
| Supplier create / edit | A, unique_keys after-state on identity changes, GSTIN/phone fields | Supplier + K identity claim writes |
| Supplier activate / deactivate | A, status fields | 1 supplier update |
| Supplier delete | A, supplier permission | 1 supplier delete on direct path |
| Catalog proposal | A, unique_keys, approval identity, category/brand references | Approval + summary + claims, target write if staged |
| Catalog accept / reject | A, approval/target after-states, identity claims | Approval status + target/summary changes depending on decision |
| PR create | A, counter and PR fields | Counter 1 + PR 1 writes |
| PR approve / reject / request changes | A, PR old/new state and maker-checker | PR 1 update in simple review |
| PR resubmit | A, requester UID and allowed status | PR 1 update |
| PO create | A, PR, supplier/products, counter; PR reservation and PO after-state | Private PO + public receiving PO + counter + product updates, linked PR if applicable |
| PO approve / reject | A, PO/receiving projection, linked PR where applicable | PO + receiving projection, product/PR updates conditionally |
| GRN / spot GRN | A, linked PO or spot PO, receipt, product/stock/labels and movement after-states | Har product ke stock projections aur ledger, receipt/counter and PO updates; spot mein PO bhi |
| Set price / review stock | A, pricing_versions, retail_prices, receipt_stock, stock_approvals, pricing_rule_bindings, guard shard, policy epoch | Price/version + approval/binding/guard writes as applicable |
| Set/clear margin | A, product/category if scoped, policy/version/epoch after-state | 3 policy/version/epoch writes; validation reads affected stock |
| Found stock | A, adjustment movement, receipt_stock, batch_stock, labels, cost | New batch mein labels + product_costs extra |
| Damage / discard / deduct | A, linked movement and before/after receipt and batch data | Movement + 2 stock docs, product if physical delta |
| Checkout | A, open register, sale, sale_items, receipt_stock, guard shard, epoch, product | Stock docs per product, sale_items per product, sale/register/counter/operation, deferred movement and cost docs |
| Hold / resume / discard | A, held_carts ownership and revision | Hold writes draft/operation; resume reads; discard deletes draft and records operation |
| Open / cash movement / close register | A, register owner/session, operation and movement links | Session + owner/movement/operation as applicable |
| Refund | A, original sale/refund, register, linked stock and guard data | Refund, sale update, register, optional restock and movement |
| Read-only screens | A and relevant collection constraints, sometimes linked documents | No business write just for viewing |

Source mein major rule sections categories line 1145, brands 1189, products 1227, suppliers 1433, PR 1475, PO 1523, GRN 1549, stock ledger 1582, adjustments 1716–1934, margin 2048–2104 aur POS 2122–2362 se milenge. Role/user checks 736–993 mein hain. Code mein multiple allow branches hain. Koi ek matching allow true ho toh request allow ho sakti hai.

## Local emulator measurement

Isolated local Firestore rules emulator par existing 25 integration tests pass hue. Instrumentation sirf gateway ke SDK calls ko count karti hai. Test setup, direct SDK calls outside gateway, UI listeners aur rule-dependent reads excluded hain. Neeche selected runs hain, different rows different fixtures se hain. R/W/D completed SDK document operations ka estimate hai. Ye server-billed totals nahi hain.

| Action / fixture | R | W | D |
|---|---:|---:|---:|
| Hold cart | 6 | 2 | 0 |
| Discard held cart (owner) | 5 | 1 | 1 |
| Review PR | 5 | 1 | 0 |
| Create PO, 1 product | 11 | 5 | 0 |
| Review PO | 7 | 2 | 0 |
| Receive GRN, 1 product, 2 batches | 21 | 10 | 0 |
| Open register | 6 | 3 | 0 |
| Checkout, 1 product, 2 batches | 27 | 10 | 0 |
| Refund, 1 product | 23 | 8 | 0 |
| Create PO, 50 products | 61 | 54 | 0 |
| Receive GRN, 50 products | 462 | 304 | 0 |
| Approve stock pricing, 50 products | 505 | 200 | 0 |
| Availability query, bulk fixture | 243 | 0 | 0 |

Important finding: local direct client code aur rules mein POS sale ki 8 distinct lines ki limit abhi bhi hai. 50-product test mein `handleLargeCheckout` Admin SDK se direct call hua. Woh gateway/direct rules ka 50-line test nahi hai. Isliye 50-product Spark production checkout verified nahi hai. Per-product 8 batch allocations ka separate cap bhi hai. Rules ko bas 8 se 100 kar dena safe solution nahi, kyunki proof access/expression limits bhi aati hain.

## Rules ke extra reads ka estimate

Simple example mein cashier products ka ek document padhta hai. Rules user profile + store + role dekh sakte hain, toh roughly 1 app read + up to 3 dependent docs ka estimate rakhein. Agar same request mein same dependency repeat ho toh deduplicate karein. Product query 100 docs ki ho toh app 100 reads, aur shared permission dependencies query ke liye reuse ho sakti hain. Har product par 3 extra assume karna galat ho sakta hai.

PR reservation/PO mein rules linked PR aur PO ka get/getAfter dekhte hain. GRN/stock adjustment mein receipt_stock, batch_stock, stock_movements aur operation link bhi dekhte hain. POS sale mein sale_items, sale guard shard, receipt_stock, margin epoch aur register_sessions bhi check hote hain. Margin policy update mein policy/version/epoch ke after states match hote hain. Role/user setup mein membership, role claims aur usage docs bhi check ho sakte hain. Ye per-branch dependent paths hain. Har request mein sab paths read nahi hote.

Rules ke access-call count aur billed dependent reads ek hi number nahi hain. Exact production dependent billing ko SDK wrapper ya emulator se measure nahi kar sakte. Budget ke liye har request ke unique dependent paths ka conservative upper estimate banayein aur real usage dashboard se compare karein. Failed request, retry, listener re-evaluation aur getAfter ke behavior ko bhi test karein.

## Screens kholne ka cost

PageDataScope.jsx mein har route ke collections listed hain. DataContext ke listeners aur role permissions decide karte hain ki kya actual mein subscribe hoga. ShopContext shop_settings/default aur stores/STORE ko listen karta hai. Sidebar notifications aur open forms extra collections activate kar sakte hain. Shared listener same runtime mein identical queries share karta hai, alag browser tabs/users mein share nahi hota.

| Page | Possible collection scope |
|---|---|
| Home | products, categories, orders, requisitions, stock |
| Products | products, categories, brands, productCosts, stock, retailPrices |
| Categories / departments / subcategories / brands | catalog plus products, costs, orders, receipts, stock, pricing, retailPrices as listed per route |
| Manage pricing | products, categories, costs, orders, receipts, stock, pricing, retailPrices |
| Stock overview / adjust | products, categories, costs, orders, stock, pricing, retailPrices |
| Stock ledger | products, movements |
| Suppliers | suppliers, products, orders |
| PR / PO / GRN | respective route scopes, products, categories, suppliers, orders, stock and other listed collections |
| POS | products, categories, stock, sales, pricing, retailPrices |
| Sales history / reports / registers | sales scope; other providers and permissions may add queries |
| Approvals / users / roles | approvals and route-specific catalog; auth providers also load permitted staff/roles |

Example maan lo POS ke allowed queries mein 500 products, 500 stock projections, 500 prices, 10 categories aur 100 sales return hote hain. Initial document reads roughly 1,610 plus other provider queries and rules. Ye illustrative count hai, actual collection shape aur permission filters se badlega. 5 independent cold sessions par roughly 8,050. Same tab navigation mein shared listener reuse ho sakta hai, har route par sab kuch dobara read hona zaroori nahi.

## Daily calculation ka example

Maan lo measured 8-line checkout ke 100 bills hain. Gateway estimate 100 × 100 = 10,000 SDK reads aur 100 × 45 = 4,500 writes. Iske upar rules, listeners, retries, other features aur possible cache difference add/adjust honge. 50-product PO + GRN + pricing ke ek local fixture ka gateway total 61+462+505 = 1,028 reads aur 54+304+200 = 558 writes tha. PR create/review, UI, rules aur test seed ismein nahi hain. 10 aise cycles ka estimate 10,280 reads aur 5,580 writes hai.

Daily budget ke liye per feature count × daily actions, plus initial query sizes × new sessions, listener changes, retries aur dependent rules reads jodein. Reads ke 50k aur writes/deletes ke 20k budgets alag track karein. Usage dashboard approximate ho sakta hai. Ek din ka peak aur average dono dekhein.

## Optimization aur safety

Is audit mein owner gateway ka unnecessary role get remove kiya. Staff roles ka permission read abhi required hai. Rules permissions ko loose nahi kiya. Same rules ke repeated get ko sirf text se hatane par billed reads zaroor kam honge, aisa evidence nahi hai.

Sabse bada improvement area GRN ke baad per-product price review aur broad live queries hain. Existing approveStockMany guard shard ke andar serial aur shards ke beech parallel chalta hai. GRN auto-review abhi sequential hai. Safe improvement mein same shard ko serial rakhein, alag shards ko bounded parallel karein. Isse latency ghat sakti hai, reads/writes apne aap nahi ghatte.

Next improvements ke liye pehle test karein

1. Page listeners ko required fields/status tak narrow karein. Historical sales/ledger ko pagination se load karein. Existing reports ke totals ke liye complete data ya verified aggregates zaroor chahiye.
2. Permissions aur metadata ko action ke andar reuse karein. Transaction ke authoritative reads ko stale UI cache se replace na karein.
3. Pricing review ko changed products tak limit karein. Concurrent writes same guard shard par contention badha sakti hain.
4. Rules mein access paths ko short-circuit aur shared documents ke hisaab se review karein. Har permission, cross-store denial, inactive user/store, malformed data aur atomic proof ko emulator tests se verify karein.
5. 8 se zyada POS lines ke liye scalable proof architecture alag design/test chahiye. Client ko arbitrary batches mein sale baantne se partial sale aur cash mismatch ho sakta hai. Trusted server route ka Spark deployment aur IAM availability separately verify karna hoga.
6. Production Firebase Usage tab mein controlled small sample se before/after compare karein. Live writes ko bina test-store scope ke na chalayein.

## Reproduce

Node 22.15+ aur dedicated local Firestore emulator chahiye. Audit runner existing demo-pulsestore-rules data clear karta hai, isliye shared emulator par na chalayein. PowerShell mein dedicated emulator host set karke `node tools/firestore-audit/run.mjs` chalayein. Environment variable `AUDIT_FIRESTORE_EMULATOR_HOST` example `127.0.0.1:8186` rakhein. Output ki AUDIT lines mein synthetic document paths aur counts milenge.

Verification mein lint aur build pass hue. Firestore rules ke 45 aur Spark integration ke 25 tests pass hue. Build mein existing large-chunk warning aayi. Ye production load test ya real billing verification nahi hai.

App rules deployment aur production usage verification abhi nahi kiye gaye. Perfect ya unlimited throughput ki guarantee nahi di ja sakti.
