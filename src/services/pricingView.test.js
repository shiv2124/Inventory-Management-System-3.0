import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPricingView,previewPrice,matchesAvailability,canViewPricing} from './pricingView.js';

function fixture(){
 const product={id:'tea',name:'Tea',categoryId:'root',stockQuantity:16,unit:'pcs'};
 const categories=[{id:'root'}],policies={store:{minimum:10}},prices={tea:{pricePaise:6000,version:1}};
 const inputs={date:'2026-12-10',policyVersions:{store:{version:'v1',configured:true},__epoch:{version:'e1'}},priceVersions:{tea:{version:1}},
  batches:{tea:{groups:{old:{id:'old',quantity:6},incoming:{id:'incoming',quantity:10}}}},
  receipts:{tea:{layers:{a:{batchId:'old',quantity:6,receivedQuantity:8,poId:'po1',grnId:'grn1',supplierName:'Supplier A',invoiceNumber:'INV-01',expiryDate:'2027-01-01',receivedAt:'2026-12-01'},b:{batchId:'incoming',quantity:10,poId:'po2',grnId:'grn2',supplierName:'Supplier B',invoiceNumber:'INV-02',expiryDate:'2027-02-01',receivedAt:'2026-12-10'}}}},
  approvals:{tea:{layers:{a:{status:'READY',scopeIndexed:true,priceVersion:1,policyStamp:'store:v1',epoch:'e1'},b:{status:'PENDING',reason:'MRP_CONFLICT'}}}}};
 const labels={tea:{groups:{old:{mrpPaise:6000,expiryDate:'2027-01-01'},incoming:{mrpPaise:4500,expiryDate:'2027-02-01'}}}};
 const orders=[{id:'po1',poNumber:'PO-1',items:[{productId:'tea',unitCost:40}]},{id:'po2',poNumber:'PO-2',items:[{productId:'tea',unitCost:40}]}];
 const make=(can=()=>true)=>buildPricingView(product,categories,inputs,labels,orders,prices,policies,can);
 return {product,inputs,labels,orders,policies,prices,make};
}
test('worklist links pending units to their actual receipt while older stock stays sellable',()=>{
 const {make}=fixture(),v=make();
 assert.deepEqual(v.summary,{physical:16,sellable:6,pending:10,blocked:0,unallocated:0});
 assert.equal(v.layers[0].receivedQuantity,8);assert.equal(v.layers[1].receivedQuantity,null);
 assert.equal(v.layers[1].issue,'MRP_CONFLICT');assert.equal(v.layers[1].invoiceNumber,'INV-02');assert.equal(v.layers[1].poNumber,'PO-2');
 assert.equal(v.groups[1].pending,10);assert.equal(v.needsAttention,true);
});
test('stock-only viewers get provenance and quantities without cost, MRP or margin',()=>{
 const {make}=fixture(),v=make(()=>false);
 assert.equal(v.layers.length,2);assert.equal(v.layers[0].supplierName,'Supplier A');
 assert.equal('unitCostPaise' in v.layers[0],false);assert.equal('grossMargin' in v.layers[0],false);assert.equal(v.groups[0].mrpPaise,undefined);
 assert.equal(v.layers[1].issue,'AWAITING_VERIFICATION');
});
test('price preview keeps lower-MRP receipts pending without blocking other batches',()=>{
 const f=fixture(),preview=previewPrice(f.make(),f.product,'61',f.inputs.date);
 assert.equal(preview.canSave,true);assert.equal(preview.mrpConflict,16);assert.equal(preview.totals.pending,16);
 const common=previewPrice(f.make(),f.product,'45',f.inputs.date);
 assert.equal(common.canSave,true);assert.equal(common.totals.sellable,16);assert.equal(common.rows[0].previewMargin.toFixed(2),'11.11');
});

