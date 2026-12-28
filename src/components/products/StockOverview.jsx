import {AVAILABILITY_OPTIONS,matchesAvailability} from '../../services/pricingView';
import { matchesDetails, productDetailValues } from '../../utils/detailSearch';
import {availabilitySummary} from '../../services/stockPresentation';
import usePricingViews from '../../hooks/usePricingViews';
import {useState,useEffect} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useData} from '../../context/DataContext';
import {useAuth} from '../../context/AuthContext';
import usePaginatedList from '../../hooks/usePaginatedList';
import {PRODUCT_SORTS} from '../../data/listSortOptions';
import PageHeader from '../patterns/PageHeader';
import ListPanel from '../patterns/ListPanel';
import ListToolbar from '../patterns/ListToolbar';
import SearchInput from '../ui/SearchInput';
import FilterSelect from '../ui/FilterSelect';
import Pagination,{SortSelect} from '../ui/Pagination';
import Table,{TableScroll} from '../ui/Table';
import Card from '../ui/Card';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import AdjustStockModal from './AdjustStockModal';
import StockDetailsModal from './StockDetailsModal';
import DamagedExpiredStock from './DamagedExpiredStock';

function stockStatus(product,view){const quantity=availabilitySummary(product,view).sellable,reorder=Number.isFinite(Number(product.reorderLevel??10))?Number(product.reorderLevel??10):10;return quantity<=0?'OUT_OF_STOCK':quantity<=reorder?'LOW_STOCK':'IN_STOCK';}
export default function StockOverview(){
  const {products,categories,brands,getIncomingQtyForProduct,getCategoryPath}=useData(),{can}=useAuth();
  const views=usePricingViews(),viewById=new Map(views.map(row=>[row.product.id,row.view]));
  const [params,setParams]=useSearchParams();
  const availability=AVAILABILITY_OPTIONS.some(option=>option.value===params.get('availability'))?params.get('availability'):'ALL';
  const [search,setSearch]=useState(''),[category,setCategory]=useState('ALL'),[brand,setBrand]=useState('ALL'),[status,setStatus]=useState('ALL');
  const [adjustment,setAdjustment]=useState(null),[selectedId,setSelectedId]=useState(null);
  const [showDamaged,setShowDamaged]=useState(false);
  const focusId=params.get('focus');
  /* eslint-disable react-hooks/set-state-in-effect -- Reset filters when navigating to a newly focused record. */
  useEffect(()=>{if(focusId){setSearch('');setCategory('ALL');setBrand('ALL');setStatus('ALL');}},[focusId]);
  /* eslint-enable react-hooks/set-state-in-effect */
  function setAvailability(value){const next=new URLSearchParams(params);next.set('availability',value);setParams(next);}
  function closeStock(){setSelectedId(null);const next=new URLSearchParams(params);next.delete('product');next.delete('batch');next.delete('receipt');setParams(next);}
  const selectedProduct=products.find(product=>product.id===(selectedId||params.get('product')));
  const tracked=products.filter(product=>(!product.status||product.status==='ACTIVE')||product.status==='ARCHIVED'&&Number(product.stockQuantity)>0);
  const filtered=tracked.filter(product=>{
    const parent=categories.find(item=>item.id===product.categoryId),departmentId=product.departmentId||parent?.parentId||parent?.id,selectedBrand=brands.find(item=>item.id===brand)?.name;
    const brandMatch=brand==='ALL'||product.brandId===brand||Boolean(selectedBrand&&product.brand?.toLowerCase()===selectedBrand.toLowerCase());
    const searchMatch=matchesDetails(search, productDetailValues(product,categories,{sellingPrice:can('selling_price_view'),mrp:can('mrp_view'),cost:can('products_view_cost')}),stockStatus(product,viewById.get(product.id)),getIncomingQtyForProduct(product.id));
    const statusMatch=status==='ALL'||(status==='PIPELINE'?getIncomingQtyForProduct(product.id)>0:stockStatus(product,viewById.get(product.id))===status);
    return brandMatch&&searchMatch&&statusMatch&&(category==='ALL'||departmentId===category)&&matchesAvailability(availabilitySummary(product,viewById.get(product.id)),availability);
  });
  const list=usePaginatedList(filtered,{resetKey:JSON.stringify([search,category,brand,status,availability]),sortOptions:PRODUCT_SORTS});
  const summaries=[['ALL','Tracked Products',tracked.length,'package','Distinct products, not total units'],['IN_STOCK','Healthy Stock',tracked.filter(p=>stockStatus(p,viewById.get(p.id))==='IN_STOCK').length,'check','Sellable above reorder level'],['LOW_STOCK','Low Stock',tracked.filter(p=>stockStatus(p,viewById.get(p.id))==='LOW_STOCK').length,'alert','Sellable at or below reorder level'],['OUT_OF_STOCK','No Sellable Stock',tracked.filter(p=>stockStatus(p,viewById.get(p.id))==='OUT_OF_STOCK').length,'ban','Zero sellable quantity']];
  return <div ref={node=>list.attachTop(node)} tabIndex={-1} className="page outline-none">
    <PageHeader title="Stock Overview" subtitle="Physical stock and sale readiness, together. Incoming purchase quantities remain separate." actions={<div className="flex flex-wrap gap-2"><Button variant="secondary" aria-haspopup="dialog" onClick={()=>setShowDamaged(true)}>Damaged / Expired</Button>{can('stock_adjust')&&<Button onClick={()=>setAdjustment({product:null})}><Icon name="sliders"/>Adjust Stock</Button>}</div>}/>
    {showDamaged&&<DamagedExpiredStock products={tracked} can={can} onClose={()=>setShowDamaged(false)}/>}
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">{summaries.map(([value,label,count,icon,description])=><Card key={value} as="button" type="button" aria-pressed={status===value} onClick={()=>setStatus(value)} className={`p-4 text-left flex items-center justify-between gap-3 cursor-pointer ${status===value?'border-blue-400 ring-2 ring-blue-500/20':'hover:border-slate-300'}`}><div><p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">{label}</p><p className="text-xl font-bold text-slate-900 mt-1">{count}</p><p className="text-[10px] text-slate-400 mt-1">{description}</p></div><div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0"><Icon name={icon}/></div></Card>)}</div>
    <ListPanel><ListToolbar><SearchInput label="Search stock" placeholder="Search product, barcode, SKU, brand..." value={search} onChange={event=>setSearch(event.target.value)}/><div className="toolbar-controls">
      <FilterSelect label="Category filter" value={category} onChange={setCategory} options={[{value:'ALL',label:'All Categories'},...categories.filter(item=>!item.parentId).map(item=>({value:item.id,label:item.name}))]}/>
      <FilterSelect label="Brand filter" value={brand} onChange={setBrand} options={[{value:'ALL',label:'All Brands'},...brands.map(item=>({value:item.id,label:item.name}))]}/>
      <FilterSelect label="Availability" value={availability} onChange={setAvailability} options={AVAILABILITY_OPTIONS}/><SortSelect list={list}/>
    </div></ListToolbar>
    {!filtered.length?<div className="panel-empty">No products match these stock filters.</div>:<TableScroll><Table><thead><tr><th>Product / SKU</th><th>Physical stock</th><th>Sellable</th><th className="text-right">Actions</th></tr></thead><tbody>{list.items.map(product=>{
      const view=viewById.get(product.id),summary=availabilitySummary(product,view),state=stockStatus(product,view),unit=product.unit||'pcs';
      return <tr key={product.id} data-record-focused={focusId === product.id || undefined} className="interactive-row" tabIndex={0} aria-label={`View stock details for ${product.name}`} onClick={()=>setSelectedId(product.id)} onKeyDown={event=>{if(event.target===event.currentTarget&&['Enter',' '].includes(event.key)){event.preventDefault();setSelectedId(product.id);}}}>
        <td><p className="font-semibold">{product.name}</p><p className="text-[11px] text-slate-400">{product.sku||product.barcode||'No SKU'}</p><p className="stock-subtext">{product.brand||'No brand'} · {getCategoryPath(product.categoryId)}</p>{product.status==='ARCHIVED'&&<Badge>Archived catalog item</Badge>}</td>
        <td><p className="font-semibold">{summary.physical} {unit}</p><div className="mt-1"><Badge tone={state==='IN_STOCK'?'success':state==='LOW_STOCK'?'warning':'danger'}>{state==='IN_STOCK'?'Healthy':state==='LOW_STOCK'?'Low stock':'Out of stock'}</Badge></div><p className="stock-subtext">Reorder {product.reorderLevel??10} · Incoming {getIncomingQtyForProduct(product.id)}</p></td>
        <td className="font-semibold text-emerald-700">{summary.sellable} {unit}</td>
        <td onClick={event=>event.stopPropagation()}><div className="flex justify-end flex-wrap gap-2">{can('stock_adjust')&&product.status!=='ARCHIVED'&&<Button variant="secondary" onClick={()=>setAdjustment({product})}><Icon name="sliders"/>Adjust stock</Button>}{can('stock_ledger_view')&&<Link className="button-secondary" to={`/inventory/ledger?product=${encodeURIComponent(product.id)}`}><Icon name="clipboard"/>View ledger</Link>}</div></td>
      </tr>;
    })}</tbody></Table></TableScroll>}<Pagination list={list} label="products"/></ListPanel>
    {selectedProduct&&<StockDetailsModal product={selectedProduct} categories={categories} availability={availability} incomingQty={getIncomingQtyForProduct(selectedProduct.id)} focusBatch={params.get('batch')||''} focusReceipt={params.get('receipt')||''} onClose={closeStock} onAdjust={()=>{closeStock();setAdjustment({product:selectedProduct});}}/>}
    <AdjustStockModal isOpen={Boolean(adjustment)} product={adjustment?.product||null} initialAction={adjustment?.action||''} initialLayer={adjustment?.layer||''} onClose={()=>setAdjustment(null)}/>
  </div>;
}
