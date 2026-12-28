import { userErrorMessage } from '../services/userErrorMessage.js';
import { createContext, useContext, useEffect, useState } from 'react';
import { db, auth } from '../config/firebase';
import { createSparkGateway } from '../services/sparkGateway';
import { watchStockInputs } from '../services/liveInventory';
import { useAuth } from './AuthContext';
import { tenantCollection } from '../services/tenantFirestore';
import { usePageDataScope } from './PageDataScope';
import { subscribeShared } from '../services/sharedFirestoreListener';

const Context = createContext(null);
const invoke = createSparkGateway(db,()=>auth.currentUser?.uid);
// eslint-disable-next-line react-refresh/only-export-components -- Shared provider hooks and action helpers intentionally live with their UI module.
export async function inventoryAction(values) {
  try {
    const result=await invoke(values);
    return result;
  }
  catch (error) {
    // Keep application permission messages specific (for example, which role
    // permission is missing). Firestore's generic denial still gets a useful
    // explanation without masking other actionable errors.
    const disconnected = error.code === 'unavailable' || /client is offline/i.test(error.message || '');
    const message = disconnected
      ? 'Could not confirm this operation with Firebase. Your entered values are kept. Check your connection and retry. If this continues, refresh the page after noting your entries.'
      : error.code === 'permission-denied' && error.message === 'Missing or insufficient permissions.'
      ? 'Firestore denied this operation. Check the role permissions and published rules.'
      : userErrorMessage(error, 'Inventory operation failed.');
    throw new Error(message, { cause: error });
  }
}
// eslint-disable-next-line react-refresh/only-export-components -- Shared provider hooks and action helpers intentionally live with their UI module.
export const usePricing = () => useContext(Context);
export function PricingProvider({ children }) {
  const { needs, pathname } = usePageDataScope();
  const { currentUser, ownPermKey, can } = useAuth();
  const [state, setState] = useState({ key:'', policies:{}, prices:{}, requests:[], stockInputs:null, batchLabels:{}, error:'' });
  const key = `${currentUser?.uid || currentUser?.id || ''}:${ownPermKey}:${pathname}`;
  /* eslint-disable react-hooks/set-state-in-effect -- Reset the subscription snapshot when the account or page scope changes. */
  useEffect(() => {
    if (!currentUser || !ownPermKey) return;
    const next={key,policies:{},prices:{},requests:[],stockInputs:null,batchLabels:{},error:''}, subscriptions=[];
    setState({...next});
    const listen=(name,field,map=false)=>subscriptions.push(subscribeShared(tenantCollection(db,name),snapshot=>{
      const values=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}));
      next[field]=map?Object.fromEntries(values.map(v=>[v.id,v])):values;
      setState({...next});
    },error=>{next.error=userErrorMessage(error);setState({...next});}));
    if (needs('pricing') && (can('margin_view') || can('margin_manage'))) listen('margin_policies','policies',true);
    if (needs('retailPrices') && can('selling_price_view')) listen('retail_prices','prices',true);
    if (needs('pricing') && can('mrp_view') && ['pricing_view','stock_view','stock_adjust','pricing_approve','margin_manage','margin_view','pos_billing'].some(can)) listen('batch_labels','batchLabels',true);
    if (needs('stock') && (can('margin_view') || can('margin_exceptions') || can('pricing_view') || can('stock_view') || can('stock_adjust') || can('pos_billing') || can('pricing_approve') || can('margin_manage') || currentUser.roleId === 'role_admin')) {
      subscriptions.push(watchStockInputs(
        (name, update, fail) => subscribeShared(tenantCollection(db,name), snapshot => update(snapshot.docs.map(doc=>({...doc.data(),id:doc.id}))), fail),
        stockInputs => { next.stockInputs=stockInputs;setState({...next}); },
        error => { next.error=userErrorMessage(error);setState({...next}); },
      ));
    }
    return () => subscriptions.forEach(unsubscribe=>unsubscribe());
  },[key, needs, currentUser, ownPermKey, can]); // Replace subscriptions when the account, route or permissions change.
  /* eslint-enable react-hooks/set-state-in-effect */
  return <Context.Provider value={{...(state.key===key?state:{policies:{},prices:{},requests:[],stockInputs:null,batchLabels:{},error:''}),perform:inventoryAction}}>{children}</Context.Provider>;
}
