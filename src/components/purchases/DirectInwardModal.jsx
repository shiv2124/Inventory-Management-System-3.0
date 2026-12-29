import { useSuccessTimeout } from '../../hooks/useSuccessTimeout';
import { userErrorMessage } from '../../services/userErrorMessage.js';
import { spotLineIssues } from '../../utils/grnValidation';
import { publishAction } from '../../hooks/actionFeedback';
import { emptyReceiptGroup, splitReceiptGroup } from '../../utils/grnDraft';
import { purchaseUnitCost } from '../../utils/purchaseCost';
import { grnMrpMaximum } from '../../../functions/purchaseCost';
import Button from '../ui/Button';
import NumberInput from '../ui/NumberInput';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import Select from '../ui/Select';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
import { DatePicker } from '../ui/DatePicker';
// src/components/purchases/DirectInwardModal.jsx
import { useState, useEffect, useLayoutEffect, useRef, useId } from 'react';
import ProductMultiSelect from './ProductMultiSelect';
import { useData } from '../../context/DataContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import useDeviceDate from '../../hooks/useDeviceDate';

export default function DirectInwardModal({ isOpen, onClose }) {
  const { suppliers, products, directSpotPurchase } = useData();
  const deviceToday = useDeviceDate();
  const modalRef = useRef(null);
  const supplierRef = useRef(null), billRef = useRef(null), remarksRef = useRef(null), searchRef = useRef(null);
  const controls = useRef({}), pendingFocus = useRef(null), submitRef = useRef(null);
  const controlKey = (productId, field, index = 0) => `${productId}:${field}:${index}`;
  const bindControl = (productId, field, index = 0) => node => {
    controls.current[controlKey(productId, field, index)] = node;
  };
  const formId = useId(), operationId = useRef(crypto.randomUUID());
  useModalFocusTrap(isOpen, onClose, modalRef, supplierRef);
  const nextOnEnter = ref => event => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      ref.current?.focus();
    }
  };

  const activeSuppliers = suppliers.filter(s => s.status === 'ACTIVE');

  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([]);
  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    controls.current[pendingFocus.current]?.focus();
    pendingFocus.current = null;
  }, [items]);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useSuccessTimeout(success, () => setSuccess(''));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const completed=useRef(false);

  /* eslint-disable react-hooks/set-state-in-effect -- Reset the inward draft on open and initialize an available supplier. */
  useEffect(() => {
    if (isOpen) {
      completed.current=false;setIsSubmitting(false);
      operationId.current = crypto.randomUUID();
      setSupplierId('');
      setInvoiceNumber('');
      setNotes('');
      setItems([]);
      setError('');
      setSuccess('');
    }
  }, [isOpen]);
  /* eslint-enable react-hooks/set-state-in-effect */

  /* eslint-disable react-hooks/set-state-in-effect -- Reset the inward draft on open and initialize an available supplier. */
  useEffect(() => {
    if (isOpen && !supplierId) {
      const firstActive = suppliers.find(s => s.status === 'ACTIVE');
      if (firstActive) {
        setSupplierId(firstActive.id);
      }
    }
  }, [isOpen, supplierId, suppliers]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!isOpen) return null;

  const currentSupplier = suppliers.find(s => s.id === supplierId);

  // Available products
  const availableProducts = products.filter(p => {
    if(p.status !== 'ACTIVE' || !currentSupplier?.productIds?.includes(p.id))return false;
    return true;
  });

  function handleAddProduct(product) {
    const defaultCost = purchaseUnitCost(product);
    const defaultMrp = Number(product.mrp) > 0 ? Number(product.mrp) : '';

    const newItem = {
      productId: product.id,
      productName: product.name,
      sku: product.sku || '',
      barcode: product.barcode || '',
      quantity: '',
      unitCost: defaultCost,
      mrp: defaultMrp,
      sellingPrice: Number(product.sellingPrice) || 0,
      expiryDate: '',
      expiryGroups: [{ ...emptyReceiptGroup(), mrp: defaultMrp }]
    };

    setItems(prev => [...prev, newItem]);
  }

  function handleItemChange(productId, field, value) {
    setError('');
    setItems(prev => prev.map(item => item.productId === productId ? { ...item, [field]: value } : item));
  }

  function changeExpiry(productId, index, field, value) {
    const item = items.find(line => line.productId === productId);
    const groups = item.expiryGroups.map((group, i) => i === index ? { ...group, [field]: value } : group);
    handleItemChange(productId, 'expiryGroups', groups);
  }

  function addExpiryGroup(item) {
    const groups = splitReceiptGroup(item.expiryGroups, item.quantity);
    pendingFocus.current = controlKey(item.productId, 'batchQty', groups.length - 1);
    handleItemChange(item.productId, 'expiryGroups', groups);
  }

  function focusControl(productId, field, index = 0) {
    controls.current[controlKey(productId, field, index)]?.focus();
  }
  function advanceTo(productId, field, index = 0) {
    return event => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      event.preventDefault();
      focusControl(productId, field, index);
    };
  }

  function focusAfterExpiry(item, index) {
    if (item.expiryGroups[index + 1]) {
      focusControl(item.productId, 'batchQty', index + 1);
      return;
    }
    const assigned = item.expiryGroups.reduce((sum, group) => sum + (Number(group.quantity) || 0), 0);
    const addButton = controls.current[controlKey(item.productId, 'addBatch')];
    if (assigned < Number(item.quantity) && addButton && !addButton.disabled) {
      addButton.focus();
      return;
    }
    const next = items[items.findIndex(line => line.productId === item.productId) + 1];
    if (next) focusControl(next.productId, 'inwardQty');
    else submitRef.current?.focus();
  }

  function removeExpiryGroup(productId, index) {
    const item = items.find(line => line.productId === productId);
    handleItemChange(productId, 'expiryGroups', item.expiryGroups.filter((_, i) => i !== index));
  }

  const liveIssue = items.flatMap(item => spotLineIssues(item, deviceToday))[0];
  const notice = error || liveIssue?.message;

  function handleRemoveItem(productId) {
    setError('');
    setItems(prev => prev.filter(i => i.productId !== productId));
  }

  const totalQty = items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  const totalCost = items.reduce((sum, i) => sum + ((Number(i.quantity) || 0) * (Number(i.unitCost) || 0)), 0);

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting || completed.current) return;
    setError('');
    setSuccess('');

    if (!supplierId) {
      supplierRef.current?.focus();
      setError('Please select a supplier.');
      return;
    }

    if (!invoiceNumber.trim()) {
      billRef.current?.focus();
      setError('Supplier Delivery Bill / Invoice # is required.');
      return;
    }

    if (items.length === 0) {
      searchRef.current?.focus();
      setError('Please add at least 1 product item to inward.');
      return;
    }
    for (const [index, item] of items.entries()) {
      const [issue] = spotLineIssues(item, deviceToday, true);
      if (!issue) continue;
      const card = modalRef.current?.querySelectorAll('article')[index];
      const control = issue.control || issue.field;
      const target = card?.querySelector(`[data-control="${control}"]`);
      (target?.matches('input') ? target : target?.querySelector('input'))?.focus();
      setError(issue.message);
      return;
    }

    const payloadItems = items.map(item => ({
      ...item,
      mrp: Number(item.expiryGroups?.[0]?.mrp || item.mrp) || 0,
      expiryDate: item.expiryGroups?.[0]?.expiryDate || item.expiryDate || ''
    }));

    setIsSubmitting(true);
    try {
      const res = await directSpotPurchase({
        supplierId,
        supplierName: currentSupplier?.name || 'Spot Supplier',
        supplierGstin: currentSupplier?.gstin || '',
        invoiceNumber: invoiceNumber.trim(),
        notes,
        operationId: operationId.current,
        items: payloadItems
      });

      if (res.success) {
        completed.current=true;
        publishAction(res.message || 'Spot purchase recorded successfully.');
        onClose();
      } else {
        setError(res.message || 'Failed to complete direct stock intake.');
      }
    } catch (err) {
      setError(userErrorMessage(err, 'Error processing spot purchase.'));
    } finally {
      if(!completed.current)setIsSubmitting(false);
    }
  }

  return (
    <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in">
      <div
        ref={modalRef} aria-busy={isSubmitting}
        className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 spot-purchase-header bg-amber-50/75">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-base">{"\n              "}<Icon name="zap" />{"\n            "}</div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Direct / Spot Purchase (Express Inward)</h3>
              <p className="text-[11px] text-slate-600">
                Immediately record delivery for daily perishables (milk, bread, farm produce) without prior PO.
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        <form id={formId} noValidate onSubmit={handleSubmit} className="receipt-entry p-5 space-y-4 overflow-y-auto flex-1 min-h-0 text-xs">
          {notice && <div role="alert" className="form-validation-error feedback-error"><Icon name="alert" />{" "}{notice}</div>}
          {success && <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium"><Icon name="check" />{" "}{success}</div>}

          {/* Supplier & Bill info (GRN-style compact bar) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Supplier <span className="text-rose-500">*</span></label>
              <Select ref={supplierRef} required aria-label="Supplier"
                value={supplierId}
                onChange={e => { setSupplierId(e.target.value); setItems([]); setError(''); }}
                onSelectAndNext={() => billRef.current?.focus()}
                className="form-select w-full"
              >
                <option value="" disabled>Select supplier...</option>
                {activeSuppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </div>
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Vendor Bill / Challan # <span className="text-rose-500">*</span></label>
              <Input identifier="invoice"
                ref={billRef}
                onKeyDown={event=>nextOnEnter(remarksRef)(event)}
                type="text"
                required
                placeholder="e.g. MILK-BILL-0941"
                value={invoiceNumber}
                onChange={e => { setInvoiceNumber(e.target.value); setError(''); }}
                className="w-full font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Receiving Remarks</label>
              <Input maxLength={250}
                ref={remarksRef}
                onKeyDown={event=>nextOnEnter(searchRef)(event)}
                type="text"
                placeholder="e.g. Direct morning delivery"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="w-full"
              />
            </div>
          </div>

          {/* Item Search */}
          <div className="space-y-1">
            <label className="font-bold text-slate-800">Add Items to Direct Inward <span className="text-rose-500">*</span></label>
            <div className="relative">
              <ProductMultiSelect inputRef={searchRef} label="Search supplier products"
                disabled={!supplierId || isSubmitting} products={availableProducts}
                selectedIds={items.map(item => item.productId)}
                onToggle={product => items.some(item => item.productId === product.id)
                  ? handleRemoveItem(product.id) : handleAddProduct(product)}
                onDone={() => modalRef.current?.querySelector('article input')?.focus()} />
            </div>
          </div>

          {/* GRN-Style Inspection Cards */}
          <section className="space-y-3" aria-label="Spot purchase items">
            {items.length === 0 ? (
              <div className="border border-slate-200 rounded-xl p-8 text-center text-slate-400">
                Search and add items to credit to inventory immediately.
              </div>
            ) : (
              items.map(item => {
                const groups = item.expiryGroups || [emptyReceiptGroup()];
                const assigned = groups.reduce((s, g) => s + (Number(g.quantity) || 0), 0);
                const qty = Number(item.quantity) || 0;
                const unassigned = Math.max(0, qty - assigned);
                const canAddGroup = (unassigned > 0 || (assigned === qty && groups.some(g => Number(g.quantity) > 1))) && groups.every(g => Number(g.quantity) > 0) && groups.length < qty;

                return (
                  <article key={item.productId} className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-2.5 flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 pt-0.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <h5 className="font-bold text-slate-900">{item.productName}</h5>
                          <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
                            Subtotal: ₹{((Number(item.quantity) || 0) * (Number(item.unitCost) || 0)).toFixed(2)}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 font-mono mt-1">{item.barcode || item.sku || 'No SKU'}</p>
                      </div>

                      <div className="flex flex-wrap items-start gap-3">
                        <label className="grn-quantity-field">
                          <span className="block font-semibold text-emerald-800">Inward qty <span className="text-rose-500">*</span></span>
                          <NumberInput
                            ref={bindControl(item.productId, 'inwardQty')}
                            onKeyDown={advanceTo(item.productId, 'cost')}
                            min="1"
                            required
                            disabled={isSubmitting}
                            hideErrorMessage data-control="quantity"
                            value={item.quantity}
                            onChange={e => handleItemChange(item.productId, 'quantity', e.target.value)}
                            className="text-center font-bold"
                            style={{ width: '6rem' }}
                          />
                        </label>
                        <label className="grn-quantity-field">
                          <span className="block font-semibold text-slate-700 whitespace-nowrap">Purchase cost (₹) <span className="text-rose-500">*</span></span>
                          <NumberInput
                            ref={bindControl(item.productId, 'cost')}
                            onKeyDown={advanceTo(item.productId, 'batchQty')}
                            min="0.01"
                            required
                            step="0.01"
                            disabled={isSubmitting}
                            hideErrorMessage data-control="unitCost"
                            value={item.unitCost}
                            onChange={e => handleItemChange(item.productId, 'unitCost', e.target.value)}
                            className="text-center font-semibold"
                            style={{ width: '8.5rem' }}
                          />
                        </label>
                        <div className="pt-5">
                          <Button
                            variant="danger"
                            size="small"
                            disabled={isSubmitting}
                            onClick={() => handleRemoveItem(item.productId)}
                            aria-label={`Remove ${item.productName}`}
                          >
                            <Icon name="trash" />
                          </Button>
                        </div>
                      </div>
                    </div>

                    <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/50 space-y-1.5">
                      <h4 className="text-xs font-semibold text-slate-800">Batch details</h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="text-[10px] uppercase tracking-wide text-slate-500">
                              <th className="py-1.5 pr-2 w-8 font-medium">#</th>
                              <th className="py-1.5 px-2 w-28 font-medium">Batch qty <span className="text-rose-500">*</span></th>
                              <th className="py-1.5 px-2 w-28 font-medium">MRP (₹) <span className="text-rose-500">*</span></th>
                              <th className="py-1.5 px-2 font-medium">Expiry date <span className="text-rose-500">*</span></th>
                              <th className="w-10"><span className="sr-only">Remove</span></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70">
                            {groups.map((group, index) => (
                              <tr key={index}>
                                <td className="py-1.5 pr-2 text-slate-400 tabular-nums">{index + 1}</td>
                                <td className="py-1.5 px-2">
                                  <NumberInput
                                    ref={bindControl(item.productId, 'batchQty', index)}
                                    onKeyDown={advanceTo(item.productId, 'mrp', index)}
                                    aria-label={`Batch ${index + 1} quantity for ${item.productName}`}
                                    min="1"
                                    required
                                    hideErrorMessage data-control={`expiryGroupQuantity-${index}`}
                                    disabled={isSubmitting || qty <= 0}
                                    value={group.quantity}
                                    onChange={e => changeExpiry(item.productId, index, 'quantity', e.target.value)}
                                    className="grn-compact-input w-24"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <NumberInput
                                    ref={bindControl(item.productId, 'mrp', index)}
                                    onKeyDown={advanceTo(item.productId, 'expiry', index)}
                                    aria-label={`Batch ${index + 1} MRP for ${item.productName}`}
                                    min="0.01"
                                    required
                                    step="0.01"
                                    disabled={isSubmitting || qty <= 0}
                                    hideErrorMessage data-control={`expiryGroupMrp-${index}`}
                                    max={grnMrpMaximum(item.unitCost) || undefined}
                                    value={group.mrp ?? ''}
                                    onChange={e => changeExpiry(item.productId, index, 'mrp', e.target.value)}
                                    className="grn-compact-input w-24"
                                  />
                                </td>
                                <td className="py-1.5 px-2" data-control={`expiryGroupDate-${index}`}>
                                  <DatePicker
                                    ref={bindControl(item.productId, 'expiry', index)}
                                    native required
                                    keyboardNavigation
                                    onSelectNext={() => focusAfterExpiry(item, index)}
                                    min={deviceToday}
                                    disabled={isSubmitting || qty <= 0}
                                    ariaLabel={`Batch ${index + 1} expiry date for ${item.productName}`}
                                    value={group.expiryDate}
                                    onChange={e => changeExpiry(item.productId, index, 'expiryDate', e.target.value)}
                                  />
                                </td>
                                <td className="py-1.5 text-right">
                                  <Button
                                    variant="danger"
                                    size="small"
                                    disabled={isSubmitting || groups.length === 1}
                                    aria-label={`Remove batch ${index + 1} for ${item.productName}`}
                                    onClick={() => removeExpiryGroup(item.productId, index)}
                                  >
                                    <Icon name="trash" />
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
                        <Button ref={bindControl(item.productId, 'addBatch')} variant="secondary" size="small" disabled={isSubmitting || !canAddGroup} onClick={() => addExpiryGroup(item)}>
                          <Icon name="plus" /> Add another batch
                        </Button>
                        <p className="text-[11px] text-slate-500">Split inward units when MRP or expiry differs.</p>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </section>

        </form>
          <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/75 shrink-0 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Total Inward Units</span>
                <span className="text-sm font-bold text-emerald-700">+{totalQty} Units to Live Stock</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Total Purchase Amount</span>
                <span className="text-sm font-bold text-amber-800">₹{totalCost.toFixed(2)}</span>
              </div>
            </div>

            <Button
              ref={submitRef}
              type="submit"
              form={formId}
              disabled={isSubmitting || items.length === 0}
              variant="primary"
            >
              {isSubmitting ? 'Inwarding...' : <><Icon name="zap" />{" Credit Live Stock Immediately"}</>}
            </Button>
          </div>
      </div>
    </div>
    </ModalPortal>
  );
}
