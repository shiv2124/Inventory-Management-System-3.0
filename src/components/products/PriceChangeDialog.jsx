import {useId,useRef} from 'react';
import {useAuth} from '../../context/AuthContext';
import {useModalFocusTrap} from '../../hooks/useModalFocusTrap';
import {ISSUE_LABELS} from '../../services/pricingView';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Table,{TableScroll} from '../ui/Table';
import Icon from '../ui/Icon';

const money=value=>value==null?'Not set':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(value/100);

export default function PriceChangeDialog({product,view,impact,currentPrice,busy,error,priceChanged,onClose,onConfirm}) {
  const {can}=useAuth(),ref=useRef(null),confirmRef=useRef(null),title=useId(),unit=product.unit||'pcs';
  useModalFocusTrap(true,onClose,ref,confirmRef);
  const blocked=priceChanged||impact.error||!impact.canSave;
  const feedback=error || (priceChanged&&!busy?'The active price changed while you were reviewing. Close this popup and review the new price before saving.':'') ||
    impact.error || (!impact.canSave?(impact.marginConflict?`${impact.marginConflict} ${unit} would fall below the minimum margin. Increase the unit price or change the applicable margin policy before saving.`:impact.incompletePricing?`${impact.incompletePricing} ${unit} are missing pricing information. Complete the purchase cost, printed price, and store margin before saving.`:'Some stock has incomplete batch details. Complete those details before changing the price.'):'');
  return <ModalPortal onClose={onClose}><div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4"><section ref={ref} role="dialog" aria-modal="true" aria-labelledby={title} aria-busy={busy} className="price-change-dialog">
    <header><div><h2 id={title}>Confirm unit price</h2><p>{product.name} · {product.sku}</p></div><ModalCloseButton disabled={busy} aria-label="Close price confirmation" onClick={onClose}/></header>
    {feedback&&<div className="modal-feedback-slot"><p role="alert" className="feedback-error"><Icon name="alert"/> {feedback}</p></div>}
    <div className="price-change-content">
      <div className="price-change-amount"><div><span>Current price</span><strong>{money(currentPrice)}</strong></div><span aria-hidden="true">→</span><div><span>New unit price</span><strong>{money(impact.price)}</strong></div></div>
      <p className="stock-help">This change applies to the product's active unit price and its remaining receipt stock. Original purchase costs, printed price and physical quantities stay the same.</p>
      {!impact.error&&<>
        <div className="price-impact-totals">{[['sellable','Eligible for sale'],['pending','Pricing pending'],['blocked','Blocked / expired'],['unallocated','Incomplete details']].map(([key,label])=><div key={key}><span>{label}</span><strong>{impact.totals[key]} <small>{unit}</small></strong></div>)}</div>
        {!feedback&&impact.mrpConflict>0&&<p role="status" className="stock-inline-warning">{impact.mrpConflict} {unit} have a printed price below this price. They will remain pricing pending and cannot be sold at this price. Other eligible batches can be sold.</p>}
        {impact.rows.length>0&&<TableScroll><Table className="price-impact-table"><thead><tr><th>Receipt / Batch</th><th>Remaining</th>{can('mrp_view')&&<th>Printed Price</th>}{can('products_view_cost')&&<th>Purchase cost</th>}{can('margin_view')&&can('selling_price_view')&&<><th>Current margin</th><th>New margin</th></>}<th>Result</th></tr></thead><tbody>{impact.rows.map(layer=><tr key={layer.id}>
          <td><strong>{layer.invoiceNumber||layer.grnNumber||'Source not recorded'}</strong><p className="receipt-meta">{view.groups.find(group=>group.id===layer.batchId)?.batchNumber ? `Batch ${view.groups.find(group=>group.id===layer.batchId).batchNumber}` : 'Batch number not recorded'}</p></td><td>{layer.quantity} {unit}</td>
          {can('mrp_view')&&<td>{money(view.groups.find(group=>group.id===layer.batchId)?.mrpPaise)}</td>}{can('products_view_cost')&&<td>{money(layer.unitCostPaise)}</td>}
          {can('margin_view')&&can('selling_price_view')&&<><td>{layer.grossMargin!=null?layer.grossMargin.toFixed(2)+'%':'—'}</td><td className={layer.previewIssues.includes('LOW_MARGIN')?'price-margin-invalid':''}>{layer.previewMargin!=null?layer.previewMargin.toFixed(2)+'%':'—'}</td></>}
          <td className={layer.previewIssue==='MRP_CONFLICT'||layer.previewIssues.includes('LOW_MARGIN')?'price-result-invalid':''}><Badge tone={layer.previewIssue==='MRP_CONFLICT'||layer.previewIssues.includes('LOW_MARGIN')?'danger':layer.previewIssue==='READY'?'success':layer.previewIssue==='BLOCKED'?'danger':'warning'}>{layer.previewIssue==='MRP_CONFLICT'?'Pending: price exceeds Printed Price':layer.previewIssues.includes('LOW_MARGIN')?'Below minimum margin':layer.previewIssue==='READY'?'Eligible for sale':layer.previewIssues.map(key=>ISSUE_LABELS[key]).join(' · ')}</Badge></td>
        </tr>)}</tbody></Table></TableScroll>}
        {!impact.rows.length&&<p className="stock-help">No remaining receipt stock. This price will be used for future eligible stock.</p>}
      </>}
    </div>
    <footer><p>The final save rechecks the latest stock and price.</p><div><Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button><Button ref={confirmRef} disabled={busy||Boolean(blocked)} onClick={onConfirm}>{busy?'Saving...':'Confirm & save'}</Button></div></footer>
  </section></div></ModalPortal>;
}
