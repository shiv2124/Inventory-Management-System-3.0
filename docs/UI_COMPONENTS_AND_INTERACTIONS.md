# PulseStore 3.0 UI guide

Yeh guide batati hai ki screen par kaunsa button kahan dikhta hai, click karne par kya hota hai, aur uska look ya behavior kin doosri screens ke saath shared hai. Store aur Super Admin ke liye alag navigation hai. Role aur permissions ke hisaab se kuch actions chhupe ya disabled ho sakte hain.

Source components aur styles ke saath local browser review bhi kiya gaya hai. Browser mein kya chala aur kya baaki hai, uski detail section 14 mein hai. Neeche diye gaye labels UI ke English labels hain taaki aap screen par unhe aasani se dhoondh saken.

## 1. Topbar

### Store topbar

Har store page ke upar `Topbar.jsx` aata hai.

| Kahan | Kya dikhta hai | Click ka kaam | Kahan shared hai |
| --- | --- | --- | --- |
| Sabse left | Collapse / Expand icon | Sidebar ko chhota ya bada karta hai | Saare store pages |
| Icon ke right | Inventory Management System aur breadcrumb | Current page ka group aur naam dikhata hai; pricing ke andar extra breadcrumb aa sakta hai | Saare store pages |
| Right par bell | Stock notifications aur count | Notifications panel kholta hai; issue ke link se related page khulta hai | Store topbar |
| Bell ke paas neela + | Quick actions menu | Permission ke hisaab se create action kholta hai | Neeche ki table mein same forms ke page aur sidebar buttons bhi diye hain |
| Right par theme icon | Light / dark toggle | Theme badalta hai | Store aur Super Admin topbar mein ThemeToggle |
| Sabse right avatar / naam | Profile menu | Account menu aur logout ka option | Store topbar; platform ka apna profile menu hai |

Menu khula ho to Escape se topbar menu band hota hai. Profile ke bahar click ya focus jaane par profile menu band hota hai. Notification panel mein Close aur relevant action links hain. Menu ke buttons ka look shared CSS se aata hai, unka kaam Topbar aur App ke callbacks se aata hai.

### Super Admin topbar

Platform ke har page par left mein sidebar toggle aur Platform breadcrumb hai. Right mein theme toggle aur naam/avatar menu hai. Profile menu mein Logout click karne se sign out hota hai. Yeh layout `SuperAdminDashboard.jsx` ka hai. Store ke bell aur create + ki jagah yahan platform controls hain.

### Store ka + aur page buttons ka rishta

Topbar ka blue + menu aur sidebar ke chhote + se neeche ke forms tak pahunch sakte hain. Page ka Add button bhi wahi form component khol sakta hai. Button ki jagah aur label page ke hisaab se alag hain.

| Topbar / sidebar | Page par button aur jagah | Khulne wala form |
| --- | --- | --- |
| Inventory → Item / Product; Items → Products ke paas + | Products ke title ke right mein Add Product / Propose Product | AddProductModal |
| Inventory → Category; Items → Categories + | Categories title ke right mein Add Category / Propose Category | AddCategoryModal |
| Inventory → Sub-Category; Items → Sub-Categories + | Sub-Categories title ke right mein Add Sub-Category | AddCategoryModal ka sub-category mode |
| Inventory → Brand; Items → Brands + | Brands title ke right mein Add Brand | AddBrandModal |
| Purchases → Vendor / Supplier; Suppliers + | Suppliers title ke right mein Add Supplier | AddSupplierModal |
| General → Add User; Staff Directory + | Staff Directory title ke right mein Add User | AddUserModal |
| General → Add Role; Roles & Permissions + | Roles & Permissions title ke right mein Add Role | AddRoleModal |
| Purchases → Requisition (PR); Purchase Requisitions + | Purchase Requisitions title ke right mein New Requisition | CreatePRModal |
| Purchases → Purchase Order (PO); Purchase Orders + | Purchase Orders title ke right mein New Purchase Order | CreatePOModal |
| Inventory → Stock Adjustment; Stock Overview + | Stock Overview title ya product row mein Adjust Stock | AdjustStockModal |
| Sales → Retail POS Bill | Sales → POS Register | POS page khulta hai |

Goods Inward mein PO row ka Record Arrived Goods usi PO ka GRN form kholta hai. Har role ko sab quick actions nahi dikhte. Proposal wale action ko approval ki zarurat ho sakti hai.

## 2. Sidebar

### Store sidebar

Left mein logo, navigation aur neeche scroll hone wali list hai. Group par click se uske children khulte ya band hote hain. Ek group kholne par doosra group band ho sakta hai. Current page blue background se dikhaya jata hai. Child row par pointer le jaane se permission hone par + dikhta hai; active child par bhi + dikh sakta hai. + par click form kholta hai aur row navigation ko rokta hai.

| Group | Iske andar pages | Shared action |
| --- | --- | --- |
| Home | Store overview | Direct navigation |
| Items | Products, Categories, Sub-Categories, Brands | Group expand, child select, create + |
| Inventory | Stock Overview, Stock Ledger | Stock adjustment + Stock Overview par |
| Purchases | Suppliers, Purchase Requisitions, Purchase Orders, Goods Inward (GRN) | Supplier, PR aur PO par create + |
| Sales | Register Sessions, POS Register, Sales History, Sales Reports | Page select |
| Approvals | Approvals | Pending count aur direct page |
| Staff & Roles | Staff Directory, Roles & Permissions | Add User / Add Role + |
| Settings | Shop Settings ya permission ke hisaab se Margin Policy | Direct page |

