import { userErrorMessage } from '../../services/userErrorMessage.js';
import { brandCategoryIds, suggestedBrandCategoryIds } from '../../data/catalogPolicy';
import { matchesDetails, productDetailValues } from '../../utils/detailSearch';
import { publishAction } from '../../hooks/actionFeedback';
import {Link} from 'react-router-dom';
import Badge from '../ui/Badge';
import {PRICING_PATH} from '../../config/pricingNavigation';
import {canViewPricing,pricingAttentionCount} from '../../services/pricingView';
import Icon from '../ui/Icon';
import DeleteDialog from '../ui/DeleteDialog';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination, { SortSelect } from '../ui/Pagination';
import { PRODUCT_SORTS, DIRECTORY_SORTS } from '../../data/listSortOptions';
import Card from '../ui/Card';
import DirectoryCard from '../patterns/DirectoryCard';
import DirectoryGrid from '../patterns/DirectoryGrid';
import Table from '../ui/Table';
import { TableScroll } from '../ui/Table';
import ListToolbar from '../patterns/ListToolbar';
import ListPanel from '../patterns/ListPanel';
import FilterSelect from '../ui/FilterSelect';
import SearchInput from '../ui/SearchInput';
import PageHeader from '../patterns/PageHeader';
import Button from '../ui/Button';
import ConfirmActionButton from '../ui/ConfirmActionButton';
import { isApprovedPR, prAllocation } from '../../utils/prAllocation';
// src/components/products/ProductsCatalog.jsx
import { useState, useMemo, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useDeleteAction } from '../../hooks/useDeleteAction';
import AddProductModal from './AddProductModal';
import AddCategoryModal from './AddCategoryModal';
import AddBrandModal from './AddBrandModal';
import CatalogDetailsModal from './CatalogDetailsModal';

