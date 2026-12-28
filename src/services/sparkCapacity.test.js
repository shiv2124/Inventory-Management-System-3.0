import test from 'node:test';
import assert from 'node:assert/strict';
import { createSparkGateway } from './sparkGateway.js';

test('oversized atomic Spark checkout stops before any Firebase access', async () => {
  const invoke = createSparkGateway({}, () => 'cashier');
  const lines = Array.from({ length: 50 }, (_, i) => ({
    productId: `product-${i}`, quantity: 1, expectedPricePaise: 100, unitPricePaise: 100
  }));
  await assert.rejects(
    invoke({ action: 'checkout', operationId: 'test', lines }, 'sales'),
    error => error.code === 'failed-precondition' && /unchanged/.test(error.message)
  );
});
