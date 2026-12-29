import Button from '../ui/Button';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
// src/components/purchases/ViewPOModal.jsx
import { useEffect, useRef } from 'react';
import { useData } from '../../context/DataContext';
import { useShop } from '../../hooks/useShop';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';

/**
 * Converts numbers into formal Indian Currency Words (e.g. 3400 -> "Rupees Three Thousand Four Hundred Only")
 */
function numberToWordsINR(amount) {
  const num = Math.round(Number(amount) || 0);
  if (num === 0) return 'Rupees Zero Only';

  const singleDigits = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertTwoDigits(n) {
    if (n < 20) return singleDigits[n];
    return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + singleDigits[n % 10] : '');
  }

  function convertThreeDigits(n) {
    const hundred = Math.floor(n / 100);
    const rest = n % 100;
    let res = '';
    if (hundred > 0) res += singleDigits[hundred] + ' Hundred';
    if (rest > 0) res += (res ? ' ' : '') + convertTwoDigits(rest);
    return res;
  }

  let words = '';
  const crore = Math.floor(num / 10000000);
  let rem = num % 10000000;
  const lakh = Math.floor(rem / 100000);
  rem = rem % 100000;
  const thousand = Math.floor(rem / 1000);
  rem = rem % 1000;

  if (crore > 0) words += convertThreeDigits(crore) + ' Crore ';
  if (lakh > 0) words += convertTwoDigits(lakh) + ' Lakh ';
  if (thousand > 0) words += convertTwoDigits(thousand) + ' Thousand ';
  if (rem > 0) words += convertThreeDigits(rem);

  return 'Rupees ' + words.trim() + ' Only';
}

