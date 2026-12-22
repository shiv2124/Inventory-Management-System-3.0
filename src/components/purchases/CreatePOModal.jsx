import { finishAction } from '../../hooks/actionFeedback';
import { purchaseUnitCost, purchaseCostIssue } from '../../utils/purchaseCost';
import { commonPRSupplier, eligiblePRLines, firstPRSupplier, hasEligiblePRLines } from '../../utils/prSupplierSelection';
import { suggestedDeliveryDate, deliveryDateIssue } from '../../utils/purchaseDeliveryDate';
import NumberInput from '../ui/NumberInput';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import Select from '../ui/Select';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
import { DatePicker } from '../ui/DatePicker';
// src/components/purchases/CreatePOModal.jsx
import { useState, useEffect, useRef } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { useProductPickerKeyboard } from '../../hooks/useProductPickerKeyboard';
import { supplierProductIds, supplierOrderIssue } from '../../utils/supplierProducts';
import { isApprovedPR, prAllocation } from '../../utils/prAllocation';
import useDeviceDate from '../../hooks/useDeviceDate';

export default function CreatePOModal({ isOpen, onClose, onSaved, sourcePR = null, onPreparePR }) {
  const { suppliers, products, purchaseRequisitions = [], purchaseOrders = [], createPurchaseOrder } = useData();
  const { can } = useAuth();
  const canAutoApprovePO = can('po_approve');
  const canViewStoredCost = can('products_view_cost');
  const modalRef = useRef(null);
  const sourceRef = useRef(null);
  const supplierRef = useRef(null);
  const dateRef = useRef(null);
  const deliveryNotesRef = useRef(null);
  const searchRef = useRef(null);
  const submitRef = useRef(null);
  const quantityRefs = useRef({});
  const costRefs = useRef({});
  const pendingQuantityRef = useRef(null);
  useModalFocusTrap(isOpen, onClose, modalRef, sourceRef);

  // Active suppliers only
  const activeSuppliers = suppliers.filter(s => s.status === 'ACTIVE');

  // Form State
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [expectedDate, setExpectedDate] = useState(() => suggestedDeliveryDate());
  const deviceToday = useDeviceDate();
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [orderItems, setOrderItems] = useState([]);
  const [selectedPRId, setSelectedPRId] = useState('');
  const [directReason, setDirectReason] = useState('');
  const approvedPRs = purchaseRequisitions.filter(pr => {
    if (!isApprovedPR(pr)) return false;
    const allocation = prAllocation(pr, purchaseOrders);
    return allocation.remaining > 0 && hasEligiblePRLines(allocation.lines, suppliers);
  });
  const linkedPR = purchaseRequisitions.find(pr => pr.id === selectedPRId) || (sourcePR?.id === selectedPRId ? sourcePR : null);
  const remainingPR = linkedPR ? prAllocation(linkedPR, purchaseOrders).lines : [];

  function loadPR(pr, supplierId = null) {
    setSelectedPRId(pr?.id || 'DIRECT');
    const lines = pr ? eligiblePRLines(prAllocation(pr, purchaseOrders).lines) : [];
    const suggested = pr ? (commonPRSupplier(lines, suppliers, selectedSupplierId) || firstPRSupplier(lines, suppliers, selectedSupplierId)) : null;
    if (pr && supplierId === null && !suggested && onPreparePR) {
      onPreparePR(pr);
      return;
    }
    const chosenId = supplierId ?? suggested?.id ?? selectedSupplierId;
    setSelectedSupplierId(chosenId);
    const allowed = new Set(supplierProductIds(suppliers.find(s => s.id === chosenId)));
    setOrderItems(lines.filter(line => allowed.has(line.productId)).map(line => {
      const product = products.find(product => product.id === line.productId);
      return { productId: line.productId, productName: line.productName, sku: line.sku || product?.sku || '', barcode: line.barcode || product?.barcode || '',
        orderQty: line.approved, unitCost: canViewStoredCost ? purchaseUnitCost(product, line.estimatedCost) : purchaseUnitCost(null, line.estimatedCost) };
    }));
    setDeliveryNotes(pr ? `Fulfilling ${pr.prNumber}${pr.notes ? `: ${pr.notes}` : ''}` : '');
    setDirectReason('');
  }

  // Product Search / Selector state
  const [productSearch, setProductSearch] = useState('');

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);


  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const currentSupplier = suppliers.find(s => s.id === selectedSupplierId);
  const suppliedProductIds = new Set(supplierProductIds(currentSupplier));
  const supplierIssue = supplierOrderIssue(currentSupplier, orderItems);
  const availableProducts = products.filter(p => suppliedProductIds.has(p.id) && (!linkedPR || remainingPR.some(line => line.productId === p.id && line.remaining > 0 && line.remaining === line.approved)) && (!p.status || p.status === 'ACTIVE') &&
    !orderItems.some(item => item.productId === p.id) &&
    (!productSearch.trim() || [p.name, p.barcode, p.sku, p.brand].some(value => value?.toLowerCase().includes(productSearch.toLowerCase()))));
  const { activeIndex, setHighlightedIndex, listRef, onKeyDown: handleProductKeyDown } = useProductPickerKeyboard(isSearchOpen, setIsSearchOpen, availableProducts.slice(0, 10), handleAddProduct);
  function focusAfterProductSearch(){if(orderItems[0])quantityRefs.current[orderItems[0].productId]?.focus();else submitRef.current?.focus();}
  function focusAfterItemCost(productId){const index=orderItems.findIndex(item=>item.productId===productId),next=orderItems[index+1];if(next)quantityRefs.current[next.productId]?.focus();else submitRef.current?.focus();}
  function handleSearchKeyDown(event){
    if(linkedPR&&event.key==='Enter'&&!event.nativeEvent?.isComposing){event.preventDefault();focusAfterProductSearch();return;}
    if(event.key==='Enter'&&!event.nativeEvent?.isComposing&&!availableProducts.length){event.preventDefault();submitRef.current?.focus();return;}
    handleProductKeyDown(event);
  }

  useEffect(() => {
    const input = quantityRefs.current[pendingQuantityRef.current];
    if (input) { pendingQuantityRef.current = null; input.focus(); input.select(); }
  }, [orderItems]);

  // Reset when opened (or pre-fill from approved PR)
  useEffect(() => {
    if (isOpen) {
      setSelectedSupplierId(activeSuppliers[0]?.id || '');
      setExpectedDate(suggestedDeliveryDate());
      setSelectedPRId(sourcePR?.id || (approvedPRs.length ? '' : 'DIRECT'));
      setDirectReason('');
      if (sourcePR && Array.isArray(sourcePR.items)) {
        loadPR(sourcePR);
      } else {
        setOrderItems([]);
        setDeliveryNotes('');
      }
      setProductSearch('');
      setError('');
      setIsSearchOpen(false);
    }
  }, [isOpen, sourcePR?.id]);

  // Source PR loading chooses its supplier; only direct/unselected orders use the first supplier.
  useEffect(() => {
    if (isOpen && !selectedSupplierId && !sourcePR && !linkedPR) {
      const firstActive = suppliers.find(s => s.status === 'ACTIVE');
      if (firstActive) {
        setSelectedSupplierId(firstActive.id);
      }
    }
  }, [isOpen, selectedSupplierId, suppliers, sourcePR, linkedPR]);

  if (!isOpen) return null;

  // Add line item
  function handleAddProduct(product) {
    if (!suppliedProductIds.has(product.id)) return;
    pendingQuantityRef.current = product.id;
    const defaultCost = canViewStoredCost
      ? purchaseUnitCost(product)
      : '';
    const newItem = {
      productId: product.id,
      productName: product.name,
      sku: product.sku || '',
      barcode: product.barcode || '',
      brand: product.brand || '',
      orderQty: linkedPR ? remainingPR.find(line => line.productId === product.id)?.remaining || 1 : 10,
      unitCost: defaultCost,

    };

    setOrderItems(prev => [...prev, newItem]);
    setProductSearch('');
    setIsSearchOpen(false);
  }

  // Update item field
  function handleItemChange(productId, field, value) {
    if (linkedPR && field === 'orderQty') return;
    setOrderItems(prev =>
      prev.map(item => {
        if (item.productId !== productId) return item;
        return {
          ...item,
          [field]: field==='unitCost' ? value : Number(value) >= 0 ? Number(value) : 0
        };
      })
    );
  }

  // Remove item
  function handleRemoveItem(productId) {
    setOrderItems(prev => prev.filter(i => i.productId !== productId));
  }

  // Calculate totals
  const totalQty = orderItems.reduce((sum, i) => sum + (Number(i.orderQty) || 0), 0);
  const totalCost = orderItems.reduce((sum, i) => sum + ((Number(i.orderQty) || 0) * (Number(i.unitCost) || 0)), 0);

  async function handleSubmit() {
    if (isSubmitting) return;
    setError('');
    if (!selectedPRId) { setError('Choose an approved PR or explicitly select Direct PO.'); return; }
    const dateIssue = deliveryDateIssue(expectedDate);
    if (dateIssue) { setError(dateIssue); dateRef.current?.focus(); return; }

    if (!selectedSupplierId || currentSupplier?.status !== 'ACTIVE') {
      setError('Please select an authorized supplier for this order.');
      return;
    }
    if (supplierIssue) { setError(supplierIssue); return; }
    if (linkedPR && orderItems.some(item => item.orderQty > (remainingPR.find(line => line.productId === item.productId)?.remaining || 0))) { setError('An item exceeds the remaining PR quantity. Review other linked POs.'); return; }


    if (orderItems.length === 0) {
      setError('Please add at least one product item to this purchase order.');
      return;
    }

    // Verify quantities
    const invalidQty = orderItems.some(i => i.orderQty <= 0);
    if (invalidQty) {
      setError('All ordered quantities must be greater than 0.');
      return;
    }

    const badCost=orderItems.find(item=>purchaseCostIssue(item.unitCost));
    if(badCost){setError(`${badCost.productName}: ${purchaseCostIssue(badCost.unitCost)}`);costRefs.current[badCost.productId]?.focus();return;}
    setIsSubmitting(true);
    try {
      const payload = {
        prId: linkedPR?.id || null,
        prNumber: linkedPR?.prNumber || null,
        directReason,
        supplierId: selectedSupplierId,
        supplierName: currentSupplier?.name || 'Supplier',
        supplierGstin: currentSupplier?.gstin || '',
        paymentTerms: currentSupplier?.paymentTerms || 'Net 15 Days',
        expectedDeliveryDate: expectedDate,
        deliveryNotes,
        asDraft: false,
        items: orderItems
      };

      const res = await createPurchaseOrder(payload);
      if (res.success) {
        finishAction({ message: res.item?.status === 'PENDING_APPROVAL' ? `PO ${res.item?.poNumber || ''} created and submitted for approval.` : `PO ${res.item?.poNumber || ''} created successfully.`, onClose, onSaved, item: res.item });
        return;
      } else {
        setError(res.message || 'Failed to create Purchase Order.');
      }
    } catch (err) {
      setError(err.message || 'Error creating Purchase Order.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in">
      <div
        ref={modalRef}
        className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/75">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-base">{"\n              "}<Icon name="clipboard" />{"\n            "}</div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Create Purchase Order (PO)</h3>
              <p className="text-[11px] text-slate-500">
                Plan inventory replenishment, negotiate unit costs, and send order vouchers to suppliers.
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">{"\n              "}<Icon name="alert" />{" "}{error}
            </div>
          )}

          {/* Section 1: Supplier & Delivery Details */}
          <div className="space-y-2">
            <label className="block font-semibold" htmlFor="po-source-pr">Order source</label>
            <Select ref={sourceRef} onSelectAndNext={() => supplierRef.current?.focus()} id="po-source-pr" className="form-select w-full" value={selectedPRId} onChange={event => loadPR(approvedPRs.find(pr => pr.id === event.target.value))}>
              <option value="" disabled>Choose an approved requisition or Direct PO</option>
              <option value="DIRECT">Direct PO — no requisition</option>
              {approvedPRs.map(pr => <option key={pr.id} value={pr.id}>{pr.prNumber} — {pr.createdBy} — {prAllocation(pr, purchaseOrders).lines.filter(line => line.approved > 0).length} approved products</option>)}
              {selectedPRId && selectedPRId !== 'DIRECT' && !approvedPRs.some(pr => pr.id === selectedPRId) && <option value={selectedPRId}>{sourcePR?.prNumber}</option>}
            </Select>
            <p className="text-slate-500">Approved products and quantities are filled automatically. Review the supplier, costs and delivery details.</p>
            {selectedPRId === 'DIRECT' && purchaseRequisitions.some(pr => isApprovedPR(pr) && prAllocation(pr, purchaseOrders).lines.some(line => line.remaining > 0 && orderItems.some(item => item.productId === line.productId))) && <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 space-y-2">
              <p>Approved PRs already request these products. Select the PR above, or explain why this is a separate order.</p>
              <Input maxLength={250} aria-label="Reason for separate direct PO" value={directReason} onChange={event => setDirectReason(event.target.value)} placeholder="Reason for a separate direct PO" />
            </div>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200/80">
            {/* Supplier Selector */}
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Select Supplier <span className="text-rose-500">*</span>
              </label>
              {activeSuppliers.length === 0 ? (
                <div className="text-rose-600 font-semibold text-[11px] py-1.5">
                  No active suppliers available. Please add a supplier first.
                </div>
              ) : (
                <Select
                  ref={supplierRef}
                  onSelectAndNext={() => dateRef.current?.focus()}
                  value={selectedSupplierId}
                  onChange={e => { setSelectedSupplierId(e.target.value); if (linkedPR) loadPR(linkedPR, e.target.value); }}
                  className="form-select w-full"
                >
                  {activeSuppliers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.paymentTerms})
                    </option>
                  ))}
                </Select>
              )}
              {currentSupplier?.gstin && (
                <span className="text-[10px] text-slate-500 font-mono mt-1 block">
                  GSTIN: {currentSupplier.gstin}
                </span>
              )}
            </div>

            {/* Expected Delivery Date */}
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Expected Delivery Date
              </label>
              <DatePicker
                ref={dateRef}
                native
                keyboardNavigation
                onSelectNext={() => deliveryNotesRef.current?.focus()}
                value={expectedDate}
                min={deviceToday}
                className="w-full"
                ariaLabel="Expected delivery date"
                onChange={e => { setExpectedDate(e.target.value); setError(''); }}
              />
            </div>

            {/* Delivery Notes */}
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Godown Delivery Notes
              </label>
              <Input maxLength={250}
                type="text"
                placeholder="e.g. Unload at Bay 2, Morning 9 AM"
                value={deliveryNotes}
                ref={deliveryNotesRef}
                onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); searchRef.current?.focus(); } }}
                onChange={e => setDeliveryNotes(e.target.value)}
                className="w-full"
              />
            </div>
          </div>

          {/* Section 2: Product Item Picker */}
          <div className="space-y-2">
            {supplierIssue && <p role="status" className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800">{supplierIssue}</p>}
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-800 text-xs">
                Add Items to Order * ({orderItems.length} added)
              </label>
              <span className="text-[11px] text-slate-400">
                Search product catalog by name, barcode, or SKU
              </span>
            </div>

            {/* Search Dropdown Input */}
            <div className="relative">
              <div className="relative flex-1">
                <span className="absolute inset-y-0 left-3 flex items-center text-slate-400">{"\n                  "}<Icon name="search" />{"\n                "}</span>
                <Input maxLength={40}
                  ref={searchRef}
                  type="text"
                  placeholder="Search catalog by name, barcode, SKU, brand..."
                  value={productSearch}
                  role="combobox" aria-expanded={isSearchOpen} aria-controls="po-product-options" aria-autocomplete="list"
                  aria-activedescendant={isSearchOpen && availableProducts[activeIndex] ? `po-product-option-${activeIndex}` : undefined}
                  onKeyDown={handleSearchKeyDown}
                  readOnly={!!linkedPR}
                  placeholder={linkedPR?'Approved PR products are already included':'Search catalog by name, barcode, SKU, brand...'}
                  onClick={() => { if(!linkedPR){setHighlightedIndex(0); setIsSearchOpen(true);} }}
                  onBlur={() => setTimeout(() => setIsSearchOpen(false), 200)}
                  onChange={e => {
                    setProductSearch(e.target.value);
                    setHighlightedIndex(0);
                    setIsSearchOpen(true);
                  }}
                  className="w-full pl-8 pr-8"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setProductSearch('');
                      setIsSearchOpen(false);
                    }}
                    className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                   aria-label="Clear product search" title="Clear product search">
                    <Icon name="x" />
                  </button>
                )}
              </div>

              {/* Suggestions Flyout */}
              {isSearchOpen && (
                <div ref={listRef} id="po-product-options" role="listbox" className="dropdown-menu absolute left-0 right-0 mt-1 divide-y divide-slate-100">
                  {availableProducts.length === 0 ? (
                    <div className="p-4 text-center text-slate-400 text-xs">
                      {!suppliedProductIds.size
                        ? 'No supplied products assigned. Update this supplier in the Suppliers Directory.'
                        : products.length === 0
                        ? 'No products in catalog yet. Please add products first.'
                        : (productSearch.trim() ? `No matching supplied products for "${productSearch}".` : 'No more active supplied products are available to add.')}
                    </div>
                  ) : (
                    availableProducts.slice(0, 10).map((prod, index) => (
                      <div
                        key={prod.id}
                        id={`po-product-option-${index}`} role="option" aria-selected={index === activeIndex}
                        onMouseEnter={() => setHighlightedIndex(index)}
                        onMouseDown={e => {
                          e.preventDefault();
                          handleAddProduct(prod);
                          setIsSearchOpen(false);
                        }}
                        className={`dropdown-option ${index === activeIndex ? 'dropdown-option-highlighted' : ''}`}
                      >
                        <div>
                          <div className="font-bold text-slate-800">{prod.name}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {prod.barcode ? `Barcode: ${prod.barcode} • ` : (prod.sku ? `SKU: ${prod.sku} • ` : '')}Brand: {prod.brand || 'General'}
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] font-bold text-blue-600 block">+ Add to Order</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Line Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            {orderItems.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-1">
                <span className="text-2xl block mb-1"><Icon name="package" /></span>
                <p className="font-semibold text-xs text-slate-600">No products added to this order yet</p>
                <p className="text-[11px]">Type in the search box above to add items to your purchase order.</p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold text-[10px] uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Product Name</th>
                    <th className="px-3 py-3 w-28 text-center">Order Qty</th>
                    <th className="px-3 py-3 w-28 text-right">Unit Cost (₹)</th>
                    <th className="px-3 py-3 w-32 text-right">Line Total (₹)</th>
                    <th className="px-3 py-3 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orderItems.map(item => {
                    const lineTotal = item.orderQty * item.unitCost;

                    return (
                      <tr key={item.productId} className="hover:bg-slate-50/50">
                        {/* Name & SKU */}
                        <td className="px-4 py-2.5">
                          <div className="font-bold text-slate-900">{item.productName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {item.barcode ? `Barcode: ${item.barcode}` : item.sku}
                          </div>
                        </td>

                        {/* Order Qty */}
                        <td className="px-3 py-2.5 text-center">
                          <NumberInput
                            ref={node => { quantityRefs.current[item.productId] = node; }}
                            
                            onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); costRefs.current[item.productId]?.focus(); } }}
                            min="1" required
                            max={linkedPR ? remainingPR.find(line => line.productId === item.productId)?.remaining || 0 : undefined}
                            value={item.orderQty}
                            readOnly={!!linkedPR}
                            aria-label={linkedPR ? `${item.productName}: fixed PR quantity` : `${item.productName}: order quantity`}
                            onChange={e => handleItemChange(item.productId, 'orderQty', e.target.value)}
                            className="text-center font-bold"
                           style={{"width":"5rem"}} />
                        </td>

                        {/* Unit Cost */}
                        <td className="px-3 py-2.5 text-right">
                          <NumberInput
                            ref={node => { costRefs.current[item.productId] = node; }}
                            
                            onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); focusAfterItemCost(item.productId); } }}
                            min="0.01" required
                            step="0.01"
                            value={item.unitCost}
                            onChange={e => handleItemChange(item.productId, 'unitCost', e.target.value)}
                            className="text-right font-semibold"
                           style={{"width":"6rem"}} />
                        </td>

                        {/* Line Total */}
                        <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                          ₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>

                        {/* Remove */}
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.productId)}
                            className="text-slate-400 hover:text-rose-600 transition-colors p-1"
                            title="Remove line item"
                           aria-label="Remove item">
                            <Icon name="x" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Section 4: Totals Summary Bar */}
          {orderItems.length > 0 && (
            <div className="bg-blue-50/60 p-4 rounded-xl border border-blue-200/60 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-6">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500">Total Items</span>
                  <p className="text-sm font-bold text-slate-900">{orderItems.length} Products</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500">Total Ordered Units</span>
                  <p className="text-sm font-bold text-slate-900">{totalQty.toLocaleString('en-IN')} Units</p>
                </div>

              </div>

              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-500">Total Purchase Order Value</span>
                <p className="text-xl font-bold text-blue-700">
                  ₹{totalCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end px-6 py-4 border-t border-slate-100 bg-slate-50/75">
          

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSubmit}
              ref={submitRef}
              disabled={isSubmitting || orderItems.length === 0 || Boolean(supplierIssue)}
              className="button-primary disabled:opacity-50"
            >
              {isSubmitting
                ? 'Submitting...'
                : canAutoApprovePO && !linkedPR
                ? <><Icon name="check" />{" Confirm & Place Order"}</>
                : <><Icon name="check" />{" Submit PO for Approval"}</>}
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
