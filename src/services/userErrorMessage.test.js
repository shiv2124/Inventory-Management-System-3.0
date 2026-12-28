import test from 'node:test';
import assert from 'node:assert/strict';
import { GENERIC_ERROR, userErrorMessage } from './userErrorMessage.js';

test('technical Firebase messages are safe for customers', () => {
  for (const message of ['internal [0]', 'INTERNAL', '404 Not Found', 'Not found', 'FirebaseError: Missing or insufficient permissions.', 'Failed to fetch']) {
    assert.equal(userErrorMessage({ message }), GENERIC_ERROR);
  }
});

test('business validation and useful recovery guidance stay visible', () => {
  assert.equal(userErrorMessage(new Error('Only 4 units are available.')), 'Only 4 units are available.');
  assert.equal(userErrorMessage('Product not found.'), 'Product not found.');
  assert.equal(userErrorMessage(null, 'Could not save the order.'), 'Could not save the order.');
});
