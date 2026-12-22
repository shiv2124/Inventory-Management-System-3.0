import { createContext, useContext, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';

// Collections needed by each screen. Navigation badges have separate pending queries.
const screens = {
  '/': ['products', 'categories', 'orders', 'requisitions', 'movements', 'stock'],
  '/items/products': ['products', 'categories', 'brands', 'productCosts', 'stock'],
  '/items/products/pricing': ['products', 'categories', 'productCosts', 'orders', 'receipts', 'stock', 'pricing'],
  '/items/pricing': ['products', 'categories', 'productCosts', 'orders', 'receipts', 'stock', 'pricing'],
  '/items/categories': ['categories', 'products', 'brands'],
  '/items/departments': ['categories', 'products', 'brands'],
  '/items/subcategories': ['categories', 'products'],
  '/items/brands': ['brands', 'categories', 'products'],
  '/inventory/stock': ['products', 'categories', 'productCosts', 'orders', 'stock', 'pricing'],
  '/inventory/ledger': ['products', 'movements'],
  '/purchases/suppliers': ['suppliers', 'products', 'orders'],
  '/purchases/requisitions': ['products', 'categories', 'suppliers', 'productCosts', 'requisitions', 'orders', 'stock'],
  '/purchases/orders': ['products', 'categories', 'suppliers', 'requisitions', 'orders', 'stock'],
  '/purchases/inward': ['products', 'categories', 'suppliers', 'orders', 'receipts', 'stock', 'productCosts'],
  '/sales/pos': ['products', 'categories', 'stock', 'sales', 'pricing'],
  '/sales/history': ['sales'],
  '/sales/registers': ['sales'],
  '/sales/reports': ['sales'],
  '/approvals': ['approvals', 'products', 'categories', 'brands', 'productCosts'],
  '/staff/users': ['approvals'],
  '/staff/roles': ['approvals'],
};

const actions = {
  addUser: ['approvals'],
  addRole: ['approvals'],
  addProduct: ['products', 'categories', 'brands'],
  addCategory: ['categories', 'products'],
  addBrand: ['brands', 'categories', 'products'],
  addSupplier: ['suppliers', 'products'],
  adjustStock: ['products', 'categories', 'stock'],
  createPR: ['products', 'categories', 'requisitions', 'orders', 'stock'],
  createPO: ['products', 'categories', 'suppliers', 'requisitions', 'orders', 'stock'],
};

// Directory screens use product identities for counts, not selling prices.
const directoryPaths = new Set([
  '/items/categories', '/items/departments', '/items/subcategories', '/items/brands',
]);

const ScopeContext = createContext(null);
export function PageDataScope({ children }) {
  const { pathname } = useLocation();
  const [openActions, setOpenActions] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const scope = useMemo(() => {
    const fields = new Set(screens[pathname] || []);
    if (notificationsOpen) {
      for (const field of ['products', 'categories', 'productCosts', 'orders', 'receipts', 'stock', 'pricing']) fields.add(field);
    }
    for (const action of openActions.split(',')) {
      for (const field of actions[action] || []) fields.add(field);
    }
    if ((fields.has('products') && !directoryPaths.has(pathname)) || fields.has('pricing') || openActions) {
      fields.add('retailPrices');
    }
    return { needs: field => fields.has(field), pathname, setOpenActions, setNotificationsOpen };
  }, [pathname, openActions, notificationsOpen]);
  return <ScopeContext.Provider value={scope}>{children}</ScopeContext.Provider>;
}
export const usePageDataScope = () => useContext(ScopeContext);
