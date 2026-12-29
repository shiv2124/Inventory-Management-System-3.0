// Local emulator only. These tests never connect to the production Firebase project.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc as firestoreDoc, collection as firestoreCollection, getDoc, getDocs, getDocsFromServer, setDoc, updateDoc, query, where, writeBatch, runTransaction, terminate } from 'firebase/firestore';
import { commitUnique, writeSummary } from '../src/services/catalogIntegrity.js';
import { identityKeys, identityField, pendingSummary } from '../src/data/duplicatePolicy.js';
import {saveUniqueRole,saveStaffProfile,deleteStaffProfile,reserveRoleInBatch,roleIdentityKeys} from '../src/services/roleIntegrity.js';
import { SYSTEM_PERMISSIONS } from '../src/data/permissions.js';
import { setTenantProfile } from '../src/services/tenantFirestore.js';
import { createRequire } from 'node:module';
import { handleInventoryAction } from '../functions/pricing.js';
import { handleSalesAction } from '../functions/sales.js';
import { tenantDatabase } from '../functions/tenantDb.js';
import { createSparkGateway } from '../src/services/sparkGateway.js';
import { handleLargeCheckout } from '../functions/largeCheckout.js';
import { guardShard } from '../src/services/sparkSchema.js';

const projectId='demo-pulsestore-rules';
const host=process.env.FIRESTORE_EMULATOR_HOST||'127.0.0.1:8185';
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw new Error('Rules tests require a localhost emulator.');
const [hostname,port]=host.split(':'), clients=[],clientByUid=new Map(),storeId='rules-test-store',tenantDbs=new WeakSet();
process.env.FIRESTORE_EMULATOR_HOST=host;
function doc(parent,...segments){return tenantDbs.has(parent)&&!['users','stores','store_accounts','store_memberships'].includes(String(segments[0]))?firestoreDoc(parent,'stores',storeId,...segments):firestoreDoc(parent,...segments);}
function collection(parent,...segments){return tenantDbs.has(parent)&&!['users','stores','store_accounts','store_memberships'].includes(String(segments[0]))?firestoreCollection(parent,'stores',storeId,...segments):firestoreCollection(parent,...segments);}
const requireBackend=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp:initializeAdmin,deleteApp:deleteAdmin}=requireBackend('firebase-admin/app');
const {getFirestore:getAdminFirestore}=requireBackend('firebase-admin/firestore');
const adminApp=initializeAdmin({projectId},'rules-verification'),adminDb=getAdminFirestore(adminApp);
function client(uid){if(clientByUid.has(uid))return clientByUid.get(uid);const app=initializeApp({projectId,apiKey:'demo-only',appId:'demo-only'},uid);const db=getFirestore(app);connectFirestoreEmulator(db,hostname,Number(port),{mockUserToken:{sub:uid}});setTenantProfile({storeId});tenantDbs.add(db);clients.push({app,db});clientByUid.set(uid,db);return db;}
const owner=client('owner'),maker=client('maker'),checker=client('checker'),creator=client('creator'),margin=client('margin'),receiver=client('receiver'),financeReceiver=client('financeReceiver'),cashier=client('cashier'),posOnly=client('pos-only'),inactive=client('inactive'),viewer=client('viewer'),manager=client('manager'),legacyDisabled=client('legacy-disabled');
const zeroProduct=id=>({id,name:`Test ${id}`,sku:`SKU-${id.toUpperCase()}`,barcode:'',brand:'Store Brand',categoryId:'root',departmentId:'root',subCategoryId:null,unit:'pcs',mrp:0,sellingPrice:0,stockQuantity:0,incomingQty:0,reorderLevel:10,preferredOrderQty:30,gstPercent:5,returnable:true,stockRotation:'FEFO',status:'ACTIVE',createdBy:'Creator',createdByUid:'creator',createdAt:'2026-12-09'});
const denied=promise=>assert.rejects(promise,error=>error.code==='permission-denied');
function value(v){if(v===null)return {nullValue:null};if(Array.isArray(v))return {arrayValue:{values:v.map(value)}};if(typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,v])=>[k,value(v)]))}};if(typeof v==='number')return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(typeof v==='boolean')return {booleanValue:v};return {stringValue:v};}
async function seed(path,data){const parts=path.split('/');const global=['users','stores','store_accounts','store_memberships'].includes(parts[0]);const fullPath=global||parts[0]==='stores'?path:`stores/${storeId}/${path}`;const profile=parts[0]==='users'?{...data,storeId}:data;const res=await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${fullPath}`,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:Object.fromEntries(Object.entries(profile).map(([k,v])=>[k,value(v)]))})});assert.equal(res.status,200,await res.text());}
before(async()=>{
  const content=await readFile(process.env.RULES_FILE||'firestore.rules','utf8');
  const res=await fetch(`http://${host}/emulator/v1/projects/${projectId}:securityRules`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:{files:[{name:'firestore.rules',content}]}})});assert.equal(res.status,200,await res.text());
  await fetch(`http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`,{method:'DELETE'});
  await seed(`stores/${storeId}`,{name:'Rules test store',status:'ACTIVE'});
  const catalog=['products_propose','products_view','categories_propose','categories_view','subcategories_propose','subcategories_view','brands_propose','brands_view'];
  const roles={owner:[],maker:catalog,checker:['products_approve','products_view','categories_approve','categories_view','subcategories_approve','subcategories_view','brands_approve','brands_view','approve_staff','approve_roles'],creator:['products_create','products_edit','products_view','categories_create','categories_edit','categories_view','subcategories_create','subcategories_view','brands_create','brands_edit','brands_view','suppliers_manage','pr_create','pr_view','stock_adjust'],margin:['margin_manage','products_view','categories_view','subcategories_view'],receiver:['grn_create','grn_view','mrp_view','mrp_record'],financeReceiver:['grn_create','grn_view','mrp_view','mrp_record','products_view_cost','selling_price_view','margin_view'],cashier:['pos_billing','selling_price_view'],inactive:['products_view'],viewer:['products_view']};
  for(const [uid,permissions]of Object.entries(roles)){const roleId=uid==='owner'?'role_admin':`role_${uid}`;await seed(`roles/${roleId}`,{name:uid,permissions});await seed(`users/${uid}`,{name:uid,email:`${uid}@example.com`,roleId,isActive:uid!=='inactive',status:'ACTIVE'});}
  await seed('roles/role_pos-only',{name:'POS only',permissions:['pos_billing']});await seed('users/pos-only',{name:'POS only',email:'pos-only@example.com',roleId:'role_pos-only',isActive:true,status:'ACTIVE'});
  for(const [uid,permissions]of [['manager',['roles_manage','users_manage','approve_staff','products_view']],['buyer',['po_create','products_view_cost','purchases_view']],['pricer',['pricing_request','selling_price_view','products_view']]]){await seed(`roles/role_${uid}`,{name:uid,permissions});await seed(`users/${uid}`,{name:uid,email:`${uid}@example.com`,roleId:`role_${uid}`,isActive:true,status:'ACTIVE'});}
  await seed('users/legacy-disabled',{name:'Disabled',roleId:'role_margin',isActive:false,'isActive ':true,status:'ACTIVE'});
  const profiles=await adminDb.collection('users').get();
  const existingRoles=await adminDb.collection(`stores/${storeId}/roles`).get();
  for(const role of existingRoles.docs){await seed(`role_usage/${role.id}`,{count:profiles.docs.filter(u=>u.data().roleId===role.id).length});for(const key of roleIdentityKeys(role.data()))await seed(`role_keys/${key}`,{roleId:role.id});}
  await seed('catalog_integrity/default',{version:1});await seed('categories/root',{id:'root',name:'Root',parentId:null,status:'ACTIVE'});
  await seed('products/public',zeroProduct('public'));await seed('products/legacy',{...zeroProduct('legacy'),mrp:50,sellingPrice:45});
  await seed('products/stocked',{...zeroProduct('stocked'),stockQuantity:23});
  await seed('product_costs/public',{purchasePrice:40,marginPercent:11.11});
  await seed('retail_prices/public',{pricePaise:4500,version:1});await seed('margin_policies/store',{minimum:8});await seed('pricing_requests/public',{status:'PENDING',productId:'public'});
  await seed('purchase_orders/open',{id:'open',poNumber:'PO-OPEN',supplierId:'s',status:'ORDERED',items:[{productId:'public',orderQty:30,unitCost:40,mrp:50,sellingPrice:45}],totalAmount:1200});
  await seed('purchase_orders/pending',{id:'pending',poNumber:'PO-PENDING',supplierId:'s',status:'PENDING_APPROVAL',items:[]});
  await seed('goods_receipts/history',{grnNumber:'GRN-1',status:'VERIFIED',poId:'open',receivedItems:[{productId:'public'}]});
  await seed('sales/own',{cashierUid:'cashier'});await seed('sales/other',{cashierUid:'another'});await seed('held_carts/own',{cashierUid:'cashier'});await seed('register_sessions/own',{cashierUid:'cashier'});
});
after(async()=>{for(const {db,app}of clients){await terminate(db);await deleteApp(app);}await adminDb.terminate();await deleteAdmin(adminApp);});

