import test from 'node:test';
import assert from 'node:assert/strict';
import { receiptMrpIssue } from '../functions/purchaseCost.js';
import { stockEligibility } from '../functions/pricingPolicy.js';

test('receipt MRP must exceed cost and unusual values require confirmation', () => {
  assert.match(receiptMrpIssue(78, 78), /greater/);
  assert.match(receiptMrpIssue(77, 78), /greater/);
  assert.equal(receiptMrpIssue(95, 78), '');
  assert.match(receiptMrpIssue(56787, 78), /confirm/);
  assert.equal(receiptMrpIssue(56787, 78, true), '');
  assert.match(receiptMrpIssue('', 78), /positive/);
});

test('sellability depends on actual cost and minimum margin even with high MRP', () => {
  const layer = { unitCostPaise: 7800, exception: { pricePaise: 9000, minimum: 15 } };
  const group = { mrpPaise: 5678700 };
  assert.equal(stockEligibility(layer, group, 9000, { minimum: 15 }, '2026-12-22'), 'LOW_MARGIN');
  assert.equal(stockEligibility(layer, group, 9000, { minimum: 10 }, '2026-12-22'), 'READY');
  assert.equal(stockEligibility(layer, group, 0, { minimum: 10 }, '2026-12-22'), 'PRICE_MISSING');
});
