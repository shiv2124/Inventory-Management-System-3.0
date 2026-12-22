import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteStoreStaff } from '../functions/staffDeletion.js';

function fixture() {
  const records = new Map(Object.entries({
    'users/admin': { storeId: 'shop', roleId: 'role_admin', isActive: true },
    'store_memberships/admin': { storeId: 'shop', roleId: 'role_admin', isActive: true },
    'stores/shop': { status: 'ACTIVE' },
    'stores/shop/roles/role_admin': { permissions: [] },
    'users/staff': { storeId: 'shop', roleId: 'cashier', isActive: true },
    'store_memberships/staff': { storeId: 'shop', roleId: 'cashier', isActive: true },
    'stores/shop/role_usage/cashier': { count: 2 },
  }));
  const snapshot = key => ({ exists: records.has(key), data: () => records.get(key) });
  const db = {
    doc: key => key,
    runTransaction: async fn => {
      const writes = [];
      const tx = {
        get: async key => snapshot(key),
        getAll: async (...keys) => keys.map(snapshot),
        update: (key, value) => writes.push(() => records.set(key, { ...records.get(key), ...value })),
        set: (key, value) => writes.push(() => records.set(key, { ...records.get(key), ...value })),
        delete: key => writes.push(() => records.delete(key)),
      };
      const result = await fn(tx);
      writes.forEach(write => write());
      return result;
    },
  };
  return { db, records };
}

test('deletes Auth identity, profile and membership, and updates role usage', async () => {
  const { db, records } = fixture();
  const deleted = [];
  await deleteStoreStaff(db, { deleteUser: async id => { deleted.push(id); } }, 'admin', 'staff');
  assert.deepEqual(deleted, ['staff']);
  assert.equal(records.has('users/staff'), false);
  assert.equal(records.has('store_memberships/staff'), false);
  assert.equal(records.get('stores/shop/role_usage/cashier').count, 1);
});

test('rejects self deletion and cross-store targets before calling Auth', async () => {
  const { db, records } = fixture();
  const auth = { deleteUser: () => assert.fail('Auth should not be called') };
  await assert.rejects(deleteStoreStaff(db, auth, 'admin', 'admin'), { status: 403 });
  records.set('users/staff', { storeId: 'other', roleId: 'cashier', isActive: true });
  await assert.rejects(deleteStoreStaff(db, auth, 'admin', 'staff'), { status: 403 });
});

test('failed Auth deletion leaves access disabled and supports retry', async () => {
  const { db, records } = fixture();
  await assert.rejects(deleteStoreStaff(db, { deleteUser: async () => { throw new Error('offline'); } }, 'admin', 'staff'), { status: 503 });
  assert.equal(records.get('users/staff').status, 'DELETION_PENDING');
  assert.equal(records.get('store_memberships/staff').isActive, false);
  await deleteStoreStaff(db, { deleteUser: async () => { throw Object.assign(new Error(), { code: 'auth/user-not-found' }); } }, 'admin', 'staff');
  assert.equal(records.has('users/staff'), false);
  assert.equal(records.get('stores/shop/role_usage/cashier').count, 1);
});
