import { handleInventoryAction } from './pricing.js';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { handleSalesAction } from './sales.js';
import { handleLargeCheckout } from './largeCheckout.js';
import { onDocumentWritten, onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret, defineString } from 'firebase-functions/params';
import { queueApprovedPO, processDispatch, retryDispatch } from './poDispatch.js';
import { databaseForStaff } from './tenantDb.js';

initializeApp();
const resendKey = defineSecret('RESEND_API_KEY');
const poSender = defineString('PO_EMAIL_FROM', { default: '' });
const dispatchConfig = () => ({ apiKey: resendKey.value(), from: poSender.value() });

export const queuePurchaseOrderEmail = onDocumentWritten({ document: 'purchase_orders/{poId}', region: 'asia-south1', retry: true }, async event => {
  const before = event.data?.before.data(), after = event.data?.after.data();
  if (after?.prId && after.status === 'ORDERED' && before?.status === 'PENDING_APPROVAL') await queueApprovedPO(getFirestore(), event.params.poId);
});
export const sendPurchaseOrderEmail = onDocumentCreated({ document: 'purchase_order_dispatches/{poId}', region: 'asia-south1', secrets: [resendKey], retry: true, timeoutSeconds: 120 }, event => processDispatch(getFirestore(), event.params.poId, dispatchConfig()));
export const retryQueuedPurchaseOrderEmails = onSchedule({ schedule: 'every 5 minutes', region: 'asia-south1', secrets: [resendKey], timeoutSeconds: 540, maxInstances: 1 }, async () => {
  const db = getFirestore();
  const jobs = await db.collection('purchase_order_dispatches').where('status', 'in', ['QUEUED', 'RETRY', 'SENDING']).where('nextAttemptAt', '<=', Date.now()).orderBy('nextAttemptAt').limit(50).get();
  for (let index = 0; index < jobs.docs.length; index += 5) await Promise.all(jobs.docs.slice(index, index + 5).map(job => processDispatch(db, job.id, dispatchConfig())));
});
export const retryPurchaseOrderEmail = onCall({ region: 'asia-south1', secrets: [resendKey], timeoutSeconds: 120 }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Please sign in again.');
  try {
    await retryDispatch(getFirestore(), request.auth.uid, request.data?.poId);
    await processDispatch(getFirestore(), request.data.poId, dispatchConfig());
    return { success: true };
  } catch (error) { throw new HttpsError(['invalid-argument', 'permission-denied', 'failed-precondition'].includes(error.code) ? error.code : 'internal', error.code ? error.message : 'Unable to retry dispatch. Check backend deployment.'); }
});
export const salesAction = onCall({ region: 'asia-south1', maxInstances: 10 }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Please sign in again.');
  try {
    const db = await databaseForStaff(getFirestore(), request.auth.uid);
    if (request.data?.action === 'checkout') {
      return await handleLargeCheckout(db, request.auth.uid, request.data);
    }
    return await handleSalesAction(db, request.auth.uid, request.data);
  } catch (error) {
    if (error.code && ['invalid-argument', 'permission-denied', 'failed-precondition', 'not-found', 'already-exists'].includes(error.code)) {
      throw new HttpsError(error.code, error.message);
    }
    console.error('Sales operation failed', { uid: request.auth.uid, action: request.data?.action, message: error.message });
    throw new HttpsError('internal', 'Unable to confirm this operation. Retry the same operation; it will not be duplicated.');
  }
});

export const inventoryAction = onCall({ region: 'asia-south1', maxInstances: 10 }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Please sign in again.');
  try {
    const db = await databaseForStaff(getFirestore(), request.auth.uid);
    return await handleInventoryAction(db, request.auth.uid, request.data);
  }
  catch (error) {
    console.error('Inventory operation failed', { action: request.data?.action, message: error.message });
    throw new HttpsError(['permission-denied','invalid-argument','failed-precondition'].includes(error.code) ? error.code : 'internal', error.code ? error.message : 'Unable to confirm this inventory operation. Retry with the same operation identifier.');
  }
});
