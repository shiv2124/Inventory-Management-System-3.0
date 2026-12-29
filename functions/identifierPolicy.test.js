import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanIdentifier, validIdentifier } from './identifierPolicy.js';

test('identifier entry filters typing and pasted text', () => {
  assert.equal(cleanIdentifier('amul butter_500g!@', 'sku'), 'AMULBUTTER_500G');
  assert.equal(cleanIdentifier('INV /26#001!', 'invoice'), 'INV/26001');
  assert.equal(cleanIdentifier('00a123-456', 'barcode'), '00123456');
  assert.equal(cleanIdentifier('A'.repeat(40), 'sku').length, 32);
  assert.equal(cleanIdentifier('1'.repeat(20), 'barcode').length, 14);
});

test('submission validates length, syntax and GTIN check digit', () => {
  assert.equal(validIdentifier('AMUL-BUTTER_500G', 'sku'), true);
  assert.equal(validIdentifier('_ABC', 'sku'), false);
  assert.equal(validIdentifier('AB', 'sku'), false);
  assert.equal(validIdentifier('ABC/26/0001', 'invoice'), true);
  assert.equal(validIdentifier('INV_001', 'invoice'), false);
  assert.equal(validIdentifier('A'.repeat(17), 'invoice'), false);
  assert.equal(validIdentifier('9520123456788', 'barcode'), true);
  assert.equal(validIdentifier('9520123456789', 'barcode'), false);
  assert.equal(validIdentifier('1234567', 'barcode'), false);
  assert.equal(validIdentifier('00000000', 'barcode'), true);
});
