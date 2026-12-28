import test from 'node:test';
import assert from 'node:assert/strict';
import { editableStockRotation, STOCK_ROTATIONS } from './stockRotation.js';
test('only supported rotations can be selected; legacy values require a choice', () => {
  assert.deepEqual(STOCK_ROTATIONS, ['FIFO', 'FEFO']);
  assert.equal(editableStockRotation('FEFO'), 'FEFO');
  assert.equal(editableStockRotation(''), 'FIFO');
  assert.equal(editableStockRotation('LIFO'), '');
  assert.equal(editableStockRotation('AVCO'), '');
});
