import test from 'node:test';
import assert from 'node:assert/strict';
import { manageStore } from '../functions/storeLifecycle.js';

function fixture() {
  const data = new Map(Object.entries({
    'users/platform': { accountType: 'SUPER_ADMIN', isActive: true },
    'stores/shop': { name: 'Shop', status: 'ACTIVE' },
    'store_accounts/shop': { contactName: 'Owner' },
    'stores/shop/products/p1': { name: 'Product' },
    'users/one': { storeId: 'shop', isActive: true, status: 'ACTIVE' },
    'store_memberships/one': { storeId: 'shop', isActive: true, status: 'ACTIVE' },
    'users/two': { storeId: 'shop', isActive: false, status: 'DEACTIVATED' },
    'store_memberships/two': { storeId: 'shop', isActive: false, status: 'DEACTIVATED' },
    'users/other': { storeId: 'elsewhere', isActive: true, status: 'ACTIVE' }
  }));
  const ref = path => ({ path, delete: async () => data.delete(path),
    listCollections: async () => [...new Set([...data.keys()].filter(k => k.startsWith(path + '/')).map(k => k.split('/')[2]))]
      .map(name => ({ path: path + '/' + name })) });
  const snap = r => ({ id: r.path.split('/').at(-1), exists: data.has(r.path), data: () => data.get(r.path) });
  const update = (r, fields) => {
    const next = { ...data.get(r.path) };
    Object.assign(next, fields);
    data.set(r.path, next);
  };
  const db = {
    doc: ref, getAll: async (...refs) => refs.map(snap),
    collection: name => ({ where: (_, __, value) => ({ get: async () => ({
      docs: [...data].filter(([key, row]) => key.split('/').length === 2 && key.startsWith(name + '/') && row.storeId === value)
        .map(([key]) => snap(ref(key)))
    }) }) }),
    runTransaction: async fn => fn({ get: async r => snap(r), getAll: async (...rs) => rs.map(snap), update,
      set: (r, value) => data.set(r.path, value), delete: r => data.delete(r.path) }),
    batch: () => { const paths = []; return { delete: r => paths.push(r.path), commit: async () => paths.forEach(p => data.delete(p)) }; },
    recursiveDelete: async r => { for (const key of data.keys()) if (key.startsWith(r.path + '/')) data.delete(key); }
  };
  const deleted = [];
  return { data, db, deleted, auth: { deleteUser: async uid => { deleted.push(uid); } } };
}

test('only platform admins can manage stores', async () => {
  const { db, auth, data } = fixture();
  await assert.rejects(manageStore(db, auth, 'one', 'shop', 'delete'), { status: 403 });
  assert.equal(data.get('stores/shop').status, 'ACTIVE');
});

test('pause and resume preserve individually deactivated users', async () => {
  const { db, auth, data } = fixture();
  await manageStore(db, auth, 'platform', 'shop', 'deactivate');
  assert.equal(data.get('stores/shop').status, 'PAUSED');
  assert.equal(data.get('users/one').isActive, false);
  await manageStore(db, auth, 'platform', 'shop', 'activate');
  assert.equal(data.get('stores/shop').status, 'ACTIVE');
  assert.equal(data.get('users/one').isActive, true);
  assert.equal(data.has('stores/shop/lifecycle_suspended/one'), false);
  assert.equal(data.get('users/two').isActive, false);
});

test('delete removes tenant data and auth accounts without touching other stores', async () => {
  const { db, auth, data, deleted } = fixture();
  await manageStore(db, auth, 'platform', 'shop', 'delete');
  assert.deepEqual(deleted.sort(), ['one', 'two']);
  assert.equal(data.has('stores/shop/products/p1'), false);
  assert.equal(data.has('stores/shop'), false);
  assert.equal(data.has('store_accounts/shop'), false);
  assert.equal(data.has('users/one'), false);
  assert.equal(data.has('users/other'), true);
});

test('failed Auth deletion leaves the store locked for retry', async () => {
  const { db, data, auth } = fixture();
  await assert.rejects(manageStore(db, { deleteUser: async () => { throw Error('unavailable'); } }, 'platform', 'shop', 'delete'));
  assert.equal(data.get('stores/shop').status, 'DELETING');
  await manageStore(db, auth, 'platform', 'shop', 'delete');
  assert.equal(data.has('stores/shop'), false);
});
