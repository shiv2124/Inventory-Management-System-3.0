import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeDB } from './testSupport/fakeFirestore.js';
import { handleInventoryAction, redactFinancial } from './pricing.js';
import { handleSalesAction } from './sales.js';
import { minimumMargin, stockSummary, allocateSale } from './pricingPolicy.js';
import { getPrerequisitePermissions, canUserApproveTicket } from '../src/data/permissions.js';
import { productEditPatch } from '../src/data/catalogPolicy.js';

function fixture(){
  const db=new FakeDB();
  db.put('users/owner',{name:'Owner',roleId:'role_admin',isActive:true});
  db.put('roles/role_admin',{permissions:[]});
  db.put('users/receiver',{name:'Receiver',roleId:'receiving',isActive:true});
  db.put('roles/receiving',{permissions:['grn_create','mrp_record','mrp_view','grn_view']});
  db.put('products/water',{id:'water',name:'Water',status:'ACTIVE',categoryId:'milk',departmentId:'dairy',stockQuantity:0,incomingQty:500,unit:'pcs',gstPercent:0,sellingPrice:0,mrp:0,returnable:true,stockRotation:'FEFO'});
  db.put('categories/dairy',{name:'Dairy',status:'ACTIVE'});db.put('categories/milk',{name:'Milk',parentId:'dairy',status:'ACTIVE'});
  db.put('margin_policies/store',{minimum:8});db.put('margin_policies/category_dairy',{minimum:5});db.put('margin_policies/category_milk',{minimum:2});
  db.put('retail_prices/water',{pricePaise:4500,version:1,history:[]});
  db.put('purchase_orders/po1',{poNumber:'PO-1',supplierName:'Supplier',supplierId:'supplier',createdByUid:'buyer',status:'ORDERED',items:[{productId:'water',orderQty:500,unitCost:40,receivedQty:0}]});
  return db;
}

test('direct price changes preserve the preceding active price even when legacy history is empty',async()=>{
 const db=fixture();
 await handleInventoryAction(db,'owner',{action:'setPrice',productId:'water',price:48,expectedVersion:1});
 assert.deepEqual(db.read('retail_prices/water').history.map(h=>h.pricePaise),[4500,4800]);
 assert.equal(db.read('products/water').stockQuantity,0);
});

test('retired Settings preparation action is unavailable and leaves existing records unchanged',async()=>{
  const db=fixture(),before=structuredClone(db.read('products/water'));
  await assert.rejects(handleInventoryAction(db,'owner',{action:'prepareLegacyPricing',apply:true}),/Unknown inventory operation/);
  assert.deepEqual(db.read('products/water'),before);
});
const receive=(operationId='delivery1',quantity=20,damaged=0,groups=[{quantity,mrp:50,expiryDate:'2030-06-01'}])=>({action:'receive',operationId,poId:'po1',invoiceNumber:'INV-1',invoiceDate:'2026-12-09',receivedItems:[{productId:'water',receivedQty:quantity,damagedQty:damaged,missingQty:Math.max(0,500-quantity-damaged),rejectionReason:damaged?"Broken":"",expiryGroups:groups}]});