test('catalog list query used by restricted UI returns public zero-price records',async()=>{const result=await getDocs(query(collection(viewer,'products'),where('sellingPrice','==',0),where('mrp','==',0)));assert.ok(result.docs.some(d=>d.id==='public'));assert.ok(!result.docs.some(d=>d.id==='legacy'));});
test('restricted catalog user cannot download legacy financial product documents',async()=>{await denied(getDoc(doc(viewer,'products','legacy')));await denied(getDocsFromServer(collection(viewer,'products')));});
test('inactive staff cannot read product or margin data',async()=>{await denied(getDoc(doc(inactive,'products','public')));await denied(getDocs(collection(inactive,'margin_policies')));});
test('margin-only role reads policy but cannot directly write policy, price or catalog',async()=>{await getDocs(collection(margin,'margin_policies'));await denied(setDoc(doc(margin,'margin_policies','store'),{minimum:0}));await denied(setDoc(doc(margin,'retail_prices','public'),{pricePaise:1}));await denied(setDoc(doc(margin,'categories','unauthorized'),{name:'Forbidden',status:'ACTIVE'}));});
test('POS cashier can read margin rules needed at checkout but cannot change them',async()=>{await getDocs(collection(cashier,'margin_policies'));await denied(setDoc(doc(cashier,'margin_policies','store'),{minimum:0,updatedBy:'cashier',updatedAt:'2026-12-16'}));});
test('legacy POS-only role receives the read-only prerequisites required to sell',async()=>{assert.equal((await getDoc(doc(posOnly,'retail_prices','public'))).data().pricePaise,4500);await getDocs(collection(posOnly,'margin_policies'));});
test('catalog permission does not grant policy/retail/cost visibility',async()=>{await denied(getDocs(collection(creator,'margin_policies')));await denied(getDocs(collection(creator,'retail_prices')));await denied(getDocs(collection(creator,'product_costs')));});
test('creator creates category, subcategory, brand and zero-price product through actual uniqueness service',async()=>{
  for(const [name,data]of [['categories',{id:'made-root',name:'Made Root',parentId:null,status:'ACTIVE',createdByUid:'creator'}],['categories',{id:'made-sub',name:'Made Sub',parentId:'made-root',status:'ACTIVE',createdByUid:'creator'}],['brands',{id:'made-brand',name:'Made Brand',origin:'India',categoryId:'made-root',status:'ACTIVE',createdByUid:'creator'}]])await commitUnique(creator,name,data,[{collectionName:name,id:data.id,data}],false);
  const product=zeroProduct('made-product');await commitUnique(creator,'products',product,[{collectionName:'products',id:product.id,data:product},{collectionName:'product_costs',id:product.id,data:{id:product.id,productId:product.id,purchasePrice:0,costPrice:0,marginPercent:0}}],false);
});
test('creator cannot set master selling price, MRP or inline margin policy',async()=>{await denied(updateDoc(doc(creator,'products','made-product'),{sellingPrice:99}));await denied(updateDoc(doc(creator,'products','made-product'),{mrp:99}));await denied(updateDoc(doc(creator,'categories','made-root'),{minimumMargin:1}));});