Products group se Manage Pricing ka nested route bhi khul sakta hai. Pricing, approvals, PR aur PO par count badge relevant permission aur pending records par depend karta hai. Sidebar ke right edge ko drag karne se width badalti hai. Collapse/expand aur width ki preference local storage se judi hai.

### Super Admin sidebar

Platform Console logo ke neeche Overview, Store accounts, User directory aur Add a store hain. Store accounts ke paas count dikhta hai. Current page blue hota hai. Toggle se sidebar compact hota hai aur edge drag se width badal sakti hai. Yeh platform navigation `SuperAdminDashboard.jsx` mein hai; store ke expandable groups aur quick + yahan nahi hain.

## 3. Main page ka common layout aur effects

Har page mein pehle title aur chhoti description, phir zarurat ho to right par primary action hota hai. Neeche summary cards, list panel ya form aata hai. List mein aam taur par search left, filters aur Sort right, phir table/cards aur neeche pagination hoti hai. Page apna data aur action deta hai; shared component shape aur keyboard behavior deta hai.

| Control | Pointer aur click par kya hota hai | Shared source |
| --- | --- | --- |
| Page title | Title aur subtitle static text hain; right ka action alag button hai | PageHeader |
| Primary button | Filled blue; hover par shade badalta hai; click se form ya action | Button, components.css |
| Secondary / Edit | Outline ya light accent; hover background badalta hai; Edit saved fields kholta hai | Button aur page callback |
| Delete / Reject | Danger style; Delete aksar confirmation kholta hai; Reject mein reason maanga ja sakta hai | Button, owning page |
| Disabled | Button faded hota hai aur click action nahi chalta | Button aur page ki permission/busy condition |
| Search box | Icon aur placeholder; typing list filter karti hai; clear × value hata sakta hai | SearchInput |
| Text field | Click ya keyboard focus par blue border/focus style; error ho to invalid style | Input, components.css aur dark-theme.css |
| Number field | Number aur range/decimal checks; kuch fields mein browser arrows | NumberInput / CompactNumberField |
| Dropdown | Parent trigger click se options khulte hain; selected option highlight hota hai | FilterSelect / ListSelect; form mein Select ya CustomSelect |
| Card | Static card sirf information; clickable card/row ka hover alag ho sakta hai | Card / DirectoryCard aur page CSS |
| Table | Heading, rows aur action column; clickable row par hover/focus feedback | Table, ListPanel aur page |
| Pagination | Previous, page number, next aur Per page; unavailable direction disabled | Pagination |
| Popup | Overlay ke upar dialog, top right ×; background interaction rokta hai | ModalPortal, ModalCloseButton aur modal ki apni CSS |

Light aur dark colors `theme.css`, `dark-theme.css`, `components.css`, `navigation.css` aur platform ke liye `superadmin.css` se aate hain. Hover pointer ke upar hone ka effect hai. Focus click ya keyboard se field select hone ka effect hai. Keyboard focus visible rehna chahiye. Click ke baad selected navigation ka blue background current page batata hai. Popup band hone par focus opener ko laut sakta hai; pointer se khole gaye popup ke liye focus ring suppress karne ka option bhi hai.

## 4. Keyboard, popup aur submit

- Tab agle usable control par jata hai, Shift+Tab pichhle par. Modal focus trap Tab ko dialog ke andar rakhta hai. Page par `useTabBoundary` document ke ends par wrap karta hai.
- Escape menus aur allowed dialogs ko band karta hai. Busy dialog ya nested dropdown ka behavior us control ke handler par depend karta hai. `useEscapeKey` aur `useModalFocusTrap` related handlers hain.
- Enter input se next field par ja sakta hai. Textarea mein Enter aam taur par nayi line deta hai. Form ka apna handler is order ko badal sakta hai. Submit button par Enter se submit ho sakta hai.
- Dropdown mein arrows se option badal sakta hai. Date picker mein calendar ke month arrows, day, Today aur Clear hain. Kuch forms native date input use karte hain.
- Popup ka × aur allowed backdrop click close karte hain. Nested popup mein upar wala layer active rehta hai. Close karne se unsaved form apne aap save nahi hota.
- Shared Form invalid field par focus aur error dikhata hai. Har form Form component use nahi karta; kuch apna validation aur busy state rakhte hain. Save ke waqt disabled controls double submit rok sakte hain.
- Delete confirmation mein naam dekhein. Confirm se permanent action hota hai. Archive, Deactivate aur Delete ke results alag hain. Error aaye to popup ya page par message dekh kar action dobara karein.

## 5. Super Admin pages

### Overview

Upar Overview title aur Add store action hai. Platform health mein Active stores aur Active user seats cards dikhte hain. Active stores par click Store accounts filter kholta hai, aur seats card User directory tak le jata hai. Neeche View all accounts aur Add a store shortcuts hain. Recent store entry dikhne par us par click store details kholta hai. Metric cards platform ke apne `PlatformOverview.jsx` mein hain.

### Store accounts

Title ke right Add store hai. List ke upar Search stores or contacts, All statuses / Active / Paused aur Sort by hain. Search aur filter ke neeche Store / Contact, Status, Active users, Created columns hain. Store name/contact par click Store Account popup kholta hai. Ismein business profile, status, created date, minimum margin, primary contact, store users aur available notes dekhe ja sakte hain. Close × ya allowed Escape se popup band hota hai. Neeche Per page aur page arrows hain.

