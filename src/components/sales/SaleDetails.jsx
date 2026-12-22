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

function taxBreakdown(lines) {
  const rates = new Map();
  for (const line of lines) {
    const rate = Number(line.gstPercent) || 0;
    const tax = Number(line.taxPaise) || 0;
    const total = Number(line.totalPaise) || 0;
    const row = rates.get(rate) || { rate, taxable: 0, tax: 0, total: 0 };
    row.taxable += total - tax;
    row.tax += tax;
    row.total += total;
    rates.set(rate, row);
  }
  return [...rates.values()].sort((a, b) => a.rate - b.rate);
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
  const taxes = taxBreakdown(sale.lines);
  const hasTaxComponents = sale.lines.length > 0 && sale.lines.every(line =>
    ['cgstPaise', 'sgstPaise', 'igstPaise'].every(key => Number.isFinite(line[key])));
  const taxComponents = hasTaxComponents ? [
    ['CGST', sale.lines.reduce((sum, line) => sum + line.cgstPaise, 0)],
    ['SGST', sale.lines.reduce((sum, line) => sum + line.sgstPaise, 0)],
    ['IGST', sale.lines.reduce((sum, line) => sum + line.igstPaise, 0)],
  ].filter(([, amount]) => amount > 0) : [];
  const dateParts = receiptDateParts(sale.createdAt);
  const shop = sale.shop || {};
  const currentAddress = !shop.address && shopContext?.shop?.address;
  const subtotal = taxes.reduce((sum, row) => sum + row.taxable, 0);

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
              <div><span>Sold to</span><strong>{sale.customer || 'Walk-in customer'}</strong></div>
              <div><span>Salesperson</span><strong>{sale.cashierName || '—'}</strong></div>
            </div>
            <div className="receipt-table-wrap">
              <table className="receipt-table">
                <thead><tr><th>Item</th><th>SKU</th><th>Qty</th><th>Unit price</th>{hasDiscount && <th>Discount</th>}<th>GST</th><th>Amount</th></tr></thead>
                <tbody>{sale.lines.map((line, index) => <tr key={line.productId + '-' + index}>
                  <td><strong>{line.productName}</strong></td>
                  <td className="receipt-sku">{line.sku || '—'}</td>
                  <td>{line.quantityMilli / 1000} {line.unit}</td>
                  <td>{money(line.unitPricePaise)}{Number(line.mrpPaise) > Number(line.unitPricePaise) && <small>MRP {money(line.mrpPaise)}</small>}</td>
                  {hasDiscount && <td>{money(line.discountPaise)}</td>}
                  <td>{Number(line.gstPercent) || 0}%</td>
                  <td><strong>{money(line.totalPaise)}</strong></td>
                </tr>)}</tbody>
              </table>
            </div>
            <section className="receipt-summary" aria-label="Tax and payment summary">
              <div className="receipt-summary-columns">
                <div className="receipt-tax-breakdown">
                  <h4>GST breakdown</h4>
                  <table>
                    <thead><tr><th>Rate</th><th>Taxable value</th><th>GST amount</th></tr></thead>
                    <tbody>{taxes.map(row => <tr key={row.rate}><td>{row.rate}%</td><td>{money(row.taxable)}</td><td>{money(row.tax)}</td></tr>)}</tbody>
                  </table>
                  {taxComponents.map(([label, amount]) => <div className="receipt-tax-component" key={label}><span>{label}</span><strong>{money(amount)}</strong></div>)}
                  {!hasTaxComponents && Number(sale.taxPaise) > 0 && <p className="receipt-tax-note">CGST / SGST / IGST split was not recorded for this sale.</p>}
                </div>
                <div className="receipt-payment-breakdown">
                  <h4>Payment details</h4>
                  {payments.length ? payments.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>) : <p>Payment method not recorded</p>}
                </div>
              </div>
              <div className="receipt-totals">
                <div><span>Taxable subtotal</span><strong>{money(subtotal)}</strong></div>
                <div><span>GST included</span><strong>{money(sale.taxPaise)}</strong></div>
                <div className="receipt-grand-total"><strong>Total paid</strong><strong>{money(sale.totalPaise)}</strong></div>
                {sale.refundedPaise > 0 && <div><span>Refunded</span><strong>{money(sale.refundedPaise)}</strong></div>}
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
