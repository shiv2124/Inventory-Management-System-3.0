import Facts from '../ui/DetailsList';
import { brandCategoryIds } from '../../data/catalogPolicy';
import { useAuth } from '../../context/AuthContext';
import { usePricing } from '../../context/PricingContext';
import { MarginPolicyEditor, ProductPricingSummary } from './PricingControls';
import BatchStockPanel from './BatchStockPanel';
import { StatusBadge as Status } from '../ui/Badge';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import { useEffect, useId, useRef, useState } from 'react';
import SuccessNotice from '../ui/SuccessNotice';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';

const ORIGIN_LABELS = { India: 'Domestic / Indian Brand', Imported: 'Imported / Global Brand', 'In-House Private Label': 'In-House / Store Brand' };
const TYPES = { PRODUCT: 'Product', CATEGORY: 'Category', SUBCATEGORY: 'Sub-category', BRAND: 'Brand' };
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0);


export default function CatalogDetailsModal({ item, mode = 'CATALOG', availability = 'ALL', focusBatch = '', focusReceipt = '', incomingQty = 0, pipelineLabel = '', categories = [], brands = [], products = [], canViewProducts = false, canEdit = false, canDelete = false, onClose, onEdit, onDelete, requestMeta = null, footerActions = null }) {
  const { can } = useAuth();
  const { prices } = usePricing();
  const modalRef = useRef(null);
  const titleId = useId();
  const bodyRef = useRef(null);
  const [feedback,setFeedback] = useState(null);
  useEffect(()=>{if(!feedback)return undefined;const timer=setTimeout(()=>setFeedback(null),feedback.error?5000:2500);return()=>clearTimeout(timer);},[feedback]);
  function showFeedback(message, error=false) {
    setFeedback({message,error});
    if(!error)bodyRef.current?.scrollTo({top:0,behavior:'smooth'});
  }
  useModalFocusTrap(Boolean(item), onClose, modalRef);
  if (!item?.data) return null;

  const { type, data } = item;
  const isProduct = type === 'PRODUCT';
  const isStockView = isProduct && mode === 'STOCK';
  const cat = categories.find(c => c.id === data.categoryId);
  const parent = categories.find(c => c.id === (isProduct ? cat?.parentId : data.parentId));
  const subCats = categories.filter(c => c.parentId === data.id);
  const linkedBrands = brands.filter(brand => brand.status === 'ACTIVE' && brandCategoryIds(brand).includes(type === 'SUBCATEGORY' ? data.parentId : data.id));
  const linked = canViewProducts ? products.filter(p => {
    if (p.status !== 'ACTIVE') return false;
    if (type === 'BRAND') return p.brandId ? p.brandId === data.id : p.brand?.toLowerCase() === data.name?.toLowerCase();
    const category = categories.find(c => c.id === p.categoryId);
    return p.categoryId === data.id || type === 'CATEGORY' && category?.parentId === data.id;
  }) : [];
  const stock = Number(data.stockQuantity) || 0;
  const threshold = Number(data.reorderLevel ?? 10);
  const stockLabel = stock <= 0 ? 'Out of stock' : stock <= threshold ? 'Low stock' : 'In stock';
  const identity = [
    ['Category', parent && cat ? parent.name + ' / ' + cat.name : cat?.name || 'Uncategorized'],
    ['Brand', data.brand || 'Store Brand'], ['SKU', data.sku || '—'], ['Barcode', data.barcode || '—'],
    ['Unit of measure', data.unit || 'pcs'], ['GST', (data.gstPercent ?? 5) + '%'],
  ];
  const stockFacts = [
    ['Category', parent && cat ? parent.name + ' / ' + cat.name : cat?.name || 'Uncategorized'],
    ['Brand', data.brand || 'Store Brand'],
    ['SKU', data.sku || '—'],
    ['Barcode', data.barcode || '—'],
    ['Unit of measure', data.unit || 'pcs'],
    ['Reorder level', '≤ ' + threshold + ' ' + (data.unit || 'pcs')],
    ['Order pipeline', pipelineLabel || (incomingQty > 0 ? `+${incomingQty} ${data.unit || 'pcs'} on the way` : 'None')],
    ['Stock rotation', data.stockRotation || 'FIFO'],
    ['Returns policy', data.returnable ? 'Accepted' : 'Not returnable'],
  ];
  const metadata = type === 'BRAND' ? [['Categories', brandCategoryIds(data).map(id => categories.find(c => c.id === id)?.name).filter(Boolean).join(', ') || 'Unassigned'], ['Origin', ORIGIN_LABELS[data.origin] || data.origin || 'India']]
    : type === 'SUBCATEGORY' ? [['Parent category', parent?.name || 'Unavailable']]
    : [['Sub-categories', subCats.length]];

  return (
    <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose}>
      <section ref={modalRef} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={e => e.stopPropagation()}
        className={`bg-white w-full ${isStockView?'max-w-5xl':'max-w-2xl'} max-h-[90dvh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col min-h-0 overflow-hidden text-xs animate-in fade-in zoom-in-95 duration-150`}>
        <header className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-5 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] text-blue-600 font-bold uppercase tracking-[0.16em] mb-2">
              {isStockView ? 'Inventory / Stock Overview' : `Items / ${TYPES[type]}`}
            </p>
            <h2 id={titleId} className="text-base font-bold text-slate-900 break-words">{data.name}</h2>
            <div className="flex flex-wrap items-center gap-3 mt-2"><Status value={data.status} />
              {data.createdAt && <span className="text-xs text-slate-500">Added {typeof data.createdAt === 'string' ? data.createdAt.slice(0, 10) : data.createdAt.toDate?.().toLocaleDateString('en-IN')}</span>}
            </div>
          </div>
          <ModalCloseButton aria-label="Close item details" onClick={onClose} />
        </header>

        {feedback&&<div className="modal-feedback-slot">{feedback.error
          ? <p role="alert" className="feedback-error"><Icon name="alert"/> {feedback.message}</p>
          : <SuccessNotice onDismiss={()=>setFeedback(null)}>{feedback.message}</SuccessNotice>}</div>}
        <div ref={bodyRef} className="min-h-0 overflow-y-auto p-6">
          {requestMeta}
          {isStockView ? (
            <div>
              <section aria-label="Available stock" className="pb-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Available shelf stock</p>
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl font-bold tracking-tight tabular-nums text-slate-900">{stock}</span>
                    <span className="text-sm text-slate-500">{data.unit || 'pcs'}</span>
                  </div>
                </div>
                <Status value={stock <= 0 ? 'OUT_OF_STOCK' : stock <= threshold ? 'LOW_STOCK' : 'IN_STOCK'}>{stockLabel}</Status>
              </section>
              <section className="pt-4">
                <h3 className="font-bold text-slate-900 mb-2">Stock & item details</h3>
                <Facts rows={stockFacts} /><BatchStockPanel product={data} availability={availability} focusBatch={focusBatch} focusReceipt={focusReceipt} />
              </section>
            </div>
          ) : isProduct ? (
            <div>
              <div>
                <section className="pt-4"><h3 className="font-bold text-slate-900 mb-2">Product information</h3><Facts rows={identity} /></section>
                <section className="mt-4 border-t border-slate-200 pt-4"><h3 className="font-bold text-slate-900 mb-2">Product policy</h3><Facts rows={[
                  ['Rotation', data.stockRotation || 'FIFO'],
                  ['Returns', data.returnable ? 'Accepted' : 'Not returnable'],
                ]} /></section>
                <ProductPricingSummary key={data.id} product={data} categories={categories} />
              </div>
            </div>
          ) : (
            <>
              <section className="mb-5"><h3 className="font-bold text-slate-900 mb-2">{TYPES[type]} information</h3><Facts rows={[...metadata, ...(canViewProducts ? [['Active products', linked.length]] : [])]} /></section>
              {['CATEGORY','SUBCATEGORY'].includes(type) && data.status === 'ACTIVE' && <MarginPolicyEditor key={data.id} scope={`category_${data.id}`} label={`${TYPES[type]} minimum gross margin`} onNotice={message=>showFeedback(message)} onError={message=>showFeedback(message,true)} />}
              {type === 'CATEGORY' && <section className="mb-5"><div className="flex items-baseline justify-between border-b border-slate-200 pb-3"><h3 className="font-bold text-slate-900">Sub-categories</h3><span className="text-xs text-slate-500">{subCats.length} entries</span></div>
                {subCats.length ? <ul className="divide-y divide-slate-100">{subCats.map(sub => <li key={sub.id} className="flex items-center justify-between gap-4 py-3"><span className="font-medium">{sub.name}</span><Status value={sub.status} /></li>)}</ul> : <p className="py-6 text-sm text-slate-500">No sub-categories yet.</p>}
              </section>}
              {type === 'CATEGORY' && <section className="mb-5"><div className="flex items-baseline justify-between border-b border-slate-200 pb-3"><h3 className="font-bold text-slate-900">Brands</h3><span className="text-xs text-slate-500">{linkedBrands.length} entries</span></div>
                {linkedBrands.length ? <ul className="divide-y divide-slate-100">{linkedBrands.map(brand => <li key={brand.id} className="flex items-center justify-between gap-4 py-3"><span className="font-medium">{brand.name}</span><Status value={brand.status} /></li>)}</ul> : <p className="py-6 text-sm text-slate-500">No brands linked yet.</p>}
              </section>}
              {canViewProducts && <section><div className="flex items-baseline justify-between border-b border-slate-200 pb-3"><h3 className="font-bold text-slate-900">Active products</h3><span className="text-xs text-slate-500">{linked.length} items</span></div>
                {linked.length ? <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-500"><tr><th className="py-3 font-medium">Product / SKU</th><th className="py-3 px-3 font-medium text-right">Stock</th><th className="py-3 font-medium text-right">Unit price</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{linked.map(p => <tr key={p.id}><td className="py-4 pr-3"><p className="font-semibold text-slate-900">{p.name}</p><p className="mt-1 font-mono text-slate-500">{p.sku || 'No SKU'}</p></td><td className="px-3 py-4 text-right whitespace-nowrap tabular-nums">{p.stockQuantity ?? 0} {p.unit || 'pcs'}</td><td className="py-4 text-right font-semibold tabular-nums">{!can('selling_price_view') ? 'Restricted' : prices[p.id]?.pricePaise > 0 ? money(prices[p.id].pricePaise / 100) : 'Pricing pending'}</td></tr>)}</tbody></table></div> : <p className="py-8 text-sm text-slate-500">No active products linked to this {TYPES[type]?.toLowerCase()}.</p>}
              </section>}
            </>
          )}
        </div>

        <footer className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex flex-wrap items-center gap-2">{footerActions}{canEdit && <Button type="button" onClick={() => { onClose(); onEdit?.(item); }} variant="edit"><span aria-hidden="true"><Icon name="edit" /></span> Edit {TYPES[type]?.toLowerCase()}</Button>}
            {canDelete && <Button type="button" onClick={() => { onClose(); onDelete?.(item); }} variant="danger"><span aria-hidden="true"><Icon name="trash" /></span> Delete</Button>}</div>
          
        </footer>
      </section>
    </div>
    </ModalPortal>
  );
}
