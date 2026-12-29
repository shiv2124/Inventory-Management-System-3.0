import { userErrorMessage } from '../../services/userErrorMessage.js';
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
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import Icon from '../ui/Icon';
import {useModalFocusTrap} from '../../hooks/useModalFocusTrap';
import {useRef} from 'react';
import {publishAction} from '../../hooks/actionFeedback';
import {stockAdjustmentReference} from '../../services/stockAdjustmentReference';

const money=value=>value==null?'Unavailable':`₹${(value/100).toFixed(2)}`;
const availabilityLabel=value=>value==='pending'?'Pricing pending':value==='blocked'?'Blocked / expired':'Sellable';

export default function BatchStockPanel({product,financial=false,showSummary=true,comparison=null,availability='ALL',focusBatch='',focusReceipt='',allowActions=true,history=false,toolbar=null}) {
  const rows=usePricingViews(),{perform,stockInputs}=usePricing(),{can}=useAuth();
  const view=rows.find(row=>row.product.id===product.id)?.view;
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[failure,setFailure]=useState(false);
  const [historyOpen,setHistoryOpen]=useState(false),[page,setPage]=useState(null),[layerPages,setLayerPages]=useState({});
  async function review(layerId){if(busy)return;setBusy(true);setMessage('');try{const result=await perform({action:layerId?'allowMargin':'approveStock',productId:product.id,...(layerId?{layerId}:{})});setFailure(false);publishAction(result.message);}catch(error){setFailure(true);setMessage(userErrorMessage(error));}finally{setBusy(false);}}
  const unit=product.unit||'pcs',showCost=financial&&can('products_view_cost'),showMargin=financial&&can('margin_view')&&can('selling_price_view');
  const depleted=(view?.groups||[]).filter(group=>Number(group.quantity)===0);
  const groups=(view?.groups||[]).filter(group=>(history?Number(group.quantity)===0:Number(group.quantity)>0)&&matchesAvailability({...group,blocked:group.blockedQuantity},availability));
  const pageSize=10, focusedIndex=groups.findIndex(group=>group.id===focusBatch||view?.layers.some(layer=>layer.id===focusReceipt&&layer.batchId===group.id));
  const pageIndex=Math.min(page??Math.max(0,Math.floor(focusedIndex/pageSize)),Math.max(0,Math.ceil(groups.length/pageSize)-1));
  const visibleGroups=groups.slice(pageIndex*pageSize,(pageIndex+1)*pageSize);
  const physicalStatus=(layer,group)=>layer.quantity===0?'Depleted':(layer.expiryDate||group.expiryDate)&&(layer.expiryDate||group.expiryDate)<stockInputs?.date?'Expired':layer.damagedQuantity>=layer.quantity&&layer.quantity>0?'Damaged':group.blocked?'Blocked':'In stock';
  const preview=comparison&&!comparison.error?comparison:null;
  return <section className="receipt-batches" aria-label="Batches and receipts">
    {!view?<p className="stock-help">Loading permitted stock records…</p>:<>
      {showSummary&&!financial&&<StockAvailability product={product} view={view}/>}
      <div className="receipt-batches-heading"><div><h3>{history?'Depleted batches':'Batches & receipts'} <span>{groups.length}</span></h3><p>{history?'Batches with no physical stock remaining.':availability==='ALL'?'Track each batch and its original delivery records.':'Showing '+availabilityLabel(availability).toLowerCase()+' stock.'}</p></div>
        <div className="receipt-batch-tools">{!history&&<Button variant="secondary" onClick={()=>setHistoryOpen(true)}><Icon name="history"/>Batch history ({depleted.length})</Button>}{toolbar}</div>
      </div>
      {message&&<p role={failure?'alert':'status'} className={failure?'stock-inline-warning':'pricing-save-success'}>{message}</p>}
      <div className="receipt-batch-list">{visibleGroups.map((group,index)=>{
        const displayBatch=group.batchNumber||group.id;
        const layers=view.layers.filter(layer=>layer.batchId===group.id&&(history?Number(layer.quantity)===0:Number(layer.quantity)>0)&&matchesAvailability({[layer.availability]:layer.quantity},availability));
        const layerPage=layerPages[group.id]||0, visibleLayers=layers.slice(layerPage*20,(layerPage+1)*20);
        return <article key={group.id} className={`receipt-batch-card ${group.id===focusBatch?'receipt-focused':''}`} aria-label={`Batch ${displayBatch}`}>
          <header><div className="receipt-batch-identity"><span className="receipt-batch-number">{pageIndex*pageSize+index+1}</span><div><h4>Batch <span title={group.id}>{displayBatch}</span></h4><p>{group.expiryDate?'Expires '+group.expiryDate:'No expiry recorded'}{financial&&can('mrp_view')?' · Printed Price '+money(group.mrpPaise):''}</p></div></div><div className="receipt-batch-total"><strong>{group.quantity} {unit}</strong><span>remaining</span></div></header>
          <TableScroll><Table className={financial?'receipt-financial-table':'receipt-stock-table'}><thead><tr><th>Delivery source</th><th>Documents</th><th>Received</th><th>Remaining</th><th>Status</th>{showCost&&<th>Purchase cost</th>}{showMargin&&<th>Current margin / Issue</th>}{preview&&<><th>Proposed margin</th><th>Result at {money(preview.price)}</th></>}</tr></thead><tbody>{visibleLayers.map(layer=>{
            const after=preview?.rows.find(row=>row.id===layer.id);
            return <tr key={layer.id} className={layer.id===focusReceipt?'receipt-focused':''}>
              <td><p className="receipt-supplier">{stockAdjustmentReference(layer)?'Stock adjustment':layer.supplierName||'Source not recorded'}</p><p className="receipt-meta">{layer.receivedAt?.slice(0,10)||'Date unavailable'}{!stockAdjustmentReference(layer)&&' · '+(layer.invoiceNumber||'Invoice not recorded')}</p>{layer.costSource==='EXISTING_STOCK_SETUP'&&!stockAdjustmentReference(layer)&&<p className="receipt-meta">Existing stock</p>}</td>
              <td><ReceiptDocuments layer={{...layer,productId:product.id}}/></td>
              <td className="whitespace-nowrap">{layer.receivedQuantity==null?'Unavailable':`${layer.receivedQuantity} ${unit}`}</td><td className="font-semibold whitespace-nowrap">{layer.quantity} {unit}{layer.damagedQuantity>0&&<p className="text-xs text-rose-600">{layer.damagedQuantity} damaged</p>}</td>
              <td>{history?<Badge tone="neutral">Depleted</Badge>:financial?<Badge tone={layer.availability==='sellable'?'success':layer.availability==='blocked'?'danger':'warning'}>{availabilityLabel(layer.availability)}</Badge>:<Badge tone={physicalStatus(layer,group)==='In stock'?'success':physicalStatus(layer,group)==='Depleted'?'neutral':'danger'}>{physicalStatus(layer,group)}{layer.damagedQuantity>0&&layer.damagedQuantity<layer.quantity?' · '+layer.damagedQuantity+' damaged':''}</Badge>}</td>
              {showCost&&<td className="whitespace-nowrap">{money(layer.unitCostPaise)}</td>}{showMargin&&<td><strong>{layer.grossMargin!=null?layer.grossMargin.toFixed(2)+'%':'—'}</strong><p className="receipt-meta">{layer.issues.map(key=>ISSUE_LABELS[key]).join(' · ')}</p></td>}
              {preview&&<><td>{showMargin&&after?.previewMargin!=null?after.previewMargin.toFixed(2)+'%':'—'}</td><td>{after?<Badge tone={after.previewIssue==='READY'?'success':after.previewIssue==='BLOCKED'?'danger':'warning'}>{after.previewIssue==='READY'?'Eligible for sale':after.previewIssues.map(key=>ISSUE_LABELS[key]).join(' · ')}</Badge>:'—'}</td></>}
            </tr>;
          })}{!layers.length&&<tr><td colSpan={5+Number(showCost)+Number(showMargin)+(preview?2:0)}>No matching receipt records.</td></tr>}</tbody></Table></TableScroll>
          {layers.length>20&&<div className="receipt-batch-pages"><Button variant="secondary" disabled={!layerPage} onClick={()=>setLayerPages(p=>({...p,[group.id]:layerPage-1}))}>Previous</Button><span>Receipts {layerPage+1} / {Math.ceil(layers.length/20)}</span><Button variant="secondary" disabled={(layerPage+1)*20>=layers.length} onClick={()=>setLayerPages(p=>({...p,[group.id]:layerPage+1}))}>Next</Button></div>}
        </article>;
      })}</div>
      {groups.length>pageSize&&<div className="receipt-batch-pages"><Button variant="secondary" disabled={pageIndex===0} onClick={()=>setPage(pageIndex-1)}>Previous</Button><span>Page {pageIndex+1} of {Math.ceil(groups.length/pageSize)}</span><Button variant="secondary" disabled={(pageIndex+1)*pageSize>=groups.length} onClick={()=>setPage(pageIndex+1)}>Next</Button></div>}
      {!groups.length&&<p className="receipt-empty">{availability==='unallocated'?'These quantities have no linked batch or receipt details yet.':'No matching batch entries.'}</p>}
      {allowActions&&financial&&view.summary.pending>0&&can('pricing_approve')&&can('margin_view')&&<div className="stock-verify-action"><Button disabled={busy} variant="secondary" onClick={()=>review()}>Apply active price to stock</Button><p>Applies the saved unit price to eligible receipts. Unresolved pricing issues stay pending.</p></div>}
    </>}
    {!history&&historyOpen&&<BatchHistoryDialog product={product} financial={financial} onClose={()=>setHistoryOpen(false)}/>}
  </section>;
}

function BatchHistoryDialog({product,financial,onClose}) {
  const ref=useRef(null);
  useModalFocusTrap(true,onClose,ref);
  return <ModalPortal onClose={onClose}><div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
    <section ref={ref} role="dialog" aria-modal="true" aria-label="Batch history" className="stock-details-modal">
      <header><div><h2>Batch history</h2><p>{product.name} · {product.sku}</p></div><ModalCloseButton onClick={onClose}/></header>
      <div className="stock-details-content"><BatchStockPanel product={product} financial={financial} showSummary={false} history allowActions={false}/></div>
    </section>
  </div></ModalPortal>;
}
