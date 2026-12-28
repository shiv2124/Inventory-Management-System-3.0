const GLOBAL_COLLECTIONS = new Set(['users', 'stores', 'store_accounts', 'store_memberships']);

function tenantPath(path, storeId) {
  const parts = String(path).split('/').filter(Boolean);
  if (!parts.length || GLOBAL_COLLECTIONS.has(parts[0]) || parts[0] === 'stores') return parts.join('/');
  return ['stores', storeId, ...parts].join('/');
}

/** Restrict backend inventory and sales gateways to one verified store namespace. */
export function tenantDatabase(db, storeId) {
  return {
    storeId,
    doc: path => db.doc(tenantPath(path, storeId)),
    collection: path => db.collection(tenantPath(path, storeId)),
    runTransaction: (work, options) => db.runTransaction(work, options),
    batch: () => db.batch(),
    getAll: (...refs) => db.getAll(...refs)
  };
}

export async function databaseForStaff(db, uid) {
  const profile = await db.doc(`users/${uid}`).get();
  if (!profile.exists) throw Object.assign(new Error('Staff profile is missing.'), { code: 'permission-denied' });
  const data = profile.data();
  const active = (data.isActive ?? data['isActive ']) === true;
  const storeId = data.storeId;
  if (data.accountType === 'SUPER_ADMIN' || !active || typeof storeId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(storeId)) {
    throw Object.assign(new Error('Active store membership is required.'), { code: 'permission-denied' });
  }
  const [store, membership] = await Promise.all([
    db.doc(`stores/${storeId}`).get(),
    db.doc(`store_memberships/${uid}`).get()
  ]);
  const member = membership.data();
  if (!store.exists || store.data().status !== 'ACTIVE' || !member || member.storeId !== storeId || member.roleId !== data.roleId || member.isActive !== true || member.status !== 'ACTIVE') {
    throw Object.assign(new Error('Active store membership is required.'), { code: 'permission-denied' });
  }
  return tenantDatabase(db, storeId);
}