test('spot purchases validate costs and expiry, merge matching batches and remain idempotent', async () => {
  const db=fixture();
  db.put('suppliers/supplier',{name:'Supplier',status:'ACTIVE',productIds:['water']});
  const input={action:'spotPurchase',operationId:'spot1',supplierId:'supplier',invoiceNumber:'BILL-1',invoiceDate:'2099-12-09',
    items:[{productId:'water',quantity:10,unitCost:40,expiryGroups:[{quantity:10,mrp:50,expiryDate:'2030-06-01'}]}]};
  await assert.rejects(handleInventoryAction(db,'receiver',input),/spot_purchase/);
  await assert.rejects(handleInventoryAction(db,'owner',{...input,items:[{...input.items[0],unitCost:50}]}),/greater than/);
  await assert.rejects(handleInventoryAction(db,'owner',{...input,items:[{...input.items[0],expiryGroups:[{quantity:10,mrp:50,expiryDate:''}]}]}),/expiry date/);
  await assert.rejects(handleInventoryAction(db,'owner',{...input,items:[{...input.items[0],unitCost:15}]}),/Maximum allowed printed MRP/);
  const first=await handleInventoryAction(db,'owner',input);
  const spot = db.read('goods_receipts/owner_spot1');
  assert.equal(spot.invoiceDate, new Date(spot.createdAt).toLocaleDateString('en-CA', {timeZone:'Asia/Kolkata'}));
  await handleInventoryAction(db,'owner',input);
  await handleInventoryAction(db,'owner',{...input,operationId:'spot2'});
  assert.equal(db.read('products/water').stockQuantity,20);
  assert.equal(Object.keys(db.read('batch_stock/water').groups).length,1);
  assert.equal(Object.keys(db.read('receipt_stock/water').layers).length,2);
  assert.equal(db.read('goods_receipts/owner_spot1').grnNumber,first.grnNumber);
});

test('PR projection hides reservation costs; review keeps quantity increases and maker-checker enforcement',async()=>{
  const db=fixture();db.put('users/reviewer',{name:'Reviewer',roleId:'reviewer',isActive:true});db.put('roles/reviewer',{permissions:['pr_view','pr_approve']});
  db.put('purchase_requisitions/pr1',{createdByUid:'maker',status:'PENDING_APPROVAL',items:[{productId:'water',productName:'Water',requestedQty:20,estimatedCost:40}],poAllocations:{po1:[{productId:'water',orderQty:20,unitCost:40,subtotal:800}]}});
  const projected=await handleInventoryAction(db,'reviewer',{action:'receivingData'});
  assert.ok(!JSON.stringify(projected).includes('estimatedCost'));assert.ok(!JSON.stringify(projected).includes('unitCost'));
  await handleInventoryAction(db,'reviewer',{action:'reviewPR',prId:'pr1',decision:'REVIEW_LINES',lineReviews:{water:{decision:'APPROVE',approvedQty:25}}});
  assert.equal(db.read('purchase_requisitions/pr1').lineReviews.water.approvedQty,25);
  assert.equal(db.read('purchase_requisitions/pr1').items[0].estimatedCost,40);
  db.put('purchase_requisitions/pr1',{...db.read('purchase_requisitions/pr1'),status:'PENDING_APPROVAL',createdByUid:'reviewer'});
  await assert.rejects(handleInventoryAction(db,'reviewer',{action:'reviewPR',prId:'pr1',decision:'APPROVE'}),/own Purchase Requisition/);
});

test('stock below the current minimum margin cannot be overridden',async()=>{
  const db=fixture();await handleInventoryAction(db,'receiver',receive());
  db.put('margin_policies/category_milk',{minimum:20});
  const layerId=Object.keys(db.read('inventory_costs/water').layers)[0];
  await assert.rejects(handleInventoryAction(db,'owner',{action:'allowMargin',productId:'water',layerId,validUntil:'2030-01-01'}),/minimum margin/);
  const stock=await handleInventoryAction(db,'owner',{action:'stock',productId:'water'});
  assert.equal(stock.summary.pending,20);
});