SearchInput, FilterSelect, SortSelect aur Pagination shared hain. Store table aur details ka platform layout `SuperAdminDashboard.jsx` mein hai. User directory ka toolbar `ListToolbar` use karta hai; accounts ka `sa-table-tools` wrapper hai. Dono mein spacing wrapper se badal sakti hai.

### User directory

Search by name, email, or role left mein hai. Right par All stores aur Sort by hain. Neeche Staff member, Assigned role, Account status, Joined date aur Store columns hain. User par click se User Details popup khulta hai. Ismein naam/email, status, joined date, store aur assigned role ke saath effective permissions dikhte hain. Yeh `UserDetailsModal.jsx` ka platform view hai; store staff detail mein bhi isi component ka use hota hai.

### Add a store

Main form mein Business details, Primary contact aur login section hain. Store or business name, Business type, Store minimum margin, Internal note, Contact name, Email address, Phone number, Temporary password aur Confirm temporary password fields hain. Phone ke country picker ka apna menu hai. Password mein length, uppercase, lowercase, digit aur special character ki validation hoti hai; confirmation match hona chahiye. Submit par galat field ke neeche error aur focus aata hai. Enter se field sequence aage badh sakti hai. Form platform page ka hai, Input/NumberInput aur country picker shared hain.

## 6. Store pages aur unke controls

### Home

Store overview mein role ke hisaab se summary cards aur shortcuts hain. Open POS title ke right mein tab dikhta hai jab billing permission ho. Purchase requests se requisitions khulti hain. Card par dikhne wali information data aur role par depend karti hai. `RoleDashboard.jsx` page ka content decide karta hai.

### Items → Products

Title ke right Archived Products / Active Products aur Add Product / Propose Product hain. List ke upar Search by name, barcode, SKU, brand, Category, Brand aur Sort by hain. Row mein product, SKU, category/brand, selling price, rotation aur return policy dikhte hain. Row se product details khulti hain. Actions mein permission ke hisaab se Edit, Archive / Restore aur Delete milte hain. Archive se product normal active list se hat sakta hai; permanent Delete confirmation alag hai.

Add/Edit Product popup mein name, category, sub-category, brand, barcode, SKU, unit, stock aur pricing/policy fields hain. Category/Brand ke searchable dropdown mein apna search hota hai. Save par validation hoti hai. Details popup read-only facts, pricing aur allowed actions dikhata hai. `ProductsCatalog`, `AddProductModal` aur `CatalogDetailsModal` is flow ko sambhalte hain.

### Items → Categories

Title ke right Add Category / Propose Category hai. Search categories left aur filter/Sort right mein hain. Card par category aur linked counts hain. Card ke action area mein Edit aur Delete permission se dikhte hain. Add/Edit Category mein name aur description jaise fields hain. Delete se pehle confirmation aur linked records ki checks lag sakti hain.

### Items → Sub-Categories

Search subcategories, parent category filter aur Sort card grid ke upar hain. Card par naam, parent category aur product count hai. Add Sub-Category ya Edit par parent select karna hota hai. Category ke saath `AddCategoryModal` shared hai; parent field sub-category mode mein aati hai. Delete card ke paas hai.

### Items → Brands

Search brands, filter aur Sort card grid ke upar hain. Card mein brand aur origin / product count dikhte hain. Add Brand aur Edit se `AddBrandModal` khulta hai. Delete confirmation card ke action se aata hai. Categories aur Brands ka card layout DirectoryCard se shared hai.

### Manage Pricing

Product se Manage Pricing kholne par breadcrumb mein product ka naam aata hai. Pricing list par Search products, Products filter aur Sort hain. Product view mein active selling price, minimum margin aur price entry / policy sections hain. Save Selling Price ya Save Margin Policy review dialog khol sakte hain. Confirm par change submit hota hai; Cancel se purani value rehti hai. Batch & receipts mein batch, supplier, GRN/PO links aur margin details mil sakti hain. Document link se uska detail popup khulta hai. `PriceManagement`, `PricingControls`, `PriceChangeDialog` aur `BatchStockPanel` yahan kaam karte hain.

### Inventory → Stock Overview

Title ke right Adjust Stock hai. Upar tracked, healthy, low aur out of stock summary cards hain. Neeche Search product, barcode, SKU, brand; All Categories, All Brands, Availability aur Sort hain. Product row se Stock Details khulta hai. Row ke right Adjust stock aur View ledger alag actions hain. View ledger filtered ledger page kholta hai.

Stock Details mein totals, batches, expiry, MRP, receipt source aur item information hain. GRN/PO buttons linked document kholte hain. Footer par permission ke hisaab se Adjust stock aur View ledger hain. Adjust Stock form mein product, add/deduct, quantity aur reason bharna hota hai.

### Inventory → Stock Ledger

Search product, reference, reason, staff; Movement type aur Sort list ke upar hain. Goods Received, adjustment, sale aur return jaise movements filter hote hain. Neeche movement rows aur pagination hain. Yeh history view hai; stock badalne ke liye Adjust Stock flow use hota hai.

### Purchases → Suppliers

Title ke right Add Supplier hai. Search supplier, product or brand left aur Supplier status / Sort right mein hain. Row par supplier, contact, terms, status aur actions hain. Row se Supplier Details, Edit se prefilled AddSupplierModal, Activate/Deactivate se status change, Delete se confirmation aata hai.

Supplier form mein company, contact, country code, phone, email, GSTIN, payment terms, address aur linked products ka area hai. Product mapping mein apna search hai. Country picker ke options select karne se phone limit badal sakti hai.

### Purchases → Purchase Requisitions