export default function ViewPOModal({ isOpen, onClose, po = null }) {
  const { suppliers } = useData();
  const { shop } = useShop();
  const modalRef = useRef(null);
  useModalFocusTrap(isOpen, onClose, modalRef);

  // Set meaningful document title with PO number for PDF export (e.g. "PulseStore - Purchase Order - PO-2026-02331")
  useEffect(() => {
    if (isOpen && po?.poNumber) {
      const originalTitle = document.title;
      document.title = `PulseStore - Purchase Order - ${po.poNumber}`;
      return () => {
        document.title = originalTitle;
      };
    }
  }, [isOpen, po?.poNumber]);

  if (!isOpen || !po) return null;

  const supplier = suppliers.find(s => s.id === po.supplierId);
  const items = po.items || [];
  const totalQty = po.totalQty || items.reduce((sum, i) => sum + (Number(i.orderQty) || 0), 0);
  const totalAmount = po.totalAmount || items.reduce((sum, i) => sum + ((Number(i.orderQty) || 0) * (Number(i.unitCost) || 0)), 0);
  const amountInWords = numberToWordsINR(totalAmount);

  /**
   * Dedicated A4 PDF Print Engine
   * Creates an isolated print context so only the voucher is printed with 100% fidelity to the UI
   */
  function handlePrintPDF() {
    const voucherElem = document.getElementById('printable-po-voucher');
    if (!voucherElem) {
      window.print();
      return;
    }

    // 1. Create invisible isolated printing iframe
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.id = 'po-print-iframe';
    document.body.appendChild(iframe);

    // 2. Clone active stylesheets from current page
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map(node => node.outerHTML)
      .join('\n');

    const iframeDoc = iframe.contentWindow.document;
    iframeDoc.open();
    iframeDoc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>PulseStore - Purchase Order - ${po.poNumber}</title>
          ${styles}
          <style>
            @page {
              size: A4 portrait;
              margin: 10mm 12mm 12mm 12mm;
            }
            * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              box-sizing: border-box;
            }
            html, body {
              background: #ffffff !important;
              margin: 0 !important;
              padding: 0 !important;
              font-family: 'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              color: #0f172a !important;
              -webkit-font-smoothing: antialiased;
            }
            #printable-po-voucher {
              width: 100% !important;
              max-width: 100% !important;
              min-height: auto !important;
              margin: 0 !important;
              padding: 0 !important;
              border: none !important;
              box-shadow: none !important;
              border-radius: 0 !important;
              display: flex !important;
              flex-direction: column !important;
              justify-content: space-between !important;
            }
            table {
              border-collapse: collapse !important;
            }
            .print-hidden, .no-print {
              display: none !important;
            }
          </style>
        </head>
        <body>
          ${voucherElem.outerHTML}
        </body>
      </html>
    `);
    iframeDoc.close();

    // 3. Trigger print once iframe layout completes
    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 2000);
    }, 250);
  }

  return (
    <ModalPortal onClose={onClose}>
    <>
      {/* Fallback Print CSS for Direct Keyboard Shortcut (Ctrl+P) */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm 12mm 12mm 12mm;
          }
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          body * {
            visibility: hidden;
          }
          #printable-po-voucher,
          #printable-po-voucher * {
            visibility: visible;
          }
          #printable-po-voucher {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            min-height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            background: #ffffff !important;
            z-index: 999999 !important;
          }
          .no-print, .print-hidden {
            display: none !important;
          }
        }
      `}</style>

      {/* Modal Container */}
      <div 
        ref={modalRef}
        className="fixed inset-0 z-50 flex flex-col bg-slate-900/60 backdrop-blur-xs overflow-hidden animate-in fade-in"
        onClick={e => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* Sticky Top Action Bar (Hidden in Print) */}
        <div className="sticky top-0 z-20 flex items-center justify-between px-6 py-3.5 bg-white border-b border-slate-200 shadow-sm no-print">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-sm font-bold">{"\n              "}<Icon name="clipboard" />{"\n            "}</div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-slate-900 text-sm">
                  Official Purchase Order Voucher — {po.poNumber}
                </h2>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  po.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                  po.status === 'ORDERED' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                  po.status === 'PARTIALLY_RECEIVED' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                  po.status === 'DRAFT' ? 'bg-slate-100 text-slate-700 border-slate-200' :
                  'bg-rose-50 text-rose-700 border-rose-200'
                }`}>
                  {po.status}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                A4 Document Layout (210mm <Icon name="x" /> 297mm Standard)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Single Prominent Button: Print / Save as PDF */}
            <Button
              onClick={handlePrintPDF}
              variant="secondary"
              title="Export or print this invoice voucher directly as an A4 PDF document"
            >
              <span><Icon name="printer" /></span> Export / Print as PDF
            </Button>

            {/* Close Button */}
            <ModalCloseButton onClick={onClose} />
          </div>
        </div>

        {/* Outer Canvas: Centered A4 Sheet Preview */}
        <div className="flex-1 min-h-0 overflow-y-auto flex justify-center p-4 sm:p-8 bg-slate-200/60">
          {/* Authentic A4 Paper Sheet (210mm x 297mm ratio) */}
          <div 
            id="printable-po-voucher"
            className="bg-white w-full max-w-[210mm] min-h-[297mm] p-[16mm] shadow-2xl rounded-xs border border-slate-300/80 text-slate-900 font-sans flex flex-col justify-between"
          >
            <div>
              {/* 1. Header: Store Details (Left) & PO Document Details (Right) */}
              <table className="w-full border-b-2 border-slate-900 pb-4 mb-4">
                <tbody>
                  <tr>
                    {/* Left: Store Entity */}
                    <td className="w-7/12 align-top pr-4">
                      <div className="flex items-center gap-2.5 mb-1.5">
                        <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-black text-sm">
                          P
                        </div>
                        <div>
                          <h1 className="text-xl font-black text-slate-900 tracking-tight leading-none">
                            {shop.legalName || shop.name}
                          </h1>
                          <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                            Supermarket Retail & Inward Procurement Operations
                          </p>
                        </div>
                      </div>
                      <div className="text-[10.5px] text-slate-600 leading-relaxed mt-2 space-y-0.5">
                        <p><strong>Registered Store & Godown:</strong> {shop.address || 'Not configured'}</p>
                        <p><strong>GSTIN:</strong> {shop.gstin || 'Not configured'}</p>
                        <p><strong>Phone:</strong> {shop.phone || 'Not configured'} &nbsp;|&nbsp; <strong>Email:</strong> {shop.email || 'Not configured'}</p>
                      </div>
                    </td>

                    {/* Right: Formal PO Identifier & Meta */}
                    <td className="w-5/12 align-top text-right pl-4">
                      <div className="inline-block bg-slate-900 text-white text-[11px] font-black px-3 py-1 rounded-sm uppercase tracking-wider mb-2">
                        PURCHASE ORDER
                      </div>
                      <table className="w-full text-[11px] text-right mt-1">
                        <tbody>
                          <tr>
                            <td className="text-slate-500 font-semibold py-0.5">PO Number:</td>
                            <td className="font-mono font-bold text-slate-900 pl-2 py-0.5 text-xs">{po.poNumber}</td>
                          </tr>
                          <tr>
                            <td className="text-slate-500 font-semibold py-0.5">PO Date:</td>
                            <td className="font-semibold text-slate-800 pl-2 py-0.5">
                              {po.createdAt ? new Date(po.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Not recorded'}
                            </td>
                          </tr>
                          <tr>
                            <td className="text-slate-500 font-semibold py-0.5">Expected Delivery:</td>
                            <td className="font-bold text-blue-700 pl-2 py-0.5">
                              {po.expectedDeliveryDate 
                                ? new Date(po.expectedDeliveryDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                                : 'Immediate Dispatch'}
                            </td>
                          </tr>
                          <tr>
                            <td className="text-slate-500 font-semibold py-0.5">Payment Terms:</td>
                            <td className="font-bold text-slate-800 pl-2 py-0.5">{po.paymentTerms || 'Net 15 Days'}</td>
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* 2. B2B Party Info Blocks: Vendor (Left) & Delivery Destination (Right) */}
              <div className="grid grid-cols-2 gap-4 mb-5">
                {/* Vendor / Supplier Box */}
                <div className="border border-slate-300 rounded-sm p-3 bg-slate-50/50">
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-wider border-b border-slate-200 pb-1 mb-2">
                    VENDOR / SUPPLIER (Billed From)
                  </div>
                  <h3 className="font-bold text-slate-900 text-xs mb-1">
                    {po.supplierName}
                  </h3>
                  <div className="text-[10.5px] text-slate-600 space-y-0.5 leading-snug">
                    <p><strong>GSTIN:</strong> <span className="font-mono">{po.supplierGstin || supplier?.gstin || 'Not Provided'}</span></p>
                    {supplier?.contactPerson && (
                      <p><strong>Contact Person:</strong> {supplier.contactPerson}</p>
                    )}
                    {(supplier?.phone || supplier?.email) && (
                      <p><strong>Contact:</strong> {[supplier?.phone, supplier?.email].filter(Boolean).join(' • ')}</p>
                    )}
                    <p><strong>Address:</strong> {supplier?.address || 'Vendor Warehouse / Distribution Center'}</p>
                  </div>
                </div>

                {/* Ship To / Delivery Destination Box */}
                <div className="border border-slate-300 rounded-sm p-3 bg-slate-50/50">
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-wider border-b border-slate-200 pb-1 mb-2">
                    DELIVERY DESTINATION (Ship To)
                  </div>
                  <h3 className="font-bold text-slate-900 text-xs mb-1">
                    {shop.name}
                  </h3>
                  <div className="text-[10.5px] text-slate-600 space-y-0.5 leading-snug">
                    <p><strong>Delivery Location:</strong> {shop.address || 'Not configured'}</p>
                    {po.deliveryNotes && (
                      <p className="text-blue-800 font-medium italic mt-1 pt-1 border-t border-slate-200">
                        <strong>Godown Instructions:</strong> "{po.deliveryNotes}"
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* 3. Items Schedule Table */}
              <div className="border border-slate-300 rounded-sm overflow-hidden mb-4">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300 text-[10px] uppercase tracking-wider">
                      <th className="py-2.5 px-3 w-10 text-center border-r border-slate-300">#</th>
                      <th className="py-2.5 px-3 border-r border-slate-300">Product Description & Brand</th>
                      <th className="py-2.5 px-3 w-32 border-r border-slate-300">Barcode / SKU</th>
                      <th className="py-2.5 px-3 w-24 text-center border-r border-slate-300">Order Qty</th>
                      <th className="py-2.5 px-3 min-w-40 text-right whitespace-nowrap border-r border-slate-300">Purchase cost (₹)</th>
                      <th className="py-2.5 px-3 w-32 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-[11px]">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="py-8 text-center text-slate-400">
                          No items listed in this purchase order.
                        </td>
                      </tr>
                    ) : (
                      items.map((item, index) => {
                        const lineTotal = (Number(item.orderQty) || 0) * (Number(item.unitCost) || 0);

                        return (
                          <tr key={item.productId || index} className="hover:bg-slate-50/50">
                            <td className="py-2.5 px-3 text-center text-slate-500 font-mono border-r border-slate-200">
                              {index + 1}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200">
                              <div className="font-bold text-slate-900">{item.productName}</div>
                              {item.brand && (
                                <div className="text-[10px] text-slate-500">Brand: {item.brand}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[10.5px] text-slate-600 border-r border-slate-200">
                              {item.barcode ? `Barcode: ${item.barcode}` : (item.sku || 'N/A')}
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-slate-900 border-r border-slate-200">
                              {item.orderQty} <span className="text-[10px] font-normal text-slate-500">Units</span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-slate-800 border-r border-slate-200">
                              ₹{(Number(item.unitCost) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                              ₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* 4. Financial Totals & Amount in Words */}
              <div className="border border-slate-300 rounded-sm p-3.5 mb-5 bg-slate-50/30">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  {/* Left: Amount in Words */}
                  <div className="flex-1 space-y-1">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                      Amount Chargeable in Words:
                    </p>
                    <p className="font-bold text-slate-900 text-xs italic bg-white p-2 rounded-xs border border-slate-200">
                      {amountInWords}
                    </p>
                    <div className="text-[10.5px] text-slate-500 flex gap-4 pt-1">
                      <span><strong>Total Line Items:</strong> {items.length} Product(s)</span>
                      <span><strong>Total Quantity:</strong> {totalQty} Units</span>
                    </div>
                  </div>

                  {/* Right: Commercial Financial Calculation */}
                  <div className="w-full sm:w-72 border-t sm:border-t-0 sm:border-l border-slate-200 sm:pl-4 pt-2 sm:pt-0 space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Taxable Value (Subtotal):</span>
                      <span className="font-semibold text-slate-800 font-mono">
                        ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600 text-[11px]">
                      <span>Applicable Taxes:</span>
                      <span className="text-slate-500 italic">GST Included / B2B RCM</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-t-2 border-slate-900 font-bold text-sm text-slate-900">
                      <span>Grand Total PO Value:</span>
                      <span className="text-blue-700 font-black font-mono">
                        ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 5. Standard Commercial Terms & Conditions */}
              <div className="border border-slate-200 rounded-sm p-3 bg-slate-50/60 text-[10px] text-slate-600 space-y-1 mb-6">
                <p className="font-bold text-slate-800 uppercase tracking-wider text-[9.5px]">
                  Commercial Terms, Quality & Inward Acceptance Guidelines:
                </p>
                <ol className="list-decimal list-inside space-y-0.5 leading-relaxed">
                  <li><strong>Shelf Life & Expiry:</strong> All FMCG, food, and beverage batches must carry a minimum of 80% remaining shelf life from the date of physical delivery at our loading dock.</li>
                  <li><strong>Packaging Integrity:</strong> Goods must be delivered in original master cartons with untampered security seals. Crushed, damaged, or wet units will be deducted directly on the Goods Receipt Note (GRN).</li>
                  <li><strong>Mandatory Documentation:</strong> A verified physical Tax Invoice and Delivery Challan quoting this exact Purchase Order Number ({po.poNumber}) must be handed over with the shipment.</li>
                  <li><strong>Settlement & Payment:</strong> Payment will be credited strictly as per agreed payment terms (<strong>{po.paymentTerms || 'Net 15 Days'}</strong>) starting from the date of inward verification at our godown.</li>
                </ol>
              </div>
            </div>

            {/* 6. Signatures & Legal Authority (Bottom of A4 Page) */}
            <div className="pt-6 border-t-2 border-slate-300 mt-auto">
              <table className="w-full text-[10.5px]">
                <tbody>
                  <tr>
                    {/* Prepared By (Manager) */}
                    <td className="w-1/3 align-bottom">
                      <p className="font-bold text-slate-900 text-xs">
                        {po.createdBy || 'Om Desai (Senior Manager)'}
                      </p>
                      <p className="text-slate-500">Prepared By / Store Procurement</p>
                      <p className="text-[9.5px] text-slate-400 mt-0.5">
                        {shop.name} Inward Operations
                      </p>
                    </td>

                    {/* Vendor Acceptance */}
                    <td className="w-1/3 align-bottom text-center">
                      <div className="w-36 mx-auto border-b border-dashed border-slate-300 mb-1.5"></div>
                      <p className="font-semibold text-slate-700">Vendor Acknowledgment</p>
                      <p className="text-[9.5px] text-slate-400">Authorized Distributor Stamp / Sign</p>
                    </td>

                    {/* Authorized Signatory (Store Owner) */}
                    <td className="w-1/3 align-bottom text-right">
                      <div className="w-44 ml-auto border-b border-slate-900 mb-1.5"></div>
                      <p className="font-bold text-slate-900 text-xs">
                        Authorized Signatory
                      </p>
                      <p className="text-slate-500">For {shop.legalName || shop.name}</p>
                      <p className="text-[9.5px] text-slate-400 mt-0.5">Store Owner / General Manager</p>
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="text-center text-[9px] text-slate-400 mt-4 border-t border-slate-100 pt-2">
                This is a computer-generated Purchase Order issued by {shop.legalName || shop.name} through PulseStore Inventory Management System.
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
    </ModalPortal>
  );
}
