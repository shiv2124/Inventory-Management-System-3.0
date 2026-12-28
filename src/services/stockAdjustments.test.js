import test from 'node:test';
import assert from 'node:assert/strict';
import { planStockAdjustment } from './stockAdjustments.js';
import { allocateSale, stockSummary } from '../../functions/pricingPolicy.js';
const group={id:'b',mrpPaise:12000,expiryDate:'2027-01-10'};
const layer={batchId:'b',quantity:20,damagedQuantity:3,unitCostPaise:7000,receivedAt:'2026-01-01'};
const today='2026-12-24', rule={minimum:10};
test('damage changes availability without reducing physical stock',()=>{
  const plan=planStockAdjustment({action:'MARK_DAMAGED',quantity:4,layer,group,today});
  assert.deepEqual(plan,{quantity:4,layerQuantity:20,damagedQuantity:7,delta:0});
  const layers={l:{...layer,damagedQuantity:7}};
  assert.equal(stockSummary({b:group},layers,10000,rule,today,20).sellable,13);
  assert.equal(stockSummary({b:group},layers,10000,rule,today,20).blocked,7);
  assert.throws(()=>allocateSale({b:group},layers,14,10000,rule,today));
  assert.equal(allocateSale({b:group},layers,13,10000,rule,today)[0].quantity,13);
});
test('discard and expiry never double-count damaged stock',()=>{
  assert.equal(planStockAdjustment({action:'DISCARD_DAMAGED',quantity:2,layer,group,today}).delta,-2);
  const expired={...group,expiryDate:'2026-12-23'};
  assert.equal(stockSummary({b:expired},{l:layer},10000,rule,today,20).blocked,20);
  assert.throws(()=>planStockAdjustment({action:'DISCARD_EXPIRED',quantity:18,layer,group:expired,today}));
  assert.throws(()=>planStockAdjustment({action:'MARK_DAMAGED',quantity:1,layer,group:expired,today}));
  assert.throws(()=>allocateSale({b:expired},{l:layer},1,10000,rule,today));
});
