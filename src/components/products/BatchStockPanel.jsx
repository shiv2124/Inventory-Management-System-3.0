import {useState} from 'react';
import {usePricing} from '../../context/PricingContext';
import {useAuth} from '../../context/AuthContext';
import usePricingViews from '../../hooks/usePricingViews';
import {ISSUE_LABELS,matchesAvailability} from '../../services/pricingView';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Table,{TableScroll} from '../ui/Table';
import StockAvailability from './StockAvailability';
import ReceiptDocuments from './ReceiptDocuments';

const money=value=>value==null?'Unavailable':`₹${(value/100).toFixed(2)}`;
const availabilityLabel=value=>value==='pending'?'Pricing pending':value==='blocked'?'Blocked / expired':'Sellable';

export default function BatchStockPanel({product,financial=false,showSummary=true,comparison=null,availability='ALL',focusBatch='',focusReceipt='',allowActions=true}) {
  const rows=usePricingViews(),{perform}=usePricing(),{can}=useAuth();
  const view=rows.find(row=>row.product.id===product.id)?.view;
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[failure,setFailure]=useState(false);
  async function review(layerId){if(busy)return;setBusy(true);setMessage('');try{const result=await perform({action:layerId?'allowMargin':'approveStock',productId:product.id,...(layerId?{layerId}:{})});setFailure(false);setMessage(result.message);}catch(error){setFailure(true);setMessage(error.message);}finally{setBusy(false);}}
  const unit=product.unit||'pcs',showCost=financial&&can('products_view_cost'),showMargin=financial&&can('margin_view')&&can('selling_price_view');
  const groups=view?.groups.filter(group=>matchesAvailability(group,availability))||[];
  const preview=comparison&&!comparison.error?comparison:null;
  return <section className="receipt-batches" aria-label="Batches and receipts">
    {!view?<p className="stock-help">Loading permitted stock records…</p>:<>
      {showSummary&&!financial&&<StockAvailability product={product} view={view}/>}
      <div className="receipt-batches-heading"><div><h3>Batches & receipts <span>{groups.length}</span></h3><p>{availability==='ALL'?'Track each batch and its original delivery records.':'Showing '+availabilityLabel(availability).toLowerCase()+' stock.'}</p></div></div>
      {message&&<p role={failure?'alert':'status'} className={failure?'stock-inline-warning':'pricing-save-success'}>{message}</p>}
      <div className="receipt-batch-list">{groups.map((group,index)=>{
        const displayBatch=group.batchNumber||group.id;
        const layers=view.layers.filter(layer=>layer.batchId===group.id&&matchesAvailability({[layer.availability]:layer.quantity},availability));
        return <article key={group.id} className={`receipt-batch-card ${group.id===focusBatch?'receipt-focused':''}`} aria-label={`Batch ${displayBatch}`}>
          <header><div className="receipt-batch-identity"><span className="receipt-batch-number">{index+1}</span><div><h4>Batch <span title={group.id}>{displayBatch}</span></h4><p>{group.expiryDate?'Expires '+group.expiryDate:'No expiry recorded'}{can('mrp_view')?' · Printed MRP '+money(group.mrpPaise):''}</p></div></div><div className="receipt-batch-total"><strong>{group.quantity} {unit}</strong><span>remaining</span></div></header>
          <div className="receipt-batch-status">{[['sellable',group.sellable,'success'],['pending',group.pending,'warning'],['blocked',group.blocked,'danger']].filter(([,quantity])=>quantity>0).map(([key,quantity,tone])=><Badge key={key} tone={tone}>{quantity} {unit} {availabilityLabel(key).toLowerCase()}</Badge>)}</div>
          <TableScroll><Table className={financial?'receipt-financial-table':'receipt-stock-table'}><thead><tr><th>Delivery source</th><th>Documents</th><th>Received</th><th>Remaining</th><th>Status</th>{showCost&&<th>Unit cost</th>}{showMargin&&<th>Current margin / Issue</th>}{preview&&<><th>Proposed margin</th><th>Result at {money(preview.price)}</th></>}</tr></thead><tbody>{layers.map(layer=>{
            const after=preview?.rows.find(row=>row.id===layer.id);
            return <tr key={layer.id} className={layer.id===focusReceipt?'receipt-focused':''}>
              <td><p className="receipt-supplier">{layer.supplierName||'Source not recorded'}</p><p className="receipt-meta">{layer.receivedAt?.slice(0,10)||'Date unavailable'} · {layer.invoiceNumber||'Invoice not recorded'}</p>{layer.costSource==='EXISTING_STOCK_SETUP'&&<p className="receipt-meta">Existing stock</p>}</td>
              <td><ReceiptDocuments layer={layer}/></td>
              <td className="whitespace-nowrap">{layer.receivedQuantity==null?'Unavailable':`${layer.receivedQuantity} ${unit}`}</td><td className="font-semibold whitespace-nowrap">{layer.quantity} {unit}</td>
              <td><Badge tone={layer.availability==='sellable'?'success':layer.availability==='blocked'?'danger':'warning'}>{availabilityLabel(layer.availability)}</Badge></td>
              {showCost&&<td className="whitespace-nowrap">{money(layer.unitCostPaise)}</td>}{showMargin&&<td><strong>{layer.grossMargin!=null?layer.grossMargin.toFixed(2)+'%':'—'}</strong><p className="receipt-meta">{layer.issues.map(key=>ISSUE_LABELS[key]).join(' · ')}</p></td>}
              {preview&&<><td>{showMargin&&after?.previewMargin!=null?after.previewMargin.toFixed(2)+'%':'—'}</td><td>{after?<Badge tone={after.previewIssue==='READY'?'success':after.previewIssue==='BLOCKED'?'danger':'warning'}>{after.previewIssue==='READY'?'Eligible for sale':after.previewIssues.map(key=>ISSUE_LABELS[key]).join(' · ')}</Badge>:'—'}</td></>}
            </tr>;
          })}{!layers.length&&<tr><td colSpan={5+Number(showCost)+Number(showMargin)+(preview?2:0)}>No matching receipt records.</td></tr>}</tbody></Table></TableScroll>
        </article>;
      })}</div>
      {!groups.length&&<p className="receipt-empty">{availability==='unallocated'?'These quantities have no linked batch or receipt details yet.':'No matching batch entries.'}</p>}
      {allowActions&&financial&&view.summary.pending>0&&can('pricing_approve')&&can('margin_view')&&<div className="stock-verify-action"><Button disabled={busy} variant="secondary" onClick={()=>review()}>Apply active price to stock</Button><p>Applies the saved selling price to eligible receipts. Unresolved pricing issues stay pending.</p></div>}
    </>}
  </section>;
}
