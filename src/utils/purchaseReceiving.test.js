import test from 'node:test';
import assert from 'node:assert/strict';
import { purchaseUnitCost } from './purchaseCost.js';
import { grnEntryIssue } from './grnValidation.js';
import { receiptProgress } from './receiptProgress.js';
import { prQuantityIssue } from './prQuantity.js';

const line = { productId: 'rice', receivedQty: 10, damagedQty: 0, remainingQty: 10, batchNumber: 'B-1', expiryDate: '' };
const entry = { invoiceNumber: 'INV-1', invoiceDate: '2026-12-07', receivedItems: [line] };
test('PO defaults keep missing or zero costs blank rather than estimating them from selling price', () => {
  assert.equal(purchaseUnitCost({ purchasePrice: 50, costPrice: 45, sellingPrice: 90 }), 50);
  assert.equal(purchaseUnitCost({ purchasePrice: 0, costPrice: 45 }), '');
  assert.equal(purchaseUnitCost({ sellingPrice: 100 }), '');
  assert.equal(purchaseUnitCost(undefined, 35), 35);
});
test('saved PO rate remains separate from later defaults and zero defaults are not offered', () => {
  const product = { purchasePrice: 50 };
  const poLine = { unitCost: 55 };
  product.purchasePrice = 60;
  assert.equal(purchaseUnitCost(product), 60);
  assert.equal(purchaseUnitCost({ purchasePrice: poLine.unitCost }, product.purchasePrice), 55);
  assert.equal(purchaseUnitCost({ purchasePrice: 0 }, product.purchasePrice), '');
});
test('missing invoice number and invalid invoice date target the appropriate custom field', () => {
  assert.equal(grnEntryIssue({ ...entry, invoiceNumber: ' ' }).field, 'invoiceNumber');
  assert.equal(grnEntryIssue({ ...entry, invoiceDate: '' }).field, 'invoiceDate');
  assert.equal(grnEntryIssue({ ...entry, invoiceDate: '2026-02-30' }).field, 'invoiceDate');
});
test('over-receipt targets the product and batch number entry is no longer required', () => {
  assert.deepEqual(grnEntryIssue({ ...entry, receivedItems: [{ ...line, receivedQty: 11 }] }), { field: 'receivedQty', productId: 'rice', message: 'Accepted, rejected and missing quantities must total 10 units. Entered 11.' });
  assert.equal(grnEntryIssue({ ...entry, receivedItems: [{ ...line, batchNumber: '' }] }), null);
});
test('valid accepted delivery and damaged-only delivery validate without native browser constraints', () => {
  assert.equal(grnEntryIssue(entry), null);
  assert.equal(grnEntryIssue({ ...entry, receivedItems: [{ ...line, receivedQty: 0, damagedQty: 10, rejectionReason: 'Broken', batchNumber: '' }] }), null);
  assert.equal(grnEntryIssue({ ...entry, receivedItems: [{ ...line, receivedQty: 0 }] }).field, 'receivedQty');
});
test('invalid whole quantities and malformed expiry dates produce custom errors', () => {
  for (const receivedQty of [-1, 1.5, Infinity]) assert.equal(grnEntryIssue({ ...entry, receivedItems: [{ ...line, receivedQty }] }).field, 'receivedQty');
  assert.equal(grnEntryIssue({ ...entry, receivedItems: [{ ...line, expiryDate: '2026-02-30' }] }).field, 'expiryDate');
});

test('PR quantity rejects blank and zero at submission while accepting replacement text', () => {
  for (const requestedQty of ['', '0', 0, -1, '1.5', Infinity]) {
    assert.equal(prQuantityIssue([{ productId: 'rice', productName: 'Rice', requestedQty }]).productId, 'rice');
  }
  assert.equal(prQuantityIssue([{ requestedQty: '24' }]), null);
});

test('all outstanding units must be accounted for per product before closing', () => {
  const item = { ...line, receivedQty: 34, remainingQty: 50, damagedQty: 4, missingQty: 12 };
  const check = changes => grnEntryIssue({...entry, receivedItems: [{...item, ...changes}]});
  assert.equal(check({missingQty: 11}).field, 'missingQty');
  assert.equal(check({missingQty: 12.5}).field, 'missingQty');
  assert.equal(check({rejectionReason: '  '}).field, 'rejectionReason');
  assert.equal(check({rejectionReason: 'Broken seals'}), null);
  assert.equal(check({damagedQty: '', missingQty: 16}), null);
  assert.equal(check({receivedQty: 0, damagedQty: 0, missingQty: 50}), null);
  assert.throws(() => receiptProgress([{productId:'rice',orderQty:50},{productId:'oil',orderQty:1}],
    [{...item, rejectionReason:'Broken'}]), /every outstanding/);
});

test('receipts reject stale over-receipts and duplicate lines; damage does not credit stock', () => {
  const items = [{ productId: 'rice', productName: 'Rice', orderQty: 30, receivedQty: 20 }];
  assert.throws(() => receiptProgress(items, [{ ...line, receivedQty: 11 }]), /must total/);
  assert.throws(() => receiptProgress(items, [line, line]), /repeated product/);
  assert.throws(() => receiptProgress(items, [{ ...line, productId: 'unknown' }]), /Invalid/);
  const progress = receiptProgress(items, [{ ...line, receivedQty: 0, damagedQty: 3, missingQty: 7, rejectionReason: "Broken" }]);
  assert.equal(progress.totalReceivedQty, 20);
  assert.equal(progress.items[0].damagedQty, 3);
  assert.equal(progress.status, 'COMPLETED');
});