New Requisition title ke right hai. Search PR #, product, requester; status aur Sort list ke upar hain. Row mein PR number/date, requested items, requester, status aur actions hain. Row se PR Details khulta hai. CreatePRModal mein priority, product search, quantity aur note hain. Submit se request banti hai. Review & approve se review controls aate hain. Changes requested par allowed user Revise & resubmit kar sakta hai. Approved PR par Prepare purchase orders se supplier aur cost wala form khulta hai.

### Purchases → Purchase Orders

New Purchase Order title ke right hai. Search PO #, PR #, or supplier; status aur Sort list ke upar hain. Row se PO Details khulta hai. CreatePOModal mein PR ya Direct source, supplier, expected delivery, notes aur product quantity/cost fields hain. PreparePRModal approved PR lines ko supplier ke hisaab se PO mein baant sakta hai. Submit se approval ke liye order banta hai. Review, reject, print voucher aur linked document actions status aur permission se milte hain.

### Purchases → Goods Inward (GRN)

Search PO #, supplier, product, barcode or SKU aur filters list ke upar hain. Pending PO ke right Record Arrived Goods se ReceiveGRNModal khulta hai. Invoice number/date, remarks, accepted/damaged qty aur batch quantity, printed MRP, expiry fields hain. Add another row se extra batch line, trash se allowed extra line remove hoti hai. Record delivery & update stock submit karta hai. Processed GRN par click se GRNDetailsModal mein invoice aur item details dikhte hain.

Direct Inward / spot purchase ka flow supplier, invoice, product search, quantity, cost aur batch fields ke saath bina existing PO ke receipt record karta hai. Iske buttons aur checks `DirectInwardModal` ke hain.

### Approvals

Search request or submitter, status/filter aur Sort list ke upar hain. Request row se Approval Details khulta hai. Request type ke hisaab se product, staff, role ya purchase ki information dikhati hai. Approve aur Reject review actions hain. Reject par reason field aur Confirm Reject / Cancel aa sakte hain. Busy hone par buttons disable hote hain. Approval khud goods receipt nahi banata.

### Sales → Register Sessions

Open register ke liye register name aur opening cash fields hain. Open register se POS ja sakte hain. Open session par authorized user Cash in / Cash out, amount aur reason dekar Record movement kar sakta hai. Counted cash aur closing note se Close & reconcile register hota hai. Neeche search, status, Sort aur session history hai.

### Sales → POS Register

Title ke right Open register session / View register session hai. Product panel mein Scan barcode, search name or SKU, category aur Sort hain. Row ka Add bill mein item laata hai. Search mein Enter exact barcode/SKU ya single result ko add kar sakta hai. Stock na ho to Add disabled hai.

Bill panel mein customer, quantity, unit price, price override reason aur payment fields hain. Remove aur Clear current bill permission se dikhte hain. Complete sale validation ke baad bill submit karta hai. Hold bill naam ke saath bill rok sakta hai; Held bills se Resume bill ya allowed Discard held bill hai. Recent receipts se receipt khulti hai.

### Sales → Sales History

Search bill, product, customer or cashier; status, payment aur Sort controls upar hain. Neeche Select date range aur All dates hain. Bill row se Sales receipt popup khulta hai. Receipt mein store info, receipt ID, date/time, salesperson, customer, items, SKU, qty, unit price, GST, amount aur payment details available data se dikhte hain. Print receipt se print dialog khulta hai. Purane record mein missing store address ya tax data ho to woh automatically invent nahi hota.

### Sales → Sales Reports

Date range aur All dates se period select hota hai. Sales/refund summary cards ke neeche product report search aur rows hain. Search matching rows ko filter karti hai. Date controls Sales History ke saath shared DateRangeField use karte hain.

### Staff & Roles → Staff Directory

Title ke right Add User hai. Search by name, email, or role aur Sort list ke upar hain. Row par name/email, role, status, joined date aur actions hain. Name/row se User Details khulta hai. Activate/Deactivate status badalta hai. Delete confirmation mein user ka naam/email aata hai. Confirm se authorized server Firebase Authentication aur staff profile delete karta hai. Apna account aur Store Admin protected hain. Pending approval par Approve ya Delete permission se aa sakta hai.

Add User mein name, email, role aur temporary password ke fields hain. Role ke hisaab se approval ki zarurat ho sakti hai. Delete ke liye local server ya deployed server ki Firebase Admin configuration chahiye. Failure par error message aata hai.

### Staff & Roles → Roles & Permissions

Title ke right Add Role hai. Search roles and descriptions, role type filter aur Sort cards ke upar hain. Har card mein role name, description, permission chips aur active staff count hai. Card body se Role Details, niche Edit aur Delete actions hain. Edit se AddRoleModal existing values ke saath khulta hai. Permission checkboxes aur role name/description form mein hain. System role protected hai; assigned role ko delete karne par integrity checks lagte hain.

### Settings

Shop Settings mein store/company details aur margin policy ke sections hain. Save settings se current form validate aur save hota hai. Kuch roles ko sirf Margin Policy screen milti hai. Store fallback margin ke liye policy editor aur save/review behavior pricing ke saath shared hai.

## 7. Shared popup aur form controls

