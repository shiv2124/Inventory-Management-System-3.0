import { useEffect, useState } from 'react';
import { onSnapshot, writeBatch } from 'firebase/firestore';
import { db } from '../config/firebase';
import { tenantDoc } from '../services/tenantFirestore';
import { useAuth } from './AuthContext';
import { ShopContext } from '../hooks/useShop';
import { shopFieldError } from '../utils/shopValidation';

const DEFAULT_SHOP = { name: '', legalName: '', email: '', phone: '', address: '', gstin: '' };

export function ShopProvider({ children }) {
  const { currentUser, isAdmin, isSuperAdmin } = useAuth();
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const uid = currentUser?.uid || currentUser?.id;

  /* eslint-disable react-hooks/set-state-in-effect -- Clear the previous account snapshot when there is no store account. */
  useEffect(() => {
    if (!uid || isSuperAdmin) {
      setSnapshot(null);
      return;
    }
    let shopData, storeName;
    const publish = () => {
      if (shopData === undefined || storeName === undefined) return;
      setSnapshot({ uid, shop: { ...DEFAULT_SHOP, ...shopData, name: storeName } });
      setError('');
    };
    const failed = () => {
      setSnapshot({ uid, shop: DEFAULT_SHOP });
      setError('Shop settings could not be loaded. Check the deployed Firestore rules and your connection.');
    };
    const stopShop = onSnapshot(tenantDoc(db, 'shop_settings', 'default'), data => {
      shopData = data.data() || {}; publish();
    }, failed);
    const stopStore = onSnapshot(tenantDoc(db, 'stores', currentUser.storeId), data => {
      storeName = data.data()?.name || ''; publish();
    }, failed);
    return () => { stopShop(); stopStore(); };
  }, [uid, isSuperAdmin, currentUser?.storeId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  async function saveShop(values) {
    if (!isAdmin) throw new Error('Only this store\'s admin can update shop settings.');
    if (error || snapshot?.uid !== uid) throw new Error('Load shop settings successfully before saving.');
    const shop = Object.fromEntries(Object.keys(DEFAULT_SHOP).map(key => [key, String(values[key] || '').trim()]));
    for (const key of Object.keys(shop)) {
      const validationError = shopFieldError(key, shop[key]);
      if (validationError) throw new Error(validationError);
    }
    const updatedAt = new Date().toISOString();
    const batch = writeBatch(db);
    batch.set(tenantDoc(db, 'shop_settings', 'default'), { ...shop, updatedBy: uid, updatedAt });
    batch.update(tenantDoc(db, 'stores', currentUser.storeId), { name: shop.name });
    await batch.commit();
  }

  return <ShopContext.Provider value={{ shop: uid && snapshot?.uid === uid ? snapshot.shop : DEFAULT_SHOP, loading: !!uid && snapshot?.uid !== uid, error, saveShop }}>{children}</ShopContext.Provider>;
}

