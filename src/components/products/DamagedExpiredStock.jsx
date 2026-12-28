import { useMemo, useRef, useState } from 'react';
import { usePricing } from '../../context/PricingContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { damagedUnits } from '../../services/stockAdjustments';
import Button from '../ui/Button';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import Table, { TableScroll } from '../ui/Table';
import AdjustStockModal from './AdjustStockModal';
import SuccessNotice from '../ui/SuccessNotice';

export default function DamagedExpiredStock({ products, can, onClose }) {
  const { stockInputs, batchLabels } = usePricing();
  const [filter, setFilter] = useState('All');
  const [discardRow, setDiscardRow] = useState(null);
  const [notice, setNotice] = useState('');
  const dialogRef = useRef(null);
  useModalFocusTrap(true, onClose, dialogRef);
  const rows = useMemo(() => products.flatMap(product =>
    Object.entries(stockInputs?.receipts[product.id]?.layers || {}).flatMap(([id, layer]) => {
      const label = batchLabels[product.id]?.groups?.[layer.batchId] || {};
      const expiryDate = layer.expiryDate || label.expiryDate || '';
      const expired = Boolean(expiryDate && expiryDate < stockInputs.date);
      const damaged = Math.min(Number(layer.quantity) || 0, Math.max(0, damagedUnits(layer)));
      const remaining = Math.max(0, layer.quantity - damaged);
      return [[damaged, 'DISCARD_DAMAGED', 'Damaged'], [expired ? remaining : 0, 'DISCARD_EXPIRED', 'Expired']]
        .filter(([quantity]) => quantity > 0)
        .map(([quantity, action, status]) => ({ product, id, layer, label, expiryDate, quantity, action, status }));
    })), [products, stockInputs, batchLabels]);
  const visible = rows.filter(row => filter === 'All' || row.status === filter);
  return <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-[49] bg-slate-900/45 backdrop-blur-xs p-4 flex items-center justify-center">
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="damaged-expired-title" className="stock-exception-dialog">
        <header className="stock-exception-dialog-header">
          <div><h2 id="damaged-expired-title">Damaged / Expired</h2>
            <p>These units are blocked from sale and remain in physical stock until discarded.</p></div>
          <ModalCloseButton onClick={onClose} />
        </header>
        {notice && <div className="modal-feedback-slot"><SuccessNotice onDismiss={()=>setNotice('')}>{notice}</SuccessNotice></div>}
        <div className="stock-exception-dialog-body">
          {stockInputs && <div className="stock-exception-filters" aria-label="Filter stock status">
            {['All', 'Damaged', 'Expired'].map(status => <button key={status} type="button" aria-pressed={filter === status}
              onClick={() => setFilter(status)}>{status} <span>{status === 'All' ? rows.length : rows.filter(row => row.status === status).length}</span></button>)}
          </div>}
          {!stockInputs ? <p role="status" className="stock-exception-empty">Loading batch quantities…</p>
            : !visible.length ? <p className="stock-exception-empty">No {filter === 'All' ? 'tracked damaged or expired' : filter.toLowerCase()} units found.</p>
              : <TableScroll><Table className="stock-exception-table">
                <thead><tr><th>Product / SKU</th><th>Receipt batch</th><th>Expiry date</th><th>Qty</th><th>Status</th><th className="text-right">Action</th></tr></thead>
                <tbody>{visible.map(row => <tr key={row.product.id + row.id + row.action}>
                  <td><strong>{row.product.name}</strong><small>{row.product.sku || 'SKU not recorded'}</small></td>
                  <td><strong>{row.label.batchNumber || 'Batch number not recorded'}</strong><small>{row.layer.supplierName || 'Supplier not recorded'}</small></td>
                  <td>{row.expiryDate || 'Not recorded'}</td>
                  <td>{row.quantity} {row.product.unit || 'pcs'}</td>
                  <td><span className={`stock-exception-badge is-${row.status.toLowerCase()}`}>{row.status}</span></td>
                  <td className="text-right">{can('stock_adjust') && <Button variant="secondary" size="small" onClick={() => setDiscardRow(row)}>Discard {row.status.toLowerCase()}</Button>}</td>
                </tr>)}</tbody>
              </Table></TableScroll>}
        </div>
      </section>
    </div>
    <AdjustStockModal isOpen={Boolean(discardRow)} product={discardRow?.product || null}
      initialAction={discardRow?.action || ''} initialLayer={discardRow?.id || ''} onClose={() => setDiscardRow(null)}
      onSaved={({message})=>{setNotice(message);setDiscardRow(null);}} />
  </ModalPortal>;
}
