const fail = (status, message) => Object.assign(new Error(message), { status });
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
const isActive = p => (p?.isActive ?? p?.['isActive ']) === true && (p.status || 'ACTIVE') === 'ACTIVE';

async function forEachAccount(ids, operation) {
  const list = [...ids];
  for (let index = 0; index < list.length; index += 10) {
    const results = await Promise.allSettled(list.slice(index, index + 10).map(operation));
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
  }
}

// The store document is the access gate for Firestore and sign-in. Transitional
// states keep it closed until all profile updates have finished.
export async function manageStore(db, auth, actorId, storeId, action) {
  if (!validId(actorId) || !validId(storeId) || !['deactivate', 'activate', 'delete'].includes(action))
    throw fail(400, 'Invalid store operation.');
  const storeRef = db.doc(`stores/${storeId}`);
  await db.runTransaction(async tx => {
    const [actor, store] = await tx.getAll(db.doc(`users/${actorId}`), storeRef);
    const profile = actor.data();
    if (profile?.accountType !== 'SUPER_ADMIN' || profile.isActive === false)
      throw fail(403, 'An active Super Admin account is required.');
    if (!store.exists) throw fail(404, 'Store not found.');
    const status = store.data().status || 'ACTIVE';
    const allowed = {
      deactivate: ['ACTIVE', 'PAUSING'],
      activate: ['PAUSED', 'ACTIVATING'],
      delete: ['ACTIVE', 'PAUSED', 'DELETING']
    };
    if (!allowed[action].includes(status)) throw fail(409, 'Another store operation is in progress or the status has changed.');
    tx.update(storeRef, { status: { deactivate: 'PAUSING', activate: 'ACTIVATING', delete: 'DELETING' }[action],
      lifecycleUpdatedAt: new Date().toISOString() });
  });

  // Include both collections so incomplete onboarding records are also handled.
  const [profiles, memberships] = await Promise.all([
    db.collection('users').where('storeId', '==', storeId).get(),
    db.collection('store_memberships').where('storeId', '==', storeId).get()
  ]);
  const ids = new Set([...profiles.docs, ...memberships.docs].map(doc => doc.id));
  await forEachAccount(ids, async uid => {
    if (!validId(uid) || uid === actorId) throw fail(409, 'Store contains a protected account. Contact the platform administrator.');
    const [p, m] = await db.getAll(db.doc(`users/${uid}`), db.doc(`store_memberships/${uid}`));
    if ((p.exists && (p.data().storeId !== storeId || p.data().accountType === 'SUPER_ADMIN')) ||
        (m.exists && m.data().storeId !== storeId))
      throw fail(409, 'Store membership is inconsistent. Review the account before continuing.');
  });

  if (action === 'delete') {
    // Revoke Auth before removing profiles. Missing Auth accounts are safe to retry.
    await forEachAccount(ids, async uid => {
      try { await auth.deleteUser(uid); }
      catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
      const batch = db.batch();
      batch.delete(db.doc(`users/${uid}`));
      batch.delete(db.doc(`store_memberships/${uid}`));
      await batch.commit();
    });
    // recursiveDelete includes every nested collection, including future ones.
    // Keep the store gate until nested data and account metadata are removed.
    const collections = await storeRef.listCollections();
    for (const collection of collections) await db.recursiveDelete(collection);
    await db.doc(`store_accounts/${storeId}`).delete();
    await storeRef.delete();
    return { success: true };
  }

  await forEachAccount(ids, async uid => {
    await db.runTransaction(async tx => {
      const refs = [db.doc(`users/${uid}`), db.doc(`store_memberships/${uid}`)];
      const markerRef = db.doc(`stores/${storeId}/lifecycle_suspended/${uid}`);
      const [gate, marker, ...snaps] = await tx.getAll(storeRef, markerRef, ...refs);
      if (gate.data()?.status !== (action === 'deactivate' ? 'PAUSING' : 'ACTIVATING'))
        throw fail(409, 'Store status changed during the operation.');
      if (action === 'deactivate' && !marker.exists && snaps.some(s => s.exists && isActive(s.data())))
        tx.set(markerRef, { profile: snaps[0].exists && isActive(snaps[0].data()),
          membership: snaps[1].exists && isActive(snaps[1].data()) });
      for (let i = 0; i < snaps.length; i++) {
        if (!snaps[i].exists) continue;
        const p = snaps[i].data();
        if (p.storeId !== storeId || p.accountType === 'SUPER_ADMIN') throw fail(409, 'Account ownership changed.');
        if (action === 'deactivate' && isActive(p))
          tx.update(refs[i], { isActive: false, status: 'DEACTIVATED' });
        if (action === 'activate' && marker.exists && marker.data()[i === 0 ? 'profile' : 'membership'])
          tx.update(refs[i], { isActive: true, status: 'ACTIVE' });
      }
      if (action === 'activate' && marker.exists) tx.delete(markerRef);
    });
  });
  await db.runTransaction(async tx => {
    const snap = await tx.get(storeRef);
    if (snap.data()?.status !== (action === 'deactivate' ? 'PAUSING' : 'ACTIVATING'))
      throw fail(409, 'Store status changed during the operation.');
    tx.update(storeRef, { status: action === 'deactivate' ? 'PAUSED' : 'ACTIVE' });
  });
  return { success: true };
}