test('product writes reject malformed SKU and barcode formats',async()=>{
  for(const [id,fields] of [['invalid-sku',{sku:'BAD SKU'}],['invalid-barcode',{barcode:'12A45678'}],['short-barcode',{barcode:'1234567'}]]){
    const product={...zeroProduct(id),...fields};
    await denied(commitUnique(creator,'products',product,[{collectionName:'products',id,data:product}],false));
  }
});
test('same SKU identity cannot be reassigned to a duplicate product',async()=>{const p={...zeroProduct('duplicate'),sku:'SKU-MADE-PRODUCT'};await assert.rejects(commitUnique(creator,'products',p,[{collectionName:'products',id:p.id,data:p}],false),/already exists/);});

for(const [type,collectionName,template]of [['CATEGORY','categories',{parentId:null}],['SUBCATEGORY','categories',{parentId:'root'}],['BRAND','brands',{origin:'India',categoryId:'root'}],['PRODUCT','products',zeroProduct('unused')]])test(`${type} proposal and independent approval retain mirrored summary and identity`,async()=>{
  const id=`proposed-${type.toLowerCase()}`,ticketId=`ticket-${type.toLowerCase()}`;
  const itemData={...template,id,name:`Proposed ${type}`,status:'PENDING_APPROVAL',createdByUid:'maker',...(type==='PRODUCT'?{sku:`SKU-${id.toUpperCase()}`,purchasePrice:0,costPrice:0,marginPercent:0}:{})};
  if(type==='PRODUCT')delete itemData.incomingQty;
  const ticket={id:ticketId,type,title:`New ${type}`,itemData,submittedBy:'Maker',submittedByUid:'maker',submittedAt:'2026-12-09',status:'PENDING'};
  const writes=[{collectionName:'approvals',id:ticketId,data:ticket},{collectionName:'catalog_requests',id:ticketId,data:pendingSummary(ticket)},...(type!=='PRODUCT'?[{collectionName,id,data:itemData}]:[])];
  await commitUnique(maker,collectionName,itemData,writes,false,ticketId);
  const own=writeBatch(maker);own.update(doc(maker,'approvals',ticketId),{status:'APPROVED'});writeSummary(own,maker,{...ticket,status:'APPROVED'});await denied(own.commit());
  const approved={...itemData,status:'ACTIVE'};if(type==='PRODUCT'){delete approved.purchasePrice;delete approved.costPrice;delete approved.marginPercent;}
  const batch=writeBatch(checker);batch.set(doc(checker,collectionName,id),approved,{merge:true});
  if(type==='PRODUCT')batch.set(doc(checker,'product_costs',id),{id,productId:id,purchasePrice:0,costPrice:0,marginPercent:0});
  batch.update(doc(checker,'approvals',ticketId),{status:'APPROVED',approvedBy:'checker',approverName:'Checker',resolvedAt:'2026-12-09'});writeSummary(batch,checker,{...ticket,status:'APPROVED'});await batch.commit();
});
test('supplier creation remains compatible with unique identity transaction',async()=>{const data={id:'supplier',name:'Supplier',status:'ACTIVE',productIds:['public'],gstin:'24AAACN1234F1Z5',email:'supplier@example.com',createdByUid:'creator'};await commitUnique(creator,'suppliers',data,[{collectionName:'suppliers',id:data.id,data}],false);});
test('PR creator can save its normal pending request without financial authority',async()=>{await setDoc(doc(creator,'purchase_requisitions','new-pr'),{id:'new-pr',prNumber:'PR-1',status:'PENDING_APPROVAL',createdByUid:'creator',items:[{productId:'public',requestedQty:20}],totalQty:20});});
test('receiving-only user reads sanitized GRN history but cannot download PO costs',async()=>{await denied(getDoc(doc(receiver,'purchase_orders','open')));const history=await getDocs(collection(receiver,'goods_receipts'));assert.equal(history.docs[0].data().receivedItems[0].unitCost,undefined);});
test('receiving user with full financial visibility can load the exact open-delivery query',async()=>{const result=await getDocs(query(collection(financeReceiver,'purchase_orders'),where('status','in',['ORDERED','PARTIALLY_RECEIVED'])));assert.ok(result.docs.some(d=>d.id==='open'));});
test('batch mutations require a receipt or sale; archives remain owner-only',async()=>{for(const name of ['batch_stock','inventory_costs','sale_costs']){await denied(setDoc(doc(owner,name,'forbidden'),{quantity:10}));}await setDoc(doc(owner,'legacy_financials','backup'),{source:'owner backup'});await denied(getDoc(doc(receiver,'legacy_financials','backup')));await denied(getDoc(doc(receiver,'inventory_costs','forbidden')));});
test('cashier can list own receipts and sessions but not another cashier receipts or private costs',async()=>{await getDocs(query(collection(cashier,'sales'),where('cashierUid','==','cashier')));await getDocs(query(collection(cashier,'held_carts'),where('cashierUid','==','cashier')));await getDocs(query(collection(cashier,'register_sessions'),where('cashierUid','==','cashier')));await denied(getDoc(doc(cashier,'sales','other')));await denied(getDocs(collection(cashier,'inventory_costs')));});
test('cashier cannot fabricate sales or change protected retail price',async()=>{await denied(setDoc(doc(cashier,'sales','fabricated'),{cashierUid:'cashier'}));await denied(setDoc(doc(cashier,'retail_prices','public'),{pricePaise:1}));});
test('owner role editor accepts the full current granular permission list',async()=>{const result=await saveUniqueRole(owner,'full-role',{name:'Full role',permissions:SYSTEM_PERMISSIONS.map(p=>p.id)});assert.equal(result.success,true,String(result.error||''));});
test('normal product identity and category/brand edits remain permitted',async()=>{
  const p={...zeroProduct('made-product'),name:'Renamed Product',updatedAt:'2026-12-09'};
  await commitUnique(creator,'products',p,[{collectionName:'products',id:p.id,data:{name:p.name,updatedAt:p.updatedAt},merge:true}],false);
  const category={id:'made-root',name:'Renamed Category',status:'ACTIVE',parentId:null,createdByUid:'creator'};
  await commitUnique(creator,'categories',category,[{collectionName:'categories',id:category.id,data:{name:category.name},merge:true}],false);
  const brand={id:'made-brand',name:'Renamed Brand',status:'ACTIVE',origin:'India',createdByUid:'creator'};
  await commitUnique(creator,'brands',brand,[{collectionName:'brands',id:brand.id,data:{name:brand.name},merge:true}],false);
});
test('receiving alone must not grant purchase-cost editing authority',async()=>{await denied(setDoc(doc(receiver,'product_costs','public'),{id:'public',productId:'public',purchasePrice:1,costPrice:1}));});
test('explicit deactivation wins over a stale legacy active flag in rules and gateway',async()=>{await denied(getDocs(collection(legacyDisabled,'margin_policies')));await assert.rejects(handleInventoryAction(adminDb,'legacy-disabled',{action:'setPolicy',scope:'store',minimum:0}),/inactive/);});
test('receiver cannot bypass trusted quantity validation with direct stock, PO or GRN writes',async()=>{
  await denied(updateDoc(doc(receiver,'products','public'),{stockQuantity:900,incomingQty:0}));
  await denied(updateDoc(doc(receiver,'purchase_orders','open'),{status:'COMPLETED',items:[],totalReceivedQty:30,lastReceivedAt:'2026-12-09',lastInvoiceNumber:'FAKE'}));
  await denied(setDoc(doc(receiver,'goods_receipts','fabricated'),{grnNumber:'FAKE',poId:'open',receivedByUid:'receiver',receivedItems:[{productId:'public',receivedQty:900}],status:'VERIFIED'}));
});
test('ordinary purchasing cannot fabricate a PO instead of using validated gateway',async()=>{const buyerClient=client('buyer');await denied(setDoc(doc(buyerClient,'purchase_orders','fabricated'),{poNumber:'FAKE',supplierId:'supplier',createdByUid:'buyer',items:[],status:'PENDING_APPROVAL'}));});
test('catalog creation cannot invent a purchase cost or reset a received cost',async()=>{await denied(setDoc(doc(creator,'product_costs','made-product'),{purchasePrice:5}));await denied(setDoc(doc(creator,'product_costs','public'),{purchasePrice:0,costPrice:0,marginPercent:0}));});
test('manager proposes a staff profile; independent checker approves it',async()=>{
  const profile={name:'New Staff',email:'newstaff@example.com',roleId:'role_viewer',storeId,isActive:false,status:'PENDING_APPROVAL',createdByUid:'manager',createdAt:'2026-12-09'};
  const saved=await saveStaffProfile(manager,'new-staff',profile);assert.equal(saved.success,true,String(saved.error||''));
  const ticket={id:'staff-ticket',type:'USER',title:'New Staff',itemData:{id:'new-staff',uid:'new-staff',...profile},submittedByUid:'manager',status:'PENDING'};
  await setDoc(doc(manager,'approvals',ticket.id),ticket);
  const self=writeBatch(manager);self.update(doc(manager,'users','new-staff'),{isActive:true,status:'ACTIVE',updatedAt:'2026-12-09'});self.update(doc(manager,'approvals',ticket.id),{status:'APPROVED'});await denied(self.commit());
  const approve=writeBatch(checker);approve.update(doc(checker,'users','new-staff'),{isActive:true,status:'ACTIVE',updatedAt:'2026-12-09'});approve.update(doc(checker,'approvals',ticket.id),{status:'APPROVED',approvedBy:'checker',approverName:'Checker',resolvedAt:'2026-12-09'});await approve.commit();
});
test('role proposal and independent approval keep critical margin authority owner-only',async()=>{
  const ticket={id:'role-ticket',type:'ROLE',title:'Role proposal',itemData:{name:'Basic reader',description:'Read only',permissions:['categories_view']},submittedByUid:'manager',status:'PENDING'};await setDoc(doc(manager,'approvals',ticket.id),ticket);
  const batch=writeBatch(checker);reserveRoleInBatch(batch,checker,'role-approved',ticket.itemData);batch.set(doc(checker,'role_usage','role-approved'),{count:0});batch.set(doc(checker,'roles','role-approved'),{id:'role-approved',name:'Basic reader',description:'Read only',permissions:ticket.itemData.permissions,isSystem:false,approvalId:ticket.id,createdAt:'2026-12-09'});batch.update(doc(checker,'approvals',ticket.id),{status:'APPROVED',approvedBy:'checker',resolvedAt:'2026-12-09'});await batch.commit();
  const critical={...ticket,id:'margin-role-ticket',itemData:{name:'Margin administrator',permissions:['margin_manage','products_view']}};await seed(`approvals/${critical.id}`,critical);
  const forbidden=writeBatch(checker);forbidden.set(doc(checker,'roles','role-critical'),{name:'Margin administrator',permissions:critical.itemData.permissions,approvalId:critical.id,isSystem:false});forbidden.update(doc(checker,'approvals',critical.id),{status:'APPROVED'});await denied(forbidden.commit());
});
test('actual Firestore gateway runs PR → PO → GRN → pricing → checkout without client financial writes',async()=>{
  await seed(`store_memberships/checker`,{storeId,isActive:true,status:'ACTIVE',roleId:'role_checker'});
  await adminDb.doc(`stores/${storeId}/roles/role_checker`).update({permissions:['products_approve','products_view','categories_approve','categories_view','subcategories_approve','subcategories_view','brands_approve','brands_view','approve_staff','approve_roles','pr_approve','po_approve','products_view_cost','pricing_approve','selling_price_view','mrp_view','margin_view']});
  await seed('margin_policy_versions/__epoch',{version:'v1'});
  const checkerGateway=createSparkGateway(checker,()=> 'checker');
  await seed('purchase_requisitions/pilot',{id:'pilot',prNumber:'PR-PILOT',status:'PENDING_APPROVAL',createdByUid:'creator',items:[{productId:'public',productName:'Test public',requestedQty:25}],totalQty:25});
  await seed('suppliers/supplier',{id:'supplier',name:'Supplier',status:'ACTIVE',productIds:['public'],gstin:'24AAACN1234F1Z5'});
  await seed('users/browser-buyer',{name:'Browser buyer',email:'browser-buyer@example.com',roleId:'role_buyer',isActive:true,status:'ACTIVE'});
  const scoped=tenantDatabase(adminDb,storeId);
  await checkerGateway({action:'reviewPR',prId:'pilot',decision:'APPROVE'});
  const buyerGateway=createSparkGateway(client('browser-buyer'),()=> 'browser-buyer');
  const po=await buyerGateway({action:'createPO',operationId:'pilot-po',order:{prId:'pilot',supplierId:'supplier',items:[{productId:'public',productName:'Test public',orderQty:25,unitCost:40}]}});
  await checkerGateway({action:'reviewPO',poId:po.item.id,decision:'APPROVE'});
  await createSparkGateway(margin,()=> 'margin')({action:'setPolicy',scope:'product_public',minimum:15});
  const receiving={action:'receive',operationId:'pilot-grn',poId:po.item.id,invoiceNumber:'INV-PILOT',invoiceDate:'2026-12-09',receivedItems:[{productId:'public',receivedQty:20,damagedQty:5,rejectionReason:'Broken packaging',expiryGroups:[{quantity:10,mrp:50,expiryDate:'2030-06-01'},{quantity:10,mrp:55,expiryDate:'2030-08-01'}]}]};
  const receiverGateway=createSparkGateway(financeReceiver,()=> 'financeReceiver');
  await receiverGateway(receiving);await receiverGateway(receiving);
  const projected=await handleInventoryAction(tenantDatabase(adminDb,storeId),'receiver',{action:'receivingData'});assert.ok(!JSON.stringify(projected).includes('unitCost'));assert.ok(!JSON.stringify(projected).includes('purchasePrice'));
  const batches=(await adminDb.doc(`stores/${storeId}/receipt_stock/public`).get()).data();assert.equal(batches.quantity,20);assert.equal(Object.keys(batches.layers).length,2);
  await checkerGateway({action:'setPrice',productId:'public',price:48,expectedVersion:1});
  const cashierGateway=createSparkGateway(posOnly,()=>'pos-only');
  await cashierGateway({action:'openRegister',operationId:'pilot-open',openingPaise:50000,registerName:'Pilot'},'sales');
  const sale=await cashierGateway({action:'checkout',operationId:'pilot-sale',lines:[{productId:'public',quantity:12,expectedPricePaise:4800,unitPricePaise:4800,discountPaise:0}],payment:{cashPaise:57600,cashTenderedPaise:60000}},'sales');
  assert.equal(sale.sale.totalPaise,57600);assert.deepEqual(sale.sale.lines[0].batchAllocations.map(a=>a.quantity),[10,2]);
  assert.equal((await adminDb.doc(`stores/${storeId}/products/public`).get()).data().stockQuantity,8);assert.equal((await adminDb.doc(`stores/${storeId}/products/stocked`).get()).data().stockQuantity,23);
  assert.equal((await getDoc(doc(posOnly,'sales',sale.saleId))).data().totalPaise,57600);await denied(getDoc(doc(posOnly,'sale_costs',sale.saleId)));
});
test('role permission edits still require a separate checker and approval pointer',async()=>{
  const ticket={id:'role-edit-ticket',type:'ROLE_EDIT',title:'Role edit',itemData:{roleId:'role-approved',name:'Basic reader',description:'Updated',permissions:['products_view','brands_view'],oldPermissions:['products_view']},submittedByUid:'manager',status:'PENDING'};await setDoc(doc(manager,'approvals',ticket.id),ticket);
  const approve=writeBatch(checker);reserveRoleInBatch(approve,checker,'role-approved',ticket.itemData);approve.set(doc(checker,'roles','role-approved'),{name:'Basic reader',description:'Updated',permissions:ticket.itemData.permissions,approvalId:ticket.id,updatedAt:'2026-12-09'},{merge:true});approve.update(doc(checker,'approvals',ticket.id),{status:'APPROVED',approvedBy:'checker',resolvedAt:'2026-12-09'});await approve.commit();
});
test('stock adjustment transaction still updates quantity and ledger',async()=>{
  await runTransaction(creator,async tx=>{const ref=doc(creator,'products','stocked'),snap=await tx.get(ref);tx.update(ref,{stockQuantity:snap.data().stockQuantity+1,lastStockOperation:{id:'adjustment',type:'ADJUSTMENT',deltaQuantity:1}});tx.set(doc(creator,'stock_movements','adjustment'),{id:'adjustment',productId:'stocked',productName:'Stocked',deltaQuantity:1,balanceAfter:24,type:'ADJUST_ADD',reason:'Count correction',referenceId:'ADJ-1',userId:'creator',userName:'Creator',createdAt:'2026-12-09'});});
  assert.equal((await getDoc(doc(creator,'products','stocked'))).data().stockQuantity,24);
});
test('POS cashier completes an atomic sale under Spark rules',async()=>{
  const uid='pos-only',saleId=`${uid}_pos-rule-smoke-1`,sessionId=`${uid}_pos-rule-session`;
  const now=new Date().toISOString(),epoch='smoke-epoch',shard='3';
  await seed(`margin_policy_versions/__epoch`,{version:epoch,configured:false,scopeChanges:{},changedScope:''});
  await seed('margin_policy_versions/store',{version:'smoke-policy',configured:true});
  const products=Array.from({length:3},(_,index)=>({productId:`pos-rule-smoke-${index}`,batchId:`smoke-batch-${index}`,layerId:`smoke-layer-${index}`}));
  const guardProducts={};
  for(const [index,{productId,batchId,layerId}] of products.entries()){
    const product={...zeroProduct(productId),stockQuantity:22,legacyCatalogField:'kept'};
    if(index===0){delete product.mrp;delete product.sellingPrice;}
    await seed(`products/${productId}`,product);
    await seed(`retail_prices/${productId}`,{pricePaise:4500,version:1});
    await seed(`batch_stock/${productId}`,{productId,groups:{[batchId]:{id:batchId,quantity:22}},quantity:22,lastOperation:{type:'GRN',id:'old-grn'},updatedAt:now});
    await seed(`receipt_stock/${productId}`,{productId,layers:{[layerId]:{batchId,quantity:22}},quantity:22,lastOperation:{type:'GRN',id:'old-grn'},updatedAt:now});
    guardProducts[productId]={pricePaise:4500,priceVersion:'v1',epoch,scopeIndexed:true,categoryId:'root',departmentId:'root',scopeRoot:'root',isSubcategory:false,layers:{[layerId]:{status:'READY',batchId,priceVersion:'v1',epoch,policyScope:'store',policyStamp:'store:smoke-policy',expiresAt:Date.now()+3600000,minimumSalePricePaise:4000}}};
  }
  await seed(`spark_sale_guards/${shard}`,{products:guardProducts});
  await seed(`register_sessions/${sessionId}`,{id:sessionId,cashierUid:uid,status:'OPEN',openingPaise:50000,cashSalesPaise:0,cashRefundsPaise:0,cashInPaise:0,cashOutPaise:0});
  const lines=products.map(({productId,batchId,layerId})=>({productId,quantityMilli:1000,basePricePaise:4500,unitPricePaise:4500,discountPaise:0,grossPaise:4500,totalPaise:4500,batchAllocations:[{layerId,batchId,quantity:1}]}));
  const makeSaleBatch=(cashPaise,electronicPaise)=>{
  const batch=writeBatch(posOnly);
  for(let index=0;index<products.length;index++){
    const {productId,batchId,layerId}=products[index];
    batch.update(doc(posOnly,'products',productId),{stockQuantity:21,lastStockOperation:{type:'SALE',id:saleId}});
    batch.update(doc(posOnly,'batch_stock',productId),{quantity:21,groups:{[batchId]:{id:batchId,quantity:21}},lastOperation:{type:'SALE',id:saleId},updatedAt:now});
    batch.update(doc(posOnly,'receipt_stock',productId),{quantity:21,layers:{[layerId]:{batchId,quantity:21}},lastOperation:{type:'SALE',id:saleId},updatedAt:now});
  }
  batch.set(doc(posOnly,'sales',saleId),{id:saleId,number:'SALE-2026-000003',cashierUid:uid,sessionId,productIds:products.map(item=>item.productId),lineByProduct:Object.fromEntries(lines.map(line=>[line.productId,line])),lines,totalPaise:13500,payment:{cashPaise,electronicPaise},status:'COMPLETED',createdAt:now});
  for(const line of lines)batch.set(doc(posOnly,'sale_items',`${saleId}_${line.productId}`),{saleId,productId:line.productId,line});
  batch.update(doc(posOnly,'register_sessions',sessionId),{cashSalesPaise:cashPaise,lastOperation:{type:'SALE',id:saleId}});
  return batch;};
  await denied(makeSaleBatch(-100,13600).commit());
  await makeSaleBatch(13500,0).commit();
  await setDoc(doc(posOnly,'sale_costs',saleId),{allocations:Object.fromEntries(products.map(({productId,batchId,layerId})=>[productId,[{layerId,batchId,quantity:1}]]))});
  for(let index=0;index<products.length;index++){
    const {productId}=products[index];
    await setDoc(doc(posOnly,'stock_movements',`${saleId}_${productId}`),{id:`${saleId}_${productId}`,productId,productName:'Smoke product',deltaQuantity:-1,balanceAfter:21,type:'SALE',reason:`Sale ${saleId}`,referenceId:saleId,userId:uid,userName:'Cashier',createdAt:now});
    assert.equal((await getDoc(doc(posOnly,'products',productId))).data().stockQuantity,21);
  }
  assert.equal((await getDoc(doc(posOnly,'sales',saleId))).data().totalPaise,13500);
  await updateDoc(doc(owner,'products',products[0].productId),{name:'Legacy product updated',updatedAt:now});
  const edited=await getDoc(doc(owner,'products',products[0].productId));
  assert.equal(edited.data().name,'Legacy product updated');
  assert.equal(edited.data().legacyCatalogField,'kept');
  // A sale marker is retained on the product document. It must not prevent
  // the store owner from archiving that product later.
  await updateDoc(doc(owner,'products',products[0].productId),{status:'ARCHIVED',updatedAt:now});
  assert.equal((await getDoc(doc(owner,'products',products[0].productId))).data().status,'ARCHIVED');
});