test('selling-price confirmation rejects invalid amounts before a save can be requested',()=>{
 const f=fixture();
 for(const candidate of ['',0,-1,'invalid',1000000.01,700000000000000,'1.001'])assert.ok(previewPrice(f.make(),f.product,candidate,f.inputs.date).error,String(candidate));
 assert.equal(previewPrice(f.make(),f.product,1000000,f.inputs.date).error,undefined);
 assert.equal(previewPrice(f.make(),f.product,1000000,f.inputs.date).canSave,true);
});
test('lowering price shows old and new receipt quantities that lose the margin check',()=>{
 const f=fixture(),preview=previewPrice(f.make(),f.product,'42',f.inputs.date);
 assert.equal(preview.canSave,false);assert.equal(preview.marginConflict,16);assert.equal(preview.totals.pending,16);assert.ok(preview.rows.every(r=>r.previewIssue==='LOW_MARGIN'));
});
test('valid but unverified receipts do not masquerade as an actual pricing error',()=>{
 const f=fixture();f.labels.tea.groups.incoming.mrpPaise=6500;
 assert.equal(f.make().layers[1].issue,'AWAITING_VERIFICATION');assert.equal(f.make().layers[1].diagnostic,'READY');
});
test('different receipt costs in one batch can produce mixed eligibility',()=>{
 const f=fixture();f.inputs.receipts.tea.layers.b.batchId='old';f.inputs.batches.tea.groups.old.quantity=16;delete f.inputs.batches.tea.groups.incoming;f.orders[1].items[0].unitCost=59;
 const v=f.make();assert.equal(v.groups.length,1);assert.equal(v.groups[0].sellable,6);assert.equal(v.groups[0].pending,10);assert.equal(v.layers[1].issue,'LOW_MARGIN');
});
test('damaged physical stock remains tracked without blocking other receipts in the batch',()=>{
 const f=fixture();
 f.inputs.receipts.tea.layers.b.batchId='old';
 f.inputs.receipts.tea.layers.a.damagedQuantity=2;
 f.inputs.batches.tea.groups.old.quantity=16;
 delete f.inputs.batches.tea.groups.incoming;
 const v=f.make();
 assert.equal(v.groups[0].quantity,16);
 assert.equal(v.groups[0].blockedQuantity,2);
 assert.equal(v.groups[0].sellable,4);
 assert.equal(v.groups[0].pending,10);
 assert.equal(previewPrice(v,f.product,'45',f.inputs.date).totals.sellable,14);
});
test('expired and unallocated stock cannot be made eligible by a price preview',()=>{
 const f=fixture();f.inputs.receipts.tea.layers.b.expiryDate='2020-01-01';f.labels.tea.groups.incoming.expiryDate='2020-01-01';f.product.stockQuantity=18;
 const v=f.make(),preview=previewPrice(v,f.product,'45',f.inputs.date);
 assert.equal(v.summary.blocked,10);assert.equal(v.summary.unallocated,2);assert.equal(preview.canSave,false);assert.equal(preview.totals.blocked,10);
});
test('zero-stock unpriced products are listed but do not inflate the attention badge',()=>{
 const f=fixture();f.product.stockQuantity=0;f.inputs.receipts.tea.layers={};f.inputs.batches.tea.groups={};delete f.prices.tea;
 const v=f.make();assert.ok(v.issues.includes('PRICE_MISSING'));assert.equal(v.needsAttention,false);assert.equal(v.ready,false);
 for(const value of ['',0,-1,'12.345'])assert.ok(previewPrice(v,f.product,value,f.inputs.date).error);
 assert.equal(previewPrice(v,f.product,'45',f.inputs.date).canSave,true);
});
test('availability filters overlap correctly and cashier price visibility grants no management page',()=>{
 assert.equal(matchesAvailability({sellable:6,pending:10},'sellable'),true);assert.equal(matchesAvailability({sellable:6,pending:10},'pending'),true);
 assert.equal(canViewPricing(p=>p==='selling_price_view'),false);assert.equal(canViewPricing(p=>p==='pricing_view'),true);
});

test('one incoming receipt can report both MRP and margin conflicts',()=>{
 const f=fixture();f.orders[1].items[0].unitCost=59;
 const v=f.make();assert.ok(v.issues.includes('MRP_CONFLICT'));assert.ok(v.issues.includes('LOW_MARGIN'));
 assert.deepEqual(v.layers[1].issues,['MRP_CONFLICT','LOW_MARGIN']);
});


test('unallocated-only stock is not a pricing work item, but still blocks an unsafe price activation',()=>{
 const f=fixture();f.inputs.receipts.tea.layers={};f.inputs.batches.tea.groups={};
 const v=f.make();assert.equal(v.summary.unallocated,16);assert.equal(v.needsAttention,false);assert.equal(v.issues.includes('UNALLOCATED'),false);
 assert.equal(previewPrice(v,f.product,'45',f.inputs.date).canSave,false);
});
