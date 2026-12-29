import { userErrorMessage } from '../../services/userErrorMessage.js';
import { publishAction } from '../../hooks/actionFeedback';
import { purchaseUnitCost, purchaseCostIssue } from '../../utils/purchaseCost';
import { useCallback, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { suggestedAssignments } from '../../utils/prSupplierSelection';
import { prAllocation } from '../../utils/prAllocation';
import { supplierProductIds } from '../../utils/supplierProducts';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import Button from '../ui/Button';
import Select from '../ui/Select';
import Table from '../ui/Table';
import Badge from '../ui/Badge';
import Input from '../ui/Input';
import { DatePicker } from '../ui/DatePicker';
import {focusInvalidField} from '../../utils/fieldVisibility';
import NumberInput from '../ui/NumberInput';
import './PreparePRModal.css';
import { expectedDateIssue } from '../../utils/purchaseDeliveryDate';
import useDeviceDate from '../../hooks/useDeviceDate';

export default function PreparePRModal({ prId, onClose }) {
  const deviceToday = useDeviceDate();
  const { purchaseRequisitions, purchaseOrders, suppliers, products, createPurchaseOrder } = useData();
  const { can } = useAuth();
  const modalRef = useRef(null);
  const lock = useRef(false);
  const deliveryDateRefs = useRef({});
  const supplierRefs = useRef({});
  const costRefs = useRef({});
  const deliveryNoteRefs = useRef({});
  const submitRef = useRef(null);
  const [assignments, setAssignments] = useState(() => suggestedAssignments(prAllocation(purchaseRequisitions.find(pr => pr.id === prId), purchaseOrders).lines, suppliers));
  const [supplierDetails, setSupplierDetails] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const close = useCallback(() => { if (!busy) onClose(); }, [busy, onClose]);
  const firstSupplierRef = useRef(null);
  useModalFocusTrap(true, close, modalRef, firstSupplierRef);
  const pr = purchaseRequisitions.find(pr => pr.id === prId);
  if (!pr) return null;
  const progress = prAllocation(pr, purchaseOrders);
  const linked = purchaseOrders.filter(po => po.prId === prId && !['CANCELLED', 'REJECTED'].includes(po.status));
  const choices = line => suppliers.filter(s => s.status === 'ACTIVE' && supplierProductIds(s).includes(line.productId));
  const grouped = new Map();
  progress.lines.forEach(line => {
    const selection = assignments[line.productId];
    const qty = line.approved;
    if (line.remaining !== line.approved || !selection?.supplierId || !qty) return;
    if (!grouped.has(selection.supplierId)) grouped.set(selection.supplierId, []);
    const product = products.find(p => p.id === line.productId);
    grouped.get(selection.supplierId).push({ productId: line.productId, productName: line.productName, sku: product?.sku || line.sku || '', barcode: product?.barcode || line.barcode || '', orderQty: qty,
      unitCost: selection.unitCost ?? (can('products_view_cost') ? purchaseUnitCost(product, line.estimatedCost) : purchaseUnitCost(null,line.estimatedCost)) });
  });
  function change(id, patch) { setAssignments(current => ({ ...current, [id]: { ...current[id], ...patch } })); }
  const editableLines = progress.lines.filter(line => line.remaining === line.approved && line.approved > 0 && choices(line).length);
  const firstEditableProductId = editableLines[0]?.productId;
  function focusNextCost(productId) {
    const index = editableLines.findIndex(line => line.productId === productId);
    const next = editableLines[index + 1];
    if (next) supplierRefs.current[next.productId]?.focus();
    else {
      const supplierId = [...grouped.keys()][0];
      if (supplierId) deliveryDateRefs.current[supplierId]?.focus();
      else submitRef.current?.focus();
    }
  }
  function focusNextDeliveryNote(supplierId) {
    const ids = [...grouped.keys()], index = ids.indexOf(supplierId);
    if (ids[index + 1]) deliveryDateRefs.current[ids[index + 1]]?.focus();
    else submitRef.current?.focus();
  }
  const deliveryDate = id => deliveryDateRefs.current[id]?.value ?? supplierDetails[id]?.expectedDeliveryDate ?? '';
  const invalidSupplier = [...grouped.keys()].find(id => expectedDateIssue(supplierDetails[id]?.expectedDeliveryDate, deviceToday));
  const dateError = invalidSupplier && expectedDateIssue(supplierDetails[invalidSupplier]?.expectedDeliveryDate, deviceToday);
  async function submitOrders() {
    if (lock.current) return;
    if (!grouped.size) return;
    const assigned = new Map([...grouped.values()].flat().map(item => [item.productId, item]));
    for (const line of editableLines) {
      const item = assigned.get(line.productId);
      if (!item) continue;
      const issue = purchaseCostIssue(item.unitCost);
      if (issue) {
        focusInvalidField(costRefs.current[item.productId]);
        setMessage(item.productName + ': ' + issue);
        return;
      }
    }
    for (const supplierId of grouped.keys()) {
      const date = deliveryDate(supplierId);
      const dateIssue = expectedDateIssue(date, deviceToday);
      if (dateIssue) { focusInvalidField(deliveryDateRefs.current[supplierId]); return; }
    }
    lock.current = true; setBusy(true); setMessage('');
    let created = 0;
    try {
      for (const [supplierId, items] of grouped) {
        const supplier = suppliers.find(s => s.id === supplierId);
        if (items.some(item => item.orderQty !== progress.lines.find(line => line.productId === item.productId).approved)) throw new Error('Approved quantities have changed. Refresh and review the requisition.');
        const result = await createPurchaseOrder({ prId, prNumber: pr.prNumber, supplierId, supplierName: supplier.name, supplierGstin: supplier.gstin || '', paymentTerms: supplier.paymentTerms,
          expectedDeliveryDate: deliveryDate(supplierId), deliveryNotes: supplierDetails[supplierId]?.deliveryNotes || `Fulfilling ${pr.prNumber}`, asDraft: false, requireApproval: true, items });
        if (!result.success) throw new Error(result.message);
        created++;
        setAssignments(current => Object.fromEntries(Object.entries(current).filter(([, selection]) => selection.supplierId !== supplierId)));
      }
      publishAction(`${created} PO${created === 1 ? '' : 's'} submitted for approval.`, { path: '/purchases/orders' });
      onClose();
    } catch (error) { setMessage(`${created} supplier PO(s) saved. ${userErrorMessage(error)} Successful orders remain linked; retry only the products still unallocated.`); }
    finally { lock.current = false; setBusy(false); }
  }
  return <ModalPortal onClose={() => { if (!busy) onClose(); }}><div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs p-4 flex items-center justify-center">
    <section ref={modalRef} role="dialog" aria-modal="true" aria-label={`Prepare purchase orders for ${pr.prNumber}`} className="bg-white rounded-2xl pr-prepare-dialog w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
      <header className="px-6 py-4 border-b border-slate-100 flex justify-between items-start gap-3"><div><h3 className="font-bold">Prepare Purchase Orders — {pr.prNumber}</h3><p className="text-xs text-slate-500 mt-1">Choose suppliers and costs. PO quantities use the manager’s approval.</p></div><ModalCloseButton disabled={busy} onClick={onClose} /></header>
      <div className="p-6 overflow-y-auto min-h-0 space-y-4 text-xs">
        {dateError && <div role="alert" className="form-validation-error feedback-error">
          {suppliers.find(s => s.id === invalidSupplier)?.name} — {dateError}
        </div>}
        <p className="text-slate-500">{progress.remaining} units to prepare · {linked.length} linked POs</p>
        <div className="pr-prepare-table-wrap"><Table className="pr-prepare-table">
          <thead><tr><th>Product</th><th>PO quantity <span className="text-rose-500">*</span></th><th>Supplier</th><th className="whitespace-nowrap">Purchase cost (₹) <span className="text-rose-500">*</span></th></tr></thead>
          <tbody>{progress.lines.filter(line => line.approved > 0).map(line => {
            const product = products.find(p => p.id === line.productId);
            const unit = product?.unit || 'units';
            return <tr key={line.productId}>
              <td><strong>{line.productName}</strong></td>
              <td className="font-semibold">{line.remaining === line.approved ? <>{line.approved}<span className="font-normal text-xs text-slate-400 ml-1">{unit}</span></> : '—'}</td>
              <td>{line.remaining <= 0 ? <Badge>Assigned to PO</Badge> : line.allocated > 0 ? <span className="text-amber-700">Partly assigned. Manage linked POs first.</span> : choices(line).length ? <Select ref={node => { if (line.productId === firstEditableProductId) firstSupplierRef.current = node; supplierRefs.current[line.productId] = node; }} onSelectAndNext={() => costRefs.current[line.productId]?.focus()} aria-label={`${line.productName}: supplier`} disabled={busy} value={assignments[line.productId]?.supplierId || ''} onChange={event => change(line.productId, { supplierId: event.target.value })} className="w-full"><option value="">Choose supplier</option>{choices(line).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select> : <span className="text-amber-700">No active supplier for this product.</span>}</td>
              <td>{line.remaining === line.approved && <NumberInput required ref={node => { costRefs.current[line.productId] = node; }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); focusNextCost(line.productId); } }} aria-label={`${line.productName}: purchase cost`} min="0.01" step="0.01" disabled={busy} value={assignments[line.productId]?.unitCost ?? (can('products_view_cost') ? purchaseUnitCost(product, line.estimatedCost) : purchaseUnitCost(null,line.estimatedCost))} onChange={event => change(line.productId, { unitCost: event.target.value })} className="w-36 max-w-full" />}</td>

            </tr>;
          })}</tbody>
        </Table></div>
        {[...grouped].map(([id, items]) => <section key={id} className="card p-4 space-y-3">
          <div className="flex flex-wrap justify-between gap-2"><h4 className="font-semibold">{suppliers.find(s => s.id === id)?.name}</h4><strong>{new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(items.reduce((sum, item) => sum + item.orderQty * item.unitCost, 0))}</strong></div>
          <p className="text-slate-500">{items.map(item => `${item.productName}: ${item.orderQty}`).join('; ')}</p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-3 items-center"><label className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-3"><span className="whitespace-nowrap">Expected delivery date</span><DatePicker native keyboardNavigation className="date-no-past min-w-0 w-full" ref={node => { deliveryDateRefs.current[id] = node; }} onSelectNext={() => deliveryNoteRefs.current[id]?.focus()} min={deviceToday} disabled={busy} aria-invalid={!!expectedDateIssue(supplierDetails[id]?.expectedDeliveryDate, deviceToday)} value={supplierDetails[id]?.expectedDeliveryDate || ''} onChange={event => { const value = event.target.value; setSupplierDetails(current => ({ ...current, [id]: { ...current[id], expectedDeliveryDate: value } })); }} ariaLabel="Expected delivery date" /></label>
          <label className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-3"><span className="whitespace-nowrap">Delivery notes</span><Input className="min-w-0 w-full" ref={node => { deliveryNoteRefs.current[id] = node; }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); focusNextDeliveryNote(id); } }} maxLength={250} disabled={busy} placeholder="Delivery instructions for this supplier" value={supplierDetails[id]?.deliveryNotes || ''} onChange={event => setSupplierDetails(current => ({ ...current, [id]: { ...current[id], deliveryNotes: event.target.value } }))} /></label></div>
          <p className="text-slate-500">{suppliers.find(s => s.id === id)?.paymentTerms || 'Net 15 Days'} · Automatic email is queued after manager approval. Sending status appears on the PO.</p>
        </section>)}
        {message && <p role="status" className="text-blue-700">{message}</p>}
      </div>
      <footer className="px-6 py-4 border-t border-slate-100 flex flex-wrap justify-end gap-3">
        {(busy || grouped.size > 0) && <Button ref={submitRef} disabled={busy} onClick={submitOrders}>{busy ? 'Submitting orders…' : `Submit ${grouped.size} supplier PO${grouped.size === 1 ? '' : 's'} for approval`}</Button>}
        {!busy && !grouped.size && <span className="text-xs text-slate-500 self-center">{progress.remaining > 0 ? 'Choose suppliers to prepare their orders.' : 'All approved quantities are assigned to linked POs.'}</span>}
      </footer>
    </section>
  </div></ModalPortal>;
}