test('cost-only purchasing creates, rejects and replaces a PR PO without retail access or duplicate allocation',async()=>{
  const db=fixture();
  for(const [uid,permissions] of [['buyer',['po_create','products_view_cost']],['checker',['po_approve','products_view_cost']]]){db.put(`users/${uid}`,{name:uid,roleId:uid,isActive:true});db.put(`roles/${uid}`,{permissions});}
  db.put('suppliers/supplier',{name:'Supplier',status:'ACTIVE',productIds:['water']});
  db.put('purchase_requisitions/pr1',{id:'pr1',prNumber:'PR-1',status:'APPROVED',items:[{productId:'water',productName:'Water',requestedQty:20}],lineReviews:{water:{decision:'APPROVE',approvedQty:20}},poAllocations:{}});
  const input={action:'createPO',operationId:'first',order:{prId:'pr1',supplierId:'supplier',items:[{productId:'water',productName:'Water',orderQty:20,unitCost:40,mrp:999,sellingPrice:999}]}};
  const first=await handleInventoryAction(db,'buyer',input);assert.equal(first.item.status,'PENDING_APPROVAL');assert.equal(first.item.items[0].mrp,undefined);
  const again=await handleInventoryAction(db,'buyer',input);assert.equal(again.item.id,first.item.id);assert.equal(db.read('counters/po').value,1);
  await assert.rejects(handleInventoryAction(db,'buyer',{...input,operationId:'duplicate'}));
  await handleInventoryAction(db,'checker',{action:'reviewPO',poId:first.item.id,decision:'REJECT'});
  assert.equal(Object.keys(db.read('purchase_requisitions/pr1').poAllocations).length,0);
  const replacement=await handleInventoryAction(db,'buyer',{...input,operationId:'replacement'});
  await handleInventoryAction(db,'checker',{action:'reviewPO',poId:replacement.item.id,decision:'APPROVE'});
  assert.equal(db.read(`purchase_orders/${first.item.id}`).status,'REJECTED');assert.equal(db.read(`purchase_orders/${replacement.item.id}`).status,'ORDERED');assert.equal(db.read('products/water').incomingQty,520);
});

test('hierarchy resolves product, subcategory, category and fallback; zero is an explicit minimum',()=>{
  const product={id:'p',categoryId:'sub',departmentId:'cat'},categories=[{id:'cat'},{id:'sub',parentId:'cat'}];
  const policies={store:{minimum:8},category_cat:{minimum:5},category_sub:{minimum:2},product_p:{minimum:0}};
  assert.equal(minimumMargin(product,categories,policies).minimum,0);
  policies.product_p.minimum=null;assert.equal(minimumMargin(product,categories,policies).minimum,2);
  delete policies.category_sub;assert.equal(minimumMargin(product,categories,policies).minimum,5);
  delete policies.category_cat;assert.equal(minimumMargin(product,categories,policies).minimum,8);
  delete policies.store;assert.equal(minimumMargin(product,categories,policies).minimum,null);
});

test('catalog creation/approval permission never grants margin authority; margin authority never edits catalog',async()=>{
  const db=fixture();
  for(const permissions of [['products_create','categories_create'],['products_propose','categories_propose'],['products_approve','categories_approve']]){
    db.put('users/staff',{roleId:'custom',isActive:true});db.put('roles/custom',{permissions});
    await assert.rejects(handleInventoryAction(db,'staff',{action:'setPolicy',scope:'product_water',minimum:3}),/margin_manage/);
  }
  const original=db.read('products/water');
  db.put('roles/custom',{permissions:['margin_manage']});
  await handleInventoryAction(db,'staff',{action:'setPolicy',scope:'product_water',minimum:3});
  assert.deepEqual(db.read('products/water'),original);
  db.put('roles/custom',{permissions:['margin_manage','products_create']});
  await handleInventoryAction(db,'staff',{action:'setPolicy',scope:'category_milk',minimum:4});
  assert.equal(db.read('margin_policies/category_milk').minimum,4);
  db.put('categories/milk',{status:'PENDING_APPROVAL'});
  await assert.rejects(handleInventoryAction(db,'staff',{action:'setPolicy',scope:'category_milk',minimum:1}),/approved and active/);
});

