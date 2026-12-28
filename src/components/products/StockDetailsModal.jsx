import {useId,useRef} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../../context/AuthContext';
import usePricingViews from '../../hooks/usePricingViews';
import {useModalFocusTrap} from '../../hooks/useModalFocusTrap';
import {stockAttention} from '../../services/stockPresentation';
import {canViewPricing} from '../../services/pricingView';
import {pricingUrl} from '../../config/pricingNavigation';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import InfoGrid from '../ui/InfoGrid';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import BatchStockPanel from './BatchStockPanel';
import StockAvailability from './StockAvailability';
import StockIssueBadges from './StockIssueBadges';
import SuccessNotice from '../ui/SuccessNotice';

export default function StockDetailsModal({product,categories,incomingQty,onClose,onAdjust,availability='ALL',focusBatch='',focusReceipt='',notice='',onDismissNotice}) {
  const {can}=useAuth(),rows=usePricingViews(),view=rows.find(row=>row.product.id===product.id)?.view;
  const ref=useRef(null),title=useId();
  useModalFocusTrap(true,onClose,ref);
  const issues=stockAttention(product,view),category=categories.find(c=>c.id===product.categoryId),unit=product.unit||'pcs';
  return <ModalPortal onClose={onClose}><div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4"><section ref={ref} role="dialog" aria-modal="true" aria-labelledby={title} className="stock-details-modal">
    <header><div><p className="stock-eyebrow">Inventory / Stock details</p><h2 id={title}>{product.name}</h2><p>{product.sku||'No SKU'} · {category?.name||'Uncategorized'} · {product.brand||'No brand'}</p></div><ModalCloseButton aria-label="Close stock details" onClick={onClose}/></header>
    <div className="stock-details-content">
      {notice&&<SuccessNotice onDismiss={onDismissNotice}>{notice}</SuccessNotice>}
      {view?<StockAvailability product={product} view={view}/>:<p role="status" className="stock-help">Physical stock: {product.stockQuantity||0} {unit}. Loading sale availability…</p>}
      {issues.length>0&&<div className="stock-details-attention"><StockIssueBadges product={product} issues={issues}/></div>}
      {view?.summary.unallocated>0&&<p className="stock-inline-warning">{view.summary.unallocated} {unit} have incomplete batch/receipt details. Changing a price cannot allocate them.</p>}
      <BatchStockPanel product={product} showSummary={false} availability={availability} focusBatch={focusBatch} focusReceipt={focusReceipt}/>
      <section className="stock-product-information" aria-label="Item information"><h3>Item information</h3><InfoGrid rows={[
        ['Category',category?.name||'Uncategorized'],['Brand',product.brand||'No brand'],['Barcode',product.barcode||'Not recorded'],['Stock rotation',product.stockRotation||'FIFO'],['Reorder level',`${product.reorderLevel??10} ${unit}`],['Incoming',`${incomingQty||0} ${unit}`],['Returns',product.returnable?'Accepted':'Not returnable']
      ]}/></section>
    </div>
    <footer><span>Open a PO or GRN to inspect its details here.</span><div>{can('stock_adjust')&&product.status!=='ARCHIVED'&&<Button variant="secondary" onClick={onAdjust}><Icon name="sliders"/>Adjust stock</Button>}{can('stock_ledger_view')&&<Link className="button-secondary" onClick={onClose} to={`/inventory/ledger?product=${encodeURIComponent(product.id)}`}><Icon name="clipboard"/>View ledger</Link>}{view?.summary.pending>0&&canViewPricing(can)&&<Link className="button button-primary" onClick={onClose} to={pricingUrl(product.id,{availability:'pending',receipt:focusReceipt,batch:focusBatch})}>Review pricing</Link>}</div></footer>
  </section></div></ModalPortal>;
}
