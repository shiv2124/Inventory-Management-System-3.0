import { useEffect, useState } from 'react';
import { writeBatch } from 'firebase/firestore';
import { tracedSnapshot as onSnapshot, traceFirestore } from '../services/devRequestLog';
import { db } from '../config/firebase';
import { tenantDoc } from '../services/tenantFirestore';
import { useAuth } from './AuthContext';
import { ShopContext } from '../hooks/useShop';
import { shopFieldError } from '../utils/shopValidation';

const DEFAULT_SHOP = { name: 'PulseStore Central Mart', legalName: '', email: '', phone: '', address: '', gstin: '' };

export function ShopProvider({ children }) {
  const { currentUser, isAdmin, isSuperAdmin } = useAuth();
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const uid = currentUser?.uid || currentUser?.id;

  useEffect(() => {
    if (!uid || isSuperAdmin) {
      setSnapshot(null);
      return;
    }
    return onSnapshot(tenantDoc(db, 'shop_settings', 'default'), data => {
      setSnapshot({ uid, shop: { ...DEFAULT_SHOP, ...data.data() } });
      setError('');
    }, () => {
      setSnapshot({ uid, shop: DEFAULT_SHOP });
      setError('Shop settings could not be loaded. Check the deployed Firestore rules and your connection.');
    });
  }, [uid, isSuperAdmin]);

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
    batch.update(tenantDoc(db, 'store_accounts', currentUser.storeId), {
      shopProfile: {
        legalName: shop.legalName,
        email: shop.email,
        phone: shop.phone,
        address: shop.address,
        gstin: shop.gstin,
      },
      updatedAt,
    });
    await traceFirestore('BATCH', null, () => batch.commit());
  }

  return <ShopContext.Provider value={{ shop: uid && snapshot?.uid === uid ? snapshot.shop : DEFAULT_SHOP, loading: !!uid && snapshot?.uid !== uid, error, saveShop }}>{children}</ShopContext.Provider>;
}

