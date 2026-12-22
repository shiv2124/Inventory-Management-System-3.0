import { finishAction } from '../../hooks/actionFeedback';
import Form from '../ui/Form';
import { emptyReceiptGroup, receiptItemsForValidation } from '../../utils/grnDraft';
import { grnEntryIssue } from '../../utils/grnValidation';
import { needsMrpConfirmation, receiptMrpIssue } from '../../../functions/purchaseCost';
import Button from '../ui/Button';
import NumberInput from '../ui/NumberInput';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
import { DatePicker } from '../ui/DatePicker';
// src/components/purchases/ReceiveGRNModal.jsx
import { useState, useEffect, useLayoutEffect, useRef, useId } from 'react';
import { useData } from '../../context/DataContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import useDeviceDate from '../../hooks/useDeviceDate';

export default function ReceiveGRNModal({ isOpen, onClose, onRecorded, onSaved, targetPO = null }) {
  const { submitGRNEntry } = useData();
  const deviceToday = useDeviceDate();
  const modalRef = useRef(null);
  const formId = useId();
  useModalFocusTrap(isOpen, onClose, modalRef);

  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(deviceToday);
  const [notes, setNotes] = useState('');
  const [receivedItems, setReceivedItems] = useState([]);

  const fieldRefs = useRef({});
  const errorRef = useRef(null);
  const submitRef = useRef(null);
  const notesRef = useRef(null);
  const operationId = useRef(crypto.randomUUID());
  const [fieldIssue, setFieldIssue] = useState(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useLayoutEffect(() => {
    if (!error || isSubmitting) return;
    let key = fieldIssue?.productId ? `${fieldIssue.productId}-${fieldIssue.field}` : fieldIssue?.field;
    if(fieldIssue?.field==='expiryGroups'){
      const item=receivedItems.find(line=>line.productId===fieldIssue.productId);
      const groups=item?.expiryGroups||[];
      let index=-1,field='';
      if(/printed MRP/i.test(fieldIssue.message)){index=groups.findIndex(group=>!Number.isFinite(Number(group.mrp))||Number(group.mrp)<=0);field='Mrp';}
      else if(/expiry date/i.test(fieldIssue.message)){index=groups.findIndex(group=>!group.expiryDate||!/^\d{4}-\d{2}-\d{2}$/.test(group.expiryDate)||group.expiryDate<deviceToday);field='Date';}
      else if(/expiry.group quantities/i.test(fieldIssue.message)){key=`${fieldIssue.productId}-receivedQty`;}
      else {index=groups.findIndex(group=>!Number.isSafeInteger(Number(group.quantity))||Number(group.quantity)<=0);field='Quantity';}
      if(index>=0&&field)key=`${fieldIssue.productId}-expiryGroup${field}-${index}`;
    }
    const input = fieldRefs.current[key] || errorRef.current;
    input?.focus?.(); input?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [error, fieldIssue, isSubmitting, receivedItems, deviceToday]);
  const fieldError = (field, productId) => {
    if (fieldIssue?.field === field && fieldIssue?.productId === productId) return fieldIssue.message;
    const item = receivedItems.find(line => line.productId === productId);
    if (!item) return '';
    const accepted = Number(item.receivedQty) || 0, damaged = Number(item.damagedQty) || 0;
    if (field === 'receivedQty' && accepted + damaged > Number(item.remainingQty)) return `Accepted plus damaged quantity cannot exceed ${item.remainingQty} outstanding units.`;
    if (field === 'damagedQty' && accepted + damaged > Number(item.remainingQty)) return `Accepted plus damaged quantity cannot exceed ${item.remainingQty} outstanding units.`;
    if (field === 'expiryGroups' && accepted > 0) {
      const groups = item.expiryGroups || [];
      if (groups.some(group => !Number.isSafeInteger(Number(group.quantity)) || Number(group.quantity) <= 0) || groups.reduce((sum, group) => sum + (Number(group.quantity) || 0), 0) !== accepted) return 'Batch quantities must add up to the accepted quantity.';
      if (groups.some(group => !Number.isFinite(Number(group.mrp)) || Number(group.mrp) <= 0)) return 'Enter the printed MRP for every accepted batch.';
    }
    return '';
  };
  const clearIssue = () => { setFieldIssue(null); setError(''); };

  // Initialize items when PO is loaded — start at 0 so receiver counts physically!
  useEffect(() => {
    if (targetPO && isOpen) {
      operationId.current = crypto.randomUUID();
      setInvoiceNumber('');
      setInvoiceDate(deviceToday);
      setNotes('');
      setError('');
      setFieldIssue(null);

      const initialList = (targetPO.items || []).map(item => {
        const remaining = Math.max(0, (Number(item.orderQty) || 0) - (Number(item.receivedQty) || 0));
        return {
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          barcode: item.barcode,
          orderQty: Number(item.orderQty) || 0,
          previouslyReceived: Number(item.receivedQty) || 0,
          remainingQty: remaining,
          receivedQty: '', // Blank avoids a leading zero while typing.
          damagedQty: '',
          unitCost: Number(item.unitCost) || 0, // Locked to PO cost
          mrp: item.mrp, sellingPrice: item.sellingPrice,
          expiryGroups: [emptyReceiptGroup()]
        };
      });

      setReceivedItems(initialList);
    }
  }, [targetPO?.id, isOpen, deviceToday]);

  if (!isOpen || !targetPO) return null;

  function handleItemChange(productId, field, value) {
    clearIssue();
    setReceivedItems(prev =>
      prev.map(item => {
        if (item.productId !== productId || item.remainingQty <= 0) return item;
        if (field === 'receivedQty' || field === 'damagedQty') {
          const num = value === '' ? '' : Math.max(0, parseInt(value, 10) || 0);
          const accepted = Number(num) || 0;
          return { ...item, [field]: num, ...(field === 'receivedQty' ? { expiryGroups: accepted === 0 ? [{ ...emptyReceiptGroup(), mrp:item.expiryGroups[0]?.mrp ?? '', expiryDate:item.expiryGroups[0]?.expiryDate || '' }] : item.expiryGroups.length <= 1 ? [{ quantity: accepted, expiryDate: item.expiryGroups[0]?.expiryDate || '', mrp: item.expiryGroups[0]?.mrp ?? '' }] : item.expiryGroups } : {}) };
        }
        return { ...item, [field]: value };
      })
    );
  }

  function changeExpiry(productId, index, field, value) {
    const item = receivedItems.find(line => line.productId === productId);
    handleItemChange(productId, 'expiryGroups', item.expiryGroups.map((group, i) => i === index ? { ...group, [field]: value, ...(field === 'mrp' ? { mrpConfirmed: false } : {}) } : group));
  }

  function addExpiryGroup(item) {
    const groups = item.expiryGroups.map(group => ({ ...group }));
    const assigned = groups.reduce((sum, group) => sum + (Number(group.quantity) || 0), 0);
    const remaining = Number(item.receivedQty) - assigned;
    if (remaining > 0) groups.push({ quantity: remaining, expiryDate: '', mrp: item.expiryGroups[0]?.mrp ?? '' });
    else {
      const split = groups.findLast(group => Number(group.quantity) > 1);
      if (!split || remaining !== 0) return;
      split.quantity = Number(split.quantity) - 1;
      groups.push({ quantity: 1, expiryDate: '', mrp: split.mrp ?? '' });
    }
    handleItemChange(item.productId, 'expiryGroups', groups);
  }

  const pendingItems = receivedItems.filter(item => item.remainingQty > 0);
  const totalAcceptedNow = pendingItems.reduce((sum, i) => sum + (Number(i.receivedQty) || 0), 0);
  const totalDamagedNow = pendingItems.reduce((sum, i) => sum + (Number(i.damagedQty) || 0), 0);
  function focusFirstAccepted(){if(pendingItems[0])fieldRefs.current[`${pendingItems[0].productId}-receivedQty`]?.focus();else submitRef.current?.focus();}
  function focusNextExpiry(productId,index){
    const itemIndex=pendingItems.findIndex(line=>line.productId===productId),item=pendingItems[itemIndex];
    if(item?.expiryGroups?.[index+1]){fieldRefs.current[`${productId}-expiryGroupQuantity-${index+1}`]?.focus();return;}
    const nextItem=pendingItems[itemIndex+1];
    if(nextItem)fieldRefs.current[`${nextItem.productId}-receivedQty`]?.focus();else submitRef.current?.focus();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');

    setFieldIssue(null);
    const issue = grnEntryIssue({ invoiceNumber, invoiceDate, receivedItems: receiptItemsForValidation(pendingItems) }) || (invoiceDate < deviceToday ? { field: 'invoiceDate', message: 'Invoice date cannot be before today.' } : null);
    if (issue) { setFieldIssue(issue); setError(issue.message); return; }

    setIsSubmitting(true);
    try {
      const res = await submitGRNEntry({
        operationId: operationId.current,
        poId: targetPO.id,
        poNumber: targetPO.poNumber,
        supplierId: targetPO.supplierId,
        supplierName: targetPO.supplierName,
        invoiceNumber: invoiceNumber.trim(),
        invoiceDate,
        notes,
        receivedItems: receiptItemsForValidation(pendingItems).filter(i => i.receivedQty > 0 || i.damagedQty > 0)
      });

      if (res.success) {
        const result = { ...res, message: 'GRN recorded successfully.', item: res.item || (res.grnId ? { id: res.grnId } : undefined) };
        if (onSaved) onSaved(result);
        else if (onRecorded) onRecorded(result);
        else { finishAction({ message: result.message, onClose, item: result.item }); return; }
        onClose();
      } else {
        setError(res.message || 'Failed to submit GRN entry.');
      }
    } catch (err) {
      setError(err.message || 'Error submitting goods receipt.');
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
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-base">{"\n              "}<Icon name="truck" />{"\n            "}</div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Record Arrived Delivery (GRN) — {targetPO.poNumber}
              </h3>
              <p className="text-[11px] text-slate-500">
                Record delivered quantities and expiry dates.
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        {/* Body */}
        <Form id={formId} noValidate onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0 text-xs">
          {error && (
            <div id="grn-validation-error" ref={errorRef} tabIndex={-1} role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">{"\n              "}<Icon name="alert" />{" "}{error}
            </div>
          )}


          {/* Section 1: Supplier Bill Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
            <div>
              <label htmlFor="grn-invoice-number" className="block text-slate-700 font-semibold mb-1">
                Distributor Invoice # <span className="text-rose-500">*</span>
              </label>
              <Input maxLength={40}
                type="text"
                required
                id="grn-invoice-number"
                ref={node => { fieldRefs.current.invoiceNumber = node; }}
                onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();fieldRefs.current.invoiceDate?.focus();}}}
                aria-invalid={!!fieldError('invoiceNumber')}
                aria-describedby={fieldError('invoiceNumber') ? 'grn-validation-error' : undefined}
                placeholder="e.g. INV-98412"
                value={invoiceNumber}
                onChange={e => { setInvoiceNumber(e.target.value); clearIssue(); }}
                className={'w-full font-mono' + (fieldError('invoiceNumber') ? ' border-rose-500 bg-rose-50' : '')}
              />
            </div>

            <div>
              <label htmlFor="grn-invoice-date" className="block text-slate-700 font-semibold mb-1">
                Invoice Date <span className="text-rose-500">*</span>
              </label>
              <DatePicker
                native
                keyboardNavigation
                required
                id="grn-invoice-date"
                ref={node => { fieldRefs.current.invoiceDate = node; }}
                onSelectNext={()=>notesRef.current?.focus()}
                aria-invalid={!!fieldError('invoiceDate')}
                aria-describedby={fieldError('invoiceDate') ? 'grn-validation-error' : undefined}
                ariaLabel="Invoice date"
                value={invoiceDate}
                min={deviceToday}
                className={'w-full' + (fieldError('invoiceDate') ? ' grn-invalid-date' : '')}
                onChange={e => { setInvoiceDate(e.target.value); clearIssue(); }}
                ariaLabel="Invoice date"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Receiving Remarks / Mismatch Notes
              </label>
              <Input maxLength={250}
                ref={notesRef}
                type="text"
                placeholder="e.g. 1 carton dented in transit"
                onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();focusFirstAccepted();}}}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="w-full"
              />
            </div>
          </div>

          <section className="space-y-3" aria-label="Physical delivery inspection">
            <h4 className="font-bold text-slate-800">Physical Delivery Inspection ({pendingItems.length} {pendingItems.length === 1 ? 'Product' : 'Products'})</h4>
            {pendingItems.map(item => {
              const assigned = item.expiryGroups.reduce((sum, group) => sum + (Number(group.quantity) || 0), 0);
              const unassigned = Math.max(0, Number(item.receivedQty) - assigned);
              const canAddGroup = (unassigned > 0 || assigned === Number(item.receivedQty) && item.expiryGroups.some(group => Number(group.quantity) > 1)) && item.expiryGroups.every(group => Number(group.quantity) > 0) && item.expiryGroups.length < Number(item.receivedQty);
              return <article key={item.productId} className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h5 className="font-bold text-slate-900">{item.productName}</h5><span className="text-sm text-slate-600"><strong className="font-semibold tabular-nums">{item.remainingQty}</strong> pending / <strong className="font-semibold tabular-nums">{item.orderQty}</strong> ordered</span></div>
                    <p className="text-[10px] text-slate-400 font-mono mt-1">{item.barcode || item.sku || 'No SKU'}</p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <label className="grn-quantity-field"><span className="block font-semibold text-emerald-800">Accepted qty</span>
                      <NumberInput min="0" disabled={isSubmitting} ref={node => { fieldRefs.current[`${item.productId}-receivedQty`] = node; }} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();fieldRefs.current[`${item.productId}-damagedQty`]?.focus();}}} aria-label={'Accepted quantity for ' + item.productName} error={fieldError('receivedQty', item.productId)} hideErrorMessage onValidationError={message => { setFieldIssue({ field: 'receivedQty', productId: item.productId, message }); setError(message); }} value={item.receivedQty} onChange={e => handleItemChange(item.productId, 'receivedQty', e.target.value)} className="text-center font-bold" style={{ width: '6rem' }} />
                    </label>
                    <label className="grn-quantity-field"><span className="block font-semibold text-rose-700">Damaged qty</span>
                      <NumberInput min="0" disabled={isSubmitting} ref={node => { fieldRefs.current[`${item.productId}-damagedQty`] = node; }} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();fieldRefs.current[`${item.productId}-expiryGroupQuantity-0`]?.focus();}}} aria-label={'Damaged quantity for ' + item.productName} error={fieldError('damagedQty', item.productId)} hideErrorMessage onValidationError={message => { setFieldIssue({ field: 'damagedQty', productId: item.productId, message }); setError(message); }} value={item.damagedQty} onChange={e => handleItemChange(item.productId, 'damagedQty', e.target.value)} className="text-center font-bold" style={{ width: '6rem' }} />
                    </label>
                  </div>
                </div>
                {<div className="grn-expiry-groups focus:outline-none px-4 py-2 border-t border-slate-100 bg-slate-50/50 space-y-1.5" ref={node => { fieldRefs.current[`${item.productId}-expiryGroups`] = node; }} tabIndex={-1}>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead><tr className="text-[10px] uppercase tracking-wide text-slate-500"><th className="py-1.5 pr-2 w-8 font-medium">#</th><th className="py-1.5 px-2 w-28 font-medium">Quantity</th><th className="py-1.5 px-2 w-28 font-medium">Printed MRP (₹) {Number(item.receivedQty)>0 && '*'}</th><th className="py-1.5 px-2 font-medium">Expiry date {Number(item.receivedQty)>0 && '*'}</th><th className="w-10"><span className="sr-only">Remove</span></th></tr></thead>
                      <tbody className="divide-y divide-slate-200/70">
                        {item.expiryGroups.map((group, index) => <tr key={index}>
                          <td className="py-1.5 pr-2 text-slate-400 tabular-nums">{index + 1}</td>
                          <td className="py-1.5 px-2"><NumberInput aria-label={`Expiry group ${index + 1} quantity for ${item.productName}`} ref={node => { fieldRefs.current[`${item.productId}-expiryGroupQuantity-${index}`] = node; }} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();fieldRefs.current[`${item.productId}-expiryGroupMrp-${index}`]?.focus();}}} min="1" disabled={isSubmitting} hideErrorMessage onValidationError={message => { setFieldIssue({ field: `expiryGroupQuantity-${index}`, productId: item.productId, message }); setError(message); }} value={group.quantity} onChange={e => changeExpiry(item.productId, index, 'quantity', e.target.value)} className="grn-compact-input w-24" /></td>
                          <td className="py-1.5 px-2"><NumberInput required={Number(item.receivedQty)>0} aria-label={`Expiry group ${index + 1} printed MRP for ${item.productName}`} ref={node => { fieldRefs.current[`${item.productId}-expiryGroupMrp-${index}`] = node; }} min="0.01" step="0.01" disabled={isSubmitting} hideErrorMessage onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();fieldRefs.current[`${item.productId}-expiryGroupDate-${index}`]?.focus();}}} onValidationError={message => { setFieldIssue({ field: `expiryGroupMrp-${index}`, productId: item.productId, message }); setError(message); }} value={group.mrp ?? ''} onChange={e => changeExpiry(item.productId, index, 'mrp', e.target.value)} className="grn-compact-input w-24" />
                            {needsMrpConfirmation(group.mrp, item.unitCost) && <label className="flex items-start gap-1 text-amber-700 mt-1">
                              <input type="checkbox" checked={group.mrpConfirmed === true} onChange={e => changeExpiry(item.productId, index, 'mrpConfirmed', e.target.checked)} />
                              Confirm unusually high MRP
                            </label>}
                            {Number(item.receivedQty)>0 && group.mrp !== '' && receiptMrpIssue(group.mrp,item.unitCost,group.mrpConfirmed) && <p className="field-error">{receiptMrpIssue(group.mrp,item.unitCost,group.mrpConfirmed)}</p>}
                          </td>
                          <td className="py-1.5 px-2"><DatePicker ref={node=>{fieldRefs.current[`${item.productId}-expiryGroupDate-${index}`]=node;}} native required={Number(item.receivedQty)>0} keyboardNavigation onSelectNext={()=>focusNextExpiry(item.productId,index)} min={deviceToday} disabled={isSubmitting} ariaLabel={`Expiry group ${index + 1} date for ${item.productName}`} value={group.expiryDate} onChange={e => changeExpiry(item.productId, index, 'expiryDate', e.target.value)} className="grn-expiry-date" /></td>
                          <td className="py-1.5 text-right"><Button variant="danger" size="small" disabled={isSubmitting || item.expiryGroups.length===1} aria-label={`Remove expiry group ${index + 1} for ${item.productName}`} onClick={() => handleItemChange(item.productId, 'expiryGroups', item.expiryGroups.filter((_, i) => i !== index))}><Icon name="trash" /></Button></td>
                        </tr>)}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
                    <Button variant="secondary" size="small" disabled={isSubmitting || !canAddGroup} onClick={() => addExpiryGroup(item)}><Icon name="plus" /> Add another row</Button>
                    <p className="text-[11px] text-slate-500">Split accepted units when printed MRP or expiry differs.</p>
                  </div>
                </div>}
              </article>;
            })}
            {pendingItems.length === 0 && <p className="p-4 text-center text-slate-500">All products in this PO have been fully received.</p>}
          </section>

        </Form>
          <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 bg-slate-50/75 shrink-0">
            <div className="flex items-center gap-6">
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Accepted Units</span>
                <span className="text-sm font-bold text-emerald-700">{totalAcceptedNow} Units</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Damaged Units</span>
                <span className="text-sm font-bold text-rose-600">{totalDamagedNow} Units</span>
              </div>

            </div>

            <div className="flex items-center gap-2">
              
              <Button
                ref={submitRef}
                type="submit"
                form={formId}
                disabled={isSubmitting || pendingItems.length === 0}
                variant="primary"
              >
                {isSubmitting ? 'Recording delivery...' : <><Icon name="check" />{" Record delivery & update stock"}</>}
              </Button>
            </div>
          </div>
      </div>
    </div>
    </ModalPortal>
  );
}