test('new role prerequisites do not silently grant catalog create/edit/approve',()=>{
  const prerequisites=getPrerequisitePermissions('margin_manage');
  assert.ok(prerequisites.includes('products_view'));
  assert.ok(!prerequisites.some(p=>/_(create|edit|approve|propose)$/.test(p)));
  assert.ok(!prerequisites.includes('products_view_cost'));
  assert.deepEqual(productEditPatch({name:'Renamed',minimumMargin:1,sellingPrice:52,mrp:55},true,true,true),{name:'Renamed'});
  assert.equal(canUserApproveTicket({type:'PRODUCT',submittedByUid:'maker'},{uid:'checker',roleId:'staff'},p=>p==='margin_manage'),false);
});

test('480 accepted grouped units and 20 damage commit atomically, preserve old stock and update PO by accepted units only',async()=>{
  const db=fixture();db.put('products/water',{...db.read('products/water'),stockQuantity:100});
  const result=await handleInventoryAction(db,'receiver',receive('bulk',480,20,[{quantity:80,mrp:50,expiryDate:'2030-06-01'},{quantity:50,mrp:50,expiryDate:'2030-07-01'},{quantity:70,mrp:55,expiryDate:'2030-08-01'},{quantity:280,mrp:55,expiryDate:'2030-09-01'}]));
  assert.equal(result.success,true);assert.equal(db.read('products/water').stockQuantity,580);
  assert.equal(Object.values(db.read('batch_stock/water').groups).length,4);
  assert.equal(db.read('purchase_orders/po1').items[0].receivedQty,480);
  assert.equal(db.read('purchase_orders/po1').items[0].damagedQty,20);
  const stock=await handleInventoryAction(db,'owner',{action:'stock',productId:'water'});
  assert.equal(stock.summary.unallocated,100);assert.equal(stock.summary.sellable,480);
  assert.equal(db.read('products/water').sellingPrice,0);
});

test('MRP/expiry matching merges physical batches but differing purchase costs retain separate receipt layers',async()=>{
  const db=fixture();await handleInventoryAction(db,'receiver',receive());
  db.put('purchase_orders/po2',{...db.read('purchase_orders/po1'),status:'ORDERED',totalReceivedQty:0,items:[{productId:'water',orderQty:500,receivedQty:0,unitCost:45}]});
  await handleInventoryAction(db,'receiver',{...receive('delivery2'),poId:'po2'});
  assert.equal(Object.keys(db.read('batch_stock/water').groups).length,1);
  assert.equal(Object.values(db.read('batch_stock/water').groups)[0].quantity,40);
  assert.deepEqual(Object.values(db.read('inventory_costs/water').layers).map(l=>l.unitCostPaise).sort(),[4000,4500]);
  const stock=await handleInventoryAction(db,'owner',{action:'stock',productId:'water'});
  assert.equal(stock.summary.sellable,20);assert.equal(stock.summary.pending,20);
  assert.equal(db.read('pricing_requests/water').status,'PENDING');
});

test('duplicate expiry/MRP rows consolidate; replaying a delivery does not add stock twice',async()=>{
  const db=fixture(),entry=receive('same',20,0,[{quantity:10,mrp:50,expiryDate:'2030-06-01'},{quantity:10,mrp:50,expiryDate:'2030-06-01'}]);
  await handleInventoryAction(db,'receiver',entry);await handleInventoryAction(db,'receiver',entry);
  assert.equal(db.read('products/water').stockQuantity,20);
  assert.equal(Object.keys(db.read('batch_stock/water').groups).length,1);
});

test('bad GRN totals, zero MRP, invalid dates and self-receiving fail without partial stock writes',async()=>{
  for(const patch of [receive('bad',501),receive('bad',490,20),receive('bad',20,0,[{quantity:19,mrp:50,expiryDate:''}]),receive('bad',20,0,[{quantity:20,mrp:0,expiryDate:''}]),receive('bad',20,0,[{quantity:20,mrp:50,expiryDate:'2027-02-30'}])]){
    const db=fixture();await assert.rejects(handleInventoryAction(db,'receiver',patch));assert.equal(db.read('products/water').stockQuantity,0);assert.equal(db.read('batch_stock/water'),undefined);
  }
  const db=fixture();db.put('purchase_orders/po1',{...db.read('purchase_orders/po1'),createdByUid:'receiver'});
  await assert.rejects(handleInventoryAction(db,'receiver',receive()),/Another officer/);
});