test('sales and held bills cannot expose retail prices without explicit visibility permission',async()=>{
  await seed('users/no-price',{name:'No price',roleId:'role_no-price',isActive:true});await seed('roles/role_no-price',{name:'No price',permissions:['products_view']});await seed('held_carts/no-price',{cashierUid:'no-price',lines:[{unitPricePaise:4500}]});
  const db=client('no-price');await denied(getDocs(collection(db,'sales')));await denied(getDoc(doc(db,'held_carts','no-price')));
});

test('owner cannot bypass role name, description or empty-permission bounds',async()=>{
  await denied(setDoc(doc(owner,'roles','oversized-role'),{name:'R'.repeat(41),permissions:['brands_view']}));
  await denied(setDoc(doc(owner,'roles','oversized-description'),{name:'Valid',description:'D'.repeat(201),permissions:['brands_view']}));
  await denied(setDoc(doc(owner,'roles','empty-role'),{name:'Valid',permissions:[]}));
});
test('owner catalog writes enforce text and stock bounds too',async()=>{
  const category={id:'too-long-category',name:'C'.repeat(51),parentId:null,status:'ACTIVE'};
  await assert.rejects(commitUnique(owner,'categories',category,[{collectionName:'categories',id:category.id,data:category}],true),e=>e.code==='permission-denied');
  await denied(updateDoc(doc(owner,'products','public'),{stockQuantity:100001}));
});

