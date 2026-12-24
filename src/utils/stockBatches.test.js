import test from 'node:test';
import assert from 'node:assert/strict';
import { batchIdentity, normalizedExpiryGroups, creditBatchGroups } from './stockBatches.js';
import { grnEntryIssue } from './grnValidation.js';
import { receiptProgress } from './receiptProgress.js';
import { purchasePriceIssue } from './productPricing.js';

const prices = { unitCost: 18, mrp: 20, sellingPrice: 20 };
const line = { productId: 'water', receivedQty: 480, damagedQty: 20, rejectionReason: "Broken", remainingQty: 500,
  expiryGroups: [{ quantity: 80, expiryDate: '2027-06-01' }, { quantity: 50, expiryDate: '2027-07-01' },
    { quantity: 70, expiryDate: '2027-08-01' }, { quantity: 280, expiryDate: '2027-09-01' }] };
const entry = receivedItems => ({ invoiceNumber: 'INV-1', invoiceDate: '2026-12-08', receivedItems });

test('480 accepted expiry units plus 20 damaged pass; the PO closes without crediting rejected units', () => {
  assert.equal(grnEntryIssue(entry([line])), null);
  const progress = receiptProgress([{ productId: 'water', orderQty: 500, receivedQty: 0 }], [line]);
  assert.equal(progress.totalReceivedQty, 480);
  assert.equal(progress.status, 'COMPLETED');
  assert.equal(progress.items[0].damagedQty, 20);
});

test('mismatching expiry totals, empty allocations, invalid quantities and invalid dates are rejected', () => {
  for (const expiryGroups of [[], [{ quantity: 479, expiryDate: '' }], [{ quantity: 481, expiryDate: '' }],
    [{ quantity: 480, expiryDate: '2027-02-30' }], [{ quantity: 0, expiryDate: '' }], [{ quantity: 1.5, expiryDate: '' }]]) {
    assert.equal(grnEntryIssue(entry([{ ...line, expiryGroups }])).field, 'expiryGroups');
  }
  assert.equal(grnEntryIssue(entry([{ ...line, damagedQty: 21 }])).field, 'receivedQty');
  assert.equal(grnEntryIssue(entry([{ ...line, remainingQty: 490 }])).field, 'receivedQty');
});

test('damaged-only entry creates no accepted allocation; no-expiry products remain supported', () => {
  assert.equal(grnEntryIssue(entry([{ ...line, receivedQty: 0, damagedQty: 500, expiryGroups: [] }])), null);
  assert.equal(grnEntryIssue(entry([{ ...line, expiryGroups: [{ quantity: 480, expiryDate: '' }] }])), null);
});

test('duplicate expiry dates consolidate before matching batches', () => {
  assert.deepEqual(normalizedExpiryGroups([{ quantity: '10', expiryDate: '2027-06-01' }, { quantity: 20, expiryDate: '2027-06-01' }]), [{ quantity: 30, expiryDate: '2027-06-01' }]);
});

test('identity matches all price and expiry fields, independent of supplier and receipt', async () => {
  const base = await batchIdentity('water', prices, '2027-06-01');
  assert.equal(await batchIdentity('water', { ...prices, unitCost: '18.00', supplier: 'other' }, '2027-06-01'), base);
  for (const field of ['unitCost', 'mrp', 'sellingPrice']) assert.notEqual(await batchIdentity('water', { ...prices, [field]: prices[field] + 1 }, '2027-06-01'), base);
  assert.notEqual(await batchIdentity('water', prices, '2027-07-01'), base);
  assert.notEqual(await batchIdentity('other', prices, '2027-06-01'), base);
});

test('new receipts reuse matching batch, add only new quantity and leave legacy stock unallocated', () => {
  const allocation = { batchId: 'BAT-a', ...prices, expiryDate: '2027-06-01', quantity: 30 };
  const first = creditBatchGroups(null, [allocation], { now: 'one', receiptId: 'grn1' });
  assert.equal(first['BAT-a'].quantity, 30); // Existing aggregate stock is never imported here.
  const second = creditBatchGroups({ groups: first }, [{ ...allocation, quantity: 20 }, { ...allocation, batchId: 'BAT-b', quantity: 5 }], { now: 'two', receiptId: 'grn2' });
  assert.equal(second['BAT-a'].quantity, 50);
  assert.equal(second['BAT-a'].firstReceiptId, 'grn1');
  assert.equal(second['BAT-a'].lastReceiptId, 'grn2');
  assert.equal(second['BAT-b'].quantity, 5);
  assert.equal(first['BAT-a'].quantity, 30);
});

test('30 unique dates create 30 identities while an existing matching identity is reused', async () => {
  const ids = await Promise.all(Array.from({ length: 30 }, (_, i) => batchIdentity('water', prices, `2027-06-${String(i + 1).padStart(2, '0')}`)));
  assert.equal(new Set(ids).size, 30);
  assert.equal(ids[0], await batchIdentity('water', prices, '2027-06-01'));
});

test('PO pricing validates its new MRP and retail price instead of stale product defaults', () => {
  const products = [{ id: 'water', name: 'Water', purchasePrice: 18, mrp: 20, sellingPrice: 20 }];
  assert.equal(purchasePriceIssue([{ productId: 'water', unitCost: 21, mrp: 25, sellingPrice: 24 }], products), '');
  assert.match(purchasePriceIssue([{ productId: 'water', unitCost: 21, mrp: 25, sellingPrice: 26 }], products), /MRP/);
  assert.equal(products[0].mrp, 20);
});
