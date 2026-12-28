import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { watchStockInputs, projectAvailability, projectStockDetails, joinReceivingOrders, joinReceiptMRP } from './liveInventory.js';

test('stock subscriptions stay attached while idle; midnight and updates cause no new reads/subscriptions', () => {
  const callbacks={}, subscriptions=[], stopped=[], updates=[];
  let time=Date.parse('2026-12-09T14:00:00+05:30'), alarm, delay, cancelled=false;
  const stop=watchStockInputs((name,update)=>{ subscriptions.push(name);callbacks[name]=update;return()=>stopped.push(name); }, value=>updates.push(value), assert.fail,
    {now:()=>time,schedule:(work,ms)=>{alarm=work;delay=ms;return 1;},cancel:()=>{cancelled=true;}});
  assert.equal(subscriptions.length,5);
  assert.equal(updates.length,0);
  for (const name of subscriptions) callbacks[name]([]);
  assert.equal(delay,10*60*60*1000);
  // Advance eight idle hours. There is no 15s/20s fetch timer to fire.
  time+=8*60*60*1000;
  assert.equal(subscriptions.length,5);
  callbacks.receipt_stock([{id:'water',layers:{a:{quantity:8}}}]);
  assert.equal(updates.at(-1).receipts.water.layers.a.quantity,8);
  assert.equal(subscriptions.length,5);
  time=Date.parse('2026-12-10T00:00:00+05:30');alarm();
  assert.equal(updates.at(-1).date,'2026-12-10');
  assert.equal(subscriptions.length,5);
  const count=updates.length;stop();callbacks.receipt_stock([]);alarm();
  assert.equal(updates.length,count);assert.equal(stopped.length,5);assert.ok(cancelled);
});

test('local availability respects versions, policies, expiry, blocked stock and unallocated legacy quantities', () => {
  const products=[{id:'water',categoryId:'milk',stockQuantity:50},{id:'legacy',stockQuantity:23}];
  const categories=[{id:'milk',parentId:'dairy'}];
  const approval={status:'READY',scopeIndexed:true,priceVersion:2,policyStamp:'category_milk:v1',epoch:'e1'};
  const inputs={date:'2026-12-09',priceVersions:{water:{version:2}},policyVersions:{category_milk:{configured:true,version:'v1'},__epoch:{version:'e1'}},
    batches:{water:{groups:{ready:{},pending:{},expired:{},blocked:{blocked:true}}}},receipts:{water:{layers:{
      a:{batchId:'ready',quantity:10,expiryDate:'2027-01-01'},b:{batchId:'pending',quantity:20,expiryDate:'2027-01-01'},
      c:{batchId:'expired',quantity:5,expiryDate:'2026-12-08'},d:{batchId:'blocked',quantity:5,expiryDate:'2027-01-01'},
    }}},approvals:{water:{layers:{a:approval}}}};
  const result=projectAvailability(products,categories,inputs);
  assert.deepEqual(result.water,{physical:50,sellable:10,pending:20,blocked:10,unallocated:10});
  assert.equal(result.legacy.unallocated,23);
  assert.equal(projectAvailability(products,categories,{...inputs,policyVersions:{...inputs.policyVersions,__epoch:{version:'e2'}}}).water.sellable,0);
  assert.equal(projectAvailability(products,categories,{...inputs,priceVersions:{water:{version:3}}}).water.sellable,0);
  assert.equal(projectAvailability(products,categories,{...inputs,date:'2027-01-02'}).water.blocked,40);
});

test('receiving joins use live quantities and statuses while preserving authorized agreed costs', () => {
  const publicPO={id:'po',status:'PARTIALLY_RECEIVED',totalReceivedQty:20,items:[{productId:'water',orderQty:30,receivedQty:20}]};
  const privatePO={...publicPO,status:'ORDERED',totalAmount:900,items:[{productId:'water',orderQty:30,receivedQty:0,unitCost:30}]};
  assert.equal(joinReceivingOrders([publicPO],[privatePO])[0].items[0].unitCost,30);
  assert.equal(joinReceivingOrders([publicPO],[privatePO])[0].items[0].receivedQty,20);
  assert.equal(joinReceivingOrders([publicPO],[privatePO])[0].status,'PARTIALLY_RECEIVED');
  assert.ok(!JSON.stringify(joinReceivingOrders([publicPO],[])).includes('unitCost'));
  const grn={id:'grn',receivedItems:[{productId:'water',batchAllocations:[{batchId:'batch',quantity:20}]}]};
  assert.equal(joinReceiptMRP([grn],[{id:'grn',groups:{batch:{mrp:50}}}])[0].receivedItems[0].batchAllocations[0].mrp,50);
  assert.ok(!JSON.stringify(joinReceiptMRP([grn],[])).includes('mrp'));
});

test('global data providers and dispatch cards cannot reintroduce gateway polling', async () => {
  const files=['src/context/PricingContext.jsx','src/context/DataContext.jsx','src/components/purchases/PODispatchStatus.jsx'];
  for(const file of files){const source=await readFile(file,'utf8');assert.doesNotMatch(source,/setInterval\s*\(/,file);assert.doesNotMatch(source,/action\s*:\s*['"](?:receivingData|availability|dispatchStatus)['"]/,file);}
});

test('stock details join preloaded receipts and permitted costs without network access',()=>{
  const product={id:'a',categoryId:'milk',stockQuantity:10};
  const inputs={date:'2026-12-09',receipts:{a:{layers:{receipt:{batchId:'batch',poId:'po',quantity:10}}}},
    batches:{a:{groups:{batch:{id:'batch',quantity:10}}}},approvals:{},priceVersions:{},policyVersions:{}};
  const labels={a:{groups:{batch:{mrpPaise:5000,expiryDate:'2027-01-01'}}}},orders=[{id:'po',items:[{productId:'a',unitCost:40}]}];
  const full=projectStockDetails(product,[],inputs,labels,orders,{a:{pricePaise:4500}},{store:{minimum:10}},()=>true);
  assert.equal(full.layers[0].unitCostPaise,4000);assert.equal(full.layers[0].eligibility,'READY');
  assert.equal(full.groups[0].mrpPaise,5000);assert.equal(full.summary.pending,10);
  const restricted=projectStockDetails(product,[],inputs,labels,orders,{}, {},()=>false);
  assert.deepEqual(restricted.layers,[]);assert.equal(restricted.groups[0].mrpPaise,undefined);
  const missing=projectStockDetails(product,[],inputs,labels,[],{}, {},()=>true);
  assert.equal(missing.layers[0].unitCostPaise,null);
});

test('opening batch cards has no gateway read and policy saving has no per-product binding loop',async()=>{
  const card=await readFile('src/components/products/BatchStockPanel.jsx','utf8');
  assert.doesNotMatch(card,/useEffect|action\s*:\s*['"]stock['"]|getDocs?\s*\(/);
  const gateway=await readFile('src/services/sparkGateway.js','utf8');
  const branch=gateway.slice(gateway.indexOf("if(action==='setPolicy')"),gateway.indexOf('const result=await handleInventoryAction'));
  assert.match(branch,/validateMarginChange/);
  assert.doesNotMatch(branch,/pricing_rule_bindings/);
  assert.equal((branch.match(/tx\.set\(/g)||[]).length,3);
});
