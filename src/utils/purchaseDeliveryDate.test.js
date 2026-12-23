import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryDateIssue, earliestDeliveryDate, suggestedDeliveryDate } from '../../functions/purchaseDeliveryDate.js';
import { localDateInputMinimum, expectedDateIssue } from './purchaseDeliveryDate.js';

test('purchase delivery dates include today and reject prior device/store dates', () => {
  const now = new Date('2026-12-11T12:00:00+05:30');
  assert.equal(earliestDeliveryDate(now), '2026-12-11');
  assert.equal(deliveryDateIssue('2026-12-11', now), '');
  assert.equal(deliveryDateIssue('2026-12-12', now), '');
  assert.match(deliveryDateIssue('2026-12-10', now), /today or a future date/);
  assert.equal(suggestedDeliveryDate(5, new Date(2026, 11, 11)), '2026-12-16');
});

test('date input minimum follows the laptop local calendar', () => {
  assert.equal(localDateInputMinimum(new Date(2026, 11, 11, 23, 59)), '2026-12-11');
});

test('manual expected delivery dates are checked against the device minimum', () => {
  assert.match(expectedDateIssue('2099-01-01', '2099-01-02'), /today/);
  assert.equal(expectedDateIssue('2099-01-02', '2099-01-02'), '');
  assert.equal(expectedDateIssue('', '2099-01-02'), '');
});
