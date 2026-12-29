import test,{before,after}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{initializeApp,deleteApp}from'firebase/app';import{getFirestore,connectFirestoreEmulator,writeBatch,setDoc,getDoc,getDocs,collection as firestoreCollection,terminate,onSnapshot,query,where}from'firebase/firestore';
import{setTenantProfile,tenantCollection,tenantDoc}from'../src/services/tenantFirestore.js';
import {initializeApp as initializeAdmin,deleteApp as deleteAdmin} from 'firebase-admin/app';
import {getFirestore as getAdminFirestore} from 'firebase-admin/firestore';
import {tenantDatabase} from '../functions/tenantDb.js';
import {handleLargeCheckout} from '../functions/largeCheckout.js';
import {watchStockInputs,projectAvailability} from '../src/services/liveInventory.js';
import{createSparkGateway}from'../src/services/sparkGateway.js';
import {saveStockAdjustment,saveMultiStockAdjustment} from '../src/services/stockAdjustmentStore.js';
const project='demo-pulsestore-rules',host=process.env.FIRESTORE_EMULATOR_HOST||'127.0.0.1:8185',storeId='spark-test-store',clients={};
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw new Error('Tests require a local emulator.');
process.env.FIRESTORE_EMULATOR_HOST=host;
const adminApp=initializeAdmin({projectId:project},'spark-test-admin'),adminDb=getAdminFirestore(adminApp);
setTenantProfile({storeId});
const doc=(parent,...parts)=>tenantDoc(parent,...parts);
const collection=(parent,...parts)=>tenantCollection(parent,...parts);
const tenantPath=path=>{const[root]=path.split('/');return['users','stores','store_accounts','store_memberships'].includes(root)||path.startsWith('stores/')?path:`stores/${storeId}/${path}`;};
const roles={adjuster:['stock_adjust','stock_view','products_view','products_view_cost','mrp_view','mrp_record'],spotter:['spot_purchase','products_view_cost','mrp_record','mrp_view','products_view','selling_price_view'],pricingViewer:['products_view','pricing_view'],owner:[],requester:['pr_create','pr_view','products_view'],buyer:['po_create','purchases_view','products_view_cost','products_view'],checker:['pr_approve','pr_view','po_approve','purchases_view','products_view_cost','products_view'],receiver:['grn_create','grn_view','mrp_record','mrp_view','products_view_cost'],pricer:['pricing_request','pricing_approve','products_view_cost','margin_view','mrp_view','selling_price_view','products_view'],cashier:['pos_billing','stock_view','products_view','selling_price_view','mrp_view','sales_returns','sales_view'],margin:['margin_manage','products_view','categories_view'],viewer:['products_view','stock_view']};
for(const uid of Object.keys(roles)){const app=initializeApp({projectId:project,apiKey:'demo'},`spark-${uid}`),db=getFirestore(app),[hostname,port]=host.split(':');connectFirestoreEmulator(db,hostname,Number(port),{mockUserToken:{sub:uid}});clients[uid]={app,db,invoke:createSparkGateway(db,()=>uid)};}
function val(v){if(v===null)return{nullValue:null};if(Array.isArray(v))return{arrayValue:{values:v.map(val)}};if(typeof v==='object')return{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,v])=>[k,val(v)]))}};if(typeof v==='number')return{integerValue:String(v)};if(typeof v==='boolean')return{booleanValue:v};return{stringValue:v};}
async function seed(path,data){path=tenantPath(path);const r=await fetch(`http://${host}/v1/projects/${project}/databases/(default)/documents/${path}`,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,val(v)]))})});assert.equal(r.status,200,await r.text());}
before(async()=>{const content=await readFile('firestore.rules','utf8');const r=await fetch(`http://${host}/emulator/v1/projects/${project}:securityRules`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:{files:[{name:'firestore.rules',content}]}})});assert.equal(r.status,200,await r.text());await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`,{method:'DELETE'});
await seed(`stores/${storeId}`,{name:'Spark test store',status:'ACTIVE'});
for(const[uid,permissions]of Object.entries(roles)){const roleId=uid==='owner'?'role_admin':`r_${uid}`;await seed(`roles/${roleId}`,{name:uid,permissions});await seed(`users/${uid}`,{name:uid,roleId,isActive:true,status:'ACTIVE',storeId});}
await seed('margin_policy_versions/__epoch',{version:'v1'});
await seed('categories/root',{id:'root',name:'Root',status:'ACTIVE'});await seed('products/water',{id:'water',name:'Water',sku:'WATER',unit:'pcs',categoryId:'root',departmentId:'root',mrp:0,sellingPrice:0,status:'ACTIVE',stockQuantity:0,incomingQty:0,stockRotation:'FEFO',returnable:true,gstPercent:0});await seed('products/legacy',{id:'legacy',name:'Legacy',categoryId:'root',departmentId:'root',mrp:0,sellingPrice:0,status:'ACTIVE',stockQuantity:23,incomingQty:0});await seed('suppliers/supplier',{id:'supplier',name:'Supplier',status:'ACTIVE',productIds:['water']});await seed('retail_prices/water',{pricePaise:4500,version:1,approvedBy:'owner',updatedAt:'2026-12-09',history:[]});await seed('pricing_versions/water',{version:1,updatedAt:'2026-12-09'});
});
after(async()=>{for(const{app,db}of Object.values(clients)){await terminate(db);await deleteApp(app);}await deleteAdmin(adminApp);});
const invoke=(uid,data,kind)=>clients[uid].invoke(data,kind);
let poId;
test('held bill creates from a missing draft, updates safely, and never deducts stock',async()=>{
 const db=clients.cashier.db,request={action:'holdCart',operationId:'hold-first',label:'Counter draft',customer:'Walk in',lines:[{productId:'water',quantity:2,expectedPricePaise:4500,unitPricePaise:4500,discountPaise:0}]};
 const before=(await getDoc(doc(clients.owner.db,'products','water'))).data().stockQuantity;
 const saved=await invoke('cashier',request,'sales');assert.equal(saved.holdId,'hold-first');
 const first=(await getDoc(doc(db,'held_carts',saved.holdId))).data();assert.equal(first.lines[0].quantityMilli,2000);assert.equal(first.revision,request.operationId);
 const changed={...request,operationId:'hold-update',holdId:saved.holdId,holdRevision:first.revision,lines:[{...request.lines[0],quantity:3}]};
 await invoke('cashier',changed,'sales');await invoke('cashier',changed,'sales');
 assert.equal((await getDoc(doc(db,'held_carts',saved.holdId))).data().lines[0].quantityMilli,3000);
 await assert.rejects(invoke('cashier',{...changed,operationId:'hold-stale',holdRevision:first.revision},'sales'),/changed in another tab/);
 await assert.rejects(getDoc(doc(clients.owner.db,'held_carts',saved.holdId)));
 await assert.rejects(setDoc(doc(clients.owner.db,'held_carts',saved.holdId),{...first,cashierUid:'owner'}));
 await assert.rejects(getDoc(doc(clients.receiver.db,'held_carts','not-created')));
 const own=await invoke('owner',{...request,operationId:'owner-hold'},'sales');
 await invoke('owner',{action:'discardHold',operationId:'owner-discard',holdId:own.holdId},'sales');
 assert.equal((await getDoc(doc(clients.owner.db,'held_carts',own.holdId))).exists(),false);
 assert.equal((await getDoc(doc(clients.owner.db,'products','water'))).data().stockQuantity,before);
});
test('Spark owner and delegated margin authority save policies directly; catalog data unchanged',async()=>{await invoke('owner',{action:'setPolicy',scope:'store',minimum:8});await invoke('margin',{action:'setPolicy',scope:'product_water',minimum:15});assert.equal((await getDoc(doc(clients.owner.db,'margin_policies','store'))).data().minimum,8);assert.equal((await getDoc(doc(clients.owner.db,'products','legacy'))).data().stockQuantity,23);await assert.rejects(invoke('requester',{action:'setPolicy',scope:'store',minimum:0}));});
test('Spark PR and supplier PO creation and independent approval need no function',async()=>{await setDoc(doc(clients.requester.db,'purchase_requisitions','pr1'),{id:'pr1',prNumber:'PR-1',status:'PENDING_APPROVAL',createdByUid:'requester',items:[{productId:'water',productName:'Water',requestedQty:25}],totalQty:25});await invoke('checker',{action:'reviewPR',prId:'pr1',decision:'APPROVE'});const result=await invoke('buyer',{action:'createPO',operationId:'po1',order:{prId:'pr1',supplierId:'supplier',items:[{productId:'water',productName:'Water',orderQty:25,unitCost:40}]}});poId=result.item.id;await invoke('checker',{action:'reviewPO',poId,decision:'APPROVE'});});
test('Spark receiving records quantities while the public PO projection omits costs',async()=>{await invoke('receiver',{action:'receivingData'});const projection=await getDoc(doc(clients.receiver.db,'purchase_order_receiving',poId));assert.ok(!JSON.stringify(projection.data()).includes('unitCost'));const request={action:'receive',operationId:'grn1',poId,invoiceNumber:'INV-1',invoiceDate:'2026-12-09',receivedItems:[{productId:'water',receivedQty:20,damagedQty:5,rejectionReason:'Broken',expiryGroups:[{quantity:10,mrp:50,expiryDate:'2030-06-01'},{quantity:10,mrp:55,expiryDate:'2030-08-01'}]}]};await invoke('receiver',request);await invoke('receiver',request);const product=await getDoc(doc(clients.owner.db,'products','water'));assert.equal(product.data().stockQuantity,20);
  assert.equal(product.data().incomingQty,0);
  assert.equal((await getDoc(doc(clients.receiver.db,'purchase_order_receiving',poId))).data().status,'COMPLETED');
  const pending=await invoke('viewer',{action:'availability'});assert.equal(pending.water.pending,20);});
test('Spark price review blocks lower-MRP stock while approving eligible batches',async()=>{await invoke('pricer',{action:'activatePrice',productId:'water',price:52,shelfConfirmed:true,expectedVersion:1});const mixed=await invoke('viewer',{action:'availability'});assert.equal(mixed.water.sellable,10);assert.equal(mixed.water.pending,10);await invoke('pricer',{action:'setPrice',productId:'water',price:48,expectedVersion:2});const data=await invoke('viewer',{action:'availability'});assert.equal(data.water.sellable,20);assert.equal(data.legacy.unallocated,23);});
test('Spark register and checkout allocate two batches with no cost disclosure',async()=>{await invoke('cashier',{action:'openRegister',operationId:'open1',openingPaise:50000,registerName:'Test'},'sales');const result=await invoke('cashier',{action:'checkout',customer:'Test Customer',customerPhone:'+12025550101',operationId:'sale1',lines:[{productId:'water',quantity:12,expectedPricePaise:4800,unitPricePaise:4800,discountPaise:0}],payment:{cashPaise:57600,cashTenderedPaise:60000}},'sales');assert.equal(result.sale.totalPaise,57600);assert.deepEqual(result.sale.lines[0].batchAllocations.map(a=>a.quantity),[10,2]);assert.equal((await getDoc(doc(clients.owner.db,'products','water'))).data().stockQuantity,8);});
test('Spark returns restore the original batch and preserve the original bill price',async()=>{await invoke('cashier',{action:'refund',operationId:'refund1',saleId:'cashier_sale1',reason:'Unopened return',method:'CASH',returns:[{productId:'water',quantity:1,restock:true}]},'sales');assert.equal((await getDoc(doc(clients.owner.db,'products','water'))).data().stockQuantity,9);});
test('Spark direct writes cannot bypass cost visibility, margin policy, or maker-checker',async()=>{
  await assert.rejects(getDocs(collection(clients.viewer.db,'product_costs')));
  await assert.rejects(setDoc(doc(clients.requester.db,'margin_policies','store'),{minimum:0,updatedBy:'requester',updatedAt:'2026-12-09'}));
  await assert.rejects(invoke('pricer',{action:'requestPrice',productId:'water',price:49}),/Unknown inventory/);await assert.rejects(invoke('receiver',{action:'setPrice',productId:'water',price:49,expectedVersion:2}),/Manage selling prices/);
  const record=(await getDoc(doc(clients.pricer.db,'receipt_stock','water'))).data(),layerId=Object.keys(record.layers)[0];
  await assert.rejects(invoke('owner',{action:'setPolicy',scope:'product_water',minimum:90}),/below the new minimum/);
  await invoke('owner',{action:'setPolicy',scope:'product_water',minimum:15});
  const policy=(await getDoc(doc(clients.pricer.db,'margin_policy_versions','product_water'))).data();
  await assert.rejects(setDoc(doc(clients.pricer.db,'stock_approvals','water'),{productId:'water',layers:{[layerId]:{status:'READY',approvedBy:'pricer',batchId:record.layers[layerId].batchId,priceVersion:2,policyStamp:`product_water:${policy.version}`,expiresAt:new Date('2030-06-01T23:59:59+05:30').getTime()}},changedLayerIds:[layerId],updatedAt:'2026-12-09'}));
});
test('Spark supports eight distinct products within a transaction',async()=>{
  const items=[];for(let i=0;i<8;i++){const id=['0bulk','Gbulk','Wbulk','kbulk','1bulk','Hbulk','Xbulk','lbulk'][i];await seed(`products/${id}`,{id,name:id,sku:id,unit:'pcs',categoryId:'root',departmentId:'root',mrp:0,sellingPrice:0,status:'ACTIVE',stockQuantity:0,incomingQty:0,returnable:true,gstPercent:0});await seed(`retail_prices/${id}`,{pricePaise:5000,version:1,approvedBy:'owner',history:[]});await seed(`pricing_versions/${id}`,{version:1});items.push({productId:id,productName:id,orderQty:10,unitCost:30});}
  await seed('suppliers/bulk',{name:'Bulk',status:'ACTIVE',productIds:items.map(i=>i.productId)});
  const result=await invoke('buyer',{action:'createPO',operationId:'bulkpo',order:{supplierId:'bulk',items}});await invoke('checker',{action:'reviewPO',poId:result.item.id,decision:'APPROVE'});
  await invoke('receiver',{action:'receive',operationId:'bulkgrn',poId:result.item.id,invoiceNumber:'BULK',invoiceDate:'2026-12-09',receivedItems:items.map(i=>({productId:i.productId,receivedQty:10,damagedQty:0,expiryGroups:[{quantity:10,mrp:60,expiryDate:'2030-01-01'}]}))});
  const review=await invoke('pricer',{action:'approveStockMany',products:items.map(i=>({productId:i.productId}))});
  assert.equal(review.success,true);
  await invoke('cashier',{action:'checkout',customer:'Test Customer',customerPhone:'+12025550101',operationId:'bulksale',lines:items.map(i=>({productId:i.productId,quantity:1,expectedPricePaise:5000,unitPricePaise:5000,discountPaise:0})),payment:{cashPaise:40000,cashTenderedPaise:40000}},'sales');
});

test('A single approved PR can reserve and receive one supplier PO for 50 products',async()=>{
  const items=[];
  for(let n=0;n<50;n++){
    const id=`${['0','G','W','k'][n%4]}linkedBulk${n}`;
    await seed(`products/${id}`,{id,name:id,sku:id,unit:'pcs',categoryId:'root',departmentId:'root',mrp:0,sellingPrice:0,status:'ACTIVE',stockQuantity:0,incomingQty:0});
    items.push({productId:id,productName:id,sku:id,barcode:'',requestedQty:10,orderQty:10,unitCost:30});
  }
  await seed('suppliers/linkedBulk',{id:'linkedBulk',name:'Bulk supplier',status:'ACTIVE',productIds:items.map(i=>i.productId)});
  await setDoc(doc(clients.requester.db,'purchase_requisitions','linkedBulk'),{id:'linkedBulk',prNumber:'PR-BULK',status:'PENDING_APPROVAL',createdByUid:'requester',items:items.map(({productId,productName,sku,barcode,requestedQty})=>({productId,productName,sku,barcode,requestedQty})),totalQty:500});
  await invoke('checker',{action:'reviewPR',prId:'linkedBulk',decision:'APPROVE'});
  const result=await invoke('buyer',{action:'createPO',operationId:'linkedBulk',order:{prId:'linkedBulk',supplierId:'linkedBulk',items}});
  assert.equal(result.item.items.length,50);
  await invoke('checker',{action:'reviewPO',poId:result.item.id,decision:'APPROVE'});
  for(const item of items)assert.equal((await getDoc(doc(clients.owner.db,'products',item.productId))).data().incomingQty,10);
  await invoke('receiver',{action:'receive',operationId:'linkedBulkGrn',poId:result.item.id,invoiceNumber:'BULK-25',invoiceDate:'2026-12-26',receivedItems:items.map(i=>({productId:i.productId,receivedQty:10,damagedQty:0,expiryGroups:[{quantity:10,mrp:50,expiryDate:'2030-01-01'}]}))});
  for(const item of items)assert.equal((await getDoc(doc(clients.owner.db,'products',item.productId))).data().stockQuantity,10);
  // Local emulator prices and bulk review precede a single trusted checkout.
  for(let i=0;i<items.length;i+=10)await Promise.all(items.slice(i,i+10).map(async item=>{
    await seed('retail_prices/'+item.productId,{pricePaise:4500,version:1,approvedBy:'owner',history:[]});
    await seed('pricing_versions/'+item.productId,{version:1});
  }));
  const reviewed=await invoke('pricer',{action:'approveStockMany',products:items.map(i=>({productId:i.productId}))});
  assert.equal(reviewed.success,true,JSON.stringify(reviewed.outcomes.filter(o=>!o.success)));
  const request={action:'checkout',customer:'Test Customer',customerPhone:'+12025550101',operationId:'linkedBulkSale',lines:items.map(i=>({productId:i.productId,quantity:1,expectedPricePaise:4500,unitPricePaise:4500,discountPaise:0})),payment:{cashPaise:225000,cashTenderedPaise:225000}};
  const sale=await handleLargeCheckout(tenantDatabase(adminDb,storeId),'cashier',request);
  assert.equal(sale.sale.lines.length,50);
  assert.equal(sale.sale.totalPaise,225000);
  assert.equal((await handleLargeCheckout(tenantDatabase(adminDb,storeId),'cashier',request)).saleId,sale.saleId);
  for(const item of items)assert.equal((await getDoc(doc(clients.owner.db,'products',item.productId))).data().stockQuantity,9);

});

// This uses the actual SDK listener path consumed by the provider, not the
// former gateway refresh. All documents are in the local demo emulator.
test('live availability matches authoritative projection and updates from snapshots without re-fetching',async()=>{
  const db=clients.viewer.db,products=(await getDocs(query(collection(db,'products'),where('sellingPrice','==',0),where('mrp','==',0)))).docs.map(d=>({...d.data(),id:d.id})),categories=(await getDocs(collection(db,'categories'))).docs.map(d=>({...d.data(),id:d.id}));
  const expected=await invoke('viewer',{action:'availability'});
  let nextUpdate,subscriptions=0;
  const snapshots=[];
  const stop=watchStockInputs((name,update,fail)=>{subscriptions++;return onSnapshot(collection(db,name),snap=>update(snap.docs.map(d=>({...d.data(),id:d.id}))),fail);},value=>{snapshots.push(value);nextUpdate?.(value);},error=>assert.fail(error.message));
  const wait=predicate=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Live snapshot timed out')),5000);const check=value=>{if(predicate(value)){clearTimeout(timer);nextUpdate=null;resolve(value);}};nextUpdate=check;if(snapshots.length)check(snapshots.at(-1));});
  try{
    const initial=await wait(value=>{try{assert.deepEqual(projectAvailability(products,categories,value),expected);return true;}catch{return false;}});
    assert.equal(subscriptions,5);
    assert.deepEqual(projectAvailability(products,categories,initial),expected);
    await seed('pricing_versions/water',{version:999,updatedAt:'2026-12-09'});
    const changed=await wait(value=>value.priceVersions.water?.version===999);
    assert.equal(projectAvailability(products,categories,changed).water.sellable,0);
    assert.equal(subscriptions,5);
  }finally{stop();}
});

test('saving a store margin leaves all per-product pricing bindings untouched',async()=>{
  const db=clients.owner.db;
  const rows=snapshot=>snapshot.docs.map(doc=>({id:doc.id,...doc.data()}));
  const before=rows(await getDocs(collection(db,'pricing_rule_bindings')));
  await invoke('owner',{action:'setPolicy',scope:'store',minimum:9});
  assert.deepEqual(rows(await getDocs(collection(db,'pricing_rule_bindings'))),before);
  assert.equal((await getDoc(doc(db,'margin_policies','store'))).data().minimum,9);
});

test('trusted staff can change price directly despite a historical self-authored proposal',async()=>{
  await seed('pricing_requests/water',{status:'PENDING',proposedBy:'pricer',proposedPricePaise:4900});
  // Refresh the price version after the preceding listener test intentionally changed its metadata.
  await seed('pricing_versions/water',{version:2});
  await invoke('pricer',{action:'setPrice',productId:'water',price:49,expectedVersion:3});
  assert.equal((await getDoc(doc(clients.pricer.db,'retail_prices','water'))).data().pricePaise,4900);
  await assert.rejects(setDoc(doc(clients.pricer.db,'pricing_requests','water'),{status:'PENDING',proposedBy:'pricer',proposedPricePaise:4800}));
});

test('existing stock setup supports protected costs, trusted pricing and POS without adding stock',async()=>{
 await seed('products/legacy',{id:'legacy',name:'Legacy',sku:'LEGACY',unit:'pcs',categoryId:'root',departmentId:'root',mrp:0,sellingPrice:0,status:'ACTIVE',stockQuantity:23,incomingQty:0,returnable:true,gstPercent:0});
 await seed('product_costs/legacy',{purchasePrice:40,costPrice:40,openingCosts:{opening:{unitCostPaise:4000,initialQuantity:23,demo:true}}});
 await seed('batch_stock/legacy',{productId:'legacy',quantity:23,groups:{batch:{id:'batch',quantity:23}},lastOperation:{type:'EXISTING_STOCK_SETUP',id:'setup'}});
 await seed('batch_labels/legacy',{productId:'legacy',groups:{batch:{id:'batch',mrpPaise:5000,expiryDate:'2030-01-01'}}});
 await seed('receipt_stock/legacy',{productId:'legacy',quantity:23,layers:{opening:{batchId:'batch',quantity:23,poId:'historical-reference',grnId:'original-grn',receivedAt:'2026-12-10',expiryDate:'2030-01-01',costSource:'EXISTING_STOCK_SETUP'}},lastOperation:{type:'EXISTING_STOCK_SETUP',id:'setup'}});
 await seed('retail_prices/legacy',{pricePaise:4500,version:1,history:[]});await seed('pricing_versions/legacy',{version:1});
 await invoke('pricer',{action:'approveStock',productId:'legacy'});
 assert.equal((await invoke('viewer',{action:'availability'})).legacy.sellable,23);
 await assert.rejects(getDoc(doc(clients.cashier.db,'product_costs','legacy')));
 await invoke('cashier',{action:'checkout',customer:'Test Customer',customerPhone:'+12025550101',operationId:'opening-sale',lines:[{productId:'legacy',quantity:1,expectedPricePaise:4500,unitPricePaise:4500,discountPaise:0}],payment:{cashPaise:4500,cashTenderedPaise:4500}},'sales');
 assert.equal((await getDoc(doc(clients.owner.db,'products','legacy'))).data().stockQuantity,22);
 assert.equal((await getDoc(doc(clients.owner.db,'product_costs','legacy'))).data().openingCosts.opening.unitCostPaise,4000);
});

test('new PO calls reject blank and zero costs instead of saving free goods',async()=>{
 for(const unitCost of ['',0])await assert.rejects(invoke('buyer',{action:'createPO',operationId:'zero-cost-'+String(unitCost),order:{supplierId:'supplier',items:[{productId:'water',orderQty:1,unitCost}]}}),/purchase cost|Purchase cost/);
});

test('Rules reject a zero-cost PO map and receiving against a legacy zero-cost PO',async()=>{
 const original=(await getDoc(doc(clients.owner.db,'purchase_orders',poId))).data();
 const bad={...original,id:'invalid-cost',createdByUid:'buyer',status:'PENDING_APPROVAL',unitCosts:{water:0}};
 await assert.rejects(setDoc(doc(clients.buyer.db,'purchase_orders','invalid-cost'),bad));
 await seed('purchase_orders/old-free-po',{...original,id:'old-free-po',status:'ORDERED',unitCosts:{water:0},items:original.items.map(i=>({...i,unitCost:0,receivedQty:0}))});
 const projection=(await getDoc(doc(clients.owner.db,'purchase_order_receiving',poId))).data();
 await seed('purchase_order_receiving/old-free-po',{...projection,id:'old-free-po',status:'ORDERED',items:projection.items.map(i=>({...i,receivedQty:0}))});
 const before=(await getDoc(doc(clients.owner.db,'products','water'))).data().stockQuantity;
 await assert.rejects(invoke('receiver',{action:'receive',operationId:'free-receipt',poId:'old-free-po',invoiceNumber:'INVALID',invoiceDate:'2026-12-10',receivedItems:[{productId:'water',receivedQty:1,damagedQty:0,expiryGroups:[{quantity:1,mrp:50,expiryDate:'2030-01-01'}]}]}));
 assert.equal((await getDoc(doc(clients.owner.db,'products','water'))).data().stockQuantity,before);
});


test('Price Management visibility does not grant cost, margin, MRP or price editing',async()=>{
 const db=clients.pricingViewer.db;
 const receipts=await getDocs(collection(db,'receipt_stock'));assert.ok(receipts.size>0);assert.ok(!JSON.stringify(receipts.docs.map(d=>d.data())).includes('unitCostPaise'));
 await getDocs(collection(db,'batch_stock'));
 for(const collectionName of ['product_costs','margin_policies','batch_labels','retail_prices'])await assert.rejects(getDocs(collection(db,collectionName)));
 await assert.rejects(invoke('pricingViewer',{action:'setPrice',productId:'water',price:45,expectedVersion:2}),/Manage selling prices/);
});

test('public receipt provenance retains original quantity and document references after sales',async()=>{
 const data=(await getDoc(doc(clients.owner.db,'receipt_stock','water'))).data();
 const layers=Object.values(data.layers);assert.equal(layers.length,2);
 for(const layer of layers){assert.equal(layer.receivedQuantity,10);assert.ok(layer.grnNumber.startsWith('GRN-'));assert.ok(layer.poNumber.startsWith('PO-'));}
 const history=(await getDoc(doc(clients.pricer.db,'retail_prices','water'))).data().history;
 assert.equal(history[0].pricePaise,4500);
});

test('POS checkout across multiple approved batches',async()=>{
 const id='milk';
 const map=fn=>Object.fromEntries([0,1,2,3,4,5,6,7].map(i=>['b'+i,fn('b'+i)]));
 await seed('products/milk',{id,name:'Milk',sku:'MILK',mrp:0,sellingPrice:0,unit:'pcs',categoryId:'root',departmentId:'root',status:'ACTIVE',stockQuantity:80,incomingQty:0,returnable:true,gstPercent:0});
 await seed('product_costs/milk',{purchasePrice:40,costPrice:40,openingCosts:map(()=>({unitCostPaise:4000,initialQuantity:10,demo:true}))});
 const lastOperation={type:'EXISTING_STOCK_SETUP',id:'setup'};
 await seed('batch_stock/milk',{productId:id,quantity:80,groups:map(batch=>({id:batch,quantity:10})),lastOperation});
 await seed('batch_labels/milk',{productId:id,groups:map(batch=>({id:batch,mrpPaise:8000,expiryDate:'2030-01-01'}))});
 await seed('receipt_stock/milk',{productId:id,quantity:80,layers:map(batchId=>({batchId,quantity:10,receivedAt:'2026-12-10',expiryDate:'2030-01-01',costSource:'EXISTING_STOCK_SETUP'})),lastOperation});
 await seed('retail_prices/milk',{pricePaise:7200,version:1,history:[]});await seed('pricing_versions/milk',{version:1});
 await invoke('pricer',{action:'approveStock',productId:id});
 await invoke('owner',{action:'openRegister',operationId:'openmilk',openingPaise:50000,registerName:'Test'},'sales');
 // A mismatched last batch must abort the entire write, including the sale.
 const db=clients.owner.db, saleId='owner_invalidBatch';
 const batchAllocations=Object.keys(map(i=>i)).map(layerId=>({layerId,batchId:layerId,quantity:10}));
 batchAllocations[7].batchId='wrong';
 const line={productId:id,quantityMilli:80000,basePricePaise:7200,unitPricePaise:7200,discountPaise:0,grossPaise:576000,totalPaise:576000,batchAllocations};
 const invalid=writeBatch(db);
 invalid.set(doc(db,'sales',saleId),{id:saleId,cashierUid:'owner',sessionId:'owner_openmilk',productIds:[id],lineByProduct:{[id]:line},lines:[line],totalPaise:576000,payment:{cashPaise:576000,electronicPaise:0}});
 invalid.set(doc(db,'sale_items',saleId+'_'+id),{saleId,productId:id,line});
 invalid.update(doc(db,'receipt_stock',id),{quantity:0,lastOperation:{type:'SALE',id:saleId}});
 await assert.rejects(invalid.commit(),{code:'permission-denied'});
 assert.equal((await getDoc(doc(db,'receipt_stock',id))).data().quantity,80);
 const quantity=80;
 const result=await invoke('owner',{action:'checkout',customer:'Test Customer',customerPhone:'+12025550101',operationId:'sellmilk',lines:[{productId:id,quantity,expectedPricePaise:7200,unitPricePaise:7200,discountPaise:0}],payment:{cashPaise:quantity*7200,cashTenderedPaise:quantity*7200}},'sales');
 assert.equal(result.sale.totalPaise,quantity*7200);
 assert.equal(result.sale.lines[0].batchAllocations.length,8);
 assert.equal((await getDoc(doc(clients.owner.db,'products',id))).data().stockQuantity,0);
});

test('legacy approved stock remains sellable only while its effective policy is current',async()=>{
 const id='legacy-check',db=clients.owner.db;
 const read=async (name,key)=>(await getDoc(doc(db,name,key))).data();
 const epoch=(await read('margin_policy_versions','__epoch')).version;
 const version=(await read('margin_policy_versions','store')).version;
 const stamp='store:'+version,layerId='legacy-layer',batchId='legacy-batch';
 const op={type:'EXISTING_STOCK_SETUP',id:'legacy-setup'};
 const approval={status:'READY',priceVersion:1,policyStamp:stamp,policyScope:'store',epoch,approvedBy:'owner',batchId,expiresAt:9007199254740991};
 await seed('products/'+id,{id,name:'Legacy check',sku:'LEGACY-CHECK',categoryId:'root',departmentId:'root',status:'ACTIVE',stockQuantity:10,incomingQty:0,mrp:0,sellingPrice:0,stockRotation:'FIFO',gstPercent:0});
 await seed('product_costs/'+id,{openingCosts:{[layerId]:{unitCostPaise:4000}}});
 await seed('batch_stock/'+id,{productId:id,quantity:10,groups:{[batchId]:{id:batchId,quantity:10}},lastOperation:op});
 await seed('batch_labels/'+id,{productId:id,groups:{[batchId]:{id:batchId,mrpPaise:6000,expiryDate:'2099-01-01'}}});
 await seed('receipt_stock/'+id,{productId:id,quantity:10,layers:{[layerId]:{batchId,quantity:10,receivedAt:'2026-01-01',expiryDate:'2099-01-01',costSource:'EXISTING_STOCK_SETUP'}},lastOperation:op});
 await seed('retail_prices/'+id,{pricePaise:5000,version:1,history:[]});
 await seed('pricing_versions/'+id,{version:1});
 await seed('stock_approvals/'+id,{layers:{[layerId]:approval}});
 const shard=await read('spark_sale_guards','3')||{products:{}};
 await seed('spark_sale_guards/3',{...shard,products:{...shard.products,[id]:{pricePaise:5000,priceVersion:1,epoch,layers:{[layerId]:{...approval,minimumSalePricePaise:4500}}}}});
 // Older approvals must be reviewed once to establish the current policy hierarchy.
 assert.equal((await invoke('viewer',{action:'availability'}))[id].sellable,0);
 await invoke('owner',{action:'approveStock',productId:id});
 const request={action:'checkout',customer:'Test Customer',customerPhone:'+12025550101',operationId:'legacy-first',lines:[{productId:id,quantity:1,expectedPricePaise:5000,unitPricePaise:5000,discountPaise:0}],payment:{cashPaise:5000,cashTenderedPaise:5000}};
 const first=await invoke('cashier',request,'sales');
 assert.equal(first.sale.totalPaise,5000);
 await invoke('owner',{action:'setPolicy',scope:'product_'+id,minimum:15});
 // A direct client tries to use the old approval after a more specific rule.
 const saleId='cashier_legacy-forged',line=first.sale.lines[0],batch=writeBatch(clients.cashier.db);
 const sale={...first.sale,id:saleId,cashierUid:'cashier',productIds:[id],lineByProduct:{[id]:line}};
 batch.set(doc(clients.cashier.db,'sales',saleId),sale);
 batch.set(doc(clients.cashier.db,'sale_items',saleId+'_'+id),{saleId,productId:id,line});
 batch.update(doc(clients.cashier.db,'receipt_stock',id),{quantity:8,lastOperation:{type:'SALE',id:saleId}});
 batch.update(doc(clients.cashier.db,'products',id),{stockQuantity:8,lastStockOperation:{type:'SALE',id:saleId}});
 await assert.rejects(batch.commit(),{code:'permission-denied'});
 await assert.rejects(invoke('cashier',{...request,operationId:'legacy-stale'},'sales'));
 await invoke('owner',{action:'approveStock',productId:id});
 await invoke('cashier',{...request,operationId:'legacy-reviewed'},'sales');
});

test('Spot purchase records direct inward without an existing PO',async()=>{
 const result=await invoke('spotter',{action:'spotPurchase',operationId:'spotcheck',supplierId:'supplier',invoiceNumber:'SP-TEST',items:[{productId:'water',quantity:25,unitCost:36,expiryGroups:[{quantity:25,mrp:42,expiryDate:'2030-01-01'}]}]});
 assert.equal(result.success,true);
 await invoke('spotter',{action:'spotPurchase',operationId:'spotcheck',supplierId:'supplier',invoiceNumber:'SP-TEST',items:[{productId:'water',quantity:25,unitCost:36,expiryGroups:[{quantity:25,mrp:42,expiryDate:'2030-01-01'}]}]});
});

test('spot inward preserves damaged stock and pricing resolves inherited store margin',async()=>{
 const id='inherited-spot-regression',supplier='regression-supplier';
 await seed('categories/regression-sub',{id:'regression-sub',name:'Sub',parentId:'root',status:'ACTIVE'});
 await seed('products/'+id,{id,name:'Regression item',sku:'REG',unit:'pcs',categoryId:'regression-sub',departmentId:'root',status:'ACTIVE',stockQuantity:0,incomingQty:0,mrp:0,sellingPrice:0,stockRotation:'FEFO',gstPercent:0});
 await seed('suppliers/'+supplier,{id:supplier,name:'Regression supplier',status:'ACTIVE',productIds:[id]});
 await seed('retail_prices/'+id,{pricePaise:4500,version:1,approvedBy:'owner',updatedAt:'2026-12-09',history:[]});
 await seed('pricing_versions/'+id,{version:1,updatedAt:'2026-12-09'});
 for(const scope of ['product_'+id,'category_regression-sub','category_root'])
   await invoke('owner',{action:'setPolicy',scope,minimum:null});
 const spot=operationId=>({action:'spotPurchase',operationId,supplierId:supplier,invoiceNumber:'REG-1',items:[{productId:id,quantity:5,unitCost:36,expiryGroups:[{quantity:5,mrp:50,expiryDate:'2099-01-01'}]}]});
 await invoke('owner',spot('reg-first'));
 const db=clients.adjuster.db;
 const layerId=Object.keys((await getDoc(doc(db,'receipt_stock',id))).data().layers)[0];
 await saveStockAdjustment(db,'adjuster',{productId:id,action:'MARK_DAMAGED',quantity:2,reason:'Broken',layerId});
 await invoke('owner',spot('reg-second'));
 const receipt=(await getDoc(doc(db,'receipt_stock',id))).data();
 assert.equal(receipt.hasDamage,true);
 assert.equal(receipt.layers[layerId].damagedQuantity,2);
 const review=await invoke('owner',{action:'approveStock',productId:id});
 assert.equal(review.pendingUnits,0);
 const binding=(await getDoc(doc(clients.owner.db,'pricing_rule_bindings',id))).data();
 assert.equal(binding.scope,'store');
 await assert.rejects(setDoc(doc(clients.owner.db,'pricing_rule_bindings',id),{...binding,minimum:0}),{code:'permission-denied'});
});

test('batch adjustment records found, damaged and discarded units atomically',async(t)=>{
 const db=clients.adjuster.db;
 await seed('products/adjust-test',{id:'adjust-test',name:'Adjustment test',categoryId:'root',departmentId:'root',mrp:0,sellingPrice:0,status:'ACTIVE',stockQuantity:0,incomingQty:0});
 await saveStockAdjustment(db,'adjuster',{productId:'adjust-test',action:'FOUND',quantity:10,reason:'Counted extra stock',newBatch:true,batchNumber:'TEST-B',unitCost:40,mrp:60,expiryDate:'2099-01-01'});
 const read=async()=> (await getDoc(doc(db,'receipt_stock','adjust-test'))).data();
 const layerId=Object.keys((await read()).layers)[0];
 await saveStockAdjustment(db,'adjuster',{productId:'adjust-test',action:'MARK_DAMAGED',quantity:3,reason:'Broken packaging',layerId});
 assert.equal((await read()).layers[layerId].damagedQuantity,3);
 assert.equal((await getDoc(doc(db,'products','adjust-test'))).data().stockQuantity,10);
 await assert.rejects(saveStockAdjustment(db,'adjuster',{productId:'adjust-test',action:'DISCARD_DAMAGED',quantity:4,reason:'Discard',layerId}));
 await saveStockAdjustment(db,'adjuster',{productId:'adjust-test',action:'DISCARD_DAMAGED',quantity:2,reason:'Disposed',layerId});
 assert.equal((await read()).layers[layerId].damagedQuantity,1);
 assert.equal((await getDoc(doc(db,'products','adjust-test'))).data().stockQuantity,8);
 await saveStockAdjustment(db,'adjuster',{productId:'adjust-test',action:'FOUND',quantity:1,reason:'Recount',layerId});
 assert.equal((await read()).layers[layerId].quantity,9);
 await saveStockAdjustment(db,'adjuster',{productId:'adjust-test',action:'FOUND',quantity:2,reason:'Old batch found',newBatch:true,unitCost:30,mrp:50,expiryDate:'2020-01-01'});
 const expiredId=Object.keys((await read()).layers).find(id=>id!==layerId);
 await saveStockAdjustment(db,'adjuster',{productId:'adjust-test',action:'DISCARD_EXPIRED',quantity:2,reason:'Expired disposal',layerId:expiredId});
 assert.equal((await read()).layers[expiredId].quantity,0);
 await assert.rejects(saveStockAdjustment(clients.viewer.db,'viewer',{productId:'adjust-test',action:'MARK_DAMAGED',quantity:1,reason:'Unauthorized',layerId}));
});

test('multi-batch damage and discard update only the selected batches atomically',async()=>{
 const db=clients.adjuster.db,productId='multi-adjust';
 await seed('products/'+productId,{id:productId,name:'Multi adjustment',categoryId:'root',departmentId:'root',mrp:0,sellingPrice:0,status:'ACTIVE',stockQuantity:0,incomingQty:0});
 for(const n of [1,2])await saveStockAdjustment(db,'adjuster',{productId,action:'FOUND',quantity:10,reason:'Count',newBatch:true,batchNumber:'B'+n,unitCost:30,mrp:50+n,expiryDate:'2099-01-01'});
 const read=async()=> (await getDoc(doc(db,'receipt_stock',productId))).data();
 const ids=Object.keys((await read()).layers);
 await saveMultiStockAdjustment(db,'adjuster',{productId,action:'MARK_DAMAGED',reason:'Damaged packaging',rows:[{layerId:ids[0],quantity:2},{layerId:ids[1],quantity:3}]});
 const damaged=(await read()).layers;
 assert.deepEqual(ids.map(id=>damaged[id].damagedQuantity),[2,3]);
 await assert.rejects(saveMultiStockAdjustment(db,'adjuster',{productId,action:'DISCARD_DAMAGED',reason:'Discard',rows:[{layerId:ids[0],quantity:3},{layerId:ids[1],quantity:1}]}));
 await saveMultiStockAdjustment(db,'adjuster',{productId,action:'DISCARD_DAMAGED',reason:'Disposed',rows:[{layerId:ids[0],quantity:2},{layerId:ids[1],quantity:3}]});
 assert.equal((await getDoc(doc(db,'products',productId))).data().stockQuantity,15);
 const remaining=(await read()).layers;
 assert.deepEqual(ids.map(id=>remaining[id].quantity),[8,7]);
});

test('POS cannot sell damaged units and can sell the remaining good units',async()=>{
 const id='damage-sale',db=clients.adjuster.db;
 await seed('products/'+id,{id,name:'Damage sale',categoryId:'root',departmentId:'root',mrp:0,sellingPrice:0,status:'ACTIVE',stockQuantity:0,incomingQty:0,stockRotation:'FEFO',gstPercent:0});
 await saveStockAdjustment(db,'adjuster',{productId:id,action:'FOUND',quantity:10,reason:'Count',newBatch:true,unitCost:40,mrp:60,expiryDate:'2099-01-01'});
 const layerId=Object.keys((await getDoc(doc(db,'receipt_stock',id))).data().layers)[0];
 await saveStockAdjustment(db,'adjuster',{productId:id,action:'MARK_DAMAGED',quantity:3,reason:'Broken',layerId});
 await invoke('owner',{action:'setPolicy',scope:'store',minimum:8});
 await seed('retail_prices/'+id,{pricePaise:5000,version:1,approvedBy:'owner',updatedAt:'2026-12-09',history:[]});
 await seed('pricing_versions/'+id,{version:1,updatedAt:'2026-12-09'});
 await invoke('owner',{action:'approveStock',productId:id});
 try { await invoke('cashier',{action:'openRegister',operationId:'damage-open',openingPaise:50000,registerName:'Damage test'},'sales'); }
 catch(error){if(!/already open/.test(error.message))throw error;}
 const sale=q=>({action:'checkout',customer:'Test Customer',customerPhone:'+12025550101',operationId:'damage-sale-'+q,lines:[{productId:id,quantity:q,expectedPricePaise:5000,unitPricePaise:5000,discountPaise:0}],payment:{cashPaise:q*5000,cashTenderedPaise:q*5000}});
 await assert.rejects(invoke('cashier',sale(8),'sales'));
 await invoke('cashier',sale(6),'sales');
 const oldBinding=(await getDoc(doc(clients.owner.db,'pricing_rule_bindings',id))).data();
 await invoke('owner',{action:'setPolicy',scope:'product_'+id,minimum:15});
 // A client cannot restore the previous, less specific binding or forge the
 // shared scope index after the product policy has changed.
 await assert.rejects(setDoc(doc(clients.owner.db,'pricing_rule_bindings',id),oldBinding),{code:'permission-denied'});
 const epochRef=doc(clients.owner.db,'margin_policy_versions','__epoch');
 const epoch=(await getDoc(epochRef)).data();
 await assert.rejects(setDoc(epochRef,{...epoch,scopeChanges:{...epoch.scopeChanges,['product_'+id]:{version:'forged',configured:false}},changedScope:'product_'+id}),{code:'permission-denied'});
 await assert.rejects(invoke('cashier',sale(1),'sales'));
 await invoke('owner',{action:'approveStock',productId:id});
 await invoke('cashier',sale(1),'sales');
 const result=(await getDoc(doc(db,'receipt_stock',id))).data().layers[layerId];
 assert.equal(result.quantity,3);assert.equal(result.damagedQuantity,3);
});

test('direct PO stores its costs privately and exposes a receiving projection',async()=>{
 const result=await invoke('buyer',{action:'createPO',operationId:'direct-po-regression',order:{
   supplierId:'supplier',directReason:'Separate delivery',
   expectedDeliveryDate:new Date(Date.now()+7*86400000).toISOString().slice(0,10),
   items:[{productId:'water',productName:'Water',orderQty:5,unitCost:40}]
 }});
 const privateOrder=(await getDoc(doc(clients.buyer.db,'purchase_orders',result.item.id))).data();
 const receiving=(await getDoc(doc(clients.receiver.db,'purchase_order_receiving',result.item.id))).data();
 assert.equal(privateOrder.unitCosts.water,4000);
 assert.equal(receiving.items[0].orderQty,5);
 assert.ok(!JSON.stringify(receiving).includes('unitCost'));
});
