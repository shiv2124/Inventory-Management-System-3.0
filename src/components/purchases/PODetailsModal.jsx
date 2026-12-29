import { useAuth } from '../../context/AuthContext';
import { StatusBadge as Status } from '../ui/Badge';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import { useId, useRef } from 'react';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';

const money = value =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0);


function Facts({ rows }) {
  return (
    <dl className="divide-y divide-slate-100">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[minmax(130px,2fr)_3fr] gap-4 py-2">
          <dt className="text-slate-500">{label}</dt>
          <dd className="font-medium text-slate-900 break-words min-w-0">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function PODetailsModal({
  po,
  canApprove = false,
  reviewing = false,
  canDeleteDraft = false,
  onClose,
  onPrintVoucher,
  onApproveClick,
  onDeleteDraft,
  onCancel
}) {
  const { can } = useAuth();
  const costVisible = can('products_view_cost');
  const modalRef = useRef(null);
  const titleId = useId();
  const approveRef = useRef(null);
  useModalFocusTrap(Boolean(po), onClose, modalRef, approveRef);
  if (!po) return null;

  const items = Array.isArray(po.items) ? po.items : [];
  const totalAmount = Number(po.totalAmount) || 0;
  const totalQty = Number(po.totalQty) || items.reduce((s, i) => s + (Number(i.orderQty) || 0), 0);
  const totalReceived = Number(po.totalReceivedQty) || items.reduce((s, i) => s + (Number(i.receivedQty) || 0), 0);
  const missingCostLines = items.filter(item => !Number.isFinite(Number(item.unitCost)) || Number(item.unitCost) <= 0);
  const pendingOrder = ['PENDING_APPROVAL', 'CHANGES_REQUESTED', 'ORDERED', 'PARTIALLY_RECEIVED'].includes(po.status);
  const showActions = canApprove && (onCancel && ['PENDING_APPROVAL', 'CHANGES_REQUESTED'].includes(po.status) || ['PENDING_APPROVAL', 'CHANGES_REQUESTED'].includes(po.status)) || costVisible && onPrintVoucher || canDeleteDraft && po.status === 'DRAFT';

  const infoRows = [
    ['Supplier', po.supplierName || '—'],
    ['Linked PR', po.prNumber || 'Direct PO'],
    ['Payment terms', po.paymentTerms || 'Net 15 Days'],
    ['Expected delivery', po.expectedDeliveryDate || '—'],
    ['Prepared by', po.createdBy || '—'],
    ...(po.approvedBy ? [['Approved by', po.approvedBy]] : []),
    ...(po.deliveryNotes ? [['Godown / Notes', po.deliveryNotes]] : []),
    ...(po.approvalNote ? [['Review note', po.approvalNote]] : [])
  ];

  return (
    <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose}>
      <section
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={e => e.stopPropagation()}
        className="bg-white w-full max-w-2xl max-h-[90dvh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col min-h-0 overflow-hidden text-xs animate-in fade-in zoom-in-95 duration-150"
      >
        <header className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-5 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] text-blue-600 font-bold uppercase tracking-[0.16em] mb-2">
              Purchases / Purchase Order
            </p>
            <h2 id={titleId} className="text-base font-bold font-mono text-slate-900 break-words">
              {po.poNumber}
            </h2>
            <div className="flex flex-wrap items-center gap-3 mt-2">
              <Status value={po.status || 'ORDERED'} />
              {po.createdAt && (
                <span className="text-xs text-slate-500">
                  Created{' '}
                  {new Date(po.createdAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric'
                  })}
                </span>
              )}
            </div>
          </div>
          <ModalCloseButton aria-label="Close purchase order details" onClick={onClose} />
        </header>

        <div className="min-h-0 overflow-y-auto p-6 space-y-5">
          <section aria-label="Order total" className="pb-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-slate-500 mb-1">Grand total PO value</p>
              <div className="flex items-baseline gap-3">
                <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {costVisible ? pendingOrder && missingCostLines.length ? 'Cost not recorded' : money(totalAmount) : 'Restricted'}
                </span>
                <span className="text-xs text-slate-500">
                  {totalQty} Units ({items.length} {items.length === 1 ? 'Product' : 'Products'})
                </span>
              </div>
            </div>
            {totalReceived > 0 && (
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">{"\n                "}<Icon name="check" />{" "}{totalReceived} of {totalQty} credited
              </span>
            )}
          </section>

          {costVisible && pendingOrder && missingCostLines.length > 0 && <p role="alert" className="stock-inline-warning">Purchase cost is missing for {missingCostLines.length} pending line {missingCostLines.length === 1 ? 'item' : 'items'}. Add the PO cost before receiving stock.</p>}

          <section>
            <h3 className="font-bold text-slate-900 mb-2">Order information</h3>
            <Facts rows={infoRows} />
          </section>

          <section className="border-t border-slate-200 pt-4">
            <div className="flex items-baseline justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-slate-900">Ordered items</h3>
              <span className="text-xs text-slate-500">{items.length} line items</span>
            </div>
            {items.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="py-3 font-medium">Product / SKU</th>
                      <th className="py-3 px-3 font-medium text-right">Ordered</th>
                      <th className="py-3 px-3 font-medium text-right">Received</th>
                      <th className="py-3 px-3 font-medium text-right">Purchase cost</th>
                      <th className="py-3 font-medium text-right">Line total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item, idx) => {
                      const ordQty = Number(item.orderQty) || 0;
                      const recQty = Number(item.receivedQty) || 0;
                      const unitCost = Number(item.unitCost) || 0;
                      return (
                        <tr key={item.productId || idx}>
                          <td className="py-3.5 pr-3">
                            <p className="font-semibold text-slate-900">{item.productName}</p>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              {item.barcode || item.sku || 'No SKU'}
                            </p>
                          </td>
                          <td className="px-3 py-3.5 text-right whitespace-nowrap tabular-nums">{ordQty}</td>
                          <td className="px-3 py-3.5 text-right whitespace-nowrap tabular-nums text-emerald-700 font-semibold">
                            {recQty}
                          </td>
                          <td className="px-3 py-3.5 text-right whitespace-nowrap tabular-nums">{costVisible ? unitCost > 0 ? money(unitCost) : 'Not recorded' : '—'}</td>
                          <td className="py-3.5 text-right font-semibold tabular-nums">{costVisible ? unitCost > 0 ? money(ordQty * unitCost) : 'Not recorded' : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="py-6 text-sm text-slate-500">No items found in this purchase order.</p>
            )}
          </section>
        </div>

        {showActions && <footer className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex flex-wrap items-center gap-2">
            {canApprove && onCancel && ['PENDING_APPROVAL', 'CHANGES_REQUESTED'].includes(po.status) && <Button disabled={reviewing} variant="danger" onClick={() => onCancel(po)}>Reject PO</Button>}
            {canApprove && ['PENDING_APPROVAL', 'CHANGES_REQUESTED'].includes(po.status) && (
              <Button
                type="button"
                disabled={reviewing}
                onClick={() => {
                  onApproveClick?.(po);
                }}
                ref={approveRef} variant="success"
              ><Icon name="check" /> Approve PO</Button>
            )}
            {costVisible && onPrintVoucher && <Button
              type="button"
              onClick={() => {
                onClose();
                if (costVisible) onPrintVoucher?.(po);
              }}
              variant="secondary"
            >
              <span aria-hidden="true"><Icon name="printer" /></span> Print Voucher
            </Button>}
            {canDeleteDraft && po.status === 'DRAFT' && (
              <Button
                type="button"
                onClick={() => {
                  onClose();
                  onDeleteDraft?.(po.id);
                }}
                variant="danger"
              >
                <span aria-hidden="true"><Icon name="trash" /></span> Delete
              </Button>
            )}
          </div>
        </footer>}
      </section>
    </div>
    </ModalPortal>
  );
}
