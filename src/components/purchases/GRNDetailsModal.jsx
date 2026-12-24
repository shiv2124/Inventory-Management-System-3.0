import { storeCalendarDate } from '../../utils/purchaseDeliveryDate';
import { useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import Table, { TableScroll } from '../ui/Table';

export default function GRNDetailsModal({ receipt, onClose }) {
  const hasMissing = receipt.receivedItems?.some(item => item.missingQty != null);
  const totalMissing = receipt.receivedItems?.reduce((sum, item) => sum + Number(item.missingQty || 0), 0);
  const ref = useRef(null);
  const { can } = useAuth();
  useModalFocusTrap(true, onClose, ref);
  return <ModalPortal onClose={onClose}><div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs p-4 flex items-center justify-center">
    <section ref={ref} role="dialog" aria-modal="true" aria-label={`Goods receipt ${receipt.grnNumber}`} className="grn-details-modal bg-white rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
      <header className="px-6 py-4 border-b flex justify-between gap-3"><div><h3 className="font-bold">{receipt.grnNumber}</h3><p className="text-xs text-slate-500 mt-1">{receipt.supplierName} · {receipt.poNumber} · Invoice {receipt.invoiceNumber}</p></div><ModalCloseButton onClick={onClose} /></header>
      <div className="p-6 overflow-y-auto space-y-4 text-xs">
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {!receipt.poNumber?.startsWith('SPOT-') && <span>Invoice date <strong>{receipt.invoiceDate || '—'}</strong></span>}
          <span>Received on <strong>{storeCalendarDate(receipt.createdAt) || '—'}</strong></span>
        </div>
        <p>Accepted {receipt.totalAcceptedQty} · Rejected {receipt.totalDamagedQty}{hasMissing && <> · Missing {totalMissing}</>} · Recorded by {receipt.receivedBy}</p>
        <TableScroll><Table><thead><tr><th>Product / SKU</th><th>Accepted</th><th>Rejected</th>{hasMissing && <th>Missing</th>}<th>Batch qty</th><th>Expiry date</th><th>Batch</th>{can('mrp_view')&&<th>Printed MRP</th>}</tr></thead>
          <tbody>{(receipt.receivedItems || []).flatMap((item, index) => {
            const groups = item.batchAllocations?.length ? item.batchAllocations : [{ quantity: item.receivedQty || 0, expiryDate: item.expiryDate || '', batchId: item.batchNumber || '', mrp: null, legacy: true }];
            return groups.flatMap((group, groupIndex) => [<tr key={`${item.productId}-${index}-${groupIndex}`} className={groups.length > 1 ? 'grn-batch-row' : undefined}>
              <td>{groupIndex === 0 && <><p className="font-semibold">{item.productName}{groups.length > 1 && <span className="ml-2 badge badge-info">{groups.length} batches</span>}</p><div className="text-slate-400 font-mono">{item.sku || item.barcode || '—'}</div>
                </>}</td>
              <td className="font-semibold text-emerald-700">{groupIndex === 0 ? item.receivedQty : '—'}</td>
              <td className="font-semibold text-rose-600">{groupIndex === 0 ? item.damagedQty : '—'}</td>
              {hasMissing && <td className="font-semibold text-amber-700">{groupIndex === 0 ? item.missingQty ?? '—' : '—'}</td>}
              <td>{group.quantity || '—'}</td>
              <td>{group.expiryDate || (item.receivedQty ? 'No expiry recorded' : '—')}</td>
              <td className="font-mono text-[10px] break-all">{group.batchNumber || group.batchId || (group.legacy && item.receivedQty ? 'Legacy receipt' : '—')}</td>
              {can('mrp_view')&&<td className="whitespace-nowrap">{group.mrp != null && Number(group.mrp) > 0 ? `₹${Number(group.mrp).toFixed(2)}` : item.receivedQty ? 'Not recorded' : '—'}</td>}
            </tr>, ...(groupIndex === 0 && item.rejectionReason ? [
              <tr key={`reason-${item.productId}-${index}`}>
                <td colSpan={hasMissing ? (can('mrp_view') ? 8 : 7) : (can('mrp_view') ? 7 : 6)} className="bg-slate-50">
                  <div className="flex flex-wrap gap-x-3 gap-y-1 whitespace-normal break-words">
                    <strong>Rejection reason · {item.productName}</strong><span>{item.rejectionReason}</span>
                  </div>
                </td>
              </tr>
            ] : [])]);
          })}</tbody></Table></TableScroll>
        {receipt.notes && <p>Notes: {receipt.notes}</p>}
      </div>
    </section>
  </div></ModalPortal>;
}
