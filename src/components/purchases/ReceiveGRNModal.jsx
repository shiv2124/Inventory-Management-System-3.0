import { userErrorMessage } from '../../services/userErrorMessage.js';
import { finishAction } from '../../hooks/actionFeedback';
import { emptyReceiptGroup, splitReceiptGroup, receiptItemsForValidation } from '../../utils/grnDraft';
import { grnMrpMaximum } from '../../../functions/purchaseCost';
import { grnEntryIssue, grnLineIssues } from '../../utils/grnValidation';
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
  const [notes, setNotes] = useState('');
  const [receivedItems, setReceivedItems] = useState([]);

  const fieldRefs = useRef({});
  const errorRef = useRef(null);
  const submitRef = useRef(null);
  const notesRef = useRef(null);
  const operationId = useRef(crypto.randomUUID());
  const [editedControl, setEditedControl] = useState(null);
  const [fieldIssue, setFieldIssue] = useState(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useLayoutEffect(() => {
    if (!error || isSubmitting) return;
    const field = fieldIssue?.control || fieldIssue?.field;
    const key = fieldIssue?.productId ? `${fieldIssue.productId}-${field}` : field;
    const input = fieldRefs.current[key] || errorRef.current;
    input?.focus?.(); input?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [error, fieldIssue, isSubmitting]);
  const liveIssues = receivedItems.flatMap(item => grnLineIssues(item, deviceToday));
  const currentIssue = liveIssues.find(issue => editedControl && issue.productId === editedControl.productId && (issue.control || issue.field) === editedControl.field);
  const notice = error || currentIssue?.message || liveIssues[0]?.message;
  const fieldError = (field, productId) => {
    const matches = issue => issue?.productId === productId && (issue?.control || issue?.field) === field;
    return matches(fieldIssue) ? fieldIssue.message : liveIssues.find(matches)?.message;
  };
  const clearIssue = () => { setFieldIssue(null); setError(''); };

  // Initialize items when PO is loaded — start at 0 so receiver counts physically!
  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- Snapshot the selected order on open; live updates must not overwrite counted quantities. */
  useEffect(() => {
    if (targetPO && isOpen) {
      operationId.current = crypto.randomUUID();
      setInvoiceNumber('');
      setNotes('');
      setError('');
      setFieldIssue(null);
      setEditedControl(null);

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
          damagedQty: '', missingQty: '', rejectionReason: '',
          unitCost: Number(item.unitCost) || 0, // Locked to PO cost
          mrp: item.mrp, sellingPrice: item.sellingPrice,
          expiryGroups: [emptyReceiptGroup()]
        };
      });

      setReceivedItems(initialList);
    }
  }, [targetPO?.id, isOpen]);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  if (!isOpen || !targetPO) return null;

  function handleItemChange(productId, field, value, lastBatchIndex) {
    clearIssue();
    if (field !== 'expiryGroups') setEditedControl({ productId, field });
    setReceivedItems(prev =>
      prev.map(item => {
        if (item.productId !== productId || item.remainingQty <= 0) return item;
        if (field === 'receivedQty' || field === 'damagedQty' || field === 'missingQty') {
          const num = value === '' ? '' : Math.max(0, parseInt(value, 10) || 0);
          return { ...item, [field]: num, lastQuantityField: field };
        }
        if (field === 'rejectionReason') return { ...item, rejectionReason: value };
        return { ...item, [field]: value, lastBatchIndex };
      })
    );
  }

  function changeExpiry(productId, index, field, value) {
    const item = receivedItems.find(line => line.productId === productId);
    const control = { quantity: 'Quantity', mrp: 'Mrp', expiryDate: 'Date' }[field];
    setEditedControl({ productId, field: `expiryGroup${control}-${index}` });
    const groups = item.expiryGroups.map((group, i) => i === index ? { ...group, [field]: value } : group);
    handleItemChange(productId, 'expiryGroups', groups, field === 'quantity' ? index : item.lastBatchIndex);
  }

  function addExpiryGroup(item) {
    const groups = splitReceiptGroup(item.expiryGroups, item.receivedQty);
    handleItemChange(item.productId, 'expiryGroups', groups);
    requestAnimationFrame(() => fieldRefs.current[item.productId + '-expiryGroupQuantity-' + (groups.length - 1)]?.focus());
  }

  const pendingItems = receivedItems.filter(item => item.remainingQty > 0);
  const totalAcceptedNow = pendingItems.reduce((sum, i) => sum + (Number(i.receivedQty) || 0), 0);
  const totalMissingNow = pendingItems.reduce((sum, i) => sum + Number(i.missingQty), 0);
  const totalDamagedNow = pendingItems.reduce((sum, i) => sum + (Number(i.damagedQty) || 0), 0);
  function focusFirstAccepted(){if(pendingItems[0])fieldRefs.current[`${pendingItems[0].productId}-receivedQty`]?.focus();else submitRef.current?.focus();}
  function focusNextExpiry(productId,index){
    const itemIndex=pendingItems.findIndex(line=>line.productId===productId),item=pendingItems[itemIndex];
    if(item?.expiryGroups?.[index+1]){fieldRefs.current[`${productId}-expiryGroupQuantity-${index+1}`]?.focus();return;}
    const assigned = (item?.expiryGroups || []).reduce((sum, group) => sum + (Number(group.quantity) || 0), 0);
    if (item && assigned < Number(item.receivedQty)) {
      fieldRefs.current[`${productId}-addBatch`]?.focus();
      return;
    }
    const nextItem=pendingItems[itemIndex+1];
    if(nextItem)fieldRefs.current[`${nextItem.productId}-receivedQty`]?.focus();else submitRef.current?.focus();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');

    setFieldIssue(null);
    const issue = grnEntryIssue({ invoiceNumber, receivedItems: pendingItems });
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
        notes,
        receivedItems: receiptItemsForValidation(pendingItems)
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
      setError(userErrorMessage(err, 'Error submitting goods receipt.'));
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
                Account for all pending units. Saving this receipt closes the purchase order.
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        {/* Body */}
        <form id={formId} noValidate onSubmit={handleSubmit} className="receipt-entry p-5 space-y-4 overflow-y-auto flex-1 min-h-0 text-xs">
          {notice && (
            <div id="grn-validation-error" ref={errorRef} tabIndex={-1} role="alert" className="form-validation-error feedback-error">{"\n              "}<Icon name="alert" />{" "}{notice}
            </div>
          )}


          {/* Section 1: Supplier Bill Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
            <div>
              <label htmlFor="grn-invoice-number" className="block text-slate-700 font-semibold mb-1">
                Distributor Invoice # <span className="text-rose-500">*</span>
              </label>
              <Input identifier="invoice"
                type="text"
                required
                id="grn-invoice-number"
                ref={node => { fieldRefs.current.invoiceNumber = node; }}
                onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();notesRef.current?.focus();}}}
                aria-invalid={!!fieldError('invoiceNumber')}
                aria-describedby={fieldError('invoiceNumber') ? 'grn-validation-error' : undefined}
                placeholder="e.g. INV-98412"
                value={invoiceNumber}
                onChange={e => { setInvoiceNumber(e.target.value); clearIssue(); }}
                className="w-full font-mono"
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
              const batchDisabled = isSubmitting || !(Number(item.receivedQty) > 0);
              const needsReason = Number(item.damagedQty) > 0;
              function advance(event, target) {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                if (target) fieldRefs.current[item.productId + '-' + target]?.focus();
                else if (batchDisabled) focusNextExpiry(item.productId, item.expiryGroups.length - 1);
                else fieldRefs.current[item.productId + '-expiryGroupQuantity-0']?.focus();
              }
              const canAddGroup = (unassigned > 0 || assigned === Number(item.receivedQty) && item.expiryGroups.some(group => Number(group.quantity) > 1)) && item.expiryGroups.every(group => Number(group.quantity) > 0) && item.expiryGroups.length < Number(item.receivedQty);
              return <article key={item.productId} className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h5 className="font-bold text-slate-900">{item.productName}</h5><span className="text-sm text-slate-600"><strong className="font-semibold tabular-nums">{item.remainingQty}</strong> pending / <strong className="font-semibold tabular-nums">{item.orderQty}</strong> ordered</span></div>
                    <p className="text-[10px] text-slate-400 font-mono mt-1">{item.barcode || item.sku || 'No SKU'}</p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {[
                      ['receivedQty', 'Accepted', 'text-emerald-800', 'damagedQty'],
                      ['damagedQty', 'Rejected', 'text-rose-700', 'missingQty'],
                      ['missingQty', 'Missing', 'text-amber-700', needsReason ? 'rejectionReason' : null],
                    ].map(([field, label, color, next]) => (
                      <label key={field} className="grn-quantity-field">
                        <span className={'block font-semibold ' + color}>{label} qty</span>
                        <NumberInput min="0" disabled={isSubmitting}
                          ref={node => { fieldRefs.current[item.productId + '-' + field] = node; }}
                          onKeyDown={event => advance(event, next)}
                          aria-label={label + ' quantity for ' + item.productName}
                          error={fieldError(field, item.productId)} hideErrorMessage
                          value={item[field]} onChange={e => handleItemChange(item.productId, field, e.target.value)}
                          className="text-center font-bold" style={{ width: '6rem' }} />
                      </label>
                    ))}
                  </div>
                  {needsReason && <label className="w-full">
                    <span className="block font-semibold mb-1">Rejection reason <span className="text-rose-500">*</span></span>
                    <Input required maxLength={250} disabled={isSubmitting} className="w-full"
                      aria-label={'Rejection reason for ' + item.productName} placeholder="Why were these units rejected?"
                      ref={node => { fieldRefs.current[item.productId + '-rejectionReason'] = node; }}
                      value={item.rejectionReason} onChange={e => handleItemChange(item.productId, 'rejectionReason', e.target.value)}
                      onKeyDown={event => advance(event)} />
                  </label>}
                </div>
                {<div className="grn-expiry-groups focus:outline-none px-4 py-2 border-t border-slate-100 bg-slate-50/50 space-y-1.5" ref={node => { fieldRefs.current[`${item.productId}-expiryGroups`] = node; }} tabIndex={-1}>
                  <h4 className="text-xs font-semibold text-slate-800">Batch details</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead><tr className="text-[10px] uppercase tracking-wide text-slate-500"><th className="py-1.5 pr-2 w-8 font-medium">#</th><th className="py-1.5 px-2 w-28 font-medium">Batch qty {Number(item.receivedQty)>0 && <span className="text-rose-500">*</span>}</th><th className="py-1.5 px-2 w-28 font-medium">MRP (₹) {Number(item.receivedQty)>0 && <span className="text-rose-500">*</span>}</th><th className="py-1.5 px-2 font-medium">Expiry date {Number(item.receivedQty)>0 && <span className="text-rose-500">*</span>}</th><th className="w-10"><span className="sr-only">Remove</span></th></tr></thead>
                      <tbody className="divide-y divide-slate-200/70">
                        {item.expiryGroups.map((group, index) => <tr key={index}>
                          <td className="py-1.5 pr-2 text-slate-400 tabular-nums">{index + 1}</td>
                          <td className="py-1.5 px-2"><NumberInput error={fieldError(`expiryGroupQuantity-${index}`, item.productId)} required={Number(item.receivedQty)>0} aria-label={`Batch ${index + 1} quantity for ${item.productName}`} ref={node => { fieldRefs.current[`${item.productId}-expiryGroupQuantity-${index}`] = node; }} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();fieldRefs.current[`${item.productId}-expiryGroupMrp-${index}`]?.focus();}}} min="1" disabled={batchDisabled} hideErrorMessage value={group.quantity} onChange={e => changeExpiry(item.productId, index, 'quantity', e.target.value)} className="grn-compact-input w-24" /></td>
                          <td className="py-1.5 px-2"><NumberInput error={fieldError(`expiryGroupMrp-${index}`, item.productId)} required={Number(item.receivedQty)>0} aria-label={`Batch ${index + 1} MRP for ${item.productName}`} ref={node => { fieldRefs.current[`${item.productId}-expiryGroupMrp-${index}`] = node; }} min="0.01" step="0.01" max={item.unitCost > 0 ? grnMrpMaximum(item.unitCost) : undefined} disabled={batchDisabled} hideErrorMessage onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();fieldRefs.current[`${item.productId}-expiryGroupDate-${index}`]?.focus();}}} value={group.mrp ?? ''} onChange={e => changeExpiry(item.productId, index, 'mrp', e.target.value)} className="grn-compact-input w-24" />
                          </td>
                          <td className="py-1.5 px-2"><DatePicker ref={node=>{fieldRefs.current[`${item.productId}-expiryGroupDate-${index}`]=node;}} native required={Number(item.receivedQty)>0} keyboardNavigation onSelectNext={()=>focusNextExpiry(item.productId,index)} min={deviceToday} disabled={batchDisabled} aria-invalid={!!fieldError(`expiryGroupDate-${index}`, item.productId)} ariaLabel={`Batch ${index + 1} expiry date for ${item.productName}`} value={group.expiryDate} onChange={e => changeExpiry(item.productId, index, 'expiryDate', e.target.value)} className="grn-expiry-date" /></td>
                          <td className="py-1.5 text-right"><Button variant="danger" size="small" disabled={batchDisabled || item.expiryGroups.length===1} aria-label={`Remove batch ${index + 1} for ${item.productName}`} onClick={() => handleItemChange(item.productId, 'expiryGroups', item.expiryGroups.filter((_, i) => i !== index))}><Icon name="trash" /></Button></td>
                        </tr>)}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
                    <Button ref={node => { fieldRefs.current[`${item.productId}-addBatch`] = node; }} variant="secondary" size="small" disabled={batchDisabled || !canAddGroup} onClick={() => addExpiryGroup(item)}><Icon name="plus" /> Add another batch</Button>
                    <p className="text-[11px] text-slate-500">Split accepted units when MRP or expiry differs.</p>
                  </div>
                </div>}
              </article>;
            })}
            {pendingItems.length === 0 && <p className="p-4 text-center text-slate-500">All products in this PO have been fully received.</p>}
          </section>

        </form>
          <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 bg-slate-50/75 shrink-0">
            <div className="flex items-center gap-6">
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Accepted Units</span>
                <span className="text-sm font-bold text-emerald-700">{totalAcceptedNow} Units</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Rejected units</span>
                <span className="text-sm font-bold text-rose-600">{totalDamagedNow} Units</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Missing units</span>
                <span className="text-sm font-bold text-amber-700">{totalMissingNow} Units</span>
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
