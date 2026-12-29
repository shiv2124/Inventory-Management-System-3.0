import ModalCloseButton from '../ui/ModalCloseButton';
import { useRef } from 'react';
import { useSales } from '../../hooks/useSales';
import { useShop } from '../../hooks/useShop';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import ModalPortal from '../ui/ModalPortal';
import Button from '../ui/Button';
import { money, when } from './salesFormatting';
import receiptStyles from '../../styles/sales-receipt.css?inline';
import '../../styles/sales-receipt.css';

function paymentEntries(payment = {}) {
  const cash = Number(payment.cashPaise) || 0;
  const card = Number(payment.cardPaise) || (payment.electronicMethod === 'CARD' ? Number(payment.electronicPaise) || 0 : 0);
  const upi = Number(payment.upiPaise) || (payment.electronicMethod === 'UPI' ? Number(payment.electronicPaise) || 0 : 0);
  const rows = [];
  if (cash > 0) rows.push(['Paid by cash', money(cash)]);
  if (card > 0) rows.push(['Paid by card', money(card)]);
  if (upi > 0) rows.push(['Paid by UPI', money(upi)]);
  if (!rows.length && Number(payment.electronicPaise) > 0) rows.push(['Paid electronically', money(payment.electronicPaise)]);
  if (cash > 0 && Number(payment.changePaise) > 0) {
    if (Number(payment.cashTenderedPaise) > 0) rows.push(['Cash received', money(payment.cashTenderedPaise)]);
    rows.push(['Change returned', money(payment.changePaise)]);
  }
  if (payment.reference) rows.push(['Reference', payment.reference]);
  return rows;
}

function receiptDateParts(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: '—', time: '—' };
  return {
    date: date.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }),
    time: date.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }),
  };
}

export default function SaleDetails({ sale, onClose }) {
  const { refunds } = useSales();
  const shopContext = useShop();
  const modal = useRef(null), receipt = useRef(null);
  useModalFocusTrap(true, onClose, modal);
  const payments = paymentEntries(sale.payment);
  const saleRefunds = refunds.filter(r => r.saleId === sale.id);
  const hasDiscount = sale.lines.some(line => Number(line.discountPaise) > 0);
  const dateParts = receiptDateParts(sale.createdAt);
  const shop = sale.shop || {};
  const currentAddress = !shop.address && shopContext?.shop?.address;
  const subtotal = sale.lines.reduce((sum, line) => sum + (Number(line.totalPaise) || 0) - (Number(line.taxPaise) || 0), 0);

  function print() {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write('<!doctype html><html><head><title>Sales receipt</title><style>' +
      ':root{--text-color:#111;--muted-text-color:#444;--border-color:#ccc;--surface-color:#fff;--raised-color:#f4f4f4;color-scheme:light}body{margin:0;padding:16px;font:12px/1.45 Arial,sans-serif;color:#111;background:#fff}' +
      receiptStyles + '@page{margin:12mm}.sales-receipt{max-width:none}.receipt-table-wrap{overflow:visible}.receipt-table{min-width:0}' +
      '</style></head><body>' + receipt.current.innerHTML + '</body></html>');
    doc.close();
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  }

  return <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div ref={modal} role="dialog" aria-modal="true" aria-label="Sales receipt" className="card sales-receipt-dialog">
        <header className="receipt-dialog-heading">
          <h2 className="page-title">Sales receipt</h2>
          <ModalCloseButton onClick={onClose} />
        </header>
        <div ref={receipt}>
          <div className="sales-receipt">
            <header className="receipt-heading">
              <div className="receipt-seller">
                <span className="receipt-label">Sold by</span>
                <h3>{shop.name || shopContext?.shop?.name || 'PulseStore'}</h3>
                {shop.legalName && <p>{shop.legalName}</p>}
                <p className="receipt-address">{shop.address || currentAddress || 'Store address not recorded'}{currentAddress && <small>Current store address</small>}</p>
                {(shop.phone || shop.email) && <p>{[shop.phone, shop.email].filter(Boolean).join(' · ')}</p>}
                {shop.gstin && <p>GSTIN: {shop.gstin}</p>}
              </div>
              <div className="receipt-identification">
                <h3 className="receipt-print-title">Sales receipt</h3>
                <span className="receipt-label">Receipt ID</span>
                <strong>{sale.number || sale.id}</strong>
                <span>Date · {dateParts.date}</span>
                <span>Time · {dateParts.time}</span>
                <span className="receipt-status">{sale.status.replaceAll('_', ' ')}</span>
              </div>
            </header>
            <div className="receipt-parties">
              <div><span>Sold to</span><strong>{sale.customer || 'Walk-in customer'}</strong>{sale.customerPhone && <span>{sale.customerPhone}</span>}</div>
              <div><span>Salesperson</span><strong>{sale.cashierName || '—'}</strong></div>
            </div>
            <div className="receipt-table-wrap">
              <table className="receipt-table">
                <thead><tr><th>Item</th><th>Base price</th><th>GST %</th><th>Unit price</th><th>Qty</th>{hasDiscount && <th>Discount</th>}<th>Amount</th></tr></thead>
                <tbody>{sale.lines.map((line, index) => <tr key={line.productId + '-' + index}>
                  <td><strong>{line.productName}</strong></td>
                  <td>{Number(line.quantityMilli) > 0 ? money(Math.round((Number(line.totalPaise) - Number(line.taxPaise || 0)) * 1000 / Number(line.quantityMilli))) : '—'}</td>
                  <td>{Number(line.gstPercent) || 0}%</td>
                  <td>{money(line.unitPricePaise)}{Number(line.mrpPaise) > Number(line.unitPricePaise) && <small>Printed Price {money(line.mrpPaise)}</small>}</td>
                  <td>{line.quantityMilli / 1000} {line.unit}</td>
                  {hasDiscount && <td>{money(line.discountPaise)}</td>}
                  <td><strong>{money(line.totalPaise)}</strong></td>
                </tr>)}</tbody>
              </table>
            </div>
            <section className="receipt-summary" aria-label="Tax and payment summary">
              <div className="receipt-totals">
                <div><span>Taxable subtotal</span><strong>{money(subtotal)}</strong></div>
                <div><span>GST included</span><strong>{money(sale.taxPaise)}</strong></div>
                <div className="receipt-grand-total"><strong>Total paid</strong><strong>{money(sale.totalPaise)}</strong></div>
                {sale.refundedPaise > 0 && <div><span>Refunded</span><strong>{money(sale.refundedPaise)}</strong></div>}
              </div>
              <div className="receipt-payment-breakdown">
                <h4>Payment details</h4>
                {payments.length ? payments.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>) : <p>Payment method not recorded</p>}
              </div>
            </section>
            {saleRefunds.length > 0 && <section className="receipt-returns">
              <strong>Returns</strong>
              {saleRefunds.map(r => <p key={r.id}>{when(r.createdAt)} · {money(r.totalPaise)} · {r.method} · {r.reason} · {r.cashierName}</p>)}
            </section>}
          </div>
        </div>
        <footer className="receipt-dialog-footer"><Button variant="secondary" onClick={print}>Print receipt</Button></footer>
      </div>
    </div>
  </ModalPortal>;
}