| Popup | Kahan se khulta hai | Khaas controls |
| --- | --- | --- |
| Add/Edit Product | Products / quick + | Category, sub-category, brand search; barcode, SKU, unit, policy fields |
| Add/Edit Category | Categories / Sub-Categories / quick + | Sub-category mein parent dropdown |
| Add/Edit Brand | Brands / quick + | Brand name, origin aur save |
| Add/Edit Supplier | Suppliers / quick + | Country picker, contact, GSTIN, payment terms, address, product mapping |
| Create PR | Requisitions / quick + | Product search, requested qty, priority, note |
| Create PO | Orders / quick + | Source, supplier, date, items, cost aur notes |
| Prepare PR | Approved PR details / row | Supplier assignment, unit cost, delivery notes, submit supplier POs |
| Receive GRN | Pending PO → Record Arrived Goods | Invoice, accepted/damaged, batch rows, expiry, MRP |
| Direct Inward | Goods Inward | Supplier, invoice, product search, batch and cost |
| Adjust Stock | Stock Overview / quick + | Product, direction, quantity, reason |
| Price Change | Pricing Save | Proposed values aur confirm/cancel |
| Add/Edit User | Staff Directory / quick + | Name, email, role, password for creation |
| Add/Edit Role | Roles & Permissions / quick + | Name, description, permissions |
| Details | Product, stock, supplier, PR, PO, GRN, user, role, sale aur store rows/cards | Read-only data; available action buttons record status aur permission par depend karte hain |
| Delete confirmation | Staff, role, supplier, catalog actions | Naam, close/cancel aur confirm; har page apne checks chalata hai |

## 8. Kaunsa look shared hai aur kaunsa kaam page ka hai

| File / component | Kya control karta hai |
| --- | --- |
| ui/Button, ActivationButton, Badge, Icon | Button variants, status chip, activate/deactivate aur icons |
| ui/Input, NumberInput, CompactNumberField, FieldHint | Field shape, number handling aur help hint |
| ui/SearchInput | Search icon, text field aur clear button; search ka matching rule page mein |
| ui/FilterSelect, ListSelect, Select, common/CustomSelect | Dropdown ka trigger/options; CustomSelect searchable choices ke liye |
| ui/DatePicker, DateRangeField | Calendar, date/range selection; min/max page deta hai |
| patterns/PageHeader, ListPanel, ListToolbar | Heading, panel border aur search/filter placement |
| patterns/DirectoryCard, DirectoryGrid, ui/Card | Cards aur grid; content/action page deta hai |
| ui/Table, Pagination | Table aur page controls; page records aur sort options deta hai |
| ui/DetailsList, InfoGrid | Detail labels aur values ki arrangement |
| ui/ModalPortal, ModalCloseButton | Overlay, nested layers, close aur focus return |
| hooks/useModalFocusTrap, useEscapeKey, useTabBoundary | Keyboard focus aur close behavior |
| ui/Form | Shared validation display aur focus handling, jahan form ise import karta hai |
| styles/theme.css, components.css, dark-theme.css | Light/dark surfaces, text, borders, hover aur focus |
| styles/navigation.css, superadmin.css | Store navigation aur platform layout ke special rules |

Kisi ek button ka action badalna ho to us page ka handler dekhein. Sabhi buttons ka look badalna ho to Button aur shared CSS dekhein. Sirf popup ke andar spacing badalni ho to us popup ki class/CSS dekhein. Search ka placeholder page deta hai aur matching logic bhi page ka hota hai. Page ke filters aur form ke searchable dropdown ki search alag jagah use hoti hai.

## 9. Screen par search aur filters ki jagah

Har row mein search list ke upar hai. Search ka clear × tabhi aata hai jab value ho aur page clear callback de. Dropdown ka arrow click karne par options khulte hain. Option select karne se list badalti hai. Sort aur Per page ka control bhi isi dropdown family se aata hai.

| Page | Search mein kya likha dikhega | Saath ke controls |
| --- | --- | --- |
| Products | Search by name, barcode, SKU, brand... | Category, Brand, Sort |
| Categories | Search categories... | Directory filter, Sort |
| Sub-Categories | Search subcategories... | Parent category, Sort |
| Brands | Search brands... | Directory filter, Sort |
| Manage Pricing | Search by name, barcode, SKU, brand... | Products filter, Sort |
| Stock Overview | Search product, barcode, SKU, brand... | Category, Brand, Availability, Sort |
| Stock Ledger | Search product, reference, reason, staff... | Movement type, Sort |
| Suppliers | Search supplier, product or brand... | Supplier status, Sort |
| Purchase Requisitions | Search PR #, product, requester... | Requisition status, Sort |
| Purchase Orders | Search PO #, PR #, or supplier... | PO status, Sort |
| Goods Inward | Search PO #, supplier, product, barcode or SKU | Receipt list ke status aur sort controls |
| Approvals | Search request or submitter... | Request status, Sort |
| Staff Directory | Search by name, email, or role... | Sort |
| Roles & Permissions | Search roles and descriptions... | Role type, Sort |
| POS Register | Scan barcode, search name or SKU... | Category, Sort |
| Register Sessions | Search register or cashier... | Register status, Sort |
| Sales History | Search bill, product, customer or cashier... | Status, payment, Sort; neeche date range |
| Sales Reports | Search product report... | Date range aur report controls |
| Platform Store accounts | Search stores or contacts... | All statuses, Sort by |
| Platform User directory | Search by name, email, or role... | All stores, Sort by |

Home, platform Overview, Add a store aur Settings mein normal list search zaroori nahi hai. Form ke andar product search ka result sirf us form ke liye hota hai.

## 10. Popup ke buttons aur unka result

