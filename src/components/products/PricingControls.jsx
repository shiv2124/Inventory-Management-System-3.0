import { userErrorMessage } from '../../services/userErrorMessage.js';
import {pricingUrl} from '../../config/pricingNavigation';
import { Link } from 'react-router-dom';
import usePricingViews from '../../hooks/usePricingViews';
import { previewPrice, canViewPricing } from '../../services/pricingView';
import Table, {TableScroll} from '../ui/Table';
import InfoGrid from '../ui/InfoGrid';
import PriceChangeDialog from './PriceChangeDialog';
import DetailsList from '../ui/DetailsList';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { usePricing } from '../../context/PricingContext';
import { minimumMargin, marginPercent } from '../../../functions/pricingPolicy';
import CompactNumberField from '../ui/CompactNumberField';
import Button from '../ui/Button';
import StockIssueBadges from './StockIssueBadges';
import {stockAttention} from '../../services/stockPresentation';
import ModalPortal from '../ui/ModalPortal';
import { marginPolicyAffectsProduct, normalizeMarginCandidate } from '../../services/marginImpact';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { publishAction } from '../../hooks/actionFeedback';
import Icon from '../ui/Icon';
import FieldErrorNotice from '../ui/FieldErrorNotice';
import {focusInvalidField} from '../../utils/fieldVisibility';
import { useSuccessTimeout } from '../../hooks/useSuccessTimeout';