test('accepted GRN batches always require a printed MRP, including products marked MRP-optional', async () => {
  const db = fixture();
  db.put('products/water', { ...db.read('products/water'), mrpRequired: false });
  await assert.rejects(handleInventoryAction(db, 'receiver', receive('missing-mrp', 20, 0, [{ quantity: 20, mrp: '', expiryDate: '2030-06-01' }])), /printed MRP/);
  await assert.rejects(handleInventoryAction(db, 'receiver', receive('mrp-below-cost', 20, 0, [{ quantity: 20, mrp: 39, expiryDate: '2030-06-01' }])), /greater than the purchase cost/);
  await assert.rejects(handleInventoryAction(db, 'receiver', receive('missing-expiry', 20, 0, [{ quantity: 20, mrp: 50, expiryDate: '' }])), /Expiry date is required/);
  assert.equal(db.read('products/water').stockQuantity, 0);
  assert.equal(db.read('batch_stock/water'), undefined);
});

test('trusted price management needs no proposal or shelf checkbox and protects MRP and version',async()=>{
  const db=fixture();await handleInventoryAction(db,'receiver',receive());
  db.put('users/pricer',{roleId:'pricing',isActive:true});db.put('roles/pricing',{permissions:['pricing_approve','selling_price_view']});
  db.put('pricing_requests/water',{status:'PENDING',proposedBy:'pricer',proposedPricePaise:5000});
  await assert.rejects(handleInventoryAction(db,'receiver',{action:'setPrice',productId:'water',price:48,expectedVersion:1}),/Manage selling prices/);
  await handleInventoryAction(db,'pricer',{action:'setPrice',productId:'water',price:52,expectedVersion:1});
  const groups=db.read('batch_stock/water').groups, layers=db.read('inventory_costs/water').layers;
  assert.equal(stockSummary(groups,layers,5200,{minimum:10},'2026-12-09',20).sellable,0);
  await assert.rejects(handleInventoryAction(db,'pricer',{action:'setPrice',productId:'water',price:50,expectedVersion:0}),/price changed/);
  await handleInventoryAction(db,'pricer',{action:'setPrice',productId:'water',price:50,expectedVersion:2});
  assert.equal(db.read('retail_prices/water').pricePaise,5000);
  assert.equal(db.read('products/water').sellingPrice,0);
  assert.equal(db.read('pricing_requests/water').status,'PENDING');
  await assert.rejects(handleInventoryAction(db,'pricer',{action:'requestPrice',productId:'water',price:48}),/Unknown inventory/);
});

test('price changes leave existing unallocated stock unchanged and refuse a new price',async()=>{
  const db=fixture();db.put('products/water',{...db.read('products/water'),stockQuantity:30});
  await assert.rejects(handleInventoryAction(db,'owner',{action:'setPrice',productId:'water',price:48,expectedVersion:1}),/Set up existing stock details/);
  assert.equal(db.read('products/water').stockQuantity,30);
  assert.equal(db.read('retail_prices/water').pricePaise,4500);
});

test('financial sanitization works recursively; receiving-only staff cannot read costs or retail prices',async()=>{
  const db=fixture();
  const data=await handleInventoryAction(db,'receiver',{action:'receivingData'});
  assert.equal(data.orders[0].items[0].unitCost,undefined);
  await handleInventoryAction(db,'receiver',receive());
  assert.equal((await handleInventoryAction(db,'receiver',{action:'receivingData'})).orders.length,0);
  const stock=await handleInventoryAction(db,'receiver',{action:'stock',productId:'water'});
  assert.equal(stock.layers,undefined);assert.equal(stock.rule,undefined);assert.equal(stock.groups[0].mrpPaise,5000);
  assert.deepEqual(redactFinancial({unitCost:40,sellingPrice:45,mrp:50,items:[{subtotal:10,expiryDate:'2030-01-01'}]}, {permissions:[]}),{items:[{expiryDate:'2030-01-01'}]});
});


