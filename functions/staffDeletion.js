const failure = (status, message) => Object.assign(new Error(message), { status });
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const active = profile => (profile?.isActive ?? profile?.['isActive ']) === true && (profile.status || 'ACTIVE') === 'ACTIVE';

// Disable application access first. If Auth deletion or cleanup fails, the same
// operation can be retried without restoring access or decrementing usage twice.
export async function deleteStoreStaff(db, auth, actorId, targetId) {
  if (!validId(actorId) || !validId(targetId)) throw failure(400, 'Invalid staff identifier.');
  if (actorId === targetId) throw failure(403, 'You cannot delete your own account.');
  const actorRef = db.doc(`users/${actorId}`);
  const targetRef = db.doc(`users/${targetId}`);
  const memberRef = db.doc(`store_memberships/${targetId}`);
  await db.runTransaction(async tx => {
    const [actorSnap, targetSnap, targetMember] = await tx.getAll(actorRef, targetRef, memberRef);
    const actor = actorSnap.data(), target = targetSnap.data(), member = targetMember.data();
    if (!active(actor) || actor.accountType === 'SUPER_ADMIN' || !validId(actor.storeId) || !validId(actor.roleId)) {
      throw failure(403, 'An active store staff account is required.');
    }
    const [storeSnap, actorMember, roleSnap] = await tx.getAll(
      db.doc(`stores/${actor.storeId}`), db.doc(`store_memberships/${actorId}`),
      db.doc(`stores/${actor.storeId}/roles/${actor.roleId}`)
    );
    const membership = actorMember.data();
    if (storeSnap.data()?.status !== 'ACTIVE' || !active(membership) || membership.storeId !== actor.storeId ||
      membership.roleId !== actor.roleId || !roleSnap.exists ||
      (actor.roleId !== 'role_admin' && !(roleSnap.data()?.permissions || []).includes('users_manage'))) {
      throw failure(403, 'Staff management permission is required.');
    }
    if (!target || !member) throw failure(404, 'Staff profile or membership was not found.');
    if (target.storeId !== actor.storeId || member.storeId !== actor.storeId ||
      target.roleId !== member.roleId || !validId(target.roleId) ||
      target.roleId === 'role_admin' || target.accountType === 'SUPER_ADMIN') {
      throw failure(403, 'This account cannot be deleted from this store.');
    }
    const update = { isActive: false, status: 'DELETION_PENDING', updatedAt: new Date().toISOString() };
    tx.update(targetRef, update);
    tx.update(memberRef, update);
  });

  try {
    await auth.deleteUser(targetId);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw failure(503, 'Authentication deletion failed. The staff profile is disabled; retry deletion.');
  }

  await db.runTransaction(async tx => {
    const [targetSnap, memberSnap] = await tx.getAll(targetRef, memberRef);
    if (!targetSnap.exists) return;
    const target = targetSnap.data();
    if (target.status !== 'DELETION_PENDING' || !validId(target.storeId) || !validId(target.roleId)) {
      throw failure(409, 'Staff profile changed during deletion. Review the account.');
    }
    const usageRef = db.doc(`stores/${target.storeId}/role_usage/${target.roleId}`);
    const usage = await tx.get(usageRef);
    if (usage.exists) tx.set(usageRef, { count: Math.max(0, (Number(usage.data()?.count) || 0) - 1), lastUserId: targetId }, { merge: true });
    tx.delete(targetRef);
    if (memberSnap.exists) tx.delete(memberRef);
  });
  return { success: true };
}
