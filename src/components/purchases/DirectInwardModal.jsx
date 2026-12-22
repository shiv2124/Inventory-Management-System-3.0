import Form from '../ui/Form';
import { publishAction } from '../../hooks/actionFeedback';
import { emptyReceiptGroup } from '../../utils/grnDraft';
import { purchaseUnitCost, purchaseCostIssue } from '../../utils/purchaseCost';
import { needsMrpConfirmation, receiptMrpIssue } from '../../../functions/purchaseCost';
import Button from '../ui/Button';
import NumberInput from '../ui/NumberInput';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import Select from '../ui/Select';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
import { DatePicker } from '../ui/DatePicker';
// src/components/purchases/DirectInwardModal.jsx
import { useState, useEffect, useRef, useId } from 'react';
import CustomSelect from '../common/CustomSelect';
import { useData } from '../../context/DataContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import useDeviceDate from '../../hooks/useDeviceDate';

export default function DirectInwardModal({ isOpen, onClose }) {
  const { suppliers, products, directSpotPurchase } = useData();
  const deviceToday = useDeviceDate();
  const modalRef = useRef(null);
  const supplierRef = useRef(null), billRef = useRef(null), dateRef = useRef(null), remarksRef = useRef(null), searchRef = useRef(null);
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
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([]);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const completed=useRef(false);

  useEffect(() => {
    if (isOpen) {
      completed.current=false;setIsSubmitting(false);
      operationId.current = crypto.randomUUID();
      setSupplierId('');
      setInvoiceNumber('');
      setInvoiceDate(deviceToday);
      setNotes('');
      setItems([]);
      setError('');
      setSuccess('');
    }
  }, [isOpen, deviceToday]);

  useEffect(() => {
    if (isOpen && !supplierId) {
      const firstActive = suppliers.find(s => s.status === 'ACTIVE');
      if (firstActive) {
        setSupplierId(firstActive.id);
      }
    }
  }, [isOpen, supplierId, suppliers]);

  if (!isOpen) return null;

  const currentSupplier = suppliers.find(s => s.id === supplierId);

  // Available products
  const availableProducts = products.filter(p => {
    if(p.status !== 'ACTIVE' || !currentSupplier?.productIds?.includes(p.id))return false;
    const notInList = !items.some(i => i.productId === p.id);
    if (!notInList) return false;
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
    setItems(prev =>
      prev.map(i => {
        if (i.productId !== productId) return i;
        if (field === 'quantity') {
          const num = value === '' ? '' : Math.max(0, parseInt(value, 10) || 0);
          const qty = Number(num) || 0;
          const groups = i.expiryGroups || [emptyReceiptGroup()];
          const nextGroups = qty === 0
            ? [{ ...emptyReceiptGroup(), mrp: groups[0]?.mrp ?? '', expiryDate: groups[0]?.expiryDate || '' }]
            : groups.length <= 1
              ? [{ quantity: qty, expiryDate: groups[0]?.expiryDate || '', mrp: groups[0]?.mrp ?? '' }]
              : groups;
          return { ...i, quantity: num, expiryGroups: nextGroups };
        }
        return { ...i, [field]: value, ...(field === 'unitCost' ? {expiryGroups:(i.expiryGroups || []).map(g => ({...g, mrpConfirmed:false}))} : {}) };
      })
    );
  }

  function changeExpiry(productId, index, field, value) {
    setError('');
    setItems(prev =>
      prev.map(i => {
        if (i.productId !== productId) return i;
        const groups = (i.expiryGroups || []).map((g, idx) => idx === index ? { ...g, [field]: value, ...(field === 'mrp' ? {mrpConfirmed:false} : {}) } : g);
        return {
          ...i,
          expiryGroups: groups,
          mrp: groups[0]?.mrp ?? i.mrp,
          expiryDate: groups[0]?.expiryDate || ''
        };
      })
    );
  }

  function addExpiryGroup(item) {
    const groups = item.expiryGroups || [];
    const assigned = groups.reduce((sum, g) => sum + (Number(g.quantity) || 0), 0);
    const qty = Number(item.quantity) || 0;
    const nextQty = Math.max(1, qty - assigned);
    setItems(prev =>
      prev.map(i => i.productId === item.productId
        ? { ...i, expiryGroups: [...groups, { quantity: assigned < qty ? nextQty : '', mrp: groups[0]?.mrp ?? '', expiryDate: '' }] }
        : i)
    );
  }

  function removeExpiryGroup(productId, index) {
    setItems(prev =>
      prev.map(i => {
        if (i.productId !== productId) return i;
        const groups = (i.expiryGroups || []).filter((_, idx) => idx !== index);
        return {
          ...i,
          expiryGroups: groups.length ? groups : [emptyReceiptGroup()],
          mrp: groups[0]?.mrp ?? i.mrp,
          expiryDate: groups[0]?.expiryDate || ''
        };
      })
    );
  }

  function expiryGroupError(item) {
    const qty = Number(item.quantity) || 0;
    if (qty <= 0) return '';
    const groups = item.expiryGroups || [];
    if (groups.some(g => !Number.isSafeInteger(Number(g.quantity)) || Number(g.quantity) <= 0) || groups.reduce((s, g) => s + (Number(g.quantity) || 0), 0) !== qty) {
      return 'Batch quantities must add up to the inward quantity.';
    }
    if (groups.some(g => !Number.isFinite(Number(g.mrp)) || Number(g.mrp) <= 0)) {
      return 'Enter the printed MRP for every inward batch.';
    }
    for (const group of groups) {
      const issue = receiptMrpIssue(group.mrp, item.unitCost, group.mrpConfirmed);
      if (issue) return issue;
    }
    if (groups.some(g => !/^\d{4}-\d{2}-\d{2}$/.test(g.expiryDate || '') || !Number.isFinite(Date.parse(g.expiryDate)) || new Date(g.expiryDate+'T00:00:00Z').toISOString().slice(0,10) !== g.expiryDate || g.expiryDate < deviceToday)) return 'Enter a valid expiry date today or later for every batch.';
    return '';
  }

  function handleRemoveItem(productId) {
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
      setError('Please select a supplier.');
      return;
    }

    if (!invoiceNumber.trim()) {
      setError('Supplier Delivery Bill / Invoice # is required.');
      return;
    }

    if (items.length === 0) {
      setError('Please add at least 1 product item to inward.');
      return;
    }
    if(items.some(i=>!Number.isSafeInteger(Number(i.quantity))||Number(i.quantity)<=0||Number(i.quantity)>100000)){setError('Every quantity must be a whole number between 1 and 100000.');return;}
    const badCost=items.find(item=>purchaseCostIssue(item.unitCost));
    if(badCost){setError(`${badCost.productName}: ${purchaseCostIssue(badCost.unitCost)}`);return;}
    const badBatch = items.find(item => expiryGroupError(item));
    if (badBatch) { setError(`${badBatch.productName}: ${expiryGroupError(badBatch)}`); return; }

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
        invoiceDate,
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
      setError(err.message || 'Error processing spot purchase.');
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
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-amber-50/75">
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

        <Form id={formId} noValidate onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0 text-xs">
          {error && <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium"><Icon name="alert" />{" "}{error}</div>}
          {success && <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium"><Icon name="check" />{" "}{success}</div>}

          {/* Supplier & Bill info (GRN-style compact bar) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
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
              <Input maxLength={40}
                ref={billRef}
                onKeyDown={nextOnEnter(dateRef)}
                type="text"
                required
                placeholder="e.g. MILK-BILL-0941"
                value={invoiceNumber}
                onChange={e => { setInvoiceNumber(e.target.value); setError(''); }}
                className="w-full font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Receipt Date <span className="text-rose-500">*</span></label>
              <DatePicker
                ref={dateRef} native keyboardNavigation required onSelectNext={() => remarksRef.current?.focus()}
                value={invoiceDate}
                onChange={e => setInvoiceDate(e.target.value)}
                ariaLabel="Receipt date"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Receiving Remarks</label>
              <Input maxLength={250}
                ref={remarksRef}
                onKeyDown={nextOnEnter(searchRef)}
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
            <label className="font-bold text-slate-800">Add Items to Direct Inward *</label>
            <div className="relative">
              <CustomSelect ref={searchRef} searchable menuPlacement="floating"
                ariaLabel="Search supplier products" placeholder="Search products by name, SKU or barcode..."
                className="w-full" disabled={!supplierId || isSubmitting} value=""
                options={availableProducts.map(p => ({ value: p.id, label: [p.name, p.sku, p.barcode].filter(Boolean).join(' · ') }))}
                onChange={id => { const product = availableProducts.find(p => p.id === id); if (product) handleAddProduct(product); }}
                onSelectAndNext={() => searchRef.current?.focus()}
              />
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
                const costError = item.unitCost === '' ? '' : purchaseCostIssue(item.unitCost);
                const batchIssue = expiryGroupError(item);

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
                          <span className="block font-semibold text-emerald-800">Inward qty *</span>
                          <NumberInput
                            min="1"
                            required
                            disabled={isSubmitting}
                            reserveErrorSpace
                            value={item.quantity}
                            onChange={e => handleItemChange(item.productId, 'quantity', e.target.value)}
                            className="text-center font-bold"
                            style={{ width: '6rem' }}
                          />
                        </label>
                        <label className="grn-quantity-field">
                          <span className="block font-semibold text-slate-700">Unit cost (₹) *</span>
                          <NumberInput
                            min="0.01"
                            required
                            step="0.01"
                            disabled={isSubmitting}
                            reserveErrorSpace
                            value={item.unitCost}
                            error={costError}
                            onChange={e => handleItemChange(item.productId, 'unitCost', e.target.value)}
                            className="text-center font-semibold"
                            style={{ width: '6rem' }}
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
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="text-[10px] uppercase tracking-wide text-slate-500">
                              <th className="py-1.5 pr-2 w-8 font-medium">#</th>
                              <th className="py-1.5 px-2 w-28 font-medium">Quantity *</th>
                              <th className="py-1.5 px-2 w-28 font-medium">Printed MRP (₹) *</th>
                              <th className="py-1.5 px-2 font-medium">Expiry date *</th>
                              <th className="w-10"><span className="sr-only">Remove</span></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70">
                            {groups.map((group, index) => (
                              <tr key={index}>
                                <td className="py-1.5 pr-2 text-slate-400 tabular-nums">{index + 1}</td>
                                <td className="py-1.5 px-2">
                                  <NumberInput
                                    aria-label={`Batch ${index + 1} quantity for ${item.productName}`}
                                    min="1"
                                    required
                                    max={qty || 0}
                                    disabled={isSubmitting}
                                    value={group.quantity}
                                    onChange={e => changeExpiry(item.productId, index, 'quantity', e.target.value)}
                                    className="grn-compact-input w-24"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <NumberInput
                                    aria-label={`Batch ${index + 1} printed MRP for ${item.productName}`}
                                    min="0.01"
                                    required
                                    step="0.01"
                                    disabled={isSubmitting}
                                    value={group.mrp ?? ''}
                                    onChange={e => changeExpiry(item.productId, index, 'mrp', e.target.value)}
                                    className="grn-compact-input w-24"
                                  />
                                  {needsMrpConfirmation(group.mrp, item.unitCost) && <label className="flex items-start gap-1 text-amber-700 mt-1">
                                    <input type="checkbox" checked={group.mrpConfirmed === true} onChange={e => changeExpiry(item.productId, index, 'mrpConfirmed', e.target.checked)} />
                                    Confirm unusually high MRP
                                  </label>}
                                  {group.mrp !== '' && item.unitCost !== '' && receiptMrpIssue(group.mrp,item.unitCost,group.mrpConfirmed) && <p className="field-error">{receiptMrpIssue(group.mrp,item.unitCost,group.mrpConfirmed)}</p>}
                                </td>
                                <td className="py-1.5 px-2">
                                  <DatePicker
                                    native required
                                    min={deviceToday}
                                    disabled={isSubmitting}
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
                        <Button variant="secondary" size="small" disabled={isSubmitting || !canAddGroup} onClick={() => addExpiryGroup(item)}>
                          <Icon name="plus" /> Add another row
                        </Button>
                        <p className="text-[11px] text-slate-500">Split inward units when printed MRP or expiry differs.</p>
                      </div>
                      {batchIssue && <p role="alert" className="field-error">{batchIssue}</p>}
                    </div>
                  </article>
                );
              })
            )}
          </section>

        </Form>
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
