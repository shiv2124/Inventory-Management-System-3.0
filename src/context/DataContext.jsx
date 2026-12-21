import {reserveRoleInBatch} from '../services/roleIntegrity';
import {payloadIssue, entityIssue} from '../../functions/fieldPolicy';
import { projectAvailability, joinReceivingOrders, joinReceiptMRP } from '../services/liveInventory';
import { redactFinancial } from '../../functions/pricing';
import { inventoryAction, usePricing } from './PricingContext';
import { prQuantityIssue } from '../utils/prQuantity';
// src/context/DataContext.jsx
import { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  runTransaction,
  writeBatch,
  getDoc,
  deleteField,
  increment,
  orderBy,
  limit,
  where
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { useAuth } from './AuthContext';
import {
  subscribeToCollection,
  saveDocument,
  removeDocument
} from '../services/firestoreService';
import { canUserApproveTicket } from '../data/permissions';
import { submissionRole } from '../data/approvalPresentation';
import { catalogDependencyIssue, productEditPatch } from '../data/catalogPolicy';
import { duplicateIssue, pendingSummary, proposalPermission, CATALOG_TYPES } from '../data/duplicatePolicy';
import { commitUnique, initializeCatalogIntegrity, writeSummary } from '../services/catalogIntegrity';
import { supplierProductIds } from '../utils/supplierProducts';
import { productPriceErrors, purchasePriceIssue } from '../utils/productPricing';
import { reservePR } from '../utils/prAllocation';
import { tenantCollection, tenantDoc } from '../services/tenantFirestore';
import { usePageDataScope } from './PageDataScope';

const DataContext = createContext();

/**
 * Generates sequential document numbers (e.g. PR-2026-00001, PO-2026-00001, GRN-2026-00001)
 * using an atomic Firestore counter document.
 */
async function nextSequentialNumber(counterId, prefix) {
  const counterRef = tenantDoc(db, 'counters', counterId);
  const nextVal = await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const current = snap.exists() ? (Number(snap.data().value) || 0) : 0;
    const next = current + 1;
    tx.set(counterRef, { value: next, updatedAt: new Date().toISOString() }, { merge: true });
    return next;
  });
  return `${prefix}-${new Date().getFullYear()}-${String(nextVal).padStart(5, '0')}`;
}

