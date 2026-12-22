import { finishAction } from '../../hooks/actionFeedback';
import Form from '../ui/Form';
import Button from '../ui/Button';
import NumberInput from '../ui/NumberInput';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import Select from '../ui/Select';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
// src/components/purchases/CreatePRModal.jsx
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { useProductPickerKeyboard } from '../../hooks/useProductPickerKeyboard';
import { prQuantityIssue } from '../../utils/prQuantity';

export default function CreatePRModal({ isOpen, onClose, onSaved, prefillProduct = null, existingPR = null }) {
  const { products, createPurchaseRequisition, resubmitPurchaseRequisition, getIncomingQtyForProduct } = useData();
  const { can } = useAuth();
  const canViewCost = can('products_view_cost');
  const modalRef = useRef(null);
  const priorityRef = useRef(null);
  const notesRef = useRef(null);
  const searchRef = useRef(null);
  const submitRef = useRef(null);
  const quantityRefs = useRef({});
  const pendingQuantityRef = useRef(null);
  useModalFocusTrap(isOpen, onClose, modalRef, priorityRef);

  const [priority, setPriority] = useState('NORMAL');
  const [notes, setNotes] = useState('');
  const [prItems, setPrItems] = useState([]);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [error, setError] = useState('');
  const [quantityErrorId, setQuantityErrorId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const availableProducts = products.filter(p => p.status !== 'ARCHIVED' && !prItems.some(item => item.productId === p.id) && (!productSearch.trim() || [p.name, p.barcode, p.sku].some(value => value?.toLowerCase().includes(productSearch.trim().toLowerCase()))));
  const { activeIndex, setHighlightedIndex, listRef, onKeyDown: handleProductKeyDown } = useProductPickerKeyboard(isSearchOpen, setIsSearchOpen, availableProducts, handleAddProduct);

  useLayoutEffect(() => {
    if (isSearchOpen) listRef.current?.parentElement?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [isSearchOpen, listRef]);

  useEffect(() => {
    const input = quantityRefs.current[pendingQuantityRef.current];
    if (input) { pendingQuantityRef.current = null; input.focus(); input.select(); }
  }, [prItems]);

  useEffect(() => {
    if (isOpen) {
      setPriority(existingPR?.priority || 'NORMAL');
      setNotes(existingPR?.notes || '');

      setProductSearch('');
      setError('');
      setQuantityErrorId(null);
      setIsSearchOpen(false);

      if (existingPR) {
        setPrItems(existingPR.items.map(line => { const product = products.find(p => p.id === line.productId); return { ...line, currentStock: Number(product?.stockQuantity ?? line.currentStock) || 0, incomingQty: getIncomingQtyForProduct(line.productId) }; }));
      } else if (prefillProduct) {
        const incoming = getIncomingQtyForProduct(prefillProduct.id);
        const defaultQty = Math.max(1, (Number(prefillProduct.preferredOrderQty) || 30) - incoming);
        setPrItems([
          {
            productId: prefillProduct.id,
            productName: prefillProduct.name,
            sku: prefillProduct.sku || '',
            barcode: prefillProduct.barcode || '',
            currentStock: Number(prefillProduct.stockQuantity) || 0,
            reorderLevel: Number(prefillProduct.reorderLevel) || 10,
            incomingQty: incoming,
            requestedQty: defaultQty,
            estimatedCost: canViewCost ? Number(prefillProduct.purchasePrice) || 0 : 0
          }
        ]);
      } else {
        setPrItems([]);
      }
    }
  }, [isOpen, prefillProduct?.id, existingPR?.id]);

  if (!isOpen) return null;

  function handleAddProduct(prod) {
    setError('');
    pendingQuantityRef.current = prod.id;
    const incoming = getIncomingQtyForProduct(prod.id);
    const defaultQty = Number(prod.preferredOrderQty) || 30;
    setPrItems(prev => [
      ...prev,
      {
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku || '',
        barcode: prod.barcode || '',
        currentStock: Number(prod.stockQuantity) || 0,
        reorderLevel: Number(prod.reorderLevel) || (Number(prod.reorderLevel)===0?0:10),
        incomingQty: incoming,
        requestedQty: defaultQty,
        estimatedCost: canViewCost ? Number(prod.purchasePrice) || 0 : 0
      }
    ]);

    setProductSearch('');
    setIsSearchOpen(false);
  }

  function handleQtyChange(productId, val) {
    setError('');
    setQuantityErrorId(null);
    setPrItems(prev => prev.map(i => (i.productId === productId ? { ...i, requestedQty: val } : i)));
  }

  function handleRemove(productId) {
    setError('');
    setPrItems(prev => prev.filter(i => i.productId !== productId));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');
    setQuantityErrorId(null);

    if (prItems.length === 0) {
      setError('Please add at least one item to request.');
      return;
    }

    const invalidQuantity = prQuantityIssue(prItems);
    if (invalidQuantity) {
      setError(invalidQuantity.message);
      setQuantityErrorId(invalidQuantity.productId);
      quantityRefs.current[invalidQuantity.productId]?.focus();
      quantityRefs.current[invalidQuantity.productId]?.scrollIntoView({ block: 'center' });
      return;
    }
    const items = prItems.map(item => ({ ...item, requestedQty: Number(item.requestedQty) }));

    const withIncoming = prItems.filter(i => i.incomingQty > 0);
    if (withIncoming.length > 0 && !notes.trim()) {
      setError(
        `"${withIncoming[0].productName}" already has ${withIncoming[0].incomingQty} units on an upcoming PO. Add a justification note if you still need extra stock.`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await (existingPR ? resubmitPurchaseRequisition(existingPR.id, { priority, notes, items }) : createPurchaseRequisition({ priority, notes, items }));
      if (res.success) {
        finishAction({ message: existingPR ? 'PR resubmitted for approval.' : `PR ${res.item?.prNumber || ''} created and submitted for approval.`, onClose, onSaved, item: res.item });
        return;
      } else {
        setError(res.message || 'Failed to create Purchase Requisition.');
      }
    } catch (err) {
      setError(err.message || 'Error creating PR.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in">
      <div
        ref={modalRef}
        className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/75">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-base">{"\n              "}<Icon name="clipboard" />{"\n            "}</div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">{existingPR ? 'Revise ' + existingPR.prNumber : 'Create Purchase Requisition (PR)'}</h3>
              <p className="text-[11px] text-slate-500">
                Request stock for Purchase Manager approval after checking incoming POs.
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        <Form noValidate onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">{"\n              "}<Icon name="alert" />{" "}{error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200/80">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Priority Level</label>
              <Select
                ref={priorityRef}
                value={priority}
                onSelectAndNext={() => notesRef.current?.focus()}
                onChange={e => setPriority(e.target.value)}
                className="form-select w-full"
              >
                <option value="NORMAL">Normal (Regular Restock)</option>
                <option value="URGENT">Urgent (Critical Low Stock)</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-slate-700 font-semibold mb-1">Requisition Notes / Justification</label>
              <Input maxLength={250}
                ref={notesRef}
                type="text"
                onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); searchRef.current?.focus(); } }}
                placeholder="e.g. Weekend dairy demand, no pending PO"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="w-full"
              />
            </div>
          </div>

          {/* Search Catalog */}
          <div className="relative">
            <label className="block font-bold text-slate-800 mb-1">Add Items to Requisition *</label>
            <Input maxLength={40} ref={searchRef} type="text" className="w-full" placeholder="Search product by name, barcode, or SKU..." value={productSearch}
              role="combobox" aria-label="Search products to add to requisition" aria-expanded={isSearchOpen} aria-controls="pr-product-options" aria-autocomplete="list"
              aria-activedescendant={isSearchOpen && availableProducts[activeIndex] ? 'pr-product-option-' + activeIndex : undefined}
              onKeyDown={handleProductKeyDown}
              onClick={() => { setHighlightedIndex(0); setIsSearchOpen(true); }}
              onBlur={() => setTimeout(() => { if (document.activeElement !== searchRef.current) setIsSearchOpen(false); }, 200)}
              onChange={event => { setProductSearch(event.target.value); setHighlightedIndex(0); setIsSearchOpen(true); }} />
            {isSearchOpen && (
              <div ref={listRef} id="pr-product-options" role="listbox" className="dropdown-menu relative mt-1 divide-y divide-slate-100" style={{ maxHeight: 'min(15rem, 35dvh)', overflowY: 'auto' }}>
                {availableProducts.length === 0 ? (
                  <div className="p-3 text-center text-slate-400">No matching active products found.</div>
                ) : (
                  availableProducts.map((prod, index) => {
                    const incoming = getIncomingQtyForProduct(prod.id);
                    const stock = Number(prod.stockQuantity) || 0;
                    const reorder = Number.isFinite(Number(prod.reorderLevel ?? 10)) ? Number(prod.reorderLevel ?? 10) : 10;
                    const unit = prod.unit || 'pcs';
                    const stockColor = stock <= 0 ? 'text-rose-600' : stock <= reorder ? 'text-amber-600' : 'text-emerald-600';
                    const stockLabel = stock <= 0 ? 'Out of stock' : stock <= reorder ? 'Low stock' : 'In stock';
                    return (
                      <div
                        key={prod.id}
                        id={`pr-product-option-${index}`} role="option" aria-selected={index === activeIndex}
                        onMouseEnter={() => setHighlightedIndex(index)}
                        onMouseDown={e => {
                          e.preventDefault();
                          handleAddProduct(prod);
                        }}
                        className={`dropdown-option ${index === activeIndex ? 'dropdown-option-highlighted' : ''}`}
                      >
                        <div>
                          <div className="font-bold text-slate-800">{prod.name}</div>
                          <div className="text-[10px] text-slate-500">
                            <span className={`font-semibold ${stockColor}`}>Stock: {stock} {unit}</span> • Reorder ≤ {reorder} {unit}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={`text-[10px] font-bold ${stockColor}`}>{stockLabel}</p>
                          {incoming > 0 && <p className="text-[10px] text-slate-500"><Icon name="clock" /> {incoming} {unit} Upcoming PO</p>}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            {prItems.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                Select low-stock items above to include in this Purchase Requisition.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold text-[10px] uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-3 py-2.5 text-center">Current Stock</th>
                    <th className="px-3 py-2.5 text-center">Upcoming PO</th>
                    <th className="px-3 py-2.5 text-center">Requested Qty</th>
                    <th className="px-3 py-2.5 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {prItems.map(item => (
                    <tr key={item.productId}>
                      <td className="px-4 py-2.5 font-bold text-slate-900">{item.productName}</td>
                      <td className="px-3 py-2.5 text-center font-semibold text-rose-600">
                        {item.currentStock} <span className="text-[10px] text-slate-400">(≤ {item.reorderLevel})</span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {item.incomingQty > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            {item.incomingQty} On Way
                          </span>
                        ) : (
                          <span className="text-[10px] text-emerald-600 font-semibold">None Pending</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <NumberInput
                          ref={node => { quantityRefs.current[item.productId] = node; }}
                          
                          onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); submitRef.current?.focus(); } }}
                          min="1" required
                          aria-label={`${item.productName}: requested quantity`}
                          error={quantityErrorId === item.productId ? 'Enter a whole quantity greater than 0.' : ''}
                          value={item.requestedQty}
                          onChange={e => handleQtyChange(item.productId, e.target.value)}
                          className="text-center font-bold"
                         style={{"width":"5rem"}} />
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemove(item.productId)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                         aria-label="Delete" title="Delete">{"\n                          "}<Icon name="trash" />{"\n                        "}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="sticky-form-actions flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            
            <Button
              ref={submitRef}
              type="submit"
              disabled={isSubmitting}
              variant="primary"
            >
              {isSubmitting ? 'Submitting...' : existingPR ? 'Resubmit PR for review' : 'Submit PR to Purchase Manager'}
            </Button>
          </div>
        </Form>
      </div>
    </div>
    </ModalPortal>
  );
}
