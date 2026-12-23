import test from 'node:test';
import assert from 'node:assert/strict';
import { salesSeries } from './salesSeries.js';

test('seven store days include empty days, midnight sales and refund-only days', () => {
  const sales = [
    { createdAt: '2026-12-25T18:29:59Z', totalPaise: 500 },
    { createdAt: '2026-12-25T18:30:00Z', totalPaise: 700 },
    { createdAt: '2027-01-01T18:29:59Z', totalPaise: 950 },
    { createdAt: '2027-01-01T18:30:00Z', totalPaise: 100 },
  ];
  const refunds = [
    { createdAt: '2026-12-30T18:30:00Z', totalPaise: 50 },
    { createdAt: '2027-01-01T12:00:00Z', totalPaise: 150 },
  ];
  const points = salesSeries(sales, refunds, '2027-01-01');
  assert.equal(points[0].date, '2026-12-26');
  assert.deepEqual(points.map(p => p.net), [700, 0, 0, 0, 0, -50, 800]);
});