test('role identities reject competing names and permission sets, and assigned roles cannot be deleted',async()=>{
 const p={name:'Unique role',permissions:['brands_view','stock_ledger_view']};
 const saved=await saveUniqueRole(owner,'unique-role',p);assert.equal(saved.success,true,String(saved.error||''));
 assert.equal((await saveUniqueRole(owner,'same-name',{...p,name:'UNIQUE ROLE',permissions:['pr_view']})).success,false);
 assert.equal((await saveUniqueRole(owner,'same-permissions',{...p,name:'Another role'})).success,false);
 await denied(setDoc(doc(owner,'roles','raw-duplicate'),p));
 assert.equal((await saveStaffProfile(owner,'assigned',{name:'Assigned',email:'assigned@example.com',roleId:'unique-role',storeId,isActive:true,status:'ACTIVE'})).success,true);
 const deletion=writeBatch(owner);deletion.delete(doc(owner,'roles','unique-role'));await denied(deletion.commit());
 assert.equal((await deleteStaffProfile(owner,'assigned')).success,true);
 const empty=writeBatch(owner);empty.delete(doc(owner,'roles','unique-role'));await empty.commit();
});

test('supplier phone, GST and address have backend limits for the owner too',async()=>{
 for(const bad of [{phone:'+91987654321'},{gstin:'24AAACN1234F1Z'},{address:'A'.repeat(251)}])await denied(updateDoc(doc(owner,'suppliers','supplier'),bad));
 await updateDoc(doc(owner,'suppliers','supplier'),{phone:'+919876543210',gstin:'24AAACN1234F1Z5',address:'Valid address'});
});