| Popup ki jagah | Button / field | Kya hota hai |
| --- | --- | --- |
| Product details | Edit product, Delete; pricing action jab available ho | Edit prefilled form kholta hai; Delete confirmation laata hai; pricing product ke pricing view mein jati hai |
| Product form | Category, Sub-Category, Brand ke create controls | Chhota nested form khul sakta hai; naya option parent form ko milta hai |
| Category / Sub-Category / Brand card | Edit, Delete | Edit saved values ke saath form kholta hai; Delete linked records ki checks ke saath confirm hota hai |
| Stock Details | GRN number, PO number, Adjust stock, View ledger, Review pricing | Document popup, stock adjustment, filtered ledger ya pricing view khulta hai |
| Adjust Stock | Product search, Adjustment Action, quantity, Reason / Note, submit | Chuna hua product aur quantity ke liye stock change record hota hai |
| Supplier Details | Close aur permission ke hisaab se Edit / status actions | Supplier ki saved information dekh sakte hain; edit form alag hai |
| PR Details | Save review, Revise & resubmit, View purchase orders, Prepare purchase orders | Sirf matching status aur permission par dikhte hain |
| PO Details | Reject PO, review actions, print voucher | Order ki current state par action milta hai; print ke liye ViewPOModal bhi hai |
| GRN form | Add another row, trash, Record delivery & update stock | Batch row jodta/hatata hai; final submit received stock record karta hai |
| GRN Details | Close × | Invoice aur received items ka read view band hota hai |
| Approval Details | Approve, Reject, Confirm Reject, Cancel | Reject ke liye reason ka flow hai; Cancel se review ka unsent reason chhoot sakta hai |
| Role Details | Close, available Edit / Delete | Role ke permissions dekhein; edit aur delete role ke apne checks use karte hain |
| User Details | Close × | Store, role aur effective permissions ka read view band hota hai |
| Sales receipt | Print receipt, Close × | Print browser ka print dialog kholta hai |
| Store Account details | Close × | Platform ka business profile popup band hota hai |
| Staff Delete | Yes, Delete User, Close × | Confirm par server se Auth identity aur profile delete hoti hai; error par message aata hai |
| Role Delete | Confirm, Close × | Role use ho raha ho to integrity check deletion rok sakti hai |
| Pricing review | Save selling price / Save margin policy, Confirm, Cancel | Pehle impact review; confirm par save aur cancel par review close |

## 11. Hover, click aur keyboard ko screen par kaise samjhein

- Search aur text fields mein pointer le jaane par cursor text wala hota hai. Field par click ya Tab se focus border dikhta hai. Error par invalid border aur neeche message aa sakta hai. SearchInput ka clear × search ko khali karta hai.
- Dropdown mein click se list khulti hai. Selected option ka background alag hota hai. Option par pointer se hover style aata hai. Escape se khuli list band ho sakti hai. Form aur list dropdown dono CustomSelect ke through aa sakte hain.
- Button par pointer se hover shade badalta hai. Click ke baad action page ke handler mein hai. Primary, secondary, edit, danger, success aur ghost ke colors alag hain. Disabled button action nahi chalata.
- Clickable table row par hover background aur keyboard focus outline ho sakti hai. Static table row mein wahi action zaroori nahi hai. Row ke andar Edit/Delete par click ko page row click se alag handle kar sakta hai.
- Directory cards mein hover par halka movement, background ya shadow aa sakta hai. Product summary card, role card aur platform metric card ka poora click action unke apne component se aata hai.
- Popup khulne par focus pehle field ya available control par ja sakta hai. Popup band hone par focus opener ko lautaya jata hai. Pointer focus ring ko suppress karne ka option hai; keyboard se chalane par focus indicator ka alag role hai.
- Popup mein Tab aur Shift+Tab se controls ke beech jayein. Escape ke waqt expanded dropdown pehle handle ho sakta hai. Busy dialog mein Escape ya backdrop close roka ja sakta hai. Form input mein Enter agle field par ja sakta hai; textarea mein line break aur button par click jaisa action ho sakta hai.
- Light/dark toggle ke baad surfaces aur borders theme variables se aate hain. Platform ke kuch rules `superadmin.css` mein hain. Store navigation `navigation.css` mein hai. Shared controls `components.css` mein aur dark overrides `dark-theme.css` mein hain. Ek hi control par page ki extra class bhi style badal sakti hai.
- Submit ke baad button par Saving, Submitting ya Processing text aa sakta hai. Validation fail ho to field/message dekhein. Har form mein message ki jagah aur focus order same hona zaroori nahi hai.

## 12. Login screen

Sign in mein email aur password fields, password visibility control aur Sign in to PulseStore button hain. Reset password se email field aur reset action milta hai. Back to Sign In login par lautata hai. Login ka `login-input` aur `auth.css` apna style rakhte hain. Yeh store list ke SearchInput ka use nahi karta.

## 13. Sirf ek jagah ka change kahan milega

| Aap screen par kya badalna chahte hain | Pehle kahan dekhein |
| --- | --- |
| Sab search fields ka border | SearchInput aur components.css; platform ke liye superadmin.css bhi |
| Sirf Store accounts search ki spacing | SuperAdminDashboard ka sa-table-tools aur superadmin.css |
| Sirf User directory search ki spacing | PlatformUserDirectory ka ListToolbar |
| Add Product ke dropdown mein create option | AddProductModal aur CustomSelect |
| PR product search par Enter | CreatePRModal |
| POS barcode par Enter | POSRegister |
| GRN batch mein Enter ka next field | ReceiveGRNModal |
| Sab modal ka focus aur close behavior | ModalPortal aur useModalFocusTrap |
| Sirf stock popup mein batch rows | StockDetailsModal aur BatchStockPanel |
| Sales receipt ki item aur total spacing | SaleDetails aur sales-receipt.css |
| Sidebar ke chhote + ka hover | Sidebar aur navigation.css |
| Sirf platform sidebar ka active color | SuperAdminDashboard aur superadmin.css |
| Role card ka Edit/Delete | StaffRoles; form ke liye AddRoleModal |
| Save settings ka validation | ShopSettings aur shared Form |
 
