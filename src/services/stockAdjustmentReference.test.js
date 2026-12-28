import test from 'node:test';
import assert from 'node:assert/strict';
import {stockAdjustmentReference} from './stockAdjustmentReference.js';

test('found stock references its originating adjustment movement', () => {
  assert.deepEqual(stockAdjustmentReference({id:'adj_abc123',costSource:'EXISTING_STOCK_SETUP'}), {id:'abc123',number:'ADJ-abc123'});
});

test('purchase receipts and unrelated opening stock do not receive adjustment links', () => {
  assert.equal(stockAdjustmentReference({id:'adj_abc123',costSource:'PO'}), null);
  assert.equal(stockAdjustmentReference({id:'opening_1',costSource:'EXISTING_STOCK_SETUP'}), null);
  assert.equal(stockAdjustmentReference(null), null);
});