test('platform onboarding can atomically create a store and its first admin',async()=>{
 const platform=client('platform-admin');
 // Legacy platform admins created before isActive was introduced remain
 // authorized; an explicit isActive:false still disables them.
 await seed('users/platform-admin',{name:'Platform Admin',email:'platform@example.com',accountType:'SUPER_ADMIN'});
 const store='onboarding-rules-regression',adminUid='onboarded-admin',timestamp='2026-12-17T00:00:00.000Z';
 const role={id:'role_admin',name:'Store Admin',description:'Administrator for this store only',isSystem:true,permissions:SYSTEM_PERMISSIONS.map(permission=>permission.id)};
 const profile={name:'Store Admin',email:'new-admin@example.com',roleId:'role_admin',storeId:store,isActive:true,status:'ACTIVE',emailVerificationRequired:true,createdBy:'Platform Admin',createdByUid:'platform-admin',createdAt:timestamp};
 const batch=writeBatch(platform);
 batch.set(firestoreDoc(platform,'stores',store),{name:'Regression Store',status:'ACTIVE',initialMinimumMargin:5,createdAt:timestamp,createdByUid:'platform-admin'});
 batch.set(firestoreDoc(platform,'stores',store,'margin_policies','store'),{minimum:5,updatedBy:'platform-admin',updatedAt:timestamp});
 batch.set(firestoreDoc(platform,'stores',store,'margin_policy_versions','store'),{version:timestamp,configured:true});
 batch.set(firestoreDoc(platform,'stores',store,'margin_policy_versions','__epoch'),{version:timestamp,configured:false});
 batch.set(firestoreDoc(platform,'store_accounts',store),{contactName:'Store Admin',contactEmail:'new-admin@example.com',contactPhone:'',businessType:'',shopProfile:{legalName:'',email:'new-admin@example.com',phone:'',address:'',gstin:''},onboardingStatus:'IN_PROGRESS',notes:'',createdAt:timestamp,updatedAt:timestamp});
 batch.set(firestoreDoc(platform,'stores',store,'roles',role.id),role);
 batch.set(firestoreDoc(platform,'stores',store,'role_usage',role.id),{count:1,lastUserId:adminUid});
 for(const key of roleIdentityKeys(role))batch.set(firestoreDoc(platform,'stores',store,'role_keys',key),{roleId:role.id});
 batch.set(firestoreDoc(platform,'users',adminUid),profile);
 batch.set(firestoreDoc(platform,'store_memberships',adminUid),{storeId:store,roleId:role.id,isActive:true,status:'ACTIVE',updatedAt:timestamp});
 await batch.commit();

 await seed('users/disabled-platform',{name:'Disabled Platform Admin',email:'disabled@example.com',accountType:'SUPER_ADMIN',isActive:false});
 await denied(getDocs(collection(client('disabled-platform'),'stores')));
});

