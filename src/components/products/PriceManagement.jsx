import {useState} from 'react';
import {publishAction} from '../../hooks/actionFeedback';
import {useSearchParams} from 'react-router-dom';
import {useData} from '../../context/DataContext';
import {useAuth} from '../../context/AuthContext';
import {usePricing} from '../../context/PricingContext';
import usePricingViews from '../../hooks/usePricingViews';
import usePaginatedList from '../../hooks/usePaginatedList';
import {AVAILABILITY_OPTIONS,pricingSearchText} from '../../services/pricingView';
import PageHeader from '../patterns/PageHeader';
import ListPanel from '../patterns/ListPanel';
import ListToolbar from '../patterns/ListToolbar';
import FilterSelect from '../ui/FilterSelect';
import SearchInput from '../ui/SearchInput';
import Icon from '../ui/Icon';
import Badge from '../ui/Badge';
import Table,{TableScroll} from '../ui/Table';
import Pagination,{SortSelect} from '../ui/Pagination';
import BatchStockPanel from './BatchStockPanel';
import {ProductPricingPanel} from './PricingControls';
import StockDetailsModal from './StockDetailsModal';
import AdjustStockModal from './AdjustStockModal';

const sorts=[{value:'oldest',label:'Oldest pending receipt',field:r=>r.view?.oldestPending||'9999'},{value:'pending',label:'Most pending units',field:r=>r.view?.summary.pending||0,type:'number',direction:'desc'},{value:'newest',label:'Latest receipt',field:r=>r.view?.latestReceipt||'',direction:'desc'},{value:'name',label:'Name A–Z',field:r=>r.product.name}];
export default function PriceManagement() {
  const rows=usePricingViews(),{categories,getIncomingQtyForProduct}=useData(),{can}=useAuth(),{stockInputs,error}=usePricing();
  const [params,setParams]=useSearchParams(),[tab,setTab]=useState('PENDING'),[search,setSearch]=useState('');
  const [stockProductId,setStockProductId]=useState(null),[adjustProduct,setAdjustProduct]=useState(null),[stockNotice,setStockNotice]=useState('');
  const selected=rows.find(r=>r.product.id===params.get('product'));
  const tracked=rows.filter(r=>r.product.status==='ACTIVE'||r.product.status==='ARCHIVED'&&r.product.stockQuantity>0);
  const query=search.trim().toLowerCase();
  const filtered=tracked.filter(r=>(tab==='ALL'||r.view?.needsAttention)&&(!query||pricingSearchText(r.product,r.view,categories,can).includes(query)));
  const list=usePaginatedList(filtered,{resetKey:`${tab}:${query}`,sortOptions:sorts});

  function open(row){setParams({product:row.product.id});}
  function showNotice(message){publishAction(message);}
  if(selected){
    const {product,view}=selected;
    const receiptAvailability=params.get('availability')==='unallocated'?'ALL':params.get('availability')||'ALL';
    return <div className="page">
      <div className="pricing-product-header">
      <PageHeader title={product.name} subtitle={`${product.sku||'No SKU'} · ${view?.summary.pending||0} ${product.unit||'pcs'} need pricing review`} actions={can('stock_view')&&<button type="button" className="button-secondary" aria-haspopup="dialog" onClick={()=>{setStockNotice('');setStockProductId(product.id);}}>View stock</button>}/>
      </div>
      {error&&<p role="alert" className="form-validation-error feedback-error"><Icon name="alert"/>{error}</p>}
      <ProductPricingPanel key={product.id} product={product} categories={categories} compact onNotice={showNotice} renderReceipts={()=><section className="card p-5 pricing-review-table"><div className="receipt-filter-toolbar"><p>Inspect each batch and open its source documents here.</p></div><BatchStockPanel product={product} financial showSummary={false} availability={receiptAvailability} focusBatch={params.get('batch')||''} focusReceipt={params.get('receipt')||''} toolbar={<FilterSelect label="Receipt availability" value={receiptAvailability} options={AVAILABILITY_OPTIONS.filter(option=>option.value!=='unallocated')} onChange={value=>{const next=new URLSearchParams(params);next.set('availability',value);setParams(next);}}/>}/></section>}/>
      {stockProductId===product.id&&<StockDetailsModal product={product} categories={categories} incomingQty={getIncomingQtyForProduct(product.id)} availability={receiptAvailability} focusBatch={params.get('batch')||''} focusReceipt={params.get('receipt')||''} notice={stockNotice} onDismissNotice={()=>setStockNotice('')} onClose={()=>setStockProductId(null)} onAdjust={()=>setAdjustProduct(product)}/>}
      {adjustProduct?.id===product.id&&<AdjustStockModal isOpen product={adjustProduct} onClose={()=>setAdjustProduct(null)} onSaved={()=>{setAdjustProduct(null);setStockNotice('Stock adjustment recorded.');}}/>}

    </div>;
  }

  return <div ref={node=>list.attachTop(node)} tabIndex={-1} className="page outline-none"><PageHeader title="Manage Pricing" subtitle="Review products whose received stock is waiting for a valid selling price."/>
    {params.get('product')&&!selected&&<p role="status" className="card p-4 text-slate-500">The requested product is unavailable or is still loading.</p>}
    {error&&<p role="alert" className="form-validation-error feedback-error"><Icon name="alert"/>{error}</p>}
    <ListPanel><ListToolbar search={<SearchInput label="Search products" placeholder="Search by name, barcode, SKU, brand..." value={search} onChange={event=>setSearch(event.target.value)} onClear={()=>setSearch('')}/>}><div className="toolbar-controls">
      <FilterSelect label="Products" value={tab} onChange={setTab} options={[{value:'ALL',label:'All products'},{value:'PENDING',label:'Selling price pending'}]}/>
      <SortSelect list={list}/>
    </div></ListToolbar>
      {!stockInputs ? <p className="panel-empty">Loading permitted stock records…</p> : !filtered.length ? <p className="panel-empty">No products match these pricing filters.</p> : (
        <TableScroll><Table>
          <thead><tr><th>Product / SKU</th>{can('selling_price_view') && <th>Active price</th>}<th>Affected stock</th><th>Issue / Status</th></tr></thead>
          <tbody>{list.items.map(row => <tr key={row.product.id} className="interactive-row" tabIndex={0} aria-label={`Open pricing details for ${row.product.name}`} onClick={() => open(row)} onKeyDown={event => {
            if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); open(row); }
          }}>
            <td><p className="font-semibold">{row.product.name}</p><p className="text-[11px] text-slate-500">{row.product.sku}</p></td>
            {can('selling_price_view') && <td>{row.view?.price ? `₹${(row.view.price / 100).toFixed(2)}` : 'Not priced'}</td>}
            <td>{row.view?.summary.pending || 0} {row.product.unit}</td>
            <td>{row.view?.summary.pending>0?<Badge tone="warning">Selling price pending</Badge>:<Badge tone={row.view?.ready?'success':'neutral'}>{row.view?.ready?'Ready':'No received stock'}</Badge>}</td>
          </tr>)}</tbody>
        </Table></TableScroll>
      )}
      <Pagination list={list} label="products"/>
    </ListPanel>
  </div>;
}