## 14. Browser mein kya check kiya

Is baar Playwright se local app ko isolated Firebase Auth aur Firestore emulator par chalaya. Sample accounts aur records isi local review ke liye the. Production ke users ya transactions ko change nahi kiya. Screen ka size lagbhag 1036 × 800 tha. UI ke theme toggle se light aur dark dono dekhe.

### Page coverage

| UI | Screen par dekha | Kya check hua |
| --- | --- | --- |
| Super Admin | Overview, Store accounts, User directory, Add a store | Dono themes, headings, sidebar, cards, list aur form |
| Store | Home, Products, Categories, Sub-Categories, Brands, Manage Pricing | Dono themes, page layout aur available controls |
| Store | Stock Overview, Stock Ledger | Dono themes, stock cards, table aur filters |
| Store | Suppliers, Purchase Requisitions, Purchase Orders, Goods Inward | Dono themes, list aur empty states |
| Store | Approvals | Dono themes aur tabs ka visible layout |
| Store | Register Sessions, POS Register, Sales History, Sales Reports | Dono themes, fields aur available list states |
| Store | Staff Directory, Roles & Permissions, Shop Settings | Dono themes, cards, list aur settings fields |

### Click aur keyboard ke checks

- Store accounts mein search par hover aur click dekha. Click par blue focus border dikha. User directory ke details aur Store accounts details khol kar Escape dabaya. Focus wapas opener par gaya. Pointer wahin ho to row ka hover shade reh sakta hai. Keyboard se focus karne par focus indicator alag dikh sakta hai.
- Store accounts ka status dropdown khola. All statuses, Active aur Paused options dikhe. Escape se list band hui aur focus dropdown par aaya.
- Add a store mein Internal note par Enter se focus Contact name par gaya. Khali form submit karne par required messages aaye. Chhota password dene par missing rules ka message aaya. Dark theme mein invalid field ke saath focused field ka border bhi dekha.
- Product, Category, Sub-Category, Brand, Adjust Stock, New Requisition, Supplier, Add User aur Add Role khol kar Escape se band kiye. Product Edit aur Role Edit bhi khole aur band kiye.
- Local product ko Archive kiya. Archived Products mein Restore mila aur restore karne ke baad Active Products mein item wapas mila. Permanent Delete ka confirmation khola aur Escape se band kiya.
- Local staff ka Deactivate aur Activate action chalaya. Dono se list ki state badli. Staff Delete aur custom Role Delete ke confirmation khole aur band kiye. Permanent deletion confirm nahi ki.
- Store topbar ka + menu aur sidebar ka role creation + dekha. Escape se menu ya form band kiya.

### Role ke hisaab se

- Store Admin se upar ke Store pages dekhe.
- Sample buyer se Products, Stock aur Purchase Requisitions khule. POS, Staff aur Settings ke direct links par Access Denied dikha.
- Sample cashier se POS, Sales History, Register Sessions aur Sales Reports khule. Purchase Requisitions aur Staff ke direct links par Access Denied dikha.
- Super Admin se platform ke chaar pages dekhe. User details mein Store Branch aur Assigned Role dikhe.

### Verification ki seema

Har custom role aur har permission combination ko alag login se nahi chalaya. Har button ko har theme mein hover, click aur keyboard se alag test karna abhi baaki hai. Sample bill aur GRN bana kar Sales receipt aur GRN Details dono themes mein khole. Receipt mein address, date, time, salesperson, items, GST aur payment dikh rahe the. Print output aur populated batch / PO detail ka poora visual check nahi hua. Real Firebase Auth deletion, live transactions aur production deployment verify nahi kiye. Browser reload par theme light se shuru hoti hai, isliye har page par dark toggle dobara kiya. Screenshots local `output/playwright/` folder mein hain.

Dark theme mein empty Batches & receipts box ka halka border dikha. `receipt-empty` ka border aur text dark theme ke shared colors se set kiya aur browser mein dobara dekha.

## 15. Dobara verification bina Playwright

Is baar local browser ko computer-use controls se chalaya. Firebase ke demo emulators use kiye. Live account aur production data ko touch nahi kiya.

### Screen aur actions

- Super Admin mein Overview, Store accounts, User directory aur Add a store ko light aur dark mein dekha. Search, dropdown, detail popup aur form ke focus aur Escape checks pehle section mein diye hain.
- Store Admin mein Home, Products, Categories, Sub-Categories, Brands, Manage Pricing, Stock Overview, Stock Ledger, Suppliers, Purchase Requisitions, Purchase Orders, Goods Inward, Approvals, Register Sessions, POS Register, Sales History, Sales Reports, Staff Directory, Roles & Permissions aur Settings ke screens dekhe. Light aur dark mein page layout aur available states check kiye.
- Add User mein khali submit par required message aaya aur Escape se popup band hua. Local buyer ko Deactivate aur Activate karke list status dekha. Delete confirmation khola aur cancel kiya.
- Buyer aur cashier ke local logins se visible navigation aur blocked routes dekhe. Buyer ko POS aur Staff access nahi mila. Cashier ko Purchase Requisitions access nahi mila.
- Sales receipt mein store address, date, time, salesperson, ID, item, SKU, quantity, unit price, GST aur payment dekhe. Print button ka generated HTML capture karke Edge se PDF banaya. Ek page par text, rupee amounts aur alignment visually dekhe. Is sample mein CGST/SGST/IGST split saved nahi tha, isliye receipt ne ye baat dikhayi.
- Permanent deletion ka backend demo Auth aur Firestore par test kiya. API ne self-delete roka. Test user ki Auth identity, profile aur membership delete hui aur role count update hua. Browser ke final delete button ko is run mein confirm nahi kiya.

