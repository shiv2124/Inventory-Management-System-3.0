import { useEffect, useState } from 'react';
import { query, where } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { createSparkGateway } from '../services/sparkGateway';
import { useAuth } from './AuthContext';
import { SalesContext } from '../hooks/useSales';
import { tenantCollection } from '../services/tenantFirestore';
import { usePageDataScope } from './PageDataScope';
import { subscribeShared } from '../services/sharedFirestoreListener';

const invokeSpark=createSparkGateway(db,()=>auth.currentUser?.uid);
const callSales=values=>invokeSpark(values,'sales');
export function SalesProvider({ children }) {
  const { needs, pathname } = usePageDataScope();
  const { currentUser, ownPermKey } = useAuth();
  const uid = currentUser?.uid || currentUser?.id;
  const [snapshot, setSnapshot] = useState({ uid: null, key: '', sales: [], refunds: [], sessions: [], heldCarts: [], cashMovements: [] });
  const [error, setError] = useState('');
  useEffect(() => {
    if (!uid || !ownPermKey || (!needs('sales') && pathname !== '/')) return;
    const permissions = new Set(ownPermKey.split(','));
    const can = permission => ownPermKey === 'OWNER' || permissions.has(permission);
    const unsubs = [];
    const current = { uid, key: ownPermKey, sales: [], refunds: [], sessions: [], heldCarts: [], cashMovements: [] };
    function listen(name, key, constraints = []) {
      unsubs.push(subscribeShared(query(tenantCollection(db, name), ...constraints), snap => {
        current[key] = snap.docs.map(d => {const value={...d.data(),id:d.id};return key==='sales'&&value.productIds&&value.lineByProduct?{...value,lines:value.productIds.map(id=>value.lineByProduct[id])}:value;});
        setSnapshot({ ...current });
      }, failure => setError(`Sales data could not be loaded: ${failure.message} Publish the current firestore.rules in Firebase Console.`)));
    }
    const own = [where('cashierUid', '==', uid)];
    // The dashboard shows seven store days, including today.
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const todayStart = new Date(today + 'T00:00:00+05:30').toISOString();
    const todayEnd = new Date(Date.parse(todayStart) + 86400000).toISOString();
    const allSales = can('sales_view') || can('reports_view');
    const start = allSales ? new Date(Date.parse(todayStart) - 6 * 86400000).toISOString() : todayStart;
    const period = pathname === '/' ? [where('createdAt', '>=', start), where('createdAt', '<', todayEnd)] : [];
    const allRegisters = can('register_manage') || can('reports_view');
    if (can('selling_price_view') && (allSales || can('pos_billing'))) {
      listen('sales', 'sales', [...(allSales ? [] : own), ...period]);
      listen('sales_refunds', 'refunds', [...(allSales ? [] : own), ...period]);
    }
    if (needs('sales') && (can('pos_billing') || allRegisters)) {
      listen('register_sessions', 'sessions', allRegisters ? [] : own);
      listen('register_movements', 'cashMovements', allRegisters ? [] : own);
    }
    if (pathname === '/sales/pos' && can('selling_price_view') && can('pos_billing')) listen('held_carts', 'heldCarts', own);
    return () => unsubs.forEach(unsubscribe => unsubscribe());
  }, [uid, ownPermKey, needs, pathname]); // Replace subscriptions when the page or permissions change.

  async function perform(action, values, operationId = crypto.randomUUID()) {
    setError('');
    try {
      const result = await callSales({ ...values, action, operationId });
      return result;
    } catch (failure) {
      const unavailable = failure.code === 'functions/unavailable'
        || failure.code === 'functions/not-found' && /^not found$/i.test(failure.message || '')
        || failure.code === 'functions/internal' && /^internal$/i.test(failure.message || '');
      const message = unavailable ? 'Firebase could not confirm this operation. Keep the current bill and retry the same operation when the connection is restored.' : failure.message || 'Sales operation failed.';
      throw Object.assign(new Error(message), { code: failure.code, uncertain: ['functions/internal', 'functions/unavailable', 'functions/deadline-exceeded', 'functions/unknown'].includes(failure.code) });
    }
  }
  const visible = snapshot.uid === uid && snapshot.key === ownPermKey ? snapshot : { sales: [], refunds: [], sessions: [], heldCarts: [], cashMovements: [] };
  return <SalesContext.Provider value={{ ...visible, error, perform }}>{children}</SalesContext.Provider>;
}
