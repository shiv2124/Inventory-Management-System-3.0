import process from 'node:process';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { manageStore } from '../functions/storeLifecycle.js';

export const maxDuration = 300;

function adminApp() {
  const existing = getApps().find(app => app.name === 'staff-management');
  if (existing) return existing;
  const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '{}');
  if (!account.project_id || !account.client_email || !account.private_key ||
      (process.env.VITE_FIREBASE_PROJECT_ID && account.project_id !== process.env.VITE_FIREBASE_PROJECT_ID))
    throw new Error('Server credentials unavailable.');
  return initializeApp({ credential: cert(account), projectId: account.project_id }, 'staff-management');
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ message: 'Method not allowed.' });
  }
  const token = /^Bearer (.+)$/.exec(request.headers.authorization || '')?.[1];
  if (!token) return response.status(401).json({ message: 'Please sign in again.' });
  let app;
  try { app = adminApp(); }
  catch { return response.status(503).json({ message: 'Store management is not configured on the server.' }); }
  let identity;
  try { identity = await getAuth(app).verifyIdToken(token, true); }
  catch { return response.status(401).json({ message: 'Please sign in again.' }); }
  try {
    const result = await manageStore(getFirestore(app), getAuth(app), identity.uid, request.body?.storeId, request.body?.action);
    return response.status(200).json(result);
  } catch (error) {
    if (error.status) return response.status(error.status).json({ message: error.message });
    console.error('Store management failed', { code: error.code || 'internal' });
    return response.status(503).json({ message: 'Store operation did not finish. Retry the same action or contact the platform administrator.' });
  }
}