test('platform directory reads profiles and roles while store staff cannot list other stores', async () => {
  await seed('users/platform-admin', { name: 'Platform Admin', accountType: 'SUPER_ADMIN', isActive: true });
  const platform = client('platform-admin');
  const profiles = await getDocsFromServer(collection(platform, 'users'));
  assert.ok(profiles.docs.some(item => item.id === 'owner'));
  assert.equal((await getDoc(doc(platform, 'roles', 'role_viewer'))).data().name, 'viewer');
  await denied(getDocsFromServer(collection(viewer, 'users')));
  await denied(getDoc(doc(viewer, 'users', 'platform-admin')));
});
test('brand category references reject missing, subcategory and mismatched product categories',async()=>{
  await seed('categories/other-root',{id:'other-root',name:'Other root',parentId:null,status:'ACTIVE'});
  await seed('categories/child',{id:'child',name:'Child',parentId:'root',status:'ACTIVE'});
  const writeBrand=(id,categoryId)=>{const data={id,name:id,categoryId,status:'ACTIVE',createdByUid:'creator'};return commitUnique(creator,'brands',data,[{collectionName:'brands',id,data}],false);};
  await denied(writeBrand('missing-category','missing'));
  await denied(writeBrand('child-category','child'));
  await writeBrand('linked-brand','root');
  const data={...zeroProduct('mismatched-brand'),brand:'linked-brand',brandId:'linked-brand',categoryId:'other-root',departmentId:'other-root'};
  await denied(commitUnique(creator,'products',data,[{collectionName:'products',id:data.id,data},{collectionName:'product_costs',id:data.id,data:{id:data.id,productId:data.id,purchasePrice:0,costPrice:0,marginPercent:0}}],false));
  const multi={id:'multi-brand',name:'Multi Brand',categoryId:'root',categoryIds:['root','other-root'],status:'ACTIVE',createdByUid:'creator'};
  await commitUnique(creator,'brands',multi,[{collectionName:'brands',id:multi.id,data:multi}],false);
  const linked={...zeroProduct('multi-product'),brand:multi.name,brandId:multi.id,categoryId:'other-root',departmentId:'other-root'};
  await commitUnique(creator,'products',linked,[{collectionName:'products',id:linked.id,data:linked},{collectionName:'product_costs',id:linked.id,data:{id:linked.id,productId:linked.id,purchasePrice:0,costPrice:0,marginPercent:0}}],false);
  await denied(setDoc(doc(creator,'brands','invalid-multi'),{...multi,id:'invalid-multi',name:'Invalid Multi',categoryIds:['root','child']}));
  const ids=['root','other-root',...Array.from({length:1},(_,i)=>'multi-root-'+i)];
  for(const id of ids.slice(2)) await seed('categories/'+id,{id,name:id,parentId:null,status:'ACTIVE'});
  const eight={...multi,id:'three-brand',name:'Three Brand',categoryIds:ids};
  await commitUnique(creator,'brands',eight,[{collectionName:'brands',id:eight.id,data:eight}],false);
});