### Test results aur baaki seema

- Production build pass hua. Staff deletion, validation gate aur schema ke 5 tests pass hue.
- Fresh emulator par Spark suite mein 8 pass aur 9 fail hue. Pehla receiving test transaction lock timeout par fail hua. Iske baad dependent pricing aur checkout checks bhi fail hue. Kuch independent assertions bhi fail hui. Isliye in flows ko fully verified mat samjhein.
- Firestore rules suite mein 40 pass aur 2 fail report hue. Ek transaction lock timeout aur ek cleanup mein already-deleted Firebase app error aaya.
- Temporary files exclude karke lint mein 32 errors aur 11 warnings mile. Inko is UI inspection mein fix nahi kiya.
- Har custom permission combination, har control ka har hover/click state, live Firebase deletion, physical printer aur production deployment verify nahi hue. Sample roles aur available local data se coverage mili. PDF ek sample receipt ka tha.

## 16. Dobara UI audit aur test results

Is review mein local demo Firebase Auth aur Firestore emulator ke saath computer-use browser controls use kiye. Playwright use nahi kiya. Production accounts par changes nahi kiye.

### Store screens

Store Admin se in routes ko light aur dark theme mein khola. Jahan search, dropdown aur create form available the, search mein text type aur clear kiya, dropdown khola aur Escape se band kiya, aur form khol kar dekha.

| Screen | Route |
| --- | --- |
| Home | / |
| Products | /items/products |
| Categories | /items/categories |
| Sub-Categories | /items/subcategories |
| Brands | /items/brands |
| Manage Pricing | /items/products/pricing |
| Stock Overview | /inventory/stock |
| Stock Ledger | /inventory/ledger |
| Suppliers | /purchases/suppliers |
| Purchase Requisitions | /purchases/requisitions |
| Purchase Orders | /purchases/orders |
| Goods Inward | /purchases/inward |
| Register Sessions | /sales/registers |
| POS Register | /sales/pos |
| Sales History | /sales/history |
| Sales Reports | /sales/reports |
| Approvals | /approvals |
| Staff Directory | /staff/users |
| Roles & Permissions | /staff/roles |
| Settings | /settings |

Product, category, sub-category, stock adjustment aur requisition ke available detail/edit dialogs mein Tab aur Escape ka check bhi kiya. Local preview mein 375, 768 aur 1280 px widths par store home, products aur POS ke available layouts dekhe. Chhoti screen par sidebar compact hoti hai aur tables ko horizontal scrolling ki zaroorat ho sakti hai.

### Super Admin aur role checks

- Overview, Store accounts, User directory aur Add a store ko dono themes mein dekha.
- Store accounts aur User directory mein search, dropdown aur available detail popup check kiye. User popup ko Escape se band karke focus return bhi dekha.
- Add a store mein blank submit aur Internal note se Enter par Contact name ki focus movement check ki.
- Demo buyer aur cashier ke login se store routes khole. Permission na hone par Access Denied bhi check kiya.
- Custom roles ke har possible permission combination ko browser mein login karke check nahi kiya. `tests/ui-navigation.test.mjs` se configured routes, permission visibility, quick actions aur pricing breadcrumb ke 5 tests pass hue. Yeh browser ya Firestore authorization ka replacement nahi hai.

### Test findings

- Production build pass hua. Vite ne bade chunks ki warning di.
- Lint mein temporary files exclude karne ke baad 32 errors aur 11 warnings mile. Isliye lint pass nahi hai.
- Firestore rules rerun mein 40 pass aur 1 fail hua. PR se checkout tak integration test mein `ABORTED: Transaction lock timeout` aaya. Duplicate Firebase app cleanup ko fix kiya, isliye rerun mein cleanup error nahi aaya.
- Combined emulator run mein 53 pass aur 11 fail hue. Receiving timeout ke baad pricing aur checkout ke dependent tests bhi fail hue. Kuch independent assertions bhi fail hui. In failures ko investigate karna zaroori hai.
- Browser mein available buttons aur dialogs check hue. Har possible data state, har custom role, har individual hover color aur har physical printer output ke liye exhaustive visual proof available nahi hai. Permanent deletion ka backend demo test alag hai. Browser mein real user delete confirm nahi kiya.

### Hover aur shared menu ka extra check

- Store ke 20 routes aur Super Admin ke 4 routes par light aur dark mein available controls par pointer move kiya. Isse hit target check hua. Har control ke har pixel color ka automated comparison nahi hua.
- Product, Category, Sub-Category, Brand, Stock Adjustment, Supplier, PR, PO, Spot Purchase, User aur Role forms mein dono themes par available controls hover kiye. Text field se Tab aur Escape dismissal bhi check kiya.
- Super Admin User directory mein teen demo users ke details aur close button dono themes mein check kiye.
- Store topbar ke Quick Create menu ka pehla item chhoti screen par hit nahi ho raha tha. Menu ko viewport ke andar position karne ke liye portal use kiya. Ab 12 options dono themes mein hover hue. Tab aur Shift+Tab wrap hue aur Escape par focus trigger par lauta. 375 px preview mein Add User khol kar Escape bhi check kiya.