export default function ProductsCatalog({ viewMode = 'PRODUCTS' }) {
  const {
    products,
    categories,
    brands,
    purchaseRequisitions,
    purchaseOrders,
    goodsReceipts,
    getIncomingQtyForProduct,
    archiveProduct,
    restoreProduct,
    deleteProduct,
    deleteCategory,
    deleteBrand,
    editBrand,
    getCategoryPath
  } = useData();
  const { can } = useAuth();

  const location = useLocation();
  const focusId = new URLSearchParams(location.search).get('focus');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState('ALL');
  const [selectedBrandFilter, setSelectedBrandFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  /* eslint-disable react-hooks/set-state-in-effect -- Reset filters when navigating to a newly focused record. */
  useEffect(() => {
    if (focusId) { setSearchQuery(''); setSelectedDeptFilter('ALL'); setSelectedBrandFilter('ALL'); setShowArchived(false); }
  }, [focusId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [isAddDeptOpen, setIsAddDeptOpen] = useState(false);
  const [isAddSubCatOpen, setIsAddSubCatOpen] = useState(false);
  const [isAddBrandOpen, setIsAddBrandOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState(null);
  const [categoryToEdit, setCategoryToEdit] = useState(null);
  const [brandToEdit, setBrandToEdit] = useState(null);
  const [selectedDetailItem, setSelectedDetailItem] = useState(null);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const { isDeleting, runDelete } = useDeleteAction();
  const [actionError, setActionError] = useState('');
  const [applyingCategories, setApplyingCategories] = useState(false);
  const canViewCost = can('products_view_cost');
  const canAddProduct = can('products_create') || can('products_propose');
  const canAddCategory = can('categories_create') || can('categories_propose');
  const canAddSubCategory = can('subcategories_create') || can('subcategories_propose');
  const canAddBrand = can('brands_create') || can('brands_propose');
  const categorySuggestions = viewMode === 'BRANDS' && can('brands_edit') && can('products_view')
    ? brands.filter(brand => brand.status === 'ACTIVE').map(brand => ({
        brand, ids: suggestedBrandCategoryIds(brand, products, categories)
      })).filter(({ brand, ids }) => ids.length <= 3 && ids.length > brandCategoryIds(brand).length &&
        ids.every(id => categories.some(category => category.id === id && category.status === 'ACTIVE')))
    : [];

  async function applyProductCategories() {
    if (applyingCategories || !categorySuggestions.length ||
      !window.confirm(`Apply categories found in existing products to ${categorySuggestions.length} brands?`)) return;
    setApplyingCategories(true);
    let updated = 0;
    const errors = [];
    try {
      for (const { brand, ids } of categorySuggestions) {
        try {
          const result = await editBrand(brand.id, { name: brand.name, categoryIds: ids });
          if (result.success) updated++;
          else errors.push(`${brand.name}: ${result.message}`);
        } catch (error) { errors.push(`${brand.name}: ${userErrorMessage(error)}`); }
      }
      if (updated) publishAction(`Categories updated for ${updated} brands.`);
      if (errors.length) setActionError(errors.join(' · '));
    } finally { setApplyingCategories(false); }
  }

  const hasProductRowActions =
    can('products_edit') ||
    can('products_price_edit') ||
    can('products_archive') ||
    can('products_delete');

  // Live PR / PO / GRN pipeline per product
  const pipelineByProduct = useMemo(() => {
    const map = {};
    const ensure = (pid) => {
      if (!map[pid]) {
        map[pid] = { stage: null, label: 'None', qty: 0, badgeClass: '' };
      }
      return map[pid];
    };

    (purchaseRequisitions || []).forEach(pr => {
      if (pr.status !== 'PENDING_APPROVAL' && !isApprovedPR(pr)) return;
      const lines = isApprovedPR(pr) ? prAllocation(pr, purchaseOrders).lines : pr.items || [];
      lines.forEach(line => {
        if (!line.productId) return;
        const entry = ensure(line.productId);
        const qty = isApprovedPR(pr) ? line.remaining : Number(line.requestedQty) || 0;
        if (qty <= 0) return;
        if (!entry.stage) {
          entry.stage = 'PR';
          entry.qty = qty;
          entry.label =
            isApprovedPR(pr)
              ? `${pr.prNumber || 'PR'} Approved (+${qty})`
              : `${pr.prNumber || 'PR'} Pending (+${qty})`;
          entry.badgeClass = 'bg-sky-50 text-sky-700 border border-sky-200';
        }
      });
    });

    (purchaseOrders || []).forEach(po => {
      if (!['PENDING_APPROVAL', 'CHANGES_REQUESTED', 'ORDERED', 'PARTIALLY_RECEIVED'].includes(po.status)) return;
      (po.items || []).forEach(line => {
        if (!line.productId) return;
        const pendingQty = Math.max(0, (Number(line.orderQty) || 0) - (Number(line.receivedQty) || 0));
        if (pendingQty <= 0) return;
        const entry = ensure(line.productId);
        if (entry.stage !== 'GRN') {
          entry.stage = 'PO';
          entry.qty += pendingQty;
          entry.label =
            po.status === 'ORDERED' || po.status === 'PARTIALLY_RECEIVED'
              ? `${po.poNumber || 'PO'} On Way (+${entry.qty})`
              : `${po.poNumber || 'PO'} Pending (+${entry.qty})`;
          entry.badgeClass = 'bg-blue-50 text-blue-700 border border-blue-200';
        }
      });
    });

    (goodsReceipts || []).forEach(grn => {
      if (grn.status !== 'PENDING_VERIFICATION') return;
      (grn.receivedItems || []).forEach(line => {
        if (!line.productId) return;
        const qty = Number(line.receivedQty) || 0;
        if (qty <= 0) return;
        const entry = ensure(line.productId);
        entry.stage = 'GRN';
        entry.qty = qty;
        entry.label = `${grn.grnNumber || 'GRN'} Verify (+${qty})`;
        entry.badgeClass = 'bg-indigo-50 text-indigo-700 border border-indigo-200';
      });
    });

    return map;
  }, [purchaseRequisitions, purchaseOrders, goodsReceipts]);

  function getProductPipeline(prod) {
    const entry = pipelineByProduct[prod.id];
    if (entry?.stage) return entry;
    const incoming = getIncomingQtyForProduct(prod.id);
    if (incoming > 0) {
      return {
        stage: 'PO',
        qty: incoming,
        label: `+${incoming} On Way`,
        badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200'
      };
    }
    return { stage: null, qty: 0, label: 'None', badgeClass: '' };
  }
  const hasSubCatRowActions = can('subcategories_edit') || can('subcategories_delete');

  const isDirectProduct = can('products_create');
  const isDirectCat = can('categories_create');
  const isDirectSubCat = can('subcategories_create');
  const isDirectBrand = can('brands_create');

  const departments = categories.filter(c => !c.parentId);
  const subCategories = categories.filter(c => Boolean(c.parentId));

  const filteredProducts = products.filter(product => {
    const isArchived = product.status === 'ARCHIVED';
    if (showArchived) {
      if (!isArchived) return false;
    } else if (isArchived) {
      return false;
    }

    const q = searchQuery.toLowerCase().trim();
    const matchesSearch = matchesDetails(q, productDetailValues(product, categories, {
      sellingPrice: can('selling_price_view'), mrp: can('mrp_view'), cost: canViewCost
    }));
    if (!matchesSearch) return false;

    if (selectedDeptFilter !== 'ALL') {
      const prodCat = categories.find(c => c.id === product.categoryId);
      const prodDeptId = prodCat?.parentId || prodCat?.id;
      if (prodDeptId !== selectedDeptFilter) return false;
    }

    if (selectedBrandFilter !== 'ALL') {
      const selectedBrand = brands.find(brand => brand.id === selectedBrandFilter);
      if (product.brandId !== selectedBrandFilter && !(selectedBrand?.name && product.brand?.toLowerCase() === selectedBrand.name.toLowerCase())) return false;
    }

    return true;
  });

  const productList = usePaginatedList(filteredProducts, { resetKey: JSON.stringify([viewMode, searchQuery, selectedDeptFilter, selectedBrandFilter, showArchived]), sortOptions: PRODUCT_SORTS.filter(option => !option.value.startsWith('stock-')) });

  const activeProducts = products.filter(p => p.status !== 'ARCHIVED');
  const [directoryFilter, setDirectoryFilter] = useState('ALL');
  /* eslint-disable react-hooks/set-state-in-effect -- Reset filters when navigating to a newly focused record. */
  useEffect(() => { if (focusId) setDirectoryFilter('ALL'); }, [focusId]);
  /* eslint-enable react-hooks/set-state-in-effect */
  const directorySource = viewMode === 'DEPARTMENTS' ? departments : viewMode === 'SUBCATEGORIES' ? subCategories : brands;
  const directoryItems = directorySource.map(item => ({ ...item, productCount: activeProducts.filter(p => {
    if (viewMode === 'BRANDS') return p.brandId === item.id || p.brand?.toLowerCase() === item.name?.toLowerCase();
    const cat = categories.find(c => c.id === p.categoryId);
    return p.categoryId === item.id || (viewMode === 'DEPARTMENTS' && cat?.parentId === item.id);
  }).length })).filter(item => {
    const parent = categories.find(c => c.id === item.parentId);
    const linkedCategories = viewMode === 'BRANDS' ? brandCategoryIds(item).map(id => categories.find(c => c.id === id)?.name) : [];
    const children = viewMode === 'DEPARTMENTS' ? [
      ...categories.filter(c => c.parentId === item.id).map(c => c.name),
      ...brands.filter(b => brandCategoryIds(b).includes(item.id)).map(b => b.name)
    ] : [];
    const linkedProductValues = can('products_view') ? activeProducts.filter(product => {
      if (viewMode === 'BRANDS') return product.brandId ? product.brandId === item.id : product.brand?.toLowerCase() === item.name?.toLowerCase();
      const category = categories.find(c => c.id === product.categoryId);
      return product.categoryId === item.id || viewMode === 'DEPARTMENTS' && category?.parentId === item.id;
    }).map(product => [product.name, product.sku, product.stockQuantity, can('selling_price_view') ? product.sellingPrice : null]) : [];
    const matches = matchesDetails(searchQuery, item.name, parent?.name, item.origin, item.status, item.createdAt, item.productCount, linkedCategories, children, linkedProductValues);
    return matches && (directoryFilter === 'ALL' || (viewMode === 'SUBCATEGORIES' ? item.parentId === directoryFilter : directoryFilter === 'WITH' ? item.productCount > 0 : item.productCount === 0));
  });
  const directoryList = usePaginatedList(directoryItems, { resetKey: JSON.stringify([viewMode, searchQuery, directoryFilter]), sortOptions: can('products_view') ? DIRECTORY_SORTS : DIRECTORY_SORTS.filter(s => s.value !== 'count'), defaultPageSize: 15 });
  const directoryLabel = viewMode === 'DEPARTMENTS' ? 'categories' : viewMode === 'SUBCATEGORIES' ? 'subcategories' : 'brands';
  const directoryToolbar = <ListToolbar><SearchInput label={'Search ' + directoryLabel} placeholder={'Search ' + directoryLabel + '...'} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onClear={() => setSearchQuery('')} /><div className="toolbar-controls"><FilterSelect label="Directory filter" value={directoryFilter} onChange={setDirectoryFilter} options={viewMode === 'SUBCATEGORIES' ? [{ value: 'ALL', label: 'All Categories' }, ...departments.map(d => ({ value: d.id, label: d.name }))] : [{ value: 'ALL', label: 'All' }, ...(can('products_view') ? [{ value: 'WITH', label: 'With products' }, { value: 'WITHOUT', label: 'Without products' }] : [])]} /><SortSelect list={directoryList} /></div></ListToolbar>;

  async function handleConfirmDelete() {
    if (!itemToDelete) return;
    setDeleteError('');
    setActionError('');
    const res = await runDelete(() => {
      if (itemToDelete.type === 'PRODUCT') return deleteProduct(itemToDelete.id);
      if (itemToDelete.type === 'CATEGORY') return deleteCategory(itemToDelete.id);
      if (itemToDelete.type === 'BRAND') return deleteBrand(itemToDelete.id);
      return { success: false, message: 'Unknown item type.' };
    });
    if (!res) return;

    if (res && res.success === false) {
      setDeleteError(res.message || 'Unable to delete this item.');
      return;
    }

    setItemToDelete(null);
    setDeleteError('');
  }

  const pageMeta = {
    PRODUCTS: {
      icon: "package",
      title: 'Products',
      subtitle: 'Manage product catalog, pricing, categories, brands, and policies.'
    },
    DEPARTMENTS: {
      icon: "grid",
      title: 'Store Categories',
      subtitle: 'Top-level store aisles and main product categories.'
    },
    SUBCATEGORIES: {
      icon: "folder-tree",
      title: 'Sub-Categories',
      subtitle: 'Detailed product sub-categories mapped under store categories.'
    },
    BRANDS: {
      icon: "tag",
      title: 'Brand Directory',
      subtitle: 'FMCG manufacturers, supplier brands, and in-house labels.'
    }
  }[viewMode] || {
    icon: "package",
    title: 'Product Inventory',
    subtitle: 'Manage your product master.'
  };

  return (
    <div ref={node => viewMode === 'PRODUCTS' ? productList.attachTop(node) : directoryList.attachTop(node)} tabIndex={-1} className="page outline-none">
      {/* Header */}
      <PageHeader title={pageMeta.title} subtitle={<>{pageMeta.subtitle}</>} actions={<>
          {categorySuggestions.length > 0 && <Button variant="secondary" disabled={applyingCategories} onClick={applyProductCategories}>
            {applyingCategories ? 'Updating categories…' : 'Apply product categories'}
          </Button>}
          {viewMode === 'PRODUCTS' && <Button variant="secondary" onClick={() => setShowArchived(value => !value)}>{showArchived ? 'Active Products' : 'Archived Products'}</Button>}
          {viewMode==='PRODUCTS'&&canViewPricing(can)&&<Link className="button-secondary" to={PRICING_PATH}><Icon name="tag"/>Manage Pricing{pricingAttentionCount(products)>0&&<Badge tone="warning">{pricingAttentionCount(products)}</Badge>}</Link>}
          {viewMode === 'DEPARTMENTS' && canAddCategory && (
            <Button variant="primary"
              onClick={() => {
                setCategoryToEdit(null);
                setIsAddDeptOpen(true);
              }}

            >
              <span><Icon name="building" /></span> {isDirectCat ? '+ Add Category' : '+ Propose Category'}
            </Button>
          )}

          {viewMode === 'SUBCATEGORIES' && canAddSubCategory && (
            <Button variant="primary"
              onClick={() => {
                setCategoryToEdit(null);
                setIsAddSubCatOpen(true);
              }}

            >
              <span><Icon name="folder-tree" /></span> {isDirectSubCat ? '+ Add Sub-Category' : '+ Propose Sub-Category'}
            </Button>
          )}

          {viewMode === 'BRANDS' && canAddBrand && (
            <Button variant="primary"
              onClick={() => {
                setBrandToEdit(null);
                setIsAddBrandOpen(true);
              }}

            >
              <span><Icon name="tag" /></span> {isDirectBrand ? '+ Add Brand' : '+ Propose Brand'}
            </Button>
          )}

          {viewMode === 'PRODUCTS' && canAddProduct && (
            <Button variant="primary"
              onClick={() => {
                setProductToEdit(null);
                setIsAddProductOpen(true);
              }}

            >
              <span><Icon name="package" /></span> {isDirectProduct ? '+ Add Product' : '+ Propose Product'}
            </Button>
          )}
        </>} />

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center justify-between">
          <span><Icon name="alert" />{" "}{actionError}</span>
          <button
            onClick={() => setActionError('')}
            className="text-rose-500 hover:text-rose-800 text-xs px-2 py-0.5 rounded cursor-pointer"
           aria-label="Dismiss message" title="Dismiss message">
            <Icon name="x" />
          </button>
        </div>
      )}

      {/* ======================================================== */}
      {/* VIEW 1: PRODUCTS INVENTORY */}
      {/* ======================================================== */}
      {viewMode === 'PRODUCTS' && (
        <>
          <ListPanel>
            <ListToolbar>
              <SearchInput placeholder="Search by name, barcode, SKU, brand..."
value={searchQuery}
onChange={e => setSearchQuery(e.target.value)}  />

              <div className="toolbar-controls">
                <FilterSelect label="Category filter" value={selectedDeptFilter} onChange={setSelectedDeptFilter}
                  options={[{ value: 'ALL', label: 'All Categories' }, ...departments.map(d => ({ value: d.id, label: d.name }))]} />

                <FilterSelect label="Brand filter" value={selectedBrandFilter} onChange={setSelectedBrandFilter} options={[{ value: 'ALL', label: 'All Brands' }, ...brands.map(brand => ({ value: brand.id, label: brand.name }))]} />
                <SortSelect list={productList} />
              </div>
          </ListToolbar>

            {filteredProducts.length === 0 ? (
              <div className="p-14 text-center">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-2xl mx-auto mb-3"><Icon name="package" /></div>
                <h3 className="text-sm font-bold text-slate-800">No Products Found</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 leading-relaxed">
                  {products.length === 0
                    ? 'Your store inventory is empty. Add your first product!'
                    : 'No items match your active search or filter selection.'}
                </p>
              </div>
            ) : (
              <TableScroll>
                <Table>
                  <thead >
                    <tr>
                      <th >Product & Barcode</th>
                      <th >Category & Brand</th>
                      <th >Active selling price</th>

                      <th >Rotation & Policy</th>
                      {hasProductRowActions && <th className="text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {productList.items.map(product => {
                      const sell = Number(product.sellingPrice) || 0;
                      const isArchived = product.status === 'ARCHIVED';
                      return (
                        <tr
                          key={product.id}
                          data-record-focused={focusId === product.id || undefined}
                          onClick={() => setSelectedDetailItem({ type: 'PRODUCT', data: product })}
                          className="interactive-row"
                        >
                          <td >
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-slate-900 leading-tight">{product.name}</p>
                              {product.status === 'PENDING_APPROVAL' && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">PENDING</span>
                              )}
                              {isArchived && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">ARCHIVED</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400 font-mono">
                              <span>{product.barcode || 'No Barcode'}</span>
                              <span>•</span>
                              <span>{product.sku || 'No SKU'}</span>
                            </div>
                          </td>

                          <td >
                            <p className="text-xs text-slate-700 font-semibold">{getCategoryPath(product.categoryId)}</p>
                            <span className="inline-block mt-0.5 px-2 py-0.2 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">
                              {product.brand || 'Store Brand'}
                            </span>
                          </td>

                          <td><span className="font-semibold">{can('selling_price_view') ? sell > 0 ? `₹${sell.toFixed(2)}` : 'Not priced' : 'Restricted'}</span></td>



                          <td className="space-y-1">
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                              {product.stockRotation || 'FIFO'}
                            </span>
                            <div>
                              <span className={`text-[10px] font-semibold ${product.returnable ? 'text-emerald-600' : 'text-slate-400'}`}>
                                {product.returnable ? <><Icon name="check" />{" Returnable"}</> : 'Non-Returnable'}
                              </span>
                            </div>
                          </td>

                          {hasProductRowActions && (
                            <td className="text-right">
                              <div className="flex items-center justify-end gap-1 whitespace-nowrap">

                                {!isArchived && (can('products_edit') || can('products_price_edit')) && (
                                  <Button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setProductToEdit(product);
                                      setIsAddProductOpen(true);
                                    }}
                                    variant="edit" size="small"
                                  >{"\n                                    "}<Icon name="edit" />{" Edit\n                                  "}</Button>
                                )}
                                {can('products_archive') && (
                                  <ConfirmActionButton confirmation={{title:isArchived?'Restore product?':'Archive product?',description:product.name,label:isArchived?'Restore':'Archive',danger:!isArchived}}
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      setActionError('');
                                      const res = isArchived
                                        ? await restoreProduct(product.id)
                                        : await archiveProduct(product.id);
                                      if (res?.success) publishAction(`${product.name} ${isArchived ? 'restored' : 'archived'} successfully.`);
                                      if (res && res.success === false) {
                                        setActionError(res.message || 'Unable to update product archive status.');
                                      }
                                    }}
                                    variant="ghost" size="small"
                                  >
                                    {isArchived ? <><Icon name="restore" />{" Restore"}</> : <><Icon name="archive" />{" Archive"}</>}
                                  </ConfirmActionButton>
                                )}
                                {can('products_delete') && (
                                  <Button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setDeleteError('');
                                      setItemToDelete({ type: 'PRODUCT', id: product.id, name: product.name });
                                    }}
                                    variant="danger" size="icon"
                                    title="Permanently Delete"
                                   aria-label="Delete">{"\n                                    "}<Icon name="trash" />{"\n                                  "}</Button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </TableScroll>
            )}
          <Pagination list={productList} label="products" />
          </ListPanel>
        </>
      )}

      {/* ======================================================== */}
      {/* VIEW 2: CATEGORIES ONLY */}
      {/* ======================================================== */}
      {viewMode === 'DEPARTMENTS' && (
        <ListPanel>{directoryToolbar}{directoryList.total === 0 ? (
          <Card className="p-12 text-center">
            <p className="text-xs text-slate-500 mb-3">No matching categories.</p>
            {canAddCategory && departments.length === 0 && (
              <Button variant="primary"
                onClick={() => {
                  setCategoryToEdit(null);
                  setIsAddDeptOpen(true);
                }}
                className="mx-auto"
              >
                {isDirectCat ? '+ Add First Category' : '+ Propose First Category'}
              </Button>
            )}
          </Card>
        ) : (
          <DirectoryGrid className="p-4">
            {directoryList.items.map(dept => {
              const subCats = categories.filter(c => c.parentId === dept.id);
              const itemCount = activeProducts.filter(p => {
                const pCat = categories.find(c => c.id === p.categoryId);
                return pCat?.id === dept.id || pCat?.parentId === dept.id;
              }).length;

              return (
                <DirectoryCard
                  key={dept.id}
                          data-record-focused={focusId === dept.id || undefined}
                  onClick={() => setSelectedDetailItem({ type: 'CATEGORY', data: dept })}
                  className="group"
                >
                  {/* Top row: icon + name + pending pill */}
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-base flex-shrink-0"><Icon name="building" /></span>
                      <span className="directory-title">{dept.name}</span>
                    </div>
                    {dept.status === 'PENDING_APPROVAL' && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 flex-shrink-0">●</span>
                    )}
                  </div>
                  {/* Stats */}
                  <p className="text-[11px] text-slate-400 mb-1.5">
                    {can('products_view') && <>{itemCount} {itemCount === 1 ? 'Product' : 'Products'} &middot; </>}{subCats.length} {subCats.length === 1 ? 'Sub-category' : 'Sub-categories'}
                  </p>
                  {/* Actions */}
                  {(can('categories_edit') || can('categories_delete')) && (
                    <div className="flex items-center gap-1 pt-1.5 border-t border-slate-100">
                      {can('categories_edit') && (
                        <Button variant="edit"
                          onClick={(e) => { e.stopPropagation(); setCategoryToEdit(dept); setIsAddDeptOpen(true); }}

                          title="Edit"
                         aria-label="Edit" size="icon"><Icon name="edit" /></Button>
                      )}
                      {can('categories_delete') && (
                        <Button variant="danger"
                          onClick={(e) => { e.stopPropagation(); setDeleteError(''); setItemToDelete({ type: 'CATEGORY', id: dept.id, name: dept.name }); }}

                          title="Delete"
                         aria-label="Delete" size="icon"><Icon name="trash" /></Button>
                      )}
                    </div>
                  )}
                </DirectoryCard>
              );
            })}
          </DirectoryGrid>
        )}<Pagination list={directoryList} label={directoryLabel} pageSizes={[15, 30, 60]} /></ListPanel>
      )}

      {/* ======================================================== */}
      {/* VIEW 3: SUB-CATEGORIES ONLY */}
      {/* ======================================================== */}
      {viewMode === 'SUBCATEGORIES' && (
        <ListPanel>{directoryToolbar}{directoryList.total === 0 ? (
          <Card className="p-12 text-center">
            <p className="text-xs text-slate-500 mb-3">No matching subcategories.</p>
            {canAddSubCategory && subCategories.length === 0 && (
              <Button variant="primary"
                onClick={() => {
                  setCategoryToEdit(null);
                  setIsAddSubCatOpen(true);
                }}
                className="mx-auto"
              >
                {isDirectSubCat ? '+ Add First Sub-Category' : '+ Propose First Sub-Category'}
              </Button>
            )}
          </Card>
        ) : (
          <DirectoryGrid className="p-4">
            {directoryList.items.map(sub => {
              const parentDept = departments.find(d => d.id === sub.parentId);
              const count = activeProducts.filter(p => p.categoryId === sub.id).length;
              return (
                <DirectoryCard
                  key={sub.id}
                          data-record-focused={focusId === sub.id || undefined}
                  onClick={() => setSelectedDetailItem({ type: 'SUBCATEGORY', data: sub })}
                  className="group"
                >
                  {/* Top row: icon + name + pending pill */}
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-base flex-shrink-0"><Icon name="folder-tree" /></span>
                      <span className="directory-title">{sub.name}</span>
                    </div>
                    {sub.status === 'PENDING_APPROVAL' && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 flex-shrink-0">●</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1.5 min-w-0">
                    <span aria-hidden="true"><Icon name="building" /></span>
                    <span className="truncate" title={parentDept?.name || 'Unknown'}>{parentDept?.name || 'Unknown'}</span>
                    {can('products_view') && <span className="shrink-0">&middot; {count} {count === 1 ? 'Product' : 'Products'}</span>}
                  </div>
                  {/* Actions */}
                  {hasSubCatRowActions && (
                    <div className="flex items-center gap-1 pt-1.5 border-t border-slate-100">
                      {can('subcategories_edit') && (
                        <Button variant="edit"
                          onClick={(e) => { e.stopPropagation(); setCategoryToEdit(sub); setIsAddSubCatOpen(true); }}

                          title="Edit"
                         aria-label="Edit" size="icon"><Icon name="edit" /></Button>
                      )}
                      {can('subcategories_delete') && (
                        <Button variant="danger"
                          onClick={(e) => { e.stopPropagation(); setDeleteError(''); setItemToDelete({ type: 'CATEGORY', id: sub.id, name: sub.name }); }}

                          title="Delete"
                         aria-label="Delete" size="icon"><Icon name="trash" /></Button>
                      )}
                    </div>
                  )}
                </DirectoryCard>
              );
            })}
          </DirectoryGrid>
        )}<Pagination list={directoryList} label={directoryLabel} pageSizes={[15, 30, 60]} /></ListPanel>
      )}

      {/* ======================================================== */}
      {/* VIEW 4: BRANDS DIRECTORY */}
      {/* ======================================================== */}
      {viewMode === 'BRANDS' && (
        <ListPanel>{directoryToolbar}{directoryList.total === 0 ? (
          <Card className="p-12 text-center">
            <p className="text-xs text-slate-500 mb-3">No matching brands.</p>
            {canAddBrand && brands.length === 0 && (
              <Button variant="primary"
                onClick={() => {
                  setBrandToEdit(null);
                  setIsAddBrandOpen(true);
                }}
                className="mx-auto"
              >
                {isDirectBrand ? '+ Add First Brand' : '+ Propose First Brand'}
              </Button>
            )}
          </Card>
        ) : (
          <DirectoryGrid className="p-4">
            {directoryList.items.map(brand => {
              const count = activeProducts.filter(p => p.brand?.toLowerCase() === brand.name.toLowerCase()).length;
              return (
                <DirectoryCard
                  key={brand.id}
                          data-record-focused={focusId === brand.id || undefined}
                  onClick={() => setSelectedDetailItem({ type: 'BRAND', data: brand })}
                  className="group"
                >
                  {/* Top row: icon + name + pending pill */}
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-base flex-shrink-0"><Icon name="tag" /></span>
                      <span className="directory-title">{brand.name}</span>
                    </div>
                    {brand.status === 'PENDING_APPROVAL' && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 flex-shrink-0">●</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1.5 min-w-0">
                    <span aria-hidden="true"><Icon name="globe" /></span>
                    <span className="truncate" title={brandCategoryIds(brand).map(id => categories.find(c => c.id === id)?.name).filter(Boolean).join(', ') || 'Unassigned'}>{brandCategoryIds(brand).map(id => categories.find(c => c.id === id)?.name).filter(Boolean).join(', ') || 'Unassigned'}</span>
                    {can('products_view') && <span className="shrink-0">&middot; {count} {count === 1 ? 'Product' : 'Products'}</span>}
                  </div>
                  {/* Actions */}
                  {(can('brands_edit') || can('brands_delete')) && (
                    <div className="flex items-center gap-1 pt-1.5 border-t border-slate-100">
                      {can('brands_edit') && (
                        <Button variant="edit"
                          onClick={(e) => { e.stopPropagation(); setBrandToEdit(brand); setIsAddBrandOpen(true); }}

                          title="Edit Brand"
                         aria-label="Edit" size="icon"><Icon name="edit" /></Button>
                      )}
                      {can('brands_delete') && (
                        <Button variant="danger"
                          onClick={(e) => { e.stopPropagation(); setDeleteError(''); setItemToDelete({ type: 'BRAND', id: brand.id, name: brand.name }); }}

                          title="Delete Brand"
                         aria-label="Delete" size="icon"><Icon name="trash" /></Button>
                      )}
                    </div>
                  )}
                </DirectoryCard>
              );
            })}
          </DirectoryGrid>
        )}<Pagination list={directoryList} label={directoryLabel} pageSizes={[15, 30, 60]} /></ListPanel>
      )}

      {/* Modals */}
      <AddProductModal isOpen={isAddProductOpen} onClose={() => setIsAddProductOpen(false)} productToEdit={productToEdit} />
      <AddCategoryModal
        isOpen={isAddDeptOpen}
        onClose={() => {
          setIsAddDeptOpen(false);
          setCategoryToEdit(null);
        }}
        forceSubCategory={false}
        categoryToEdit={categoryToEdit}
      />
      <AddCategoryModal
        isOpen={isAddSubCatOpen}
        onClose={() => {
          setIsAddSubCatOpen(false);
          setCategoryToEdit(null);
        }}
        forceSubCategory={true}
        categoryToEdit={categoryToEdit}
      />
      <AddBrandModal
        isOpen={isAddBrandOpen}
        onClose={() => {
          setIsAddBrandOpen(false);
          setBrandToEdit(null);
        }}
        brandToEdit={brandToEdit}
      />

      <CatalogDetailsModal
        item={selectedDetailItem}
        mode="CATALOG"
        incomingQty={
          selectedDetailItem?.type === 'PRODUCT'
            ? getProductPipeline(selectedDetailItem.data).qty
            : 0
        }
        pipelineLabel={
          selectedDetailItem?.type === 'PRODUCT'
            ? getProductPipeline(selectedDetailItem.data).label
            : ''
        }
        categories={categories}
        brands={brands}
        products={products}
        canViewProducts={can('products_view')}
        canViewCost={canViewCost}
        canEdit={
          selectedDetailItem?.type === 'PRODUCT'
            ? selectedDetailItem.data?.status !== 'ARCHIVED' &&
              (can('products_edit') || can('products_price_edit'))
            : selectedDetailItem?.type === 'BRAND'
            ? can('brands_edit')
            : selectedDetailItem?.type === 'SUBCATEGORY'
            ? can('subcategories_edit')
            : can('categories_edit')
        }
        canDelete={
          selectedDetailItem?.type === 'PRODUCT'
            ? can('products_delete')
            : selectedDetailItem?.type === 'BRAND'
            ? can('brands_delete')
            : selectedDetailItem?.type === 'SUBCATEGORY'
            ? can('subcategories_delete')
            : can('categories_delete')
        }
        footerActions={
          selectedDetailItem?.type === 'PRODUCT' ? (
            <>

              {can('products_archive') && (
                <ConfirmActionButton confirmation={{title:selectedDetailItem.data.status==='ARCHIVED'?'Restore product?':'Archive product?',description:selectedDetailItem.data.name,label:selectedDetailItem.data.status==='ARCHIVED'?'Restore':'Archive',danger:selectedDetailItem.data.status!=='ARCHIVED'}}
                  type="button"
                  onClick={async () => {
                    const target = selectedDetailItem.data;
                    const archived = target?.status === 'ARCHIVED';
                    setSelectedDetailItem(null);
                    setActionError('');
                    const res = archived
                      ? await restoreProduct(target.id)
                      : await archiveProduct(target.id);
                    if (res?.success) publishAction(`${target.name} ${archived ? 'restored' : 'archived'} successfully.`);
                    if (res && res.success === false) {
                      setActionError(res.message || 'Unable to update product archive status.');
                    }
                  }}
                  variant="ghost" size="small"
                >
                  {selectedDetailItem.data?.status === 'ARCHIVED' ? <><Icon name="restore" />{" Restore"}</> : <><Icon name="archive" />{" Archive"}</>}
                </ConfirmActionButton>
              )}
            </>
          ) : null
        }
        onClose={() => setSelectedDetailItem(null)}
        onEdit={(detailItem) => {
          if (detailItem.type === 'PRODUCT') {
            setProductToEdit(detailItem.data);
            setIsAddProductOpen(true);
          } else if (detailItem.type === 'CATEGORY') {
            setCategoryToEdit(detailItem.data);
            setIsAddDeptOpen(true);
          } else if (detailItem.type === 'SUBCATEGORY') {
            setCategoryToEdit(detailItem.data);
            setIsAddSubCatOpen(true);
          } else if (detailItem.type === 'BRAND') {
            setBrandToEdit(detailItem.data);
            setIsAddBrandOpen(true);
          }
        }}
        onDelete={(detailItem) => {
          setDeleteError('');
          const deleteType =
            detailItem.type === 'PRODUCT'
              ? 'PRODUCT'
              : detailItem.type === 'BRAND'
              ? 'BRAND'
              : 'CATEGORY';
          setItemToDelete({
            type: deleteType,
            id: detailItem.data.id,
            name: detailItem.data.name,
          });
        }}
      />

      {itemToDelete && <DeleteDialog title={`Delete ${itemToDelete.type.toLowerCase()}?`}
        subtitle="Permanent catalog removal" busy={isDeleting} error={deleteError}
        onClose={() => { setItemToDelete(null); setDeleteError(''); }} onConfirm={handleConfirmDelete}
        confirmLabel="Delete Permanently">
        <p>Permanently delete <strong>"{itemToDelete.name}"</strong>? This cannot be undone.</p>
      </DeleteDialog>}

    </div>
  );
}
