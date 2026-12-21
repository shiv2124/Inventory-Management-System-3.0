import ModalCloseButton from '../ui/ModalCloseButton';
import { useRef } from 'react';
import { useSales } from '../../hooks/useSales';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import ModalPortal from '../ui/ModalPortal';
import Button from '../ui/Button';
import { money, when } from './salesFormatting';

function paymentEntries(payment = {}) {
  const cash = Number(payment.cashPaise) || 0;
  const card = Number(payment.cardPaise) || (payment.electronicMethod === 'CARD' ? Number(payment.electronicPaise) || 0 : 0);
  const upi = Number(payment.upiPaise) || (payment.electronicMethod === 'UPI' ? Number(payment.electronicPaise) || 0 : 0);
  const rows = [];
  if (cash > 0) rows.push(['Paid by cash', money(cash)]);
  if (card > 0) rows.push(['Paid by card', money(card)]);
  if (upi > 0) rows.push(['Paid by UPI', money(upi)]);
  if (!rows.length && Number(payment.electronicPaise) > 0) rows.push(['Paid electronically', money(payment.electronicPaise)]);
  if (cash > 0 && Number(payment.changePaise) > 0) rows.push(['Change returned', money(payment.changePaise)]);
  if (payment.reference) rows.push(['Reference', payment.reference]);
  return rows;
}

