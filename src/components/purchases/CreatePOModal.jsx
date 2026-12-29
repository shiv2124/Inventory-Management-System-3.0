import { userErrorMessage } from '../../services/userErrorMessage.js';
import { finishAction } from '../../hooks/actionFeedback';
import { purchaseUnitCost, purchaseCostIssue } from '../../utils/purchaseCost';
import { commonPRSupplier, eligiblePRLines, firstPRSupplier, hasEligiblePRLines } from '../../utils/prSupplierSelection';
import { suggestedDeliveryDate, expectedDateIssue } from '../../utils/purchaseDeliveryDate';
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
import ProductMultiSelect from './ProductMultiSelect';
import { supplierProductIds, supplierOrderIssue } from '../../utils/supplierProducts';
import { isApprovedPR, prAllocation } from '../../utils/prAllocation';
import useDeviceDate from '../../hooks/useDeviceDate';

export default function CreatePOModal({ isOpen, onClose, onSaved, sourcePR = null, onPreparePR }) {
  const { suppliers, products, purchaseRequisitions = [], purchaseOrders = [], createPurchaseOrder } = useData();
  const { can } = useAuth();
  const canAutoApprovePO = can('po_approve');
  const canViewStoredCost = can('products_view_cost');
  const modalRef = useRef(null);
  const reasonRef = useRef(null);
  const sourceRef = useRef(null);
  const supplierRef = useRef(null);
  const dateRef = useRef(null);
  const deliveryNotesRef = useRef(null);
  const searchRef = useRef(null);
  const submitRef = useRef(null);
  const quantityRefs = useRef({});
  const costRefs = useRef({});
  useModalFocusTrap(isOpen, onClose, modalRef, sourceRef);

  // Active suppliers only
  const activeSuppliers = suppliers.filter(s => s.status === 'ACTIVE');

  // Form State
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [expectedDate, setExpectedDate] = useState(() => suggestedDeliveryDate());
  const deviceToday = useDeviceDate();
  const dateIssue = expectedDateIssue(expectedDate, deviceToday);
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


  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);


  const currentSupplier = suppliers.find(s => s.id === selectedSupplierId);
  const suppliedProductIds = new Set(supplierProductIds(currentSupplier));
  const supplierIssue = supplierOrderIssue(currentSupplier, orderItems);
  function focusLine(index) {
    const item = orderItems[index];
    const refs = linkedPR ? costRefs : quantityRefs;
    if (item) refs.current[item.productId]?.focus();
    else if (supplierIssue) supplierRef.current?.focus();
    else if (orderItems.length) submitRef.current?.focus();
    else (linkedPR ? supplierRef : searchRef).current?.focus();
  }

  // Reset when opened (or pre-fill from approved PR)
  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- Initialize the order on open or source change and fill a supplier when it becomes available. */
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
      setError('');
    }
  }, [isOpen, sourcePR?.id]);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  // Source PR loading chooses its supplier; only direct/unselected orders use the first supplier.
  /* eslint-disable react-hooks/set-state-in-effect -- Initialize the order on open or source change and fill a supplier when it becomes available. */
  useEffect(() => {
    if (isOpen && !selectedSupplierId && !sourcePR && !linkedPR) {
      const firstActive = suppliers.find(s => s.status === 'ACTIVE');
      if (firstActive) {
        setSelectedSupplierId(firstActive.id);
      }
    }
  }, [isOpen, selectedSupplierId, suppliers, sourcePR, linkedPR]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!isOpen) return null;

  // Direct orders use the picker. Linked quantities come from the approved PR.
  function handleAddProduct(product) {
    if (!suppliedProductIds.has(product.id)) return;
    const defaultCost = canViewStoredCost
      ? purchaseUnitCost(product)
      : '';
    const newItem = {
      productId: product.id,
      productName: product.name,
      sku: product.sku || '',
      barcode: product.barcode || '',
      brand: product.brand || '',
      orderQty: 10,
      unitCost: defaultCost,

    };

    setOrderItems(prev => [...prev, newItem]);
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
    if (!selectedPRId) { sourceRef.current?.focus(); setError('Choose an approved PR or explicitly select Direct PO.'); return; }
    if (reasonRef.current && !directReason.trim()) {
      reasonRef.current.focus();
      setError('Explain why a separate direct PO is needed.');
      return;
    }

    if (!selectedSupplierId || currentSupplier?.status !== 'ACTIVE') {
      supplierRef.current?.focus();
      setError('Please select an authorized supplier for this order.');
      return;
    }
    if (supplierIssue) { supplierRef.current?.focus(); setError(supplierIssue); return; }
    if (dateIssue) { dateRef.current?.focus(); return; }
    if (linkedPR && orderItems.some(item => item.orderQty > (remainingPR.find(line => line.productId === item.productId)?.remaining || 0))) { setError('An item exceeds the remaining PR quantity. Review other linked POs.'); return; }


    if (orderItems.length === 0) {
      (linkedPR ? supplierRef : searchRef).current?.focus();
      setError('Please add at least one product item to this purchase order.');
      return;
    }

    for (const item of orderItems) {
      if (item.orderQty <= 0) {
        quantityRefs.current[item.productId]?.focus();
        setError('All ordered quantities must be greater than 0.');
        return;
      }
      const issue = purchaseCostIssue(item.unitCost);
      if (issue) {
        costRefs.current[item.productId]?.focus();
        setError(item.productName + ': ' + issue);
        return;
      }
    }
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
      setError(userErrorMessage(err, 'Error creating Purchase Order.'));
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
                Plan inventory replenishment, negotiate purchase costs, and send order vouchers to suppliers.
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
          {(dateIssue || error) && (
            <div role="alert" className="form-validation-error feedback-error">{"\n              "}<Icon name="alert" />{" "}{dateIssue || error}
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
              <Input ref={reasonRef} onKeyDown={event => {
                if (event.key === 'Enter') { event.preventDefault(); supplierRef.current?.focus(); }
              }} maxLength={250} aria-label="Reason for separate direct PO" value={directReason} onChange={event => setDirectReason(event.target.value)} placeholder="Reason for a separate direct PO" />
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
                aria-invalid={!!dateIssue}
                min={deviceToday}
                className="date-no-past w-full"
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
                onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); if (linkedPR) focusLine(0); else searchRef.current?.focus(); } }}
                onChange={e => setDeliveryNotes(e.target.value)}
                className="w-full"
              />
            </div>
          </div>

          {/* Section 2: Product Item Picker */}
          <div className="space-y-2">
            {supplierIssue && <p role="status" className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800">{supplierIssue}</p>}
            {!linkedPR && <div className="flex items-center justify-between">
              <label className="font-bold text-slate-800 text-xs">
                Add Items to Order <span className="text-rose-500">*</span> ({orderItems.length} added)
              </label>
              <span className="text-[11px] text-slate-400">
                Search product catalog by name, barcode, or SKU
              </span>
            </div>}

            {!linkedPR && <ProductMultiSelect inputRef={searchRef} label="Search supplied products"
              products={products.filter(p => suppliedProductIds.has(p.id) && (!p.status || p.status === 'ACTIVE'))}
              selectedIds={orderItems.map(item => item.productId)}
              onToggle={product => orderItems.some(item => item.productId === product.id)
                ? handleRemoveItem(product.id) : handleAddProduct(product)}
              onDone={() => focusLine(0)} />}
          </div>

          {/* Section 3: Line Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            {orderItems.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-1">
                <span className="text-2xl block mb-1"><Icon name="package" /></span>
                <p className="font-semibold text-xs text-slate-600">No products added to this order yet</p>
                <p className="text-[11px]">Type in the search box above to add items to your purchase order.</p>
              </div>
            ) : (
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold text-[10px] uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Product Name</th>
                    <th className="px-3 py-3 w-28 text-center whitespace-nowrap">Order Qty <span className="text-rose-500">*</span></th>
                    <th className="px-3 py-3 min-w-40 text-right whitespace-nowrap">Purchase cost (₹) <span className="text-rose-500">*</span></th>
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
                            value={item.orderQty}
                            readOnly={!!linkedPR}
                            aria-label={linkedPR ? `${item.productName}: fixed PR quantity` : `${item.productName}: order quantity`}
                            onChange={e => handleItemChange(item.productId, 'orderQty', e.target.value)}
                            className="text-center font-bold"
                           style={{"width":"5rem"}} />
                        </td>

                        {/* Purchase cost */}
                        <td className="px-3 py-2.5 text-right">
                          <NumberInput
                            ref={node => { costRefs.current[item.productId] = node; }}
                            
                            onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); focusLine(orderItems.indexOf(item) + 1); } }}
                            min="0.01" required
                            step="0.01"
                            value={item.unitCost}
                            onChange={e => handleItemChange(item.productId, 'unitCost', e.target.value)}
                            className="text-right font-semibold"
                            style={{ width: '8.5rem' }} />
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
