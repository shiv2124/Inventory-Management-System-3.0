import test from 'node:test';
import assert from 'node:assert/strict';
import manageStore from '../api/manage-store.js';
import deleteStaff from '../api/delete-staff.js';

for (const [name, handler] of [['store management', manageStore], ['staff deletion', deleteStaff]]) {
  test(`${name} starts and rejects unauthenticated requests`, async () => {
    for (const [method, expected] of [['GET', 405], ['POST', 401]]) {
      const response = {
        headers: {}, code: 200, body: null,
        setHeader(key, value) { this.headers[key] = value; },
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; },
      };
      await handler({ method, headers: {} }, response);
      assert.equal(response.code, expected);
      assert.equal(typeof response.body.message, 'string');
    }
  });
}
