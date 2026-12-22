import test from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { manageStore } from '../functions/storeLifecycle.js';

test('store lifecycle against isolated Firebase emulators', async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8185');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9199');
  const app = initializeApp({ projectId: 'demo-ui-review' }, 'lifecycle-test');
  const db = getFirestore(app), auth = getAuth(app);
  const suffix = Date.now().toString();
  const store = 'lifecycle_' + suffix, admin = 'platform_' + suffix;
  const uid = 'staff_' + suffix, inactive = 'inactive_' + suffix;
  try {
    await auth.createUser({ uid, email: uid + '@example.com' });
    await auth.createUser({ uid: inactive, email: inactive + '@example.com' });
    await db.doc('users/' + admin).set({ accountType: 'SUPER_ADMIN', isActive: true });
    await db.doc('stores/' + store).set({ name: 'Lifecycle test', status: 'ACTIVE' });
    await db.doc('store_accounts/' + store).set({ contactName: 'Test' });
    await db.doc('stores/' + store + '/products/p1').set({ name: 'Test' });
    await db.doc('stores/' + store + '/products/p1/nested/n1').set({ value: 1 });
    for (const [id, active] of [[uid, true], [inactive, false]]) {
      const profile = { storeId: store, roleId: 'role_admin', isActive: active, status: active ? 'ACTIVE' : 'DEACTIVATED' };
      await db.doc('users/' + id).set(profile);
      await db.doc('store_memberships/' + id).set(profile);
    }
    await assert.rejects(manageStore(db, auth, uid, store, 'delete'), { status: 403 });
    await manageStore(db, auth, admin, store, 'deactivate');
    assert.equal((await db.doc('users/' + uid).get()).data().isActive, false);
    await manageStore(db, auth, admin, store, 'activate');
    assert.equal((await db.doc('users/' + uid).get()).data().isActive, true);
    assert.equal((await db.doc('users/' + inactive).get()).data().isActive, false);
    await manageStore(db, auth, admin, store, 'delete');
    assert.equal((await db.doc('stores/' + store + '/products/p1/nested/n1').get()).exists, false);
    assert.equal((await db.doc('stores/' + store).get()).exists, false);
    await assert.rejects(auth.getUser(uid), { code: 'auth/user-not-found' });
    await assert.rejects(auth.getUser(inactive), { code: 'auth/user-not-found' });
  } finally {
    await db.doc('users/' + admin).delete();
    await deleteApp(app);
  }
});