export default function SaleDetails({ sale, onClose }) {
  const { refunds } = useSales();
  const modal = useRef(null), receipt = useRef(null);
  useModalFocusTrap(true, onClose, modal);
  const payments = paymentEntries(sale.payment);
  const saleRefunds = refunds.filter(r => r.saleId === sale.id);

  function print() {
    const frame = document.createElement('iframe');
    frame.hidden = true; document.body.append(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(`<!doctype html><html><head><title>Sales receipt · ${sale.number}</title><style>
      *{box-sizing:border-box}
      body{font:12px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:#0f172a;padding:24px;max-width:680px;margin:0 auto}
      .receipt-header{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #e2e8f0;padding-bottom:12px;margin-bottom:14px}
      .receipt-store{font-size:18px;font-weight:700;margin:0 0 4px}
      .receipt-muted{color:#475569;font-size:11px;margin:2px 0}
      .receipt-meta{display:flex;justify-content:space-between;gap:16px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;margin-bottom:14px;font-size:11px}
      .receipt-items{margin-bottom:14px;border-top:1px solid #e2e8f0}
      .receipt-item{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #e2e8f0}
      .receipt-item-main{min-width:0;flex:1}
      .receipt-item-name{font-weight:650}
      .sku{display:block;color:#64748b;font-size:10px}
      .receipt-item-detail{font-size:11px;color:#475569;margin-top:4px}
      .receipt-item-tax{font-size:10px;color:#64748b;margin-top:3px}
      .receipt-item-total{font-weight:700;white-space:nowrap}
      .receipt-mrp{text-decoration:line-through;color:#94a3b8;margin-left:8px;font-size:10px}
      .receipt-summary{margin-left:auto;width:260px;font-size:12px}
      .receipt-row{display:flex;justify-content:space-between;padding:3px 0}
      .receipt-total{font-size:15px;font-weight:700;border-top:1px solid #cbd5e1;margin-top:6px;padding-top:8px;display:flex;justify-content:flex-end;gap:16px}
      .receipt-payments{margin-top:10px;padding-top:8px;border-top:1px dashed #cbd5e1;font-size:11px;color:#334155}
      @page{margin:12mm}
    </style></head><body>` + receipt.current.innerHTML + '</body></html>');
    doc.close();
    frame.contentWindow.focus(); frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  }

  return <ModalPortal onClose={onClose}><div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"><div ref={modal} role="dialog" aria-modal="true" aria-label="Sales receipt" className="card w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
    <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
      <h2 className="page-title">Sales receipt</h2>
      <ModalCloseButton onClick={onClose} />
    </div>

    <div ref={receipt} className="space-y-4">
      <div className="receipt-header flex flex-wrap justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-0.5 max-w-md">
          <h3 className="receipt-store text-lg font-bold text-slate-900">{sale.shop?.name || 'PulseStore'}</h3>
          {sale.shop?.legalName && <p className="receipt-muted text-xs font-medium text-slate-700">{sale.shop.legalName}</p>}
          {sale.shop?.address && <p className="receipt-muted text-xs text-slate-500 leading-relaxed">{sale.shop.address}</p>}
          {(sale.shop?.phone || sale.shop?.email) && <p className="receipt-muted text-xs text-slate-500">{[sale.shop.phone, sale.shop.email].filter(Boolean).join(' · ')}</p>}
          {sale.shop?.gstin && <p className="receipt-muted text-xs text-slate-500">GSTIN: {sale.shop.gstin}</p>}
        </div>
        <div className="text-right space-y-1 text-xs">
          <span className="inline-block rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">{sale.status.replaceAll('_', ' ')}</span>
          <strong className="block text-sm font-bold text-slate-900">{sale.number}</strong>
          <span className="block text-slate-500">{when(sale.createdAt)}</span>
        </div>
      </div>

      <div className="receipt-meta flex flex-wrap justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
        <div><span className="text-slate-500">Customer:</span> <span className="font-medium text-slate-800">{sale.customer || 'Walk-in customer'}</span></div>
        <div><span className="text-slate-500">Cashier:</span> <span className="font-medium text-slate-800">{sale.cashierName}</span></div>
      </div>

      <div className="receipt-items divide-y divide-slate-200 border-y border-slate-200">
        {sale.lines.map(line => {
          const mrpPaise = Number(line.mrpPaise) || 0;
          const taxPaise = Number(line.taxPaise) || 0;
          return <article className="receipt-item flex justify-between gap-3 py-2" key={line.productId}>
            <div className="receipt-item-main min-w-0 flex-1">
              <p className="receipt-item-name font-semibold text-slate-900">{line.productName}</p>
              {line.sku && <span className="sku block text-[11px] text-slate-500">{line.sku}</span>}
              <p className="receipt-item-detail text-xs text-slate-600">{line.quantityMilli / 1000} {line.unit} × {money(line.unitPricePaise)} per {line.unit} · GST {Number(line.gstPercent) || 0}% included ({money(taxPaise)})</p>
            </div>
            <div className="receipt-item-price shrink-0 text-right">
              <strong className="receipt-item-total block font-semibold text-slate-900">{money(line.totalPaise)}</strong>
              {mrpPaise > Number(line.unitPricePaise) && <span className="receipt-mrp text-[10px] text-slate-400 line-through">MRP {money(mrpPaise)}</span>}
            </div>
          </article>;
        })}
      </div>

      <div className="receipt-summary ml-auto w-full max-w-xs space-y-1.5 text-xs">
        <div className="receipt-row flex justify-between text-slate-600"><span>Tax included</span><span>{money(sale.taxPaise)}</span></div>
        <div className="receipt-row receipt-total flex justify-end gap-4 border-t border-slate-200 pt-2 text-base font-bold text-slate-900"><span>Total</span><span>{money(sale.totalPaise)}</span></div>
        {payments.length > 0 && <div className="receipt-payments space-y-1 border-t border-dashed border-slate-300 pt-2 text-slate-700">
          {payments.map(([label, val]) => <div key={label} className="receipt-row flex justify-between"><span>{label}</span><span className="font-medium">{val}</span></div>)}
        </div>}
        {sale.refundedPaise > 0 && <div className="receipt-row flex justify-between text-rose-700 font-medium pt-1"><span>Refunded</span><span>{money(sale.refundedPaise)}</span></div>}
      </div>

      {saleRefunds.length > 0 && <div className="border-t border-slate-200 pt-2 space-y-1">
        {saleRefunds.map(r => <p className="text-xs text-slate-600" key={r.id}>Return {when(r.createdAt)} · {money(r.totalPaise)} · {r.method} · {r.reason} · {r.cashierName}</p>)}
      </div>}
    </div>

    <div className="flex justify-end border-t border-slate-200 pt-3">
      <Button variant="secondary" onClick={print}>Print receipt</Button>
    </div>
  </div></div></ModalPortal>;
}
