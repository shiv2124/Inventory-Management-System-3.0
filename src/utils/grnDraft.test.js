import { splitReceiptGroup } from './grnDraft.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyReceiptGroup, receiptItemsForValidation } from './grnDraft.js';
import { grnEntryIssue, grnLineIssues, spotLineIssues } from './grnValidation.js';

test('a visible default MRP/expiry row does not fabricate stock or block damaged-only receiving',()=>{
  const items=[{productId:'a',remainingQty:30,receivedQty:0,damagedQty:2,missingQty:28,rejectionReason:"Leak",expiryGroups:[emptyReceiptGroup()]},
    {productId:'b',remainingQty:30,receivedQty:0,damagedQty:0,missingQty:30,expiryGroups:[emptyReceiptGroup()]}];
  const normalized=receiptItemsForValidation(items);
  assert.deepEqual(normalized.map(item=>item.expiryGroups),[[],[]]);
  assert.equal(items[0].expiryGroups.length,1);
  assert.equal(grnEntryIssue({invoiceNumber:'INV-1',invoiceDate:'2026-12-09',receivedItems:normalized}),null);
});

test('accepted stock still requires MRP and an exact split despite the new default row',()=>{
  const item={productId:'a',remainingQty:10,receivedQty:10,damagedQty:0,expiryGroups:[{quantity:10,mrp:'',expiryDate:''}]};
  const validate=()=>grnEntryIssue({invoiceNumber:'INV-1',invoiceDate:'2026-12-09',receivedItems:receiptItemsForValidation([item])});
  assert.match(validate().message,/MRP/);
  item.expiryGroups[0].mrp=32;assert.equal(validate(),null);
  item.expiryGroups[0].quantity=9;assert.match(validate().message,/equal the accepted/);
});

const row = { productId: 'butter', remainingQty: 30, receivedQty: 15, damagedQty: 0, unitCost: 78,
  expiryGroups: [{quantity: 15, mrp: 95, expiryDate: '2099-01-01'}] };
const check = changes => grnEntryIssue({invoiceNumber: 'INV', invoiceDate: '2026-12-23', receivedItems: [{...row, missingQty: changes.damagedQty ? 0 : 15, ...changes}]});

test('overflow marks only the edited quantity and clears at the outstanding limit', () => {
  assert.equal(check({receivedQty: 45}).field, 'receivedQty');
  assert.equal(check({receivedQty: 0, damagedQty: 45}).field, 'damagedQty');
  for (const field of ['damagedQty', 'receivedQty']) {
    const changes = {damagedQty: 16, lastQuantityField: field};
    assert.deepEqual(grnLineIssues({...row, ...changes}).map(i => i.field), [field]);
    assert.equal(check(changes).field, field);
    assert.equal(check({...changes, damagedQty: 15, rejectionReason:"Broken"}), null);
  }
});

test('batch quantity, MRP and typed expiry errors target the exact row', () => {
  const batch = row.expiryGroups[0];
  const validate = changes => check({expiryGroups: [{...batch, ...changes}]});
  assert.equal(validate({quantity: ''}).control, 'expiryGroupQuantity-0');
  assert.equal(validate({quantity: 16}).control, 'expiryGroupQuantity-0');
  assert.equal(check({expiryGroups: [{...batch, quantity: 10}, {...batch, quantity: 6}]}).control, 'expiryGroupQuantity-1');
  assert.match(validate({mrp: 78}).message, /greater/);
  assert.match(validate({mrp: 234.01, mrpConfirmed: true}).message, /234\.00/);
  assert.equal(validate({mrp: 234}), null);
  assert.equal(validate({expiryDate: '2000-01-01'}).control, 'expiryGroupDate-0');
  assert.equal(validate({expiryDate: ''}).control, 'expiryGroupDate-0');
  assert.equal(check({receivedQty: 0, damagedQty: 5, missingQty:25,rejectionReason:"Broken", expiryGroups: [emptyReceiptGroup()]}), null);
  assert.deepEqual(grnLineIssues(row, '2099-01-01'), []);
  assert.match(grnLineIssues(row, '2099-01-02')[0].message, /past/);
});

test('underfilled receipts show the remainder until added in both forms', () => {
  for (const quantity of [23, 25]) {
    const groups = [{quantity, mrp: 95, expiryDate: '2099-01-01'}];
    const spot = {quantity: 30, unitCost: 78, productName: 'Butter', expiryGroups: groups};
    const normal = {...row, receivedQty: 30, expiryGroups: groups};
    assert.match(grnLineIssues(normal)[0].message, /remaining/);
    assert.match(spotLineIssues(spot)[0].message, /inward quantity/);
    const expiryGroups = splitReceiptGroup(groups, 30);
    assert.equal(expiryGroups[1].quantity, 30 - quantity);
    assert.deepEqual(grnLineIssues({...normal, expiryGroups}), []);
    assert.deepEqual(spotLineIssues({...spot, expiryGroups}), []);
    assert.match(spotLineIssues({...spot, expiryGroups}, '2026-01-01', true)[0].message, /expiry date/);
  }
});

test('spot receipt checks the entered cost, quantity and manually typed expiry', () => {
  const draft = {quantity: 15, unitCost: 30, productName: 'Butter', expiryGroups: row.expiryGroups};
  assert.match(spotLineIssues(draft)[0].message, /90.00/);
  assert.deepEqual(spotLineIssues({...draft, unitCost: 40}), []);
  assert.match(spotLineIssues({...draft, unitCost: 96})[0].message, /greater than the unit cost/);
  assert.match(spotLineIssues({...draft, unitCost: 40}, '2100-01-01')[0].message, /past/);
  assert.equal(spotLineIssues({...draft, quantity: 100001})[0].field, 'quantity');
});