test('expired stock and unallocated legacy stock are not available for sale',()=>{
  const groups={a:{expiryDate:'2020-01-01',mrpPaise:5000}},layers={one:{batchId:'a',quantity:5,unitCostPaise:4000,receivedAt:'2020'}};
  assert.deepEqual(stockSummary(groups,layers,4500,{minimum:2},'2026-12-09',15),{physical:15,sellable:0,pending:0,blocked:5,unallocated:10});
  assert.throws(()=>allocateSale(groups,layers,1,4500,{minimum:2},'2026-12-09'),/eligible batch/);
});

test('checkout allocates across two batches at one approved price; refund restores original allocation',async()=>{
  const db=fixture();db.put('margin_policies/category_milk',{minimum:0});db.put('retail_prices/water',{pricePaise:1500,version:1,history:[]});
  db.put('purchase_orders/po1',{...db.read('purchase_orders/po1'),items:[{productId:'water',orderQty:500,receivedQty:0,unitCost:10}]});
  await handleInventoryAction(db,'receiver',receive('old',5,0,[{quantity:5,mrp:20,mrpConfirmed:true,expiryDate:'2030-01-01'}]));
  db.put('purchase_orders/po2',{...db.read('purchase_orders/po1'),status:'ORDERED',totalReceivedQty:0,items:[{productId:'water',orderQty:500,receivedQty:0,unitCost:12}]});
  await assert.rejects(handleInventoryAction(db,'receiver',{...receive('over',10,0,[{quantity:10,mrp:36.01,mrpConfirmed:true,expiryDate:'2030-06-01'}]),poId:'po2'}), /Maximum allowed printed MRP/);
  await handleInventoryAction(db,'receiver',{...receive('new',10,0,[{quantity:10,mrp:36,expiryDate:'2030-06-01'}]),poId:'po2'});
  await handleSalesAction(db,'owner',{action:'openRegister',operationId:'open',openingPaise:50000,registerName:'Counter'});
  const result=await handleSalesAction(db,'owner',{action:'checkout',customer:'Test Customer',customerPhone:'+12025550101',operationId:'sale',lines:[{productId:'water',quantity:7,expectedPricePaise:1500,unitPricePaise:1500,discountPaise:0}],payment:{cashPaise:10500,cashTenderedPaise:11000}});
  assert.equal(result.sale.totalPaise,10500);assert.deepEqual(result.sale.lines[0].batchAllocations.map(a=>a.quantity),[5,2]);assert.equal(db.read('products/water').stockQuantity,8);
  assert.ok(!JSON.stringify(result.sale).includes('unitCostPaise'));
  const again=await handleSalesAction(db,'owner',{action:'checkout',customer:'Test Customer',customerPhone:'+12025550101',operationId:'sale'});assert.equal(again.saleId,result.saleId);assert.equal(db.read('products/water').stockQuantity,8);
  await handleSalesAction(db,'owner',{action:'refund',operationId:'refund',saleId:result.saleId,reason:'Unopened return',method:'CASH',returns:[{productId:'water',quantity:1,restock:true}]});
  assert.equal(db.read('products/water').stockQuantity,9);assert.equal(db.read('sales/'+result.saleId).status,'PARTIALLY_REFUNDED');
});