export function MarginPolicyEditor({ scope, label='Minimum gross margin', inherited='', variant='section', onNotice, onError }) {
  const { can }=useAuth(),{policies,perform}=usePricing();
  const saved=policies[scope]?.minimum;
  const {categories}=useData();
  const pricingViews=usePricingViews();
  const category=categories.find(item=>`category_${item.id}`===scope);
  const parentKey=category?.parentId?`category_${category.parentId}`:null;
  const parentMinimum=parentKey?policies[parentKey]?.minimum:null;
  const effective=inherited || (saved!=null ? `${saved}% - ${scope==='store'?'Store fallback':'Override'}` : parentMinimum!=null ? `${parentMinimum}% - ${categories.find(item=>item.id===category.parentId)?.name||'Parent category'}` : policies.store?.minimum!=null ? `${policies.store.minimum}% - Store fallback` : 'No minimum is configured');
  const [value,setValue]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[failure,setFailure]=useState(false),[impactPreview,setImpactPreview]=useState(null);
  const [dialogError,setDialogError]=useState('');
  const button=useRef(null);
  const marginInput=useRef(null);
  const dialogRef=useRef(null),confirmRef=useRef(null);
  useEffect(()=>{if(!message||failure)return undefined;const timer=window.setTimeout(()=>setMessage(''),2500);return()=>window.clearTimeout(timer);},[message,failure]);
  useModalFocusTrap(Boolean(impactPreview),()=>{if(!busy)setImpactPreview(null);},dialogRef,confirmRef);
  if (!can('margin_manage') && !can('margin_view')) return null;
  function policyName(source){
    if(source==='store')return 'Store fallback';
    if(source==='Not configured')return 'No minimum';
    if(source?.startsWith('product_'))return 'Product override';
    const matched=categories.find(item=>`category_${item.id}`===source);
    return matched?`${matched.name}${matched.parentId?' · Sub-category':' · Category'}`:source;
  }
  function policySummary(rule){return rule.minimum==null?policyName(rule.source):`${policyName(rule.source)} · ${rule.minimum}%`;}
  function preview(){
    if(busy)return;
    const raw=value===null?saved:value;
    let candidate;
    try{candidate=normalizeMarginCandidate(scope,raw);}
    catch(error){const text=userErrorMessage(error);setFailure(true);if(onError)onError(text);else setMessage(text);focusInvalidField(marginInput.current);return;}
    const targetCategory=scope.startsWith('category_')?categories.find(item=>item.id===scope.slice('category_'.length)):null;
    const nextPolicies={...policies,[scope]:{minimum:candidate}};
    const rows=pricingViews.flatMap(({product,view})=>{
      if(product.status!=='ACTIVE')return [];
      if(targetCategory){
        const productCategory=categories.find(item=>item.id===product.categoryId);
        const productRoot=product.departmentId||productCategory?.parentId||product.categoryId;
        if(targetCategory.parentId?product.categoryId!==targetCategory.id:productRoot!==targetCategory.id)return [];
      }
      const currentRule=minimumMargin(product,categories,policies);
      if(!marginPolicyAffectsProduct(scope,product,categories,currentRule.source))return [];
      const nextRule=minimumMargin(product,categories,nextPolicies);
      const layers=(view?.layers||[]).filter(layer=>layer.availability!=='blocked'&&Number(layer.quantity)>Number(layer.damagedQuantity||0));
      const priceMissing=layers.length>0&&!(Number(view?.price)>0);
      const margins=layers.map(layer=>layer.unitCostPaise>0&&Number(view?.price)>0?marginPercent(view.price,layer.unitCostPaise):null);
      const hasUnknown=!priceMissing&&layers.some((layer,index)=>margins[index]===null);
      const lowest=margins.filter(Number.isFinite).length?Math.min(...margins.filter(Number.isFinite)):null;
      const noPolicy=layers.length>0&&nextRule.minimum==null;
      const below=nextRule.minimum!=null&&margins.some(margin=>margin!==null&&margin+1e-8<nextRule.minimum);
      const quantity=layers.reduce((sum,layer)=>sum+Math.max(0,(Number(layer.quantity)||0)-(Number(layer.damagedQuantity)||0)),0);
      const needsApproval=quantity>0&&(hasUnknown||below||noPolicy);
      const approvedLayerIds=layers.filter(layer=>layer.availability==='sellable').map(layer=>layer.id);
      return [{id:product.id,name:product.name,currentPolicy:policySummary(currentRule),nextPolicy:policySummary(nextRule),margin:lowest,quantity,approvedLayerIds,unit:product.unit||'units',needsApproval,unknown:hasUnknown,priceMissing,below,noPolicy}];
    });
    const hasPricedStock=rows.some(row=>row.quantity>0&&!row.priceMissing);
    // Keep this in sync with both approveStock() and Firestore's
    // pricingAuthority(): all five permissions are needed to revalidate
    // existing stock after a policy change.
    const canRecheck=['pricing_approve','products_view_cost','mrp_view','margin_view','selling_price_view'].every(can);
    const permissionBlocked=hasPricedStock&&!canRecheck;
    const blocked=rows.some(row=>row.below||row.noPolicy||(row.unknown&&row.quantity>0))||permissionBlocked;
    setImpactPreview({candidate,rows,blocked,hasPricedStock,canRecheck,permissionBlocked});setMessage('');setFailure(false);setDialogError('');
  }
  async function save(){
    if(busy||!impactPreview||impactPreview.blocked)return;
    if(impactPreview.hasPricedStock&&!impactPreview.canRecheck){setImpactPreview(current=>({...current,blocked:true}));return;}
    setBusy(true);setMessage('');setFailure(false);
    try{
      const result=await perform({action:'setPolicy',scope,minimum:impactPreview.candidate});
      const stocked=impactPreview.rows.filter(row=>row.approvedLayerIds.length>0&&!row.priceMissing);
      let reviewFailed=false;
      if(stocked.length){
        try{
          const review=await perform({action:'approveStockMany',products:stocked.map(row=>({productId:row.id,layerIds:row.approvedLayerIds}))});
          reviewFailed=!review.success;
        }catch{reviewFailed=true;}
      }
      const unpriced=impactPreview.rows.filter(row=>row.quantity>0&&row.priceMissing).length;
      const notice=reviewFailed?`${result.message} Some batches still need review in Manage Pricing.`:unpriced?`${result.message} ${unpriced} affected product${unpriced===1?'':'s'} still need a unit price before stock can be reviewed for sale.`:result.message;
      if(onNotice)onNotice(notice);else publishAction(notice);
      setImpactPreview(null);
    }catch(error){setDialogError(userErrorMessage(error, 'Could not save the margin policy.'));}
    finally{setBusy(false);}
  }
  const control = <div>
    <div className="flex flex-wrap items-center gap-2.5">
      <CompactNumberField ref={marginInput} hideLabel label="Minimum margin (%)" min="0" max="99.99" required={scope==='store'} aria-required={scope==='store'||undefined} aria-label={label} value={value ?? saved ?? ''} disabled={busy} onChange={e=>{setValue(e.target.value);setMessage('');setFailure(false);}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();button.current?.focus();}}} placeholder={scope==='store'?'Required':'Inherit'} />
      <Button type="button" ref={button} disabled={busy} variant="secondary" onClick={preview}>{busy?'Saving...':'Save margin policy'}</Button>
    </div>
    <p className="mt-1.5 text-[11px] font-normal text-slate-500">{scope==='store'?'Used when no product or category rule is set.':'Blank uses the parent category or store rule.'}</p>
  </div>;
  const impactDialog = impactPreview && <ModalPortal onClose={()=>{if(!busy)setImpactPreview(null);}}>
    <div className="fixed inset-0 z-[100] bg-slate-900/45 backdrop-blur-xs p-4 flex items-center justify-center" onKeyDown={event=>{if(event.key==='Escape'&&!busy)setImpactPreview(null);}}>
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="margin-impact-title" className="bg-white rounded-2xl shadow-2xl ring-1 ring-slate-200 w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden">
        <header className="margin-impact-header px-6 py-5 border-b border-slate-200 bg-gradient-to-r from-blue-50 via-white to-indigo-50">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3 4 7v5c0 5 3.4 8 8 9 4.6-1 8-4 8-9V7l-8-4Z"/><path strokeLinecap="round" strokeLinejoin="round" d="m9 12 2 2 4-4"/></svg>
            </span>
            <div>
              <h2 id="margin-impact-title" className="text-lg font-bold text-slate-900">Review minimum margin impact</h2>
              <p className="text-sm text-slate-600 mt-1">{label}: {impactPreview.candidate==null?'Use inherited policy':`${impactPreview.candidate}% minimum`}</p>
            </div>
          </div>
        </header>
        {(dialogError||impactPreview.blocked)&&<div className="modal-feedback-slot"><p role="alert" className="feedback-error"><Icon name="alert"/> {dialogError||'This change would leave affected stock below the new minimum, required pricing permissions are missing, or margin data cannot be checked. The policy was not saved.'}</p></div>}
        <div className="p-5 overflow-auto text-xs">
          <p className="text-slate-600 mb-3">{scope.startsWith('product_')?'This product will use the policy shown under “After change”.':'Only products affected by this policy in the margin hierarchy are included. More specific overrides are excluded.'} A missing unit price does not prevent saving a margin policy; affected stock stays pending until a valid price is entered.</p>
          {impactPreview.rows.length ? <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr className="bg-slate-50 text-slate-500"><th className="p-3">Product</th><th className="p-3">Current policy</th><th className="p-3">After change</th><th className="p-3">Current lowest margin</th><th className="p-3">Remaining stock</th><th className="p-3">Result</th></tr></thead>
              <tbody>{impactPreview.rows.map(row=><tr key={row.id} className="border-t border-slate-200">
                <td className="p-3 font-semibold">{row.name}</td>
                <td className="p-3 text-slate-600">{row.currentPolicy}</td>
                <td className="p-3"><span className="inline-flex rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-blue-800">{row.nextPolicy}</span></td>
                <td className="p-3">{row.margin==null?'Unavailable':`${row.margin.toFixed(2)}%`}</td>
                <td className="p-3">{row.quantity} {row.unit}</td>
                <td className={`p-3 font-semibold ${row.below||row.unknown||row.noPolicy?'text-rose-700':row.priceMissing&&row.quantity?'text-amber-700':'text-emerald-700'}`}>{row.noPolicy?'No effective minimum':row.below?'Below new minimum':row.unknown&&row.quantity?'Cost unavailable':row.priceMissing&&row.quantity?'Unit price not set':row.quantity?'Meets policy':'No remaining stock to check'}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p className="rounded-lg bg-emerald-50 p-3 text-emerald-800">No active products currently use this policy.</p>}
        </div>
        <footer className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={()=>setImpactPreview(null)}>Cancel</Button>
          <Button ref={confirmRef} disabled={busy||impactPreview.blocked} onClick={save}>{busy?'Saving…':'Confirm margin policy'}</Button>
        </footer>
      </section>
    </div>
  </ModalPortal>;
  if(variant==='panel')return <section className="pricing-policy-section" aria-label={label}><h3>{label}</h3><InfoGrid rows={[
    ['Configured rule',saved==null?'Use inherited minimum':`${saved}% minimum`],['Effective minimum',effective]
  ]}/>{can('margin_manage')&&<div className="pricing-policy-control">{control}</div>}{failure&&<FieldErrorNotice anchorRef={marginInput} message={message}/>} {!failure&&message&&<p className="pricing-save-success" role="status">{message}</p>}{impactDialog}</section>;
  return <section className={variant==='panel'?'card p-6 text-xs':'border-t border-slate-200 mt-4 pt-4 mb-5 text-xs'} aria-label={label}>
    <h3 className="font-bold text-slate-900 mb-2">{label}</h3>
    <DetailsList rows={[
      ['Rule',saved == null ? scope==='store' ? 'Not configured' : 'Use inherited minimum' : `${saved}% minimum`],
      ['Effective minimum',effective],
      can('margin_manage') && ['Minimum margin (%)',control],
    ]} />
    {failure&&<FieldErrorNotice anchorRef={marginInput} message={message}/>} {!failure&&message&&<p className="pricing-save-success" role="status">{message}</p>}
    {impactDialog}
  </section>;
}

export function ProductPricingPanel({product,categories=[],compact=false,renderReceipts,onNotice}) {
  const {can}=useAuth(),{prices,policies,perform,stockInputs}=usePricing();
  const views=usePricingViews(),view=views.find(row=>row.product.id===product.id)?.view,current=prices[product.id];
  const [value,setValue]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[failure,setFailure]=useState(false),[confirmation,setConfirmation]=useState(null),[saveError,setSaveError]=useState('');
  useSuccessTimeout(!failure && message, () => setMessage(''));
  const input=useRef(null),button=useRef(null),inFlight=useRef(false);
  const rule=minimumMargin(product,categories,policies),canChange=can('pricing_approve')&&product.status==='ACTIVE';
  const impact=confirmation?previewPrice(view,product,confirmation.candidate,stockInputs?.date,policies.store?.minimum??null):null;
  const priceChanged=Boolean(confirmation&&(current?.version||0)!==confirmation.expectedVersion);
  function requestSave(){
    if(busy||!canChange)return;
    const next=previewPrice(view,product,value,stockInputs?.date,policies.store?.minimum??null);
    setMessage('');setSaveError('');
    if(next.error){setFailure(true);setMessage(next.error);focusInvalidField(input.current);return;}
    setConfirmation({candidate:value,expectedVersion:current?.version||0});
  }
  function closeConfirmation(){if(!inFlight.current){setConfirmation(null);setSaveError('');}}
  async function savePrice(){
    if(inFlight.current||!confirmation||priceChanged||!canChange)return;
    const latest=previewPrice(view,product,confirmation.candidate,stockInputs?.date,policies.store?.minimum??null);
    if(latest.error||!latest.canSave){setSaveError(latest.error||'Resolve the stock issues shown above before saving.');return;}
    inFlight.current=true;setBusy(true);setSaveError('');
    try{const result=await perform({action:'setPrice',productId:product.id,price:confirmation.candidate,expectedVersion:confirmation.expectedVersion});setFailure(false);if(onNotice)onNotice(result.message);else setMessage(result.message);setValue('');setConfirmation(null);}
    catch(error){setSaveError(userErrorMessage(error));}
    finally{inFlight.current=false;setBusy(false);}
  }
  return <>
    <dl className="pricing-review-summary">
      {can('selling_price_view')&&<div><dt>Active unit price</dt><dd>{current?.pricePaise?'₹'+(current.pricePaise/100).toFixed(2):'Not priced'}</dd></div>}
      {(can('margin_view')||can('margin_manage'))&&<div><dt>Minimum margin</dt><dd>{rule.minimum==null?'Not configured':rule.minimum+'%'} <small>{rule.source==='store'?'Store rule':rule.source.startsWith('product_')?'Product override':'Category rule'}</small></dd></div>}
      <div><dt>Pricing pending</dt><dd>{view?.summary.pending||0} {product.unit||'pcs'}</dd></div>
      {view&&stockAttention(product,view).length>0&&<div className="pricing-review-issues"><StockIssueBadges product={product} issues={stockAttention(product,view)}/></div>}
    </dl>
    {(can('selling_price_view')||canChange)&&<section className={compact?'pricing-review-editor':'pricing-review-editor mt-4'} aria-label="Unit price"><h3>Unit price</h3>{canChange?<><p className="stock-help">Enter the new price. Save unit price shows its stock and margin impact before confirmation.</p><div className="price-entry"><CompactNumberField className="pricing-price-field" ref={input} label="New unit price (₹)" min="0" max="1000000" value={value} onChange={event=>{setValue(event.target.value);setMessage('');}} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();button.current?.focus();}}} disabled={busy} aria-label="New unit price"/><Button size="small" ref={button} disabled={busy||!view} onClick={requestSave}>Save unit price</Button></div></>:<p className="stock-help">Changing the unit price requires its existing permission.</p>}
      {failure&&<FieldErrorNotice anchorRef={input} message={message}/>} {!failure&&message&&<p role="status" className="pricing-save-success">{message}</p>}
    </section>}
    {renderReceipts?.(null)}
    {can('selling_price_view')&&<section className="pricing-history-section" aria-label="Price history"><h3>Price history</h3>{current?.history?.length>0?<TableScroll><Table><thead><tr><th>Previous unit price</th><th>Date</th></tr></thead><tbody>{current.history.slice().reverse().map((entry,index)=><tr key={index}><td className="font-semibold">₹{(entry.pricePaise/100).toFixed(2)}</td><td>{entry.approvedAt?.slice(0,16).replace('T',' ')||'Not recorded'}</td></tr>)}</tbody></Table></TableScroll>:<p className="stock-help">No previous price changes.</p>}</section>}
    {(can('margin_view')||can('margin_manage'))&&<MarginPolicyEditor key={`product_${product.id}`} variant="panel" scope={`product_${product.id}`} label="Margin policy" inherited={rule.minimum==null?'No minimum is configured':`${rule.minimum}% · ${rule.source==='store'?'Store rule':rule.source.startsWith('product_')?'Product override':'Category rule'}`} onNotice={onNotice}/>}
    {confirmation&&impact&&<PriceChangeDialog product={product} view={view} impact={impact} currentPrice={current?.pricePaise} busy={busy} priceChanged={priceChanged} error={saveError} onClose={closeConfirmation} onConfirm={savePrice}/>}
  </>;
}

export function ProductPricingSummary({product,categories=[]}) {
  const {can}=useAuth(),{prices,policies}=usePricing();
  const rule=minimumMargin(product,categories,policies),price=prices[product.id]?.pricePaise;
  if(!can('selling_price_view')&&!can('margin_view')&&!can('margin_manage')&&!canViewPricing(can))return null;
  return <section className="border-t border-slate-200 mt-4 pt-4 text-xs"><h3 className="panel-title mb-2">Pricing</h3><DetailsList rows={[
    can('selling_price_view')&&['Active unit price',price?'₹'+(price/100).toFixed(2):'Not priced'],
    (can('margin_view')||can('margin_manage'))&&['Effective minimum margin',rule.minimum==null?'Not configured':rule.minimum+'% — '+(rule.source==='store'?'Store fallback':rule.source.startsWith('product_')?'Product override':categories.find(c=>'category_'+c.id===rule.source)?.name||'Category')],
    canViewPricing(can)&&['Pricing actions',<Link className="button-secondary button-small" to={pricingUrl(product.id)}>{can('pricing_approve')||can('margin_manage')?'Manage pricing':'View pricing'}</Link>],
  ]}/></section>;
}
