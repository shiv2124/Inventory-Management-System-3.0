// src/services/firestoreService.js
import { 
  collection as firestoreCollection, 
  doc as firestoreDoc, 
  setDoc, 
  deleteDoc, 
  getDoc,
  runTransaction,
  query,
  where
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { tenantCollection, tenantDoc, getActiveStoreId } from './tenantFirestore';
import { subscribeShared } from './sharedFirestoreListener';

/**
 * Listen to real-time updates on a Firestore collection.
 * @param {string} collectionName - 'users', 'roles', 'categories', 'products', 'approvals'
 * @param {Function} onUpdate - Callback with fresh array of items
 * @param {Function} [onError] - Optional error handler callback
 * @returns {Function} Unsubscribe function
 */
export function subscribeToCollection(collectionName, onUpdate, onError, constraints = []) {
  try {
    const colRef = collectionName === 'users'
      ? firestoreCollection(db, collectionName)
      : tenantCollection(db, collectionName);
    const scopedConstraints = collectionName === 'users' && getActiveStoreId()
      ? [where('storeId', '==', getActiveStoreId()), ...constraints]
      : constraints;
    const targetRef = scopedConstraints.length > 0 ? query(colRef, ...scopedConstraints) : colRef;
    return subscribeShared(
      targetRef,
      (snapshot) => {
        const items = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        onUpdate(items);
      },
      (error) => {
        console.warn(`Firestore listener on [${collectionName}]:`, error.message);
        if (onError) onError(error);
      }
    );
  } catch (err) {
    console.error(`Failed to subscribe to ${collectionName}:`, err);
    return () => {};
  }
}

/**
 * Save or update a document in Firestore
 */
export async function saveDocument(collectionName, id, data) {
  try {
    const cleanId = String(id);
    const docRef = tenantDoc(db, collectionName, cleanId);
    if (collectionName === 'users') {
      const membershipRef = firestoreDoc(db, 'store_memberships', cleanId);
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(docRef);
        const merged = { ...(snapshot.data() || {}), ...data };
        const storeId = merged.storeId || getActiveStoreId();
        if (!storeId || !merged.roleId) throw new Error('A store and role are required for this user profile.');
        transaction.set(docRef, { ...data, storeId }, { merge: true });
        transaction.set(membershipRef, {
          storeId,
          roleId: merged.roleId,
          isActive: merged.isActive === true,
          status: merged.status || (merged.isActive ? 'ACTIVE' : 'INACTIVE'),
          updatedAt: merged.updatedAt || new Date().toISOString()
        });
      });
    } else {
      await setDoc(docRef, data, { merge: true });
    }
    return { success: true };
  } catch (err) {
    console.error(`Error saving document to [${collectionName}/${id}]:`, err);
    return { success: false, error: err };
  }
}

/**
 * Delete a document from Firestore
 */
export async function removeDocument(collectionName, id) {
  try {
    const cleanId = String(id);
    const docRef = tenantDoc(db, collectionName, cleanId);
    if (collectionName === 'users') {
      await runTransaction(db, async transaction => {
        transaction.delete(docRef);
        transaction.delete(firestoreDoc(db, 'store_memberships', cleanId));
      });
    } else {
      await deleteDoc(docRef);
    }
    return { success: true };
  } catch (err) {
    console.error(`Error deleting document from [${collectionName}/${id}]:`, err);
    return { success: false, error: err };
  }
}