test('checkout accepts anonymous electronic and split payments without a terminal reference', async () => {
  const db = fixture();
  await handleInventoryAction(db, 'receiver', receive('payment-test', 20));
  await handleSalesAction(db, 'owner', { action: 'openRegister', operationId: 'payment-open', openingPaise: 0, registerName: 'Counter' });
  const request = { action: 'checkout', operationId: 'split-sale', lines: [{ productId: 'water', quantity: 1, expectedPricePaise: 4500, unitPricePaise: 4500, discountPaise: 0 }], payment: { cashPaise: 2000, electronicPaise: 2500, cardPaise: 2500, upiPaise: 0, cashTenderedPaise: 2000, electronicMethod: 'CARD' } };
  const result = await handleSalesAction(db, 'owner', request);
  assert.equal(result.sale.customer, '');
  assert.equal(result.sale.customerPhone, '');
  assert.equal(result.sale.payment.cardPaise, 2500);
  await assert.rejects(handleSalesAction(db, 'owner', { ...request, operationId: 'too-many', lines: Array.from({ length: 9 }, (_, i) => ({ productId: `p${i}` })) }), /at most 8/);
  await assert.rejects(handleSalesAction(db, 'owner', { ...request, operationId: 'bad-split', payment: { ...request.payment, cashPaise: 1 } }), /allocations must equal/);
});

test('PO creation rejects missing or zero purchase costs before writing an order',async()=>{
 for(const unitCost of ['',null,undefined,0,'0',-1]){
  const db=fixture();db.put('users/buyer',{roleId:'buyer',isActive:true});db.put('roles/buyer',{permissions:['po_create','products_view_cost']});
  db.put('suppliers/supplier',{name:'Supplier',status:'ACTIVE',productIds:['water']});
  await assert.rejects(handleInventoryAction(db,'buyer',{action:'createPO',operationId:'bad-cost',order:{supplierId:'supplier',directReason:'Practice',items:[{productId:'water',orderQty:10,unitCost}]}}),/purchase cost|Purchase cost/);
  assert.equal(db.read('counters/po'),undefined);
 }
});


test('GRN invoice date follows PO creation in store time, independently of receipt timestamp', async () => {
  const db = fixture();
  db.put('purchase_orders/po1', {...db.read('purchase_orders/po1'), createdAt:'2025-07-01T21:00:00Z'});
  const request = receive('dates');
  delete request.invoiceDate;
  await handleInventoryAction(db, 'receiver', request);
  const receipt = db.read('goods_receipts/receiver_dates');
  assert.equal(receipt.invoiceDate, '2025-07-02');
  assert.ok(Number.isFinite(Date.parse(receipt.createdAt)));
});

test('final receipt closes a 50-unit order, records exceptions and credits only 34', async () => {
  const db = fixture();
  db.put('purchase_orders/po1',{...db.read('purchase_orders/po1'),items:[{productId:'water',orderQty:50,receivedQty:0,unitCost:40}]});
  const request = receive('final',34,4);
  const line = request.receivedItems[0];
  line.missingQty = 11;
  await assert.rejects(handleInventoryAction(db,'receiver',request), /must total/);
  line.missingQty = 12;
  line.rejectionReason = ' ';
  await assert.rejects(handleInventoryAction(db,'receiver',request), /rejection reason/);
  line.rejectionReason = ' Torn packaging ';
  const result = await handleInventoryAction(db,'receiver',request);
  const record = db.read('goods_receipts/' + result.grnId).receivedItems[0];
  assert.equal(record.rejectionReason, 'Torn packaging');
  assert.equal(record.missingQty, 12);
  assert.equal(record.damagedQty, 4);
  assert.equal(db.read('purchase_orders/po1').status, 'COMPLETED');
  assert.equal(db.read('products/water').stockQuantity,34);
  assert.equal(db.read('products/water').incomingQty,450);
  await assert.rejects(handleInventoryAction(db,'receiver',receive('again')), /not open/);
});

test('missing-only delivery closes without creating stock', async () => {
  const db = fixture();
  await handleInventoryAction(db,'receiver',receive('missing',0,0,[]));
  assert.equal(db.read('products/water').incomingQty,0);
  assert.equal(db.read('products/water').stockQuantity,0);
  assert.equal(db.read('purchase_orders/po1').status,'COMPLETED');
});