test('multi-category brand proposal can be independently approved',async()=>{
  await seed('categories/multi-root',{id:'multi-root',name:'Multi Root',parentId:null,status:'ACTIVE'});
  const itemData={id:'multi-proposal',name:'Multi Proposal',categoryId:'root',categoryIds:['root','multi-root'],status:'PENDING_APPROVAL',createdByUid:'maker'};
  const ticket={id:'multi-ticket',type:'BRAND',title:'New brand',itemData,submittedBy:'Maker',submittedByUid:'maker',submittedAt:'2026-12-09',status:'PENDING'};
  await commitUnique(maker,'brands',itemData,[{collectionName:'brands',id:itemData.id,data:itemData},{collectionName:'approvals',id:ticket.id,data:ticket},{collectionName:'catalog_requests',id:ticket.id,data:pendingSummary(ticket)}],false,ticket.id);
  const batch=writeBatch(checker);
  batch.set(doc(checker,'brands',itemData.id),{...itemData,status:'ACTIVE'},{merge:true});
  batch.update(doc(checker,'approvals',ticket.id),{status:'APPROVED',approvedBy:'checker',approverName:'Checker',resolvedAt:'2026-12-09'});
  writeSummary(batch,checker,{...ticket,status:'APPROVED'});
  await batch.commit();
});

test('register opening rejects fabricated balances and unlinked ledger entries',async()=>{
  const batch=writeBatch(cashier), session='cashier_invalid_open';
  batch.set(doc(cashier,'register_sessions',session),{id:session,cashierUid:'cashier',status:'OPEN',openingPaise:0,cashSalesPaise:-100,cashRefundsPaise:0,cashInPaise:0,cashOutPaise:0});
  batch.set(doc(cashier,'register_owners','cashier'),{sessionId:session});
  await denied(batch.commit());
  for(const type of ['SALE','PURCHASE_INWARD']){
    await denied(setDoc(doc(cashier,'stock_movements','fake-'+type),{id:'fake-'+type,productId:'public',deltaQuantity:-1,balanceAfter:22,type,referenceId:'missing',userId:'cashier',receiptId:'missing'}));
  }
});

test('trusted checkout rejects over eight products and preserves receipt stock and store identity',async()=>{
  const db=tenantDatabase(adminDb,storeId);
  if(!(await db.doc('margin_policy_versions/__epoch').get()).exists)await seed('margin_policy_versions/__epoch',{version:'bulk-epoch'});
  const epoch=(await db.doc('margin_policy_versions/__epoch').get()).data().version;
  const guards={}, lines=[];
  for(let i=0;i<105;i++){
    const id='big-'+i, batchId='batch-'+i, layerId='layer-'+i, now='2026-12-01T00:00:00.000Z';
    await seed('products/'+id,{...zeroProduct(id),stockQuantity:10});
    await seed('retail_prices/'+id,{pricePaise:4500,version:'v1'});
    await seed('pricing_versions/'+id,{version:'v1'});
    await seed('batch_stock/'+id,{productId:id,quantity:10,groups:{[batchId]:{id:batchId,quantity:10}}});
    await seed('batch_labels/'+id,{productId:id,groups:{[batchId]:{id:batchId,batchNumber:'B'+i,mrpPaise:5000,expiryDate:'2099-12-31'}}});
    await seed('receipt_stock/'+id,{productId:id,quantity:10,layers:{[layerId]:{batchId,quantity:10,receivedAt:now,expiryDate:'2099-12-31',costSource:'EXISTING_STOCK_SETUP'}}});
    await seed('product_costs/'+id,{openingCosts:{[layerId]:{unitCostPaise:4000}}});
    (guards[guardShard(id)]??={})[id]={epoch,priceVersion:'v1',scopeIndexed:true,layers:{[layerId]:{status:'READY',batchId,epoch,priceVersion:'v1',expiresAt:Date.now()+3600000,minimumSalePricePaise:4400}}};
    lines.push({productId:id,quantity:1,expectedPricePaise:4500,unitPricePaise:4500,discountPaise:0});
  }
  for(const [shard,products] of Object.entries(guards))await seed('spark_sale_guards/'+shard,{products});
  await seed('register_sessions/pos-only_big',{id:'pos-only_big',cashierUid:'pos-only',status:'OPEN',openingPaise:0,cashSalesPaise:0,cashRefundsPaise:0,cashInPaise:0,cashOutPaise:0});
  await seed('register_owners/pos-only',{sessionId:'pos-only_big'});
  const oversized={action:'checkout',operationId:'oversized-sale',lines,payment:{cashPaise:472500,cashTenderedPaise:472500}};
  await assert.rejects(handleLargeCheckout(db,'pos-only',oversized),/at most 8/);
  const request={action:'checkout',operationId:'big-sale',lines:lines.slice(0,8),payment:{cashPaise:36000,cashTenderedPaise:36000}};
  const result=await handleLargeCheckout(db,'pos-only',request);
  assert.equal(result.sale.lines.length,8);
  assert.equal(result.sale.shop.name,'Rules test store');
  for(const [index,line] of lines.entries()){
    assert.equal((await db.doc('receipt_stock/'+line.productId).get()).data().quantity,index<8?9:10);
    assert.equal((await db.doc('products/'+line.productId).get()).data().stockQuantity,index<8?9:10);
  }
  assert.equal((await handleLargeCheckout(db,'pos-only',request)).saleId,result.saleId);
});