export function DataProvider({ children }) {
  const { needs, pathname } = usePageDataScope();
  const { prices: approvedRetailPrices, stockInputs } = usePricing();
  const { currentUser, hasPermission, users, roles, ownPermKey } = useAuth();

  const poRequests = useRef(new Map());
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [rawProducts, setRawProducts] = useState([]);
  const [productCosts, setProductCosts] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [purchaseRequisitions, setPurchaseRequisitions] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [goodsReceipts, setGoodsReceipts] = useState([]);
  const [stockMovements, setStockMovements] = useState([]);
  const [stockCostOrders, setStockCostOrders] = useState([]);

  useEffect(() => {
    if (currentUser?.roleId === 'role_admin') {
      initializeCatalogIntegrity(db).catch(error => console.error('Duplicate protection initialization failed:', error.message));
    }
  }, [currentUser?.roleId]);

  // ==========================================
  // REAL-TIME FIRESTORE SUBSCRIPTIONS (Per Permission)
  // ==========================================
  useEffect(() => {
    if (!currentUser || !ownPermKey) {
      setCategories([]);
      setBrands([]);
      setRawProducts([]);
      setProductCosts([]);
      setApprovals([]);
      setSuppliers([]);
      setPurchaseRequisitions([]);
      setPurchaseOrders([]);
      setGoodsReceipts([]);
      setStockMovements([]);
      setStockCostOrders([]);
      return;
    }

    const isOwner = currentUser.roleId === 'role_admin';
    const uid = currentUser.uid || currentUser.id;

    const canReadAllOrders =
      isOwner || ['purchases_view', 'po_create', 'po_approve', 'grn_verify'].some(hasPermission);
    const canReadOpenDeliveries = !canReadAllOrders && hasPermission('grn_create');

    const want = {
      categories: isOwner || [
        'stock_view', 'stock_adjust',
        'suppliers_manage',
        'products_view',
        'products_create',
        'products_propose',
        'products_approve',
        'categories_view',
        'categories_create',
        'categories_propose',
        'categories_edit',
        'categories_delete',
        'subcategories_view',
        'subcategories_create',
        'subcategories_propose',
        'subcategories_edit',
        'subcategories_delete',
        'catalog_propose',
        'categories_manage'
      ].some(hasPermission),
      brands: isOwner || [
        'stock_view', 'stock_adjust',
        'suppliers_manage',
        'products_view',
        'products_create',
        'products_propose',
        'products_approve',
        'brands_view',
        'brands_create',
        'brands_propose',
        'brands_edit',
        'brands_delete',
        'brands_manage',
        'catalog_propose'
      ].some(hasPermission),
      products: isOwner || [
        'stock_ledger_view',
        'suppliers_manage',
        'products_view',
        'products_create',
        'products_propose',
        'products_edit',
        'products_price_edit',
        'products_archive',
        'products_delete',
        'categories_delete',
        'subcategories_delete',
        'brands_edit',
        'brands_delete',
        'stock_view',
        'stock_adjust',
        'pr_create',
        'po_create',
        'spot_purchase',
        'pos_billing',
        'catalog_propose'
      ].some(hasPermission),
      productCosts: isOwner || [
        'products_view_cost'
      ].some(hasPermission),
      suppliers: isOwner || ['suppliers_manage', 'po_create', 'po_approve', 'purchases_view', 'spot_purchase'].some(hasPermission),
      requisitions: isOwner || ['pr_view', 'pr_create', 'pr_approve', 'po_create', 'po_approve'].some(hasPermission),
      orders: canReadAllOrders || canReadOpenDeliveries,
      receipts: isOwner || ['grn_view', 'grn_create', 'grn_verify', 'spot_purchase'].some(hasPermission),
      movements: isOwner || hasPermission('stock_ledger_view'),
      ownApprovals: [
        'catalog_propose',
        'products_propose',
        'categories_propose',
        'subcategories_propose',
        'brands_propose',
        'users_manage',
        'roles_manage'
      ].some(hasPermission)
    };
    for (const field of ['categories', 'brands', 'products', 'productCosts', 'suppliers', 'requisitions', 'orders', 'receipts', 'movements']) {
      want[field] = want[field] && needs(field);
    }
    // Keep only pending work live for sidebar badges when its screen is closed.
    const badgePR = !needs('requisitions') && hasPermission('pr_approve');
    const badgePO = !needs('orders') && hasPermission('po_approve');
    const pendingOnly = [where('status', '==', 'PENDING_APPROVAL')];
    const approvalFilter = needs('approvals') ? [] : [where('status', '==', 'PENDING')];

    const allowedApprovalTypes = [];
    if (!isOwner) {
      if (hasPermission('approve_staff')) allowedApprovalTypes.push('USER');
      if (hasPermission('approve_roles')) allowedApprovalTypes.push('ROLE', 'ROLE_EDIT');
      if (hasPermission('products_approve')) allowedApprovalTypes.push('PRODUCT');
      if (hasPermission('brands_approve')) allowedApprovalTypes.push('BRAND');
      if (hasPermission('categories_approve')) allowedApprovalTypes.push('CATEGORY');
      if (hasPermission('subcategories_approve')) allowedApprovalTypes.push('SUBCATEGORY');
    }

    const unsubs = [];

    if (want.categories) {
      unsubs.push(subscribeToCollection('categories', live => setCategories(live || [])));
    } else {
      setCategories([]);
    }

    if (want.brands) {
      unsubs.push(subscribeToCollection('brands', live => setBrands(live || [])));
    } else {
      setBrands([]);
    }

    if (want.products) {
      unsubs.push(subscribeToCollection('products', live => setRawProducts(live || []), null, [...(!isOwner && !hasPermission('selling_price_view') ? [where('sellingPrice', '==', 0)] : []), ...(!isOwner && !hasPermission('mrp_view') ? [where('mrp', '==', 0)] : [])]));
    } else {
      setRawProducts([]);
    }

    if (want.productCosts) {
      unsubs.push(subscribeToCollection('product_costs', live => setProductCosts(redactFinancial(live || [], { roleId: currentUser.roleId, permissions: ownPermKey.split(',') }))));
    } else {
      setProductCosts([]);
    }

    if (isOwner) {
      unsubs.push(subscribeToCollection('approvals', live => setApprovals(live || []), null, approvalFilter));
    } else if (allowedApprovalTypes.length > 0 || (want.ownApprovals && uid)) {
      let typeDocs = [];
      let ownDocs = [];
      let peerDocs = [];
      const syncApprovals = () => {
        const merged = new Map();
        peerDocs.forEach(d => merged.set(d.id, { ...d, summaryOnly: true }));
        typeDocs.forEach(d => merged.set(d.id, d));
        ownDocs.forEach(d => merged.set(d.id, d));
        setApprovals(Array.from(merged.values()));
      };
      const peerTypes = CATALOG_TYPES.filter(type => hasPermission(proposalPermission(type)));
      if (peerTypes.length) {
        unsubs.push(subscribeToCollection('catalog_requests', live => {
          peerDocs = live || [];
          syncApprovals();
        }, null, [where('type', 'in', peerTypes), where('status', '==', 'PENDING')]));
      }
      if (allowedApprovalTypes.length > 0) {
        unsubs.push(
          subscribeToCollection(
            'approvals',
            live => {
              typeDocs = live || [];
              syncApprovals();
            },
            null,
            [where('type', 'in', allowedApprovalTypes), ...approvalFilter]
          )
        );
      }
      if (want.ownApprovals && uid) {
        unsubs.push(
          subscribeToCollection(
            'approvals',
            live => {
              ownDocs = live || [];
              syncApprovals();
            },
            null,
            [where('submittedByUid', '==', uid), ...approvalFilter]
          )
        );
      }
    } else {
      setApprovals([]);
    }

    if (want.suppliers) {
      unsubs.push(subscribeToCollection('suppliers', live => setSuppliers(live || [])));
    } else {
      setSuppliers([]);
    }

    if (want.requisitions || badgePR) {
      unsubs.push(
        subscribeToCollection('purchase_requisitions', live => {
          const sorted = (live || []).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
          setPurchaseRequisitions(sorted);
        }, null, pathname === '/' ? [where('status', 'in', ['PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_APPROVED', 'PO_CREATED'])] : want.requisitions ? [] : pendingOnly)
      );
    } else {
      setPurchaseRequisitions([]);
    }

    // Join live operational and protected snapshots in memory. Never re-query
    // all procurement collections in response to a listener notification.
    const actor = { roleId: currentUser.roleId, permissions: ownPermKey.split(',') };
    let publicOrders=[], privateOrders=[], receipts=[], receiptMRP=[];
    const syncOrders = () => setPurchaseOrders(redactFinancial(joinReceivingOrders(publicOrders,privateOrders).filter(order => !canReadOpenDeliveries || ['ORDERED','PARTIALLY_RECEIVED'].includes(order.status)),actor));
    const syncReceipts = () => setGoodsReceipts(redactFinancial(joinReceiptMRP(receipts,receiptMRP),actor));
    if (want.orders || badgePO) {
      unsubs.push(subscribeToCollection('purchase_order_receiving', live => { publicOrders=live || [];syncOrders(); }, null, want.orders ? [] : pendingOnly));

    } else setPurchaseOrders([]);
    const canReadCostOrders = isOwner || hasPermission('products_view_cost') && ['purchases_view','po_create','po_approve','grn_create','grn_verify','pricing_approve','margin_exceptions','margin_view'].some(hasPermission);
    if (canReadCostOrders && needs('orders')) unsubs.push(subscribeToCollection('purchase_orders', live => { privateOrders=redactFinancial(live || [],actor);setStockCostOrders(privateOrders);if(want.orders)syncOrders(); }));
    else setStockCostOrders([]);
    if (want.receipts) {
      unsubs.push(subscribeToCollection('goods_receipts', live => { receipts=live || [];syncReceipts(); }));
      if (hasPermission('mrp_view')) unsubs.push(subscribeToCollection('grn_mrp', live => { receiptMRP=live || [];syncReceipts(); }));
    } else setGoodsReceipts([]);
    if (want.movements) unsubs.push(subscribeToCollection('stock_movements', live => setStockMovements(live || []), null, [orderBy('createdAt','desc'), ...(pathname === '/' ? [limit(4)] : [])]));
    else setStockMovements([]);

    return () => {
      unsubs.forEach(unsub => unsub && unsub());
    };
  }, [currentUser?.uid, currentUser?.roleId, ownPermKey, pathname, needs]);

  const canAccessProductCosts =
    currentUser?.roleId === 'role_admin' ||
    [
      'products_view_cost'
    ].some(hasPermission);

  const availability = useMemo(() => projectAvailability(rawProducts, categories, stockInputs), [rawProducts, categories, stockInputs]);
  const [pricingBadge, setPricingBadge] = useState({ uid: '', count: 0, stockCount: 0 });
  useEffect(() => {
    const uid = currentUser?.uid || '';
    if (!uid) {
      setPricingBadge({ uid: '', count: 0, stockCount: 0 });
      return;
    }
    if (needs('stock') && stockInputs && rawProducts.length) {
      const count = rawProducts.filter(product => Number(availability?.[product.id]?.pending) > 0).length;
      const stockCount = rawProducts.filter(product => {
        const summary = availability?.[product.id];
        return Number(summary?.pending) > 0 || (hasPermission('stock_view') && (Number(summary?.blocked) > 0 || Number(summary?.unallocated) > 0));
      }).length;
      setPricingBadge({ uid, count, stockCount });
    }
  }, [currentUser?.uid, needs, stockInputs, rawProducts, availability]);

  const products = useMemo(() => {
    const costMap = new Map(productCosts.map(c => [c.id, c]));
    return rawProducts.map(raw => {
      const prod = { ...raw, ...(availability?.[raw.id] ? { sellableQuantity: availability[raw.id].sellable, pricingPendingQuantity: availability[raw.id].pending, unallocatedQuantity: availability[raw.id].unallocated, blockedQuantity: availability[raw.id].blocked } : {}), sellingPrice: approvedRetailPrices[raw.id]?.pricePaise ? approvedRetailPrices[raw.id].pricePaise / 100 : 0 };
      if (!canAccessProductCosts) {
        const safeProd = { ...prod };
        delete safeProd.purchasePrice;
        delete safeProd.costPrice;
        delete safeProd.marginPercent;
        delete safeProd.stockCostLayers;
        return safeProd;
      }
      const costDoc = costMap.get(prod.id);
      const effectivePurchase =
        costDoc?.purchasePrice !== undefined
          ? Number(costDoc.purchasePrice)
          : Number(prod.purchasePrice) || 0;
      const effectiveCost =
        costDoc?.costPrice !== undefined
          ? Number(costDoc.costPrice)
          : prod.costPrice !== undefined
          ? Number(prod.costPrice)
          : effectivePurchase;
      const sell = Number(prod.sellingPrice) || 0;
      const liveMargin = sell > 0 ? Number((((sell - effectivePurchase) / sell) * 100).toFixed(2)) : 0;
      return {
        ...prod,
        purchasePrice: effectivePurchase,
        costPrice: effectiveCost,
        stockCostLayers: costDoc?.openingCosts || {},
        ...(hasPermission('margin_view') ? { marginPercent: liveMargin } : {})
      };
    });
  }, [rawProducts, productCosts, canAccessProductCosts, approvedRetailPrices, availability, ownPermKey]);

  // ==========================================
  // 1. CATEGORY ACTIONS (Departments & Sub-categories)
  // ==========================================
  async function addCategory(categoryData, user) {
    const limitIssue=entityIssue('categories',categoryData);if(limitIssue)return {success:false,message:limitIssue};
    const duplicate = duplicateIssue('categories', categoryData, categories, approvals);
    if (duplicate) return { success: false, message: duplicate };
    const actor = user || currentUser;
    const isOwner = actor?.roleId === 'role_admin';
    const isSub = Boolean(categoryData.parentId);
    const directPermission = isOwner || hasPermission(isSub ? 'subcategories_create' : 'categories_create');
    const dependencyIssue = catalogDependencyIssue(isSub ? 'SUBCATEGORY' : 'CATEGORY', categoryData, categories, brands);
    const canDirect = directPermission && !dependencyIssue;
    const canPropose = hasPermission(isSub ? 'subcategories_propose' : 'categories_propose');

    if (!canDirect && !canPropose) {
      return { success: false, message: dependencyIssue || 'Permission denied for creating this category.' };
    }
    const proposalIssue = catalogDependencyIssue(isSub ? 'SUBCATEGORY' : 'CATEGORY', categoryData, categories, brands, false);
    if (proposalIssue) return { success: false, message: proposalIssue };

    const categoryId = tenantDoc(tenantCollection(db, 'categories')).id;
    const newCategory = {
      id: categoryId,
      name: categoryData.name.trim(),
      parentId: categoryData.parentId || null,
      status: canDirect ? 'ACTIVE' : 'PENDING_APPROVAL',
      createdBy: actor?.name || 'Staff',
      createdByUid: actor?.uid || actor?.id || 'unknown',
      createdByRole: canDirect ? 'ADMIN' : 'STAFF',
      createdAt: new Date().toISOString().split('T')[0]
    };

    if (canDirect) {
      try {
        await commitUnique(db, 'categories', newCategory, [{ collectionName: 'categories', id: newCategory.id, data: newCategory }], isOwner);
      } catch (error) { return { success: false, message: error.message }; }
      setCategories(prev => (prev.some(c => c.id === newCategory.id) ? prev : [...prev, newCategory]));
      return { success: true, item: newCategory, message: 'Category created and is now live!' };
    }

    const approvalRecord = {
      id: tenantDoc(tenantCollection(db, 'approvals')).id,
      type: isSub ? 'SUBCATEGORY' : 'CATEGORY',
      title: `${isSub ? 'New Sub-Category' : 'New Category'}: ${newCategory.name}`,
      itemData: newCategory,
      submittedBy: actor?.name || 'Staff',
      submittedByUid: actor?.uid || actor?.id || 'unknown',
      ...submissionRole(currentUser, roles),
      submittedAt: new Date().toISOString().split('T')[0],
      status: 'PENDING'
    };

    try {
      await commitUnique(db, 'categories', newCategory, [
        { collectionName: 'categories', id: newCategory.id, data: newCategory },
        { collectionName: 'approvals', id: approvalRecord.id, data: approvalRecord },
        { collectionName: 'catalog_requests', id: approvalRecord.id, data: pendingSummary(approvalRecord) },
      ], isOwner, approvalRecord.id);
      setCategories(prev => (prev.some(c => c.id === newCategory.id) ? prev : [...prev, newCategory]));
      setApprovals(prev => (prev.some(a => a.id === approvalRecord.id) ? prev : [approvalRecord, ...prev]));
      return {
        success: true,
        item: newCategory,
        message: `${isSub ? 'Sub-Category' : 'Category'} proposed! Awaiting approval.`
      };
    } catch (err) {
      return { success: false, message: err.message || 'Firestore rejected proposing category.' };
    }
  }

  async function editCategory(categoryId, updatedData) {
    const limitIssue=entityIssue('categories',updatedData);if(limitIssue)return {success:false,message:limitIssue};
    const existing = categories.find(c => c.id === categoryId);
    const isSub = Boolean(existing?.parentId);
    const canDirect = currentUser?.roleId === 'role_admin' || hasPermission(isSub ? 'subcategories_edit' : 'categories_edit');
    if (!canDirect) return { success: false, message: 'Permission denied.' };

    const isObj = typeof updatedData === 'object' && updatedData !== null;
    const trimmedName = (isObj ? updatedData.name : updatedData || '').trim();
    if (!trimmedName) {
      return { success: false, message: 'Category name is required.' };
    }

    const patch = { name: trimmedName, updatedAt: new Date().toISOString() };
    if (isObj && 'parentId' in updatedData) {
      patch.parentId = updatedData.parentId ? String(updatedData.parentId) : null;
    }

    const candidate = { ...existing, ...patch, id: categoryId };
    const duplicate = duplicateIssue('categories', candidate, categories, approvals);
    if (duplicate) return { success: false, message: duplicate };
    try {
      await commitUnique(db, 'categories', candidate, [{ collectionName: 'categories', id: categoryId, data: patch, merge: true }], currentUser?.roleId === 'role_admin');
    } catch (error) { return { success: false, message: error.message }; }
    setCategories(prev =>
      prev.map(cat => (cat.id === categoryId ? { ...cat, ...patch } : cat))
    );
    return { success: true, message: 'Category updated successfully!' };
  }

  async function deleteCategory(categoryId) {
    const existing = categories.find(c => c.id === categoryId);
    const isSub = Boolean(existing?.parentId);
    const isOwner = currentUser?.roleId === 'role_admin';
    const canDirect = isOwner || hasPermission(isSub ? 'subcategories_delete' : 'categories_delete');
    if (!canDirect) return { success: false, message: 'Permission denied.' };

    const childIds = categories.filter(c => c.parentId === categoryId).map(c => c.id);
    if (childIds.length > 0 && !isOwner && !hasPermission('subcategories_delete')) {
      return {
        success: false,
        message: `Cannot delete this category because it contains ${childIds.length} sub-category(ies) and you lack Sub-Categories: Delete permission.`
      };
    }

    const allTargetIds = [categoryId, ...childIds];
    const inUse = rawProducts.some(
      p =>
        allTargetIds.includes(p.categoryId) ||
        allTargetIds.includes(p.departmentId) ||
        allTargetIds.includes(p.subCategoryId)
    );
    if (inUse) {
      return { success: false, message: 'Cannot delete category because active products are assigned to it.' };
    }

    try {
      const batch = writeBatch(db);
      allTargetIds.forEach(id => batch.delete(tenantDoc(db, 'categories', id)));
      await batch.commit();
      setCategories(prev => prev.filter(cat => !allTargetIds.includes(cat.id)));
      return { success: true, message: 'Category and its sub-categories removed.' };
    } catch (err) {
      return { success: false, message: err.message || 'Firestore rejected deleting category.' };
    }
  }

  // ==========================================
  // 1b. BRAND ACTIONS
  // ==========================================
  async function addBrand(brandData, user) {
    const limitIssue=entityIssue('brands',brandData);if(limitIssue)return {success:false,message:limitIssue};
    const duplicate = duplicateIssue('brands', brandData, brands, approvals);
    if (duplicate) return { success: false, message: duplicate };
    const actor = user || currentUser;
    const isOwner = actor?.roleId === 'role_admin';
    const canDirect = isOwner || hasPermission('brands_create');
    const canPropose = hasPermission('brands_propose');

    if (!canDirect && !canPropose) {
      return { success: false, message: 'Permission denied: brands_create or brands_propose required.' };
    }

    const brandId = tenantDoc(tenantCollection(db, 'brands')).id;
    const newBrand = {
      id: brandId,
      name: brandData.name.trim(),
      origin: brandData.origin?.trim() || 'India',
      status: canDirect ? 'ACTIVE' : 'PENDING_APPROVAL',
      createdBy: actor?.name || 'Staff',
      createdByUid: actor?.uid || actor?.id || 'unknown',
      createdByRole: canDirect ? 'ADMIN' : 'STAFF',
      createdAt: new Date().toISOString().split('T')[0]
    };

    if (canDirect) {
      try {
        await commitUnique(db, 'brands', newBrand, [{ collectionName: 'brands', id: newBrand.id, data: newBrand }], isOwner);
      } catch (error) { return { success: false, message: error.message }; }
      setBrands(prev => (prev.some(b => b.id === newBrand.id) ? prev : [...prev, newBrand]));
      return { success: true, item: newBrand, message: 'Brand created and is now live!' };
    }

    const approvalRecord = {
      id: tenantDoc(tenantCollection(db, 'approvals')).id,
      type: 'BRAND',
      title: `New Brand: ${newBrand.name}`,
      itemData: newBrand,
      submittedBy: actor?.name || 'Staff',
      submittedByUid: actor?.uid || actor?.id || 'unknown',
      ...submissionRole(currentUser, roles),
      submittedAt: new Date().toISOString().split('T')[0],
      status: 'PENDING'
    };

    try {
      await commitUnique(db, 'brands', newBrand, [
        { collectionName: 'brands', id: newBrand.id, data: newBrand },
        { collectionName: 'approvals', id: approvalRecord.id, data: approvalRecord },
        { collectionName: 'catalog_requests', id: approvalRecord.id, data: pendingSummary(approvalRecord) },
      ], isOwner, approvalRecord.id);
      setBrands(prev => (prev.some(b => b.id === newBrand.id) ? prev : [...prev, newBrand]));
      setApprovals(prev => (prev.some(a => a.id === approvalRecord.id) ? prev : [approvalRecord, ...prev]));
      return { success: true, item: newBrand, message: 'Brand proposed! Awaiting approval.' };
    } catch (err) {
      return { success: false, message: err.message || 'Firestore rejected proposing brand.' };
    }
  }

  async function editBrand(brandId, updatedData) {
    const limitIssue=entityIssue('brands',updatedData);if(limitIssue)return {success:false,message:limitIssue};
    const canDirect = currentUser?.roleId === 'role_admin' || hasPermission('brands_edit');
    if (!canDirect) return { success: false, message: 'Permission denied.' };

    const isObj = typeof updatedData === 'object' && updatedData !== null;
    const trimmedName = (isObj ? updatedData.name : updatedData || '').trim();
    if (!trimmedName) {
      return { success: false, message: 'Brand name is required.' };
    }

    const existing = brands.find(b => b.id === brandId);
    const oldName = existing?.name;
    const nowIso = new Date().toISOString();
    const patch = { name: trimmedName, updatedAt: nowIso };
    if (isObj && updatedData.origin) {
      patch.origin = updatedData.origin.trim();
    }

    const affectedProducts =
      oldName && oldName !== trimmedName
        ? rawProducts.filter(p => p.brand?.toLowerCase() === oldName.toLowerCase())
        : [];

    const candidate = { ...existing, ...patch, id: brandId };
    const duplicate = duplicateIssue('brands', candidate, brands, approvals);
    if (duplicate) return { success: false, message: duplicate };
    try {
      await commitUnique(db, 'brands', candidate, [
        { collectionName: 'brands', id: brandId, data: patch, merge: true },
        ...affectedProducts.map(p => ({ collectionName: 'products', id: p.id, data: { brand: trimmedName, brandId, updatedAt: nowIso }, merge: true })),
      ], currentUser?.roleId === 'role_admin');

      setBrands(prev => prev.map(b => (b.id === brandId ? { ...b, ...patch } : b)));
      if (affectedProducts.length > 0) {
        setRawProducts(prev =>
          prev.map(p =>
            p.brand?.toLowerCase() === oldName.toLowerCase() ? { ...p, brand: trimmedName, brandId } : p
          )
        );
      }
      return { success: true, message: 'Brand updated successfully!' };
    } catch (err) {
      return { success: false, message: err.message || 'Firestore rejected updating brand.' };
    }
  }

  async function deleteBrand(brandId) {
    const canDirect = currentUser?.roleId === 'role_admin' || hasPermission('brands_delete');
    if (!canDirect) return { success: false, message: 'Permission denied.' };
    const target = brands.find(b => b.id === brandId);
    const inUse = rawProducts.some(p => p.brand?.toLowerCase() === target?.name?.toLowerCase());
    if (inUse) {
      return { success: false, message: 'Cannot delete brand because active products use it.' };
    }
    const res = await removeDocument('brands', brandId);
    if (!res.success) {
      return { success: false, message: res.error?.message || 'Firestore rejected deleting brand.' };
    }
    setBrands(prev => prev.filter(b => b.id !== brandId));
    return { success: true, message: 'Brand removed.' };
  }

  function getCategoryPath(categoryId) {
    if (!categoryId) return 'Uncategorized';
    const path = [];
    let current = categories.find(c => c.id === categoryId);
    while (current) {
      path.unshift(current.name);
      current = categories.find(c => c.id === current.parentId);
    }
    return path.length > 0 ? path.join(' > ') : 'Uncategorized';
  }

  // ==========================================
  // 2. PRODUCT ACTIONS (Items & Atomic Stock)
  // ==========================================
  async function addProduct(productData, user) {
    const limitIssue=entityIssue('products',productData);if(limitIssue)return {success:false,message:limitIssue};
    const duplicate = duplicateIssue('products', productData, rawProducts, approvals);
    if (duplicate) return { success: false, message: duplicate };
    const actor = user || currentUser;
    const isOwner = actor?.roleId === 'role_admin';
    const directPermission = isOwner || hasPermission('products_create');
    const liveIssue = catalogDependencyIssue('PRODUCT', productData, categories, brands);
    const canDirect = directPermission && !liveIssue;
    const canPropose = hasPermission('products_propose');

    if (!canDirect && !canPropose) {
      return { success: false, message: liveIssue || 'Permission denied: products_create or products_propose required.' };
    }

    const selectedBrand = brands.find(b => b.name.trim().toLowerCase() === productData.brand?.trim().toLowerCase());
    productData = { ...productData, purchasePrice:0, costPrice:0, sellingPrice:0, mrp:0, marginPercent:0, ...(selectedBrand ? { brandId: selectedBrand.id } : {}) };
    if (typeof productData.sku === 'string') productData.sku = productData.sku.trim();
    const issue = catalogDependencyIssue('PRODUCT', productData, categories, brands, canDirect);
    if (issue) return { success: false, message: issue };
    const priceIssue = Object.values(productPriceErrors({ sellingPrice: productData.sellingPrice || undefined }, false))[0];
    if (priceIssue) return { success: false, message: priceIssue };

    const productId = tenantDoc(tenantCollection(db, 'products')).id;
    const purchase = parseFloat(productData.purchasePrice) || 0;
    const selling = parseFloat(productData.sellingPrice) || 0;
    const marginPercent = selling > 0 ? Number((((selling - purchase) / selling) * 100).toFixed(2)) : 0;
    const nowDate = new Date().toISOString().split('T')[0];

    const newProductFull = {
      ...productData,
      id: productId,
      purchasePrice: purchase,
      sellingPrice: selling,
      mrp: parseFloat(productData.mrp) || 0,
      marginPercent,
      stockQuantity: parseInt(productData.stockQuantity, 10) || 0,
      reorderLevel: parseInt(productData.reorderLevel, 10) || 10,
      preferredOrderQty: parseInt(productData.preferredOrderQty, 10) || 30,
      status: canDirect ? 'ACTIVE' : 'PENDING_APPROVAL',
      createdBy: actor?.name || 'Staff',
      createdByUid: actor?.uid || actor?.id || 'unknown',
      createdByRole: canDirect ? 'ADMIN' : 'STAFF',
      createdAt: nowDate
    };

    if (canDirect) {
      const publicProduct = { ...newProductFull, incomingQty: 0 };
      delete publicProduct.purchasePrice;
      delete publicProduct.costPrice;
      delete publicProduct.marginPercent;
      const costDoc = {
        id: productId,
        productId,
        purchasePrice: purchase,
        costPrice: purchase,
        marginPercent,
        updatedAt: new Date().toISOString()
      };
      try {
        await commitUnique(db, 'products', publicProduct, [
          { collectionName: 'products', id: productId, data: publicProduct },
          { collectionName: 'product_costs', id: productId, data: costDoc },
        ], isOwner);
        setRawProducts(prev => (prev.some(p => p.id === productId) ? prev : [publicProduct, ...prev]));
        setProductCosts(prev => (prev.some(c => c.id === productId) ? prev : [...prev, costDoc]));
        return { success: true, item: newProductFull, message: 'Product added to live inventory!' };
      } catch (err) {
        return { success: false, message: err.message || 'Firestore rejected creating product.' };
      }
    }

    const approvalRecord = {
      id: tenantDoc(tenantCollection(db, 'approvals')).id,
      type: 'PRODUCT',
      title: `New Product: ${newProductFull.name} (${newProductFull.sku || 'No SKU'})`,
      itemData: newProductFull,
      submittedBy: actor?.name || 'Staff',
      submittedByUid: actor?.uid || actor?.id || 'unknown',
      ...submissionRole(currentUser, roles),
      submittedAt: nowDate,
      status: 'PENDING'
    };
    try {
      await commitUnique(db, 'products', newProductFull, [
        { collectionName: 'approvals', id: approvalRecord.id, data: approvalRecord },
        { collectionName: 'catalog_requests', id: approvalRecord.id, data: pendingSummary(approvalRecord) },
      ], isOwner, approvalRecord.id);
    } catch (error) { return { success: false, message: error.message }; }
    setApprovals(prev => (prev.some(a => a.id === approvalRecord.id) ? prev : [approvalRecord, ...prev]));
    return { success: true, item: newProductFull, message: 'Product submitted for approval!' };
  }

  async function editProduct(productId, updatedFields) {
    const limitIssue=entityIssue('products',updatedFields);if(limitIssue)return {success:false,message:limitIssue};
    const isOwner = currentUser?.roleId === 'role_admin';
    const canDetails = isOwner || hasPermission('products_edit');
    const canPrice = isOwner || hasPermission('products_price_edit');
    if (!canDetails && !canPrice) {
      return { success: false, message: 'Permission denied.' };
    }

    const sanitized = productEditPatch(updatedFields, canDetails, canPrice, isOwner || hasPermission('products_view_cost'));
    const selectedBrand = brands.find(b => b.name.trim().toLowerCase() === sanitized.brand?.trim().toLowerCase());
    if (canDetails && selectedBrand) sanitized.brandId = selectedBrand.id;

    const canWriteCost = canPrice && (isOwner || hasPermission('products_view_cost'));
    const existingMerged = products.find(p => p.id === productId);
    if (sanitized.sku !== undefined) {
      if (typeof sanitized.sku !== 'string' || !sanitized.sku.trim()) return { success: false, message: 'SKU code is required.' };
      sanitized.sku = sanitized.sku.trim();
    }
    if (['purchasePrice', 'costPrice', 'sellingPrice', 'mrp'].some(field => sanitized[field] !== undefined)) {
      const pricing = { ...existingMerged, ...sanitized };
      const priceIssue = Object.values(productPriceErrors({ ...pricing, mrp: Number(pricing.mrp) === 0 ? '' : pricing.mrp }))[0];
      if (priceIssue) return { success: false, message: priceIssue };
    }
    const existingRaw = rawProducts.find(p => p.id === productId);
    const nowIso = new Date().toISOString();

    const purchasePrice = sanitized.purchasePrice;
    const costPrice = sanitized.costPrice;
    const productPatch = { ...sanitized, updatedAt: nowIso };
    delete productPatch.purchasePrice;
    delete productPatch.costPrice;
    delete productPatch.marginPercent;

    const referencesChanged = ['categoryId', 'departmentId', 'subCategoryId', 'brand', 'brandId'].some(key =>
      productPatch[key] !== undefined && productPatch[key] !== existingRaw?.[key]);
    if (referencesChanged) {
      const issue = catalogDependencyIssue('PRODUCT', { ...existingRaw, ...productPatch }, categories, brands);
      if (issue) return { success: false, message: issue };
    }

    // Clean legacy cost fields off /products/{id} if present
    if (existingRaw) {
      if ('purchasePrice' in existingRaw) productPatch.purchasePrice = deleteField();
      if ('costPrice' in existingRaw) productPatch.costPrice = deleteField();
      if ('marginPercent' in existingRaw) productPatch.marginPercent = deleteField();
    }

    let nextCostDoc = null;
    if (
      canWriteCost &&
      (purchasePrice !== undefined || costPrice !== undefined || productPatch.sellingPrice !== undefined)
    ) {
      const nextPurchase =
        purchasePrice !== undefined
          ? Number(purchasePrice) || 0
          : Number(existingMerged?.purchasePrice) || 0;
      const nextCost =
        costPrice !== undefined
          ? Number(costPrice) || 0
          : purchasePrice !== undefined
          ? nextPurchase
          : Number(existingMerged?.costPrice ?? nextPurchase) || 0;
      const nextSell =
        productPatch.sellingPrice !== undefined
          ? Number(productPatch.sellingPrice) || 0
          : Number(existingMerged?.sellingPrice) || 0;
      const nextMargin = nextSell > 0 ? Number((((nextSell - nextPurchase) / nextSell) * 100).toFixed(2)) : 0;

      nextCostDoc = {
        id: productId,
        productId,
        purchasePrice: nextPurchase,
        costPrice: nextCost,
        marginPercent: nextMargin,
        updatedAt: nowIso
      };
    }

    const candidate = { ...existingRaw, ...sanitized, id: productId };
    const duplicate = duplicateIssue('products', candidate, rawProducts, approvals);
    if (duplicate) return { success: false, message: duplicate };
    try {
      await commitUnique(db, 'products', candidate, [
        { collectionName: 'products', id: productId, data: productPatch, merge: true },
        ...(nextCostDoc ? [{ collectionName: 'product_costs', id: productId, data: nextCostDoc, merge: true }] : []),
      ], isOwner);

      setRawProducts(prev =>
        prev.map(prod => {
          if (prod.id !== productId) return prod;
          const cleanPrev = { ...prod };
          delete cleanPrev.purchasePrice;
          delete cleanPrev.costPrice;
          delete cleanPrev.marginPercent;
          const cleanPatch = { ...sanitized };
          delete cleanPatch.purchasePrice;
          delete cleanPatch.costPrice;
          delete cleanPatch.marginPercent;
          return { ...cleanPrev, ...cleanPatch, updatedAt: nowIso };
        })
      );
      if (nextCostDoc) {
        setProductCosts(prev => {
          const exists = prev.some(c => c.id === productId);
          return exists ? prev.map(c => (c.id === productId ? nextCostDoc : c)) : [...prev, nextCostDoc];
        });
      }
      return { success: true };
    } catch (err) {
      return { success: false, message: err.message || 'Firestore rejected updating product.' };
    }
  }

  async function archiveProduct(productId) {
    const isOwner = currentUser?.roleId === 'role_admin';
    if (!isOwner && !hasPermission('products_archive')) {
      return { success: false, message: 'Permission denied: products_archive required.' };
    }
    const res = await saveDocument('products', productId, { status: 'ARCHIVED', updatedAt: new Date().toISOString() });
    if (!res.success) {
      return { success: false, message: res.error?.message || 'Firestore rejected archiving product.' };
    }
    setRawProducts(prev =>
      prev.map(prod => (prod.id === productId ? { ...prod, status: 'ARCHIVED' } : prod))
    );
    return { success: true, message: 'Product archived safely.' };
  }

  async function restoreProduct(productId) {
    const isOwner = currentUser?.roleId === 'role_admin';
    if (!isOwner && !hasPermission('products_archive')) {
      return { success: false, message: 'Permission denied.' };
    }
    const res = await saveDocument('products', productId, { status: 'ACTIVE', updatedAt: new Date().toISOString() });
    if (!res.success) {
      return { success: false, message: res.error?.message || 'Firestore rejected restoring product.' };
    }
    setRawProducts(prev =>
      prev.map(prod => (prod.id === productId ? { ...prod, status: 'ACTIVE' } : prod))
    );
    return { success: true, message: 'Product restored to active catalog.' };
  }

  async function deleteProduct(productId) {
    const isOwner = currentUser?.roleId === 'role_admin';
    if (!isOwner && !hasPermission('products_delete')) {
      return { success: false, message: 'Permission denied: products_delete required.' };
    }
    try {
      await runTransaction(db, async tx => {
        const productRef = tenantDoc(db, 'products', productId);
        const product = await tx.get(productRef);
        if (!product.exists()) throw new Error('Product no longer exists. Refresh the page.');
        if (Number(product.data().stockQuantity) !== 0 && product.data().stockQuantity !== undefined) throw new Error('Cannot delete a product with stock. Correct or clear its balance through stock adjustments first.');
        if (Number(product.data().incomingQty) > 0) throw new Error('Cannot delete a product with incoming purchases. Resolve its open orders first.');
        tx.delete(productRef);
        tx.delete(tenantDoc(db, 'product_costs', productId));
      });
      setRawProducts(prev => prev.filter(prod => prod.id !== productId));
      setProductCosts(prev => prev.filter(c => c.id !== productId));
      return { success: true, message: 'Product permanently deleted.' };
    } catch (err) {
      return { success: false, message: err.message || 'Firestore rejected deleting product.' };
    }
  }

  /**
   * Atomic Stock Adjustment using Firestore runTransaction.
   * Rejects negative deductions exceeding available stock (no silent clamping to 0).
   */
  async function adjustStock(productId, deltaQty, reason = 'Inventory Adjustment', performingUser = null) {
    const actor = performingUser || currentUser;
    const isOwner = actor?.roleId === 'role_admin';
    if (!isOwner && !hasPermission('stock_adjust')) {
      return { success: false, message: 'Permission denied: stock_adjust required.' };
    }

    const delta = Number(deltaQty);
    if (!delta || !Number.isFinite(delta) || Math.abs(delta)>100000 || String(reason).length>250) {
      return { success: false, message: 'Please enter a valid non-zero adjustment quantity.' };
    }

    try {
      const result = await runTransaction(db, async (tx) => {
        const prodRef = tenantDoc(db, 'products', productId);
        const prodSnap = await tx.get(prodRef);
        if (!prodSnap.exists()) {
          throw new Error('Product not found in database.');
        }

        const prodData = prodSnap.data();
        const currentStock = Number(prodData.stockQuantity) || 0;
        const newQty = currentStock + delta;

        if(newQty>100000)throw new Error('Stock cannot exceed 100000 units.');
        if (newQty < 0) {
          throw new Error(
            `Insufficient stock for "${prodData.name}". Available: ${currentStock}, attempted deduction: ${Math.abs(delta)}.`
          );
        }

        const movRef = tenantDoc(tenantCollection(db, 'stock_movements'));
        tx.update(prodRef, { stockQuantity: newQty, lastStockOperation: { id: movRef.id, type: 'ADJUSTMENT', deltaQuantity: delta } });

        tx.set(movRef, {
          id: movRef.id,
          productId,
          productName: prodData.name || 'Unknown Product',
          deltaQuantity: delta,
          balanceAfter: newQty,
          reason: reason || 'Inventory Adjustment',
          type: delta >= 0 ? 'ADJUST_ADD' : 'ADJUST_DEDUCT',
          userId: actor?.uid || actor?.id || 'unknown',
          userName: actor?.name || 'Staff',
          createdAt: new Date().toISOString()
        });

        return newQty;
      });

      return { success: true, newStock: result, message: 'Stock adjusted and logged.' };
    } catch (err) {
      return { success: false, message: err.message || 'Stock adjustment failed.' };
    }
  }

  function canApproveTicket(ticket) {
    return canUserApproveTicket(ticket, currentUser, hasPermission);
  }

  // ==========================================
  // 3. ADMIN APPROVAL ENGINE (With Self-Approval Block & Atomic Batches)
  // ==========================================
  async function approveItem(approvalId) {
    const isOwner = currentUser?.roleId === 'role_admin';
    const request = approvals.find(a => a.id === approvalId);
    if (!request) return { success: false, message: 'Approval ticket not found.' };
    if (request.status !== 'PENDING') return { success: false, message: 'This request has already been resolved.' };

    if (!canApproveTicket(request)) {
      return { success: false, message: 'Permission denied for approving this request type.' };
    }
    if (CATALOG_TYPES.includes(request.type)) {
      const collectionName = request.type === 'PRODUCT' ? 'products' : request.type === 'BRAND' ? 'brands' : 'categories';
      const entries = collectionName === 'products' ? rawProducts : collectionName === 'brands' ? brands : categories;
      const duplicate = duplicateIssue(collectionName, request.itemData, entries, approvals);
      if (duplicate) return { success: false, message: `Cannot approve: ${duplicate}` };
      if (isOwner) await initializeCatalogIntegrity(db);
    }

    const resolvedAt = new Date().toISOString().split('T')[0];
    const nowIso = new Date().toISOString();
    const approverUid = currentUser?.uid || currentUser?.id || 'unknown';
    const approverName = currentUser?.name || 'Store Approver';
    // Read dependencies fresh; Firestore rules validate them again when the batch commits.
    let catalogData = request.itemData || {};
    if (request.type === 'PRODUCT') {
      const brand = brands.find(b => b.name.trim().toLowerCase() === catalogData.brand?.trim().toLowerCase());
      if (brand) catalogData = { ...catalogData, brandId: brand.id };
    }
    if (['PRODUCT', 'CATEGORY', 'SUBCATEGORY'].includes(request.type)) {
      const categoryIds = request.type === 'PRODUCT'
        ? [catalogData.categoryId, catalogData.departmentId, catalogData.subCategoryId]
        : [catalogData.parentId];
      const liveCategories = await Promise.all([...new Set(categoryIds.filter(Boolean))].map(async id => {
        const snap = await getDoc(tenantDoc(db, 'categories', id));
        return snap.exists() ? { ...snap.data(), id: snap.id } : null;
      }));
      const liveBrands = [];
      if (catalogData.brandId) {
        const snap = await getDoc(tenantDoc(db, 'brands', catalogData.brandId));
        if (snap.exists()) liveBrands.push({ ...snap.data(), id: snap.id });
      }
      const issue = catalogDependencyIssue(request.type, catalogData, liveCategories.filter(Boolean), liveBrands);
      if (issue) return { success: false, message: issue };
    }
    const batch = writeBatch(db);

    let nextCategory = null;
    let nextBrand = null;
    let nextPublicProduct = null;
    let nextCostDoc = null;

    if (request.type === 'CATEGORY' || request.type === 'SUBCATEGORY') {
      nextCategory = { ...request.itemData, status: 'ACTIVE', updatedAt: nowIso };
      batch.set(tenantDoc(db, 'categories', nextCategory.id), nextCategory, { merge: true });
    } else if (request.type === 'BRAND') {
      nextBrand = { ...request.itemData, status: 'ACTIVE', updatedAt: nowIso };
      batch.set(tenantDoc(db, 'brands', nextBrand.id), nextBrand, { merge: true });
    } else if (request.type === 'PRODUCT') {
      const {
        purchasePrice,
        costPrice,
        marginPercent,
        ...publicFields
      } = catalogData;
      const purchase = Number(purchasePrice) || 0;
      const selling = Number(publicFields.sellingPrice) || 0;
      const computedMargin =
        marginPercent !== undefined
          ? Number(marginPercent)
          : selling > 0
          ? Number((((selling - purchase) / selling) * 100).toFixed(2))
          : 0;

      nextPublicProduct = {
        ...publicFields,
        sellingPrice: 0, mrp: 0,
        incomingQty: Number(publicFields.incomingQty) || 0,
        status: 'ACTIVE',
        updatedAt: nowIso
      };
      nextCostDoc = {
        id: nextPublicProduct.id,
        productId: nextPublicProduct.id,
        purchasePrice: purchase,
        costPrice: Number(costPrice ?? purchase) || 0,
        marginPercent: computedMargin,
        updatedAt: nowIso
      };
      batch.set(tenantDoc(db, 'products', nextPublicProduct.id), nextPublicProduct, { merge: true });
      batch.set(tenantDoc(db, 'product_costs', nextPublicProduct.id), nextCostDoc, { merge: true });

    } else if (request.type === 'USER') {
      const userId = request.itemData.id || request.itemData.uid;
      batch.set(
        tenantDoc(db, 'users', userId),
        { isActive: true, status: 'ACTIVE', updatedAt: nowIso },
        { merge: true }
      );
      batch.set(tenantDoc(db, 'store_memberships', userId), {
        storeId: request.itemData.storeId,
        roleId: request.itemData.roleId,
        isActive: true,
        status: 'ACTIVE',
        updatedAt: nowIso
      });
    } else if (request.type === 'ROLE') {
      const newRoleId = `role_${crypto.randomUUID()}`;
      const roleData={name:request.itemData.name,permissions:request.itemData.permissions||[]};
      reserveRoleInBatch(batch,db,newRoleId,roleData);
      batch.set(tenantDoc(db,'role_usage',newRoleId),{count:0});
      batch.set(tenantDoc(db, 'roles', newRoleId), {
        id: newRoleId,
        name: request.itemData.name,
        description: request.itemData.description || '',
        permissions: request.itemData.permissions || [],
        isSystem: false,
        approvalId,
        createdAt: nowIso
      });
    } else if (request.type === 'ROLE_EDIT') {
      reserveRoleInBatch(batch,db,request.itemData.roleId,request.itemData);
      batch.set(
        tenantDoc(db, 'roles', request.itemData.roleId),
        {
          name: request.itemData.name,
          description: request.itemData.description || '',
          permissions: request.itemData.permissions || [],
          approvalId,
          updatedAt: nowIso
        },
        { merge: true }
      );
    }

    batch.set(
      tenantDoc(db, 'approvals', approvalId),
      {
        status: 'APPROVED',
        resolvedAt,
        approvedBy: approverUid,
        approverName
      },
      { merge: true }
    );
    writeSummary(batch, db, { ...request, status: 'APPROVED' });

    try {
      await batch.commit();

      if (nextCategory) {
        setCategories(prev => {
          const exists = prev.some(c => c.id === nextCategory.id);
          return exists ? prev.map(c => (c.id === nextCategory.id ? nextCategory : c)) : [...prev, nextCategory];
        });
      }
      if (nextBrand) {
        setBrands(prev => {
          const exists = prev.some(b => b.id === nextBrand.id);
          return exists ? prev.map(b => (b.id === nextBrand.id ? nextBrand : b)) : [...prev, nextBrand];
        });
      }
      if (nextPublicProduct) {
        setRawProducts(prev => {
          const exists = prev.some(p => p.id === nextPublicProduct.id);
          return exists
            ? prev.map(p => (p.id === nextPublicProduct.id ? nextPublicProduct : p))
            : [nextPublicProduct, ...prev];
        });
      }
      if (nextCostDoc) {
        setProductCosts(prev => {
          const exists = prev.some(c => c.id === nextCostDoc.id);
          return exists ? prev.map(c => (c.id === nextCostDoc.id ? nextCostDoc : c)) : [...prev, nextCostDoc];
        });
      }
      setApprovals(prev =>
        prev.map(a => {
          if (a.id === approvalId) {
            return { ...a, status: 'APPROVED', resolvedAt, approvedBy: approverUid, approverName };
          }
          return a;
        })
      );

      return { success: true };
    } catch (err) {
      return { success: false, message: err.message || 'Firestore rejected approval.' };
    }
  }

  async function rejectItem(approvalId, reason = 'Not approved by store owner') {
    if(!String(reason).trim()||String(reason).length>250)return {success:false,message:'Rejection reason must contain 1 to 250 characters.'};
    const isOwner = currentUser?.roleId === 'role_admin';
    const target = approvals.find(a => a.id === approvalId);
    if (!target) return { success: false, message: 'Approval ticket not found.' };
    if (target.status !== 'PENDING') return { success: false, message: 'This request has already been resolved.' };

    if (!canApproveTicket(target)) {
      return { success: false, message: 'Permission denied.' };
    }

    const resolvedAt = new Date().toISOString().split('T')[0];
    const rejecterUid = currentUser?.uid || currentUser?.id || 'unknown';
    const rejecterName = currentUser?.name || 'Store Approver';
    const finalReason = reason || 'Rejected by Approver';
    const cascadedRejections = new Map();
    const deletedCategoryIds = new Set();
    let deletedBrandId = null;
    const deletedProductIds = new Set();

    const batch = writeBatch(db);

    if (target.itemData) {
      if (target.type === 'BRAND') {
        const brandName = target.itemData.name?.trim().toLowerCase();
        if (target.itemData.id) {
          const brandSnap = await getDoc(tenantDoc(db, 'brands', target.itemData.id));
          if (brandSnap.exists()) {
            deletedBrandId = target.itemData.id;
            batch.delete(tenantDoc(db, 'brands', target.itemData.id));
          }
        }
        const pendingProds = (isOwner || hasPermission('products_approve'))
          ? approvals.filter(
              a =>
                a.type === 'PRODUCT' &&
                a.status === 'PENDING' &&
                a.itemData?.brand?.trim().toLowerCase() === brandName &&
                (isOwner || a.submittedByUid !== rejecterUid)
            )
          : [];
        pendingProds.forEach(p => {
          const autoReason = `Auto-rejected: Parent brand "${target.itemData.name}" was rejected.`;
          cascadedRejections.set(p.id, autoReason);
          batch.set(
            tenantDoc(db, 'approvals', p.id),
            { status: 'REJECTED', rejectionReason: autoReason, resolvedAt, rejectedBy: rejecterUid, rejecterName },
            { merge: true }
          );
        });
      } else if (target.type === 'CATEGORY' || target.type === 'SUBCATEGORY') {
        const catId = target.itemData.id;
        if (catId) {
          const catSnap = await getDoc(tenantDoc(db, 'categories', catId));
          if (catSnap.exists()) {
            deletedCategoryIds.add(catId);
            batch.delete(tenantDoc(db, 'categories', catId));
          }
        }

        // If root category is rejected, also clean up pending child sub-categories if permitted
        const isRootCat = !target.itemData.parentId;
        const canCleanChildren = isRootCat && (isOwner || hasPermission('subcategories_approve'));
        const affectedCatIds = [catId];

        if (canCleanChildren && catId) {
          const childCats = categories.filter(c => c.parentId === catId && c.status === 'PENDING_APPROVAL');
          for (const child of childCats) {
            const childSnap = await getDoc(tenantDoc(db, 'categories', child.id));
            if (childSnap.exists()) {
              deletedCategoryIds.add(child.id);
              affectedCatIds.push(child.id);
              batch.delete(tenantDoc(db, 'categories', child.id));
            }
          }
          const childTickets = approvals.filter(
            a =>
              (a.type === 'CATEGORY' || a.type === 'SUBCATEGORY') &&
              a.status === 'PENDING' &&
              a.itemData?.parentId === catId &&
              (isOwner || a.submittedByUid !== rejecterUid)
          );
          childTickets.forEach(ct => {
            const autoReason = `Auto-rejected: Parent category "${target.itemData.name}" was rejected.`;
            cascadedRejections.set(ct.id, autoReason);
            batch.set(
              tenantDoc(db, 'approvals', ct.id),
              { status: 'REJECTED', rejectionReason: autoReason, resolvedAt, rejectedBy: rejecterUid, rejecterName },
              { merge: true }
            );
          });
        }

        const pendingProds = (isOwner || hasPermission('products_approve'))
          ? approvals.filter(
              a =>
                a.type === 'PRODUCT' &&
                a.status === 'PENDING' &&
                (isOwner || a.submittedByUid !== rejecterUid) &&
                (affectedCatIds.includes(a.itemData?.departmentId) ||
                  affectedCatIds.includes(a.itemData?.subCategoryId) ||
                  affectedCatIds.includes(a.itemData?.categoryId))
            )
          : [];
        pendingProds.forEach(p => {
          const autoReason = `Auto-rejected: Parent category "${target.itemData.name}" was rejected.`;
          cascadedRejections.set(p.id, autoReason);
          batch.set(
            tenantDoc(db, 'approvals', p.id),
            { status: 'REJECTED', rejectionReason: autoReason, resolvedAt, rejectedBy: rejecterUid, rejecterName },
            { merge: true }
          );
        });
      } else if (target.type === 'PRODUCT') {
        if (target.itemData.id && rawProducts.some(p => p.id === target.itemData.id)) {
          const prodSnap = await getDoc(tenantDoc(db, 'products', target.itemData.id));
          if (prodSnap.exists()) {
            deletedProductIds.add(target.itemData.id);
            batch.delete(tenantDoc(db, 'products', target.itemData.id));
          }
        }
      } else if (target.type === 'USER') {
        const targetUid = target.itemData.id || target.itemData.uid;
        if (targetUid) {
          const userSnap = await getDoc(tenantDoc(db, 'users', targetUid));
          if (userSnap.exists() && userSnap.data()?.status === 'PENDING_APPROVAL') {
            batch.delete(tenantDoc(db,'users',targetUid));
            batch.delete(tenantDoc(db, 'store_memberships', targetUid));
            batch.set(tenantDoc(db,'role_usage',userSnap.data().roleId),{count:increment(-1),lastUserId:targetUid},{merge:true});
          }
        }
      }
    }

    batch.set(
      tenantDoc(db, 'approvals', approvalId),
      { status: 'REJECTED', rejectionReason: finalReason, resolvedAt, rejectedBy: rejecterUid, rejecterName },
      { merge: true }
    );
    writeSummary(batch, db, { ...target, status: 'REJECTED' });
    for (const id of cascadedRejections.keys()) {
      writeSummary(batch, db, { ...approvals.find(a => a.id === id), status: 'REJECTED' });
    }

    try {
      await batch.commit();

      if (deletedBrandId) {
        setBrands(prev => prev.filter(b => b.id !== deletedBrandId));
      }
      if (deletedCategoryIds.size > 0) {
        setCategories(prev => prev.filter(c => !deletedCategoryIds.has(c.id)));
      }
      if (deletedProductIds.size > 0) {
        setRawProducts(prev => prev.filter(p => !deletedProductIds.has(p.id)));
      }

      setApprovals(prev =>
        prev.map(a => {
          if (a.id === approvalId) {
            return { ...a, status: 'REJECTED', rejectionReason: finalReason, resolvedAt, rejectedBy: rejecterUid, rejecterName };
          }
          if (cascadedRejections.has(a.id)) {
            return { ...a, status: 'REJECTED', rejectionReason: cascadedRejections.get(a.id), resolvedAt, rejectedBy: rejecterUid, rejecterName };
          }
          return a;
        })
      );

      return { success: true };
    } catch (err) {
      return { success: false, message: err.message || 'Firestore rejected disapproval action.' };
    }
  }

  async function closeOrphanUserTicket(userId, email = '') {
    const staleTickets = approvals.filter(
      a =>
        a.type === 'USER' &&
        a.status === 'PENDING' &&
        (a.itemData?.id === userId || a.itemData?.uid === userId || (email && a.itemData?.email === email))
    );
    if (staleTickets.length === 0) return { success: true };

    const resolvedAt = new Date().toISOString().split('T')[0];
    const actorUid = currentUser?.uid || currentUser?.id || 'unknown';
    const actorName = currentUser?.name || 'Administrator';
    const rejectionReason = 'Staff account removed before approval.';

    try {
      const batch = writeBatch(db);
      staleTickets.forEach(ticket => {
        batch.set(
          tenantDoc(db, 'approvals', ticket.id),
          { status: 'REJECTED', rejectionReason, resolvedAt, rejectedBy: actorUid, rejecterName: actorName },
          { merge: true }
        );
      });
      await batch.commit();

      const ticketIds = new Set(staleTickets.map(t => t.id));
      setApprovals(prev =>
        prev.map(a =>
          ticketIds.has(a.id)
            ? { ...a, status: 'REJECTED', rejectionReason, resolvedAt, rejectedBy: actorUid, rejecterName: actorName }
            : a
        )
      );
      return { success: true };
    } catch (err) {
      return { success: false, message: err.message || 'Could not close stale approval ticket.' };
    }
  }

  async function addApprovalTicket(ticketData) {
    const callerUid = auth.currentUser?.uid || currentUser?.uid || currentUser?.id || 'unknown';
    const approvalRecord = {
      id: `appr_${Date.now()}`,
      status: 'PENDING',
      submittedAt: new Date().toISOString().split('T')[0],
      ...ticketData,
      ...submissionRole(currentUser, roles),
      submittedByUid: callerUid
    };
    const res = await saveDocument('approvals', approvalRecord.id, approvalRecord);
    if (!res.success) {
      return { success: false, message: res.error?.message || 'Firestore rejected creating approval ticket.' };
    }
    setApprovals(prev => (prev.some(a => a.id === approvalRecord.id) ? prev : [approvalRecord, ...prev]));
    return { success: true, item: approvalRecord };
  }

  // ==========================================
  // 4. SUPPLIER ACTIONS
  // ==========================================
  async function addSupplier(supplierData, user = null) {
    const limitIssue=entityIssue('suppliers',supplierData);if(limitIssue)return {success:false,message:limitIssue};
    const actor = user || currentUser;
    if (actor?.roleId !== 'role_admin' && !hasPermission('suppliers_manage')) {
      return { success: false, message: 'Permission denied: suppliers_manage required.' };
    }
    const gstinClean = supplierData.gstin?.trim().toUpperCase() || '';
    const duplicate = duplicateIssue('suppliers', supplierData, suppliers);
    if (duplicate) return { success: false, message: duplicate };

    const supplierId = tenantDoc(tenantCollection(db, 'suppliers')).id;
    const newSupplier = {
      id: supplierId,
      name: supplierData.name.trim(),
      contactPerson: supplierData.contactPerson?.trim() || '',
      phone: supplierData.phone?.trim() || '',
      email: supplierData.email?.trim() || '',
      gstin: gstinClean,
      address: supplierData.address?.trim() || '',
      paymentTerms: supplierData.paymentTerms || 'Net 15 Days',
      categories: Array.isArray(supplierData.categories)
        ? supplierData.categories
        : supplierData.categories ? supplierData.categories.split(',').map(c => c.trim()).filter(Boolean) : [],
      brands: Array.isArray(supplierData.brands)
        ? supplierData.brands
        : supplierData.brands ? supplierData.brands.split(',').map(b => b.trim()).filter(Boolean) : [],
      productIds: supplierProductIds(supplierData),
      status: supplierData.status || 'ACTIVE',
      createdBy: actor?.name || 'Staff',
      createdByUid: actor?.uid || actor?.id || 'unknown',
      createdAt: new Date().toISOString().split('T')[0]
    };

    try {
      await commitUnique(db, 'suppliers', newSupplier, [{ collectionName: 'suppliers', id: newSupplier.id, data: newSupplier }], actor?.roleId === 'role_admin');
    } catch (error) { return { success: false, message: error.message }; }

    setSuppliers(prev => (prev.some(s => s.id === newSupplier.id) ? prev : [newSupplier, ...prev]));
    return { success: true, item: newSupplier, message: `Supplier "${newSupplier.name}" added successfully.` };
  }

  async function editSupplier(supplierId, updatedData) {
    const limitIssue=entityIssue('suppliers',updatedData);if(limitIssue)return {success:false,message:limitIssue};
    if (currentUser?.roleId !== 'role_admin' && !hasPermission('suppliers_manage')) {
      return { success: false, message: 'Permission denied: suppliers_manage required.' };
    }
    const cleanCategories = Array.isArray(updatedData.categories)
      ? updatedData.categories
      : updatedData.categories ? updatedData.categories.split(',').map(c => c.trim()).filter(Boolean) : [];
    const cleanBrands = Array.isArray(updatedData.brands)
      ? updatedData.brands
      : updatedData.brands ? updatedData.brands.split(',').map(b => b.trim()).filter(Boolean) : [];

    const payload = { ...updatedData, categories: cleanCategories, brands: cleanBrands, updatedAt: new Date().toISOString() };
    if (updatedData.productIds !== undefined) payload.productIds = supplierProductIds(updatedData);
    if (payload.name !== undefined) payload.name = payload.name.trim();
    if (payload.gstin !== undefined) payload.gstin = payload.gstin.trim().toUpperCase();
    const candidate = { ...suppliers.find(s => s.id === supplierId), ...payload, id: supplierId };
    const duplicate = duplicateIssue('suppliers', candidate, suppliers);
    if (duplicate) return { success: false, message: duplicate };
    try {
      await commitUnique(db, 'suppliers', candidate, [{ collectionName: 'suppliers', id: supplierId, data: payload, merge: true }], currentUser?.roleId === 'role_admin');
    } catch (error) { return { success: false, message: error.message }; }
    setSuppliers(prev => prev.map(s => (s.id === supplierId ? { ...s, ...payload } : s)));
    return { success: true, message: 'Supplier profile updated.' };
  }

  async function deleteSupplier(supplierId) {
    if (currentUser?.roleId !== 'role_admin' && !hasPermission('suppliers_manage')) {
      return { success: false, message: 'Permission denied: suppliers_manage required.' };
    }
    const target = suppliers.find(s => s.id === supplierId);
    const inUse = purchaseOrders.some(po => po.supplierId === supplierId && !['CANCELLED', 'REJECTED'].includes(po.status));
    if (inUse) {
      return {
        success: false,
        message: `Cannot delete supplier "${target?.name || ''}" because purchase orders exist for them. Deactivate instead.`
      };
    }
    const res = await removeDocument('suppliers', supplierId);
    if (!res.success) return { success: false, message: res.error?.message || 'Failed to delete supplier.' };
    setSuppliers(prev => prev.filter(s => s.id !== supplierId));
    return { success: true, message: `Supplier "${target?.name}" removed.` };
  }

  async function toggleSupplierStatus(supplierId) {
    if (currentUser?.roleId !== 'role_admin' && !hasPermission('suppliers_manage')) return { success: false, message: 'Permission denied.' };
    const target = suppliers.find(s => s.id === supplierId);
    if (!target) return { success: false, message: 'Supplier not found.' };
    const newStatus = target.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const res = await saveDocument('suppliers', supplierId, { status: newStatus });
    if (res.success) {
      setSuppliers(prev => prev.map(s => (s.id === supplierId ? { ...s, status: newStatus } : s)));
    }
    return res.success ? { success: true } : { success: false, message: res.error?.message || 'Unable to update supplier status.' };
  }

  // ==========================================
  // 5. PURCHASE REQUISITIONS (PR)
  // ==========================================
  function getIncomingQtyForProduct(productId) {
    const canReadAllPO =
      currentUser?.roleId === 'role_admin' ||
      ['purchases_view', 'po_create', 'po_approve', 'grn_verify'].some(hasPermission);
    if (canReadAllPO) {
      return purchaseOrders
        .filter(po => ['PENDING_APPROVAL', 'CHANGES_REQUESTED', 'ORDERED', 'PARTIALLY_RECEIVED'].includes(po.status))
        .reduce((sum, po) => {
          const line = (po.items || []).find(i => i.productId === productId);
          if (!line) return sum;
          const pending = Math.max(0, (Number(line.orderQty) || 0) - (Number(line.receivedQty) || 0));
          return sum + pending;
        }, 0);
    }
    const prod = rawProducts.find(p => p.id === productId);
    return Number(prod?.incomingQty) || 0;
  }

  async function createPurchaseRequisition(prData, user = null) {
    const boundsIssue=payloadIssue(prData);if(boundsIssue)return {success:false,message:boundsIssue};
    const actor = user || currentUser;
    const isOwner = actor?.roleId === 'role_admin';
    if (!isOwner && !hasPermission('pr_create')) {
      return { success: false, message: 'Permission denied: pr_create required.' };
    }

    const items = (prData.items || []).map(item => ({
      productId: item.productId,
      productName: item.productName,
      sku: item.sku || '',
      barcode: item.barcode || '',
      currentStock: Number(item.currentStock) || 0,
      reorderLevel: Number(item.reorderLevel) || (Number(item.reorderLevel)===0?0:10),
      requestedQty: Number(item.requestedQty)
    }));

    if (items.length === 0) {
      return { success: false, message: 'Add at least one item to the Purchase Requisition.' };
    }

    const quantityIssue = prQuantityIssue(items);
    if (quantityIssue) return { success: false, message: quantityIssue.message };

    const prNumber = await nextSequentialNumber('pr', 'PR');
    const prId = `pr_${Date.now()}`;
    const newPR = {
      id: prId,
      prNumber,
      priority: prData.priority || 'NORMAL', // 'URGENT', 'NORMAL'
      notes: prData.notes?.trim() || '',
      items,
      totalQty: items.reduce((s, i) => s + i.requestedQty, 0),
      status: 'PENDING_APPROVAL', // Approved requests retain status; supplier PO allocation is tracked separately.
      createdBy: actor?.name || 'Inventory Manager',
      createdByUid: actor?.uid || actor?.id || 'unknown',
      createdAt: new Date().toISOString()
    };

    const res = await saveDocument('purchase_requisitions', newPR.id, newPR);
    if (!res.success) {
      return { success: false, message: res.error?.message || 'Failed to save Purchase Requisition.' };
    }
    setPurchaseRequisitions(prev => (prev.some(p => p.id === newPR.id) ? prev : [newPR, ...prev]));
    return { success: true, item: newPR, message: `Purchase Requisition ${prNumber} submitted to Purchase Manager!` };
  }

  async function reviewPurchaseRequisition(prId, decision, note = '', user = null, lineReviews = null) {
    // Identity always comes from Firebase auth; retain the existing call signature.
    void user;
    try { const result=await inventoryAction({action:'reviewPR',prId,decision,note,lineReviews});return result; }
    catch(error) { return {success:false,message:error.message}; }
  }

  async function resubmitPurchaseRequisition(prId, prData) {
    const boundsIssue=payloadIssue(prData);if(boundsIssue)return {success:false,message:boundsIssue};
    const target = purchaseRequisitions.find(pr => pr.id === prId);
    if (!target || !hasPermission('pr_create') || (currentUser?.roleId !== 'role_admin' && target.createdByUid !== (currentUser?.uid || currentUser?.id))) return { success: false, message: 'Only the requester can revise this returned PR.' };
    const items = (prData.items || []).map(item => ({ productId: item.productId, productName: item.productName, sku: item.sku || '', barcode: item.barcode || '', currentStock: Number(item.currentStock) || 0, reorderLevel: Number(item.reorderLevel) || 0, requestedQty: Number(item.requestedQty) }));
    if (!items.length || new Set(items.map(item => item.productId)).size !== items.length || items.some(item => !Number.isFinite(item.requestedQty) || item.requestedQty <= 0)) return { success: false, message: 'Add valid products and positive requested quantities.' };
    const updates = { items, priority: prData.priority || 'NORMAL', notes: prData.notes?.trim() || '', totalQty: items.reduce((sum, item) => sum + item.requestedQty, 0), status: 'PENDING_APPROVAL' };
    try {
      await runTransaction(db, async tx => {
        const ref = tenantDoc(db, 'purchase_requisitions', prId);
        const snap = await tx.get(ref);
        if (!snap.exists() || snap.data().status !== 'CHANGES_REQUESTED') throw new Error('This PR is no longer awaiting changes.');
        tx.update(ref, updates);
      });
      setPurchaseRequisitions(prev => prev.map(pr => pr.id === prId ? { ...pr, ...updates } : pr));
      return { success: true, message: 'PR resubmitted for review.' };
    } catch (error) { return { success: false, message: error.message }; }
  }

  // ==========================================
  // 6. PURCHASE ORDER (PO) & APPROVAL ACTIONS
  // ==========================================
  async function readReservedPR(tx, prId) {
    const ref = tenantDoc(db, 'purchase_requisitions', prId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Requisition not found.');
    const pr = { ...snap.data(), id: prId };
    if (!pr.poAllocations) {
      pr.poAllocations = {};
      const ids = new Set(purchaseOrders.filter(po => po.prId === prId).map(po => po.id));
      if (pr.linkedPoId) ids.add(pr.linkedPoId);
      for (const id of ids) {
        const po = await tx.get(tenantDoc(db, 'purchase_orders', id));
        if (po.exists() && !['CANCELLED', 'REJECTED'].includes(po.data().status)) pr.poAllocations[id] = po.data().items || [];
      }
    }
    return { ref, pr };
  }

  async function createPurchaseOrder(poData, user = null) {
    void user;
    const key=JSON.stringify([currentUser?.uid,poData]);
    if(!poRequests.current.has(key))poRequests.current.set(key,crypto.randomUUID());
    try {
      const result=await inventoryAction({action:'createPO',order:poData,operationId:poRequests.current.get(key)});
      if(result.item)setPurchaseOrders(prev=>[result.item,...prev.filter(po=>po.id!==result.item.id)]);
      if(result.requisition)setPurchaseRequisitions(prev=>prev.map(pr=>pr.id===result.requisition.id?result.requisition:pr));
      poRequests.current.delete(key);
      return result;
    } catch(error){return {success:false,message:error.message};}
  }

  async function resubmitPurchaseOrder(poId, updatedFields, user = null) {
    const previous = purchaseOrders.find(po => po.id === poId);
    if (!previous) return { success: false, message: 'Purchase order not found.' };
    return createPurchaseOrder({ ...previous, ...updatedFields, id: poId, prId: previous.prId || null, prNumber: previous.prNumber || null, asDraft: false }, user);
  }

  async function reviewPurchaseOrder(poId, decision, note = '', user = null) {
    void user;
    try {
      const result=await inventoryAction({action:'reviewPO',poId,decision,note});
      if(result.item)setPurchaseOrders(prev=>prev.map(po=>po.id===poId?result.item:po));
      if(result.requisition)setPurchaseRequisitions(prev=>prev.map(pr=>pr.id===result.requisition.id?result.requisition:pr));
      return result;
    } catch(error){return {success:false,message:error.message};}
  }

  async function deletePurchaseOrder(poId) {
    if (currentUser?.roleId !== 'role_admin' && !hasPermission('po_create')) {
      return { success: false, message: 'Permission denied: po_create required.' };
    }
    const target = purchaseOrders.find(po => po.id === poId);
    if (target && target.status !== 'DRAFT' && target.status !== 'CANCELLED') {
      return { success: false, message: 'Only Draft or Cancelled Purchase Orders can be deleted.' };
    }
    let released = null;
    try {
      await runTransaction(db, async tx => {
        const ref = tenantDoc(db, 'purchase_orders', poId);
        const snap = await tx.get(ref);
        if (!snap.exists() || !['DRAFT', 'CANCELLED'].includes(snap.data().status)) throw new Error('This PO is no longer a draft or cancelled order.');
        const reserved = snap.data().prId ? await readReservedPR(tx, snap.data().prId) : null;
        tx.delete(ref);
        if (reserved) {
          const patch = reservePR(reserved.pr, poId, []);
          released = { id: reserved.pr.id, ...patch };
          tx.update(reserved.ref, { ...patch, linkedPoId: deleteField(), linkedPoNumber: deleteField() });
        }
      });
    } catch (error) { return { success: false, message: error.message }; }
    if (released) setPurchaseRequisitions(prev => prev.map(pr => pr.id === released.id ? { ...pr, poAllocations: released.poAllocations, allocationPoId: released.allocationPoId } : pr));
    setPurchaseOrders(prev => prev.filter(po => po.id !== poId));
    return { success: true, message: 'Purchase Order removed.' };
  }

  // ==========================================
  // 7. GOODS RECEIPT NOTE (GRN) ENTRY & VERIFICATION
  // ==========================================

  /**
   * Receiving officer records delivery and credits accepted stock atomically.
   */
  async function submitGRNEntry(grnData) {
    try { const result=await inventoryAction({ ...grnData, action: 'receive', operationId: grnData.operationId || crypto.randomUUID() });return result; }
    catch (error) { return { success: false, message: error.message }; }
  }

  async function directSpotPurchase(spotData, user = null) {
    const limitIssue=payloadIssue(spotData);if(limitIssue)return {success:false,message:limitIssue};
    const actor = user || currentUser;
    const isOwner = actor?.roleId === 'role_admin';
    if (!isOwner && !hasPermission('spot_purchase')) {
      return { success: false, message: 'Permission denied: spot_purchase required.' };
    }
    if(!spotData.items?.length||spotData.items.some(i=>!Number.isSafeInteger(Number(i.quantity))||Number(i.quantity)<=0||Number(i.quantity)>100000))return {success:false,message:'Enter valid quantities between 1 and 100000.'};
    const priceIssue = purchasePriceIssue(spotData.items || [], products);
    if (priceIssue) return { success: false, message: priceIssue };

    try {
      const poNumber = await nextSequentialNumber('po', 'SPOT');
      const grnNumber = await nextSequentialNumber('grn', 'GRN');
      const now = new Date().toISOString();

      await runTransaction(db, async (tx) => {
        const items = spotData.items || [];
        const prodRefs = items.map(i => tenantDoc(db, 'products', i.productId));
        const prodSnaps = await Promise.all(prodRefs.map(r => tx.get(r)));

        const latestPriceIssue = purchasePriceIssue(items, prodSnaps.filter(snap => snap.exists()).map(snap => ({ ...snap.data(), id: snap.id })));
        if (latestPriceIssue) throw new Error(latestPriceIssue);

        const poId = `po_${Date.now()}`;
        const formattedItems = items.map(item => ({
          productId: item.productId,
          productName: item.productName || 'Product',
          sku: item.sku || '',
          barcode: item.barcode || '',
          orderQty: Number(item.quantity),
          receivedQty: Number(item.quantity),
          unitCost: Number(item.unitCost) || 0,
          subtotal: Number(item.quantity) * (Number(item.unitCost) || 0),
          batchNumber: item.batchNumber || 'N/A',
          expiryDate: item.expiryDate || 'N/A'
        }));

        prodSnaps.forEach((snap, idx) => {
          if (!snap.exists()) return;
          const pData = snap.data();
          const line = formattedItems[idx];
          const prevStock = Number(pData.stockQuantity) || 0;
          const newStock = prevStock + line.receivedQty;
          const sell = Number(pData.sellingPrice) || 0;
          const updatedMargin = sell > 0 ? Number((((sell - line.unitCost) / sell) * 100).toFixed(2)) : 0;

          const prodUpdate = {
            stockQuantity: newStock,
            updatedAt: now
          };
          if ('purchasePrice' in pData) prodUpdate.purchasePrice = deleteField();
          if ('costPrice' in pData) prodUpdate.costPrice = deleteField();
          if ('marginPercent' in pData) prodUpdate.marginPercent = deleteField();
          tx.update(prodRefs[idx], prodUpdate);

          tx.set(
            tenantDoc(db, 'product_costs', snap.id),
            {
              id: snap.id,
              productId: snap.id,
              purchasePrice: line.unitCost,
              costPrice: line.unitCost,
              marginPercent: updatedMargin,
              updatedAt: now
            },
            { merge: true }
          );

          const movRef = tenantDoc(tenantCollection(db, 'stock_movements'));
          tx.set(movRef, {
            id: movRef.id,
            productId: snap.id,
            productName: line.productName,
            deltaQuantity: line.receivedQty,
            balanceAfter: newStock,
            reason: `Spot Purchase (${grnNumber}): Bill #${spotData.invoiceNumber || 'N/A'}`,
            type: 'PURCHASE_INWARD',
            referenceId: grnNumber,
            poId,
            invoiceNumber: spotData.invoiceNumber || '',
            batchNumber: line.batchNumber,
            expiryDate: line.expiryDate,
            costPrice: line.unitCost,
            userId: actor?.uid || actor?.id || 'unknown',
            userName: actor?.name || 'Staff',
            createdAt: now
          });
        });

        tx.set(tenantDoc(db, 'purchase_orders', poId), {
          id: poId,
          poNumber,
          supplierId: spotData.supplierId,
          supplierName: spotData.supplierName || 'Spot Supplier',
          supplierGstin: spotData.supplierGstin || '',
          paymentTerms: 'Cash on Delivery',
          expectedDeliveryDate: now.split('T')[0],
          deliveryNotes: 'Direct spot delivery received immediately.',
          items: formattedItems,
          totalQty: formattedItems.reduce((s, i) => s + i.orderQty, 0),
          totalAmount: formattedItems.reduce((s, i) => s + i.subtotal, 0),
          totalReceivedQty: formattedItems.reduce((s, i) => s + i.orderQty, 0),
          status: 'COMPLETED',
          createdBy: actor?.name || 'Staff',
          createdByUid: actor?.uid || actor?.id || 'unknown',
          createdAt: now
        });

        const grnId = `grn_${Date.now()}`;
        tx.set(tenantDoc(db, 'goods_receipts', grnId), {
          id: grnId,
          grnNumber,
          poId,
          poNumber,
          supplierId: spotData.supplierId,
          supplierName: spotData.supplierName || 'Spot Supplier',
          invoiceNumber: spotData.invoiceNumber || '',
          invoiceDate: spotData.invoiceDate || now.split('T')[0],
          receivedItems: formattedItems,
          totalAcceptedQty: formattedItems.reduce((s, i) => s + i.receivedQty, 0),
          totalDamagedQty: 0,
          status: 'VERIFIED',
          receivedBy: actor?.name || 'Staff',
          receivedByUid: actor?.uid || actor?.id || 'unknown',
          verifiedBy: actor?.name || 'Staff',
          verifiedAt: now,
          createdAt: now
        });
      });

      return { success: true, message: `Spot Purchase ${grnNumber} credited to inventory!` };
    } catch (err) {
      return { success: false, message: err.message || 'Spot purchase failed.' };
    }
  }

  // Live Pending Counts (Exclude own submissions for non-owners across all approval queues)
  const isOwnerForCounts = currentUser?.roleId === 'role_admin';
  const uidForCounts = currentUser?.uid || currentUser?.id;

  const pendingApprovalsCount = approvals.filter(a => {
    if (a.status !== 'PENDING') return false;
    if (a.type === 'USER') {
      const matched = users.find(
        u => u.id === a.itemData?.id || u.id === a.itemData?.uid || u.email === a.itemData?.email
      );
      if (matched && matched.isActive && matched.status === 'ACTIVE') return false;
    }

    const isOwnPendingSubmission = Boolean(
      uidForCounts && a.submittedByUid && a.submittedByUid === uidForCounts
    );
    return canApproveTicket(a) || isOwnPendingSubmission || (a.status === 'PENDING' && CATALOG_TYPES.includes(a.type) && hasPermission(proposalPermission(a.type)));
  }).length;
  const pendingPRCount = purchaseRequisitions.filter(
    pr => pr.status === 'PENDING_APPROVAL' && (isOwnerForCounts || pr.createdByUid !== uidForCounts)
  ).length;
  const pendingPOCount = purchaseOrders.filter(
    po => po.status === 'PENDING_APPROVAL' && (isOwnerForCounts || po.createdByUid !== uidForCounts)
  ).length;

  const value = {
    categories,
    brands,
    products,
    approvals,
    suppliers,
    purchaseRequisitions,
    purchaseOrders,
    goodsReceipts,
    stockMovements,
    stockCostOrders,
    pendingApprovalsCount,
    pendingPRCount,
    pendingPOCount,
    pricingBadgeCount: pricingBadge.uid === currentUser?.uid ? pricingBadge.count : 0,
    stockBadgeCount: pricingBadge.uid === currentUser?.uid ? pricingBadge.stockCount : 0,
    addCategory,
    editCategory,
    deleteCategory,
    addBrand,
    editBrand,
    deleteBrand,
    getCategoryPath,
    addProduct,
    editProduct,
    archiveProduct,
    restoreProduct,
    deleteProduct,
    adjustStock,
    approveItem,
    rejectItem,
    closeOrphanUserTicket,
    addApprovalTicket,
    addSupplier,
    editSupplier,
    deleteSupplier,
    toggleSupplierStatus,
    getIncomingQtyForProduct,
    createPurchaseRequisition,
    reviewPurchaseRequisition,
    resubmitPurchaseRequisition,
    createPurchaseOrder,
    resubmitPurchaseOrder,
    reviewPurchaseOrder,
    deletePurchaseOrder,
    submitGRNEntry,
    directSpotPurchase
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
}
