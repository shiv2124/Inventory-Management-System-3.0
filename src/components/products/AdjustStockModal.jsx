import { useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { usePricing } from '../../context/PricingContext';
import { db, auth } from '../../config/firebase';
import { saveStockAdjustment, saveMultiStockAdjustment } from '../../services/stockAdjustmentStore';
import { planStockAdjustment, damagedUnits } from '../../services/stockAdjustments';
import { buildPricingView } from '../../services/pricingView';
import { projectAvailability } from '../../services/liveInventory';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { finishAction } from '../../hooks/actionFeedback';
import { focusInvalidField } from '../../utils/fieldVisibility';
import Form from '../ui/Form';
import Button from '../ui/Button';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import CustomSelect from '../common/CustomSelect';
import { DatePicker } from '../ui/DatePicker';
import Icon from '../ui/Icon';
import { acceptsStockQuantity } from '../../utils/numericInput';

const actions = [
  {value:'MARK_DAMAGED',label:'Mark units as damaged'},
  {value:'FOUND',label:'Add found stock'},
  {value:'REMOVE',label:'Remove lost / count correction'},
  {value:'DISCARD_DAMAGED',label:'Discard damaged units'},
  {value:'DISCARD_EXPIRED',label:'Discard expired units'},
];
const money = paise => paise == null ? '—' : '₹'+(paise/100).toFixed(2);
const Required = () => <span className="text-rose-600" aria-hidden="true"> *</span>;
export default function AdjustStockModal(props) {
  if(!props.isOpen)return null;
  return <AdjustStockForm key={[props.product?.id,props.initialAction,props.initialLayer].join('|')} {...props}/>;
}
function AdjustStockForm({onClose,product=null,initialAction='',initialLayer='',onSaved}) {
  const {products,categories,stockCostOrders}=useData(), {can,currentUser}=useAuth();
  const {stockInputs,batchLabels,prices,policies}=usePricing();
  const modal=useRef(null), first=useRef(null), actionRef=useRef(null), form=useRef(null);
  const [productId,setProduct]=useState(product?.id||''),[action,setAction]=useState(initialAction||'MARK_DAMAGED');
  const [quantities,setQuantities]=useState(initialLayer?{[initialLayer]:''}:{});
  const [newBatch,setNewBatch]=useState(false),[quantity,setQuantity]=useState(''),[reason,setReason]=useState('');
  const [mrp,setMrp]=useState(''),[cost,setCost]=useState(''),[expiry,setExpiry]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [expiredAcknowledged,setExpiredAcknowledged]=useState(false);
  useModalFocusTrap(true,onClose,modal,product?undefined:first);
  const target=products.find(p=>p.id===productId);
  const today=stockInputs?.date||new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
  const view=target&&stockInputs?buildPricingView(target,categories,stockInputs,batchLabels,stockCostOrders||[],prices,policies,can):null;
  const groups=stockInputs?.batches[productId]?.groups||{}, labels=batchLabels[productId]?.groups||{};
  const layers=Object.entries(stockInputs?.receipts[productId]?.layers||{}).map(([id,l])=>({
    ...l,id,group:{...groups[l.batchId],...labels[l.batchId]},
    unitCostPaise:view?.layers.find(x=>x.id===id)?.unitCostPaise
  }));
  const eligible=l=>{
    const damaged=damagedUnits(l), expired=Boolean(l.group.expiryDate&&l.group.expiryDate<today);
    if(action==='FOUND')return Boolean(labels[l.batchId]);
    if(action==='DISCARD_DAMAGED')return damaged>0;
    if(action==='DISCARD_EXPIRED')return expired&&l.quantity>damaged;
    if(action==='MARK_DAMAGED')return !expired&&l.quantity>damaged;
    return l.quantity>damaged;
  };
  const available=layers.filter(eligible);
  const rows=Object.entries(quantities).filter(([,q])=>Number(q)>0).map(([layerId,q])=>({layerId,quantity:q}));
  let preview=null;
  if(target&&stockInputs&&!newBatch&&rows.length){
    try{
      const receipts=structuredClone(stockInputs.receipts),batches=structuredClone(stockInputs.batches);
      let delta=0;
      for(const row of rows){
        const layer=layers.find(l=>l.id===row.layerId);
        if(!layer)throw new Error('Unknown batch');
        const plan=planStockAdjustment({action,quantity:row.quantity,layer,group:layer.group,today});
        Object.assign(receipts[productId].layers[row.layerId],{quantity:plan.layerQuantity,damagedQuantity:plan.damagedQuantity});
        batches[productId].groups[layer.batchId].quantity+=plan.delta;
        delta+=plan.delta;
      }
      const before=projectAvailability([target],categories,stockInputs)[productId];
      const after=projectAvailability([{...target,stockQuantity:Number(target.stockQuantity)+delta}],categories,{...stockInputs,receipts,batches})[productId];
      preview={before,after};
    }catch{/* Invalid quantities are explained on submission. */}
  }
  const canNew=['stock_adjust','products_view_cost','mrp_view','mrp_record'].every(can);
  function changeAction(v){setAction(v);setQuantities({});setNewBatch(false);setError('');}
  function setRow(id,v){if(!acceptsStockQuantity(v))return;setQuantities(prev=>({...prev,[id]:v}));setError('');}
  async function submit(e){
    e.preventDefault();if(busy)return;setError('');
    let invalidField=null;
    try{
      if(!target){invalidField=first.current;throw new Error('Select a product.');}
      if(!can('mrp_view'))throw new Error('Printed Price viewing permission is required to adjust receipt batches.');
      if(!reason.trim()){invalidField=form.current?.querySelector('[data-adjust-field="Reason"]');throw new Error('Enter a reason for this adjustment.');}
      if(newBatch){
        if(!canNew||!(Number(quantity)>0)){invalidField=form.current?.querySelector('[data-adjust-field="Quantity"]');throw new Error('Enter new batch details and quantity.');}
        if(expiry&&expiry<today&&!expiredAcknowledged){invalidField=form.current?.querySelector('[data-expired-confirm]');throw new Error('Confirm that this expired stock will remain blocked from sale.');}
      }else{
        if(!rows.length){invalidField=form.current?.querySelector('[data-adjust-quantity]');throw new Error('Enter a quantity for at least one eligible batch.');}
        if(rows.length>4){invalidField=form.current?.querySelectorAll('[data-adjust-quantity]')[4];throw new Error('Adjust up to four batches at a time.');}
        for(const row of rows){
          invalidField=[...form.current.querySelectorAll('[data-adjust-quantity]')].find(el=>el.dataset.adjustQuantity===row.layerId);
          const layer=available.find(l=>l.id===row.layerId);
          if(!layer)throw new Error('This batch is not eligible for the selected adjustment.');
          planStockAdjustment({action,quantity:row.quantity,layer,group:layer.group,today});
        }
      }
      invalidField=null;
      setBusy(true);
      const userName=currentUser?.name||currentUser?.displayName||'Staff';
      if(!newBatch&&rows.length>1)await saveMultiStockAdjustment(db,auth.currentUser?.uid,{productId,action,rows,reason,userName});
      else await saveStockAdjustment(db,auth.currentUser?.uid,{productId,action,quantity:newBatch?quantity:rows[0].quantity,reason,
        layerId:rows[0]?.layerId,newBatch,mrp,unitCost:cost,expiryDate:expiry,userName});
      finishAction({message:'Stock adjustment recorded.',onClose,onSaved,item:target});
    }catch(e){setError(e.message||'Could not save adjustment.');if(invalidField)window.requestAnimationFrame(()=>focusInvalidField(invalidField));}finally{setBusy(false);}
  }
    const field=(label,value,set,type='text')=>label==='Quantity'
      ? <label className="block font-semibold">{label}<Required/><input required data-adjust-field={label} className="form-input w-full mt-1" type="text" inputMode="decimal" value={value} onChange={e=>{if(acceptsStockQuantity(e.target.value))set(e.target.value);}} disabled={busy}/></label>
      : type==='date'
    ? <div className="block font-semibold">{label}<Required/><DatePicker native keyboardNavigation className="w-full mt-1" ariaLabel={label} value={value} onChange={e=>set(e.target.value)} disabled={busy}/></div>
    : <label className="block font-semibold">{label}<Required/><input required data-adjust-field={label} className="form-input w-full mt-1" type={type} step={type==='number'?(label==='Quantity'?'0.001':'0.01'):undefined} maxLength={label==='Reason'?250:undefined} value={value} onChange={e=>set(e.target.value)} disabled={busy}/></label>;
  return <ModalPortal onClose={onClose}><div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
    <section ref={modal} role="dialog" aria-modal="true" aria-label="Adjust stock" className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90dvh] flex flex-col overflow-hidden">
      <header className="flex justify-between items-center px-6 py-4 border-b border-slate-200 bg-slate-50/75 shrink-0"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-600"><Icon name="sliders"/></span><div><h2 className="font-bold text-lg text-slate-900">Adjust stock</h2><p className="text-sm text-slate-500">Check receipt details and enter quantities for the batches being adjusted.</p></div></div><ModalCloseButton onClick={onClose} disabled={busy}/></header>
      <Form ref={form} onSubmit={submit} className="flex flex-col min-h-0 flex-1 text-xs">
        <div className="overflow-y-auto p-6 space-y-4">
          {error&&<p role="alert" className="stock-inline-warning">{error}</p>}
          {!can('mrp_view')&&<p role="alert" className="stock-inline-warning">Printed Price viewing permission is required to adjust receipt batches.</p>}
          <div><label className="block font-semibold mb-1">Product<Required/></label><CustomSelect ref={first} searchable menuPlacement="floating" value={productId} disabled={busy||Boolean(product)}
            placeholder="Select product" ariaLabel="Product" options={products.filter(p=>p.status==='ACTIVE'||p.id===productId).map(p=>({value:p.id,label:p.name+' · '+(p.sku||'')}))}
            onChange={v=>{setProduct(v);setQuantities({});setNewBatch(false);setError('');}} onSelectAndNext={()=>actionRef.current?.focus()}/></div>
          <div><label className="block font-semibold mb-1">Adjustment<Required/></label><CustomSelect ref={actionRef} menuPlacement="floating" value={action} options={actions} ariaLabel="Adjustment" disabled={busy}
            onChange={changeAction} onSelectAndNext={()=>form.current?.querySelector('[data-adjust-next]')?.focus()}/></div>
          {action==='FOUND'&&canNew&&<label className="flex gap-2 items-center"><input data-adjust-next type="checkbox" checked={newBatch} onChange={e=>{setNewBatch(e.target.checked);setQuantities({});}}/> Found stock belongs to a new batch</label>}
          {newBatch?<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {field('Purchase cost',cost,setCost,'number')}
            {field('Printed Price',mrp,setMrp,'number')}{field('Expiry date',expiry,v=>{setExpiry(v);setExpiredAcknowledged(false);},'date')}
            {field('Quantity',quantity,setQuantity,'number')}
            {expiry&&expiry<today&&<label className="stock-inline-warning sm:col-span-2"><input data-expired-confirm type="checkbox" checked={expiredAcknowledged} onChange={e=>setExpiredAcknowledged(e.target.checked)}/> This batch has expired. Confirm to record it as blocked stock.</label>}
          </div>:target&&<div>
            <h3 className="font-semibold mb-2">Receipt batches</h3>
            <p className="text-slate-500 mb-2">Enter quantities for up to 4 batches per adjustment.</p>
            {!stockInputs?<p>Loading batch details…</p>:!available.length?<p className="text-slate-500">No eligible stock in this product for this adjustment.</p>:
            <div className="overflow-x-auto"><table className="w-full text-left"><thead className="text-xs text-slate-500"><tr>
              {['Batch','Supplier',...(can('products_view_cost')?['Purchase cost']:[]),...(can('mrp_view')?['Printed Price']:[]),'Expiry','Physical','Damaged','Adjust qty'].map(s=><th key={s} className="p-2 whitespace-nowrap">{s}{s==='Adjust qty'&&<Required/>}</th>)}
            </tr></thead><tbody>{available.map(l=><tr key={l.id} className="border-t border-slate-200">
              <td className="p-2 break-all">{l.group.batchNumber||l.batchId}</td><td className="p-2">{l.supplierName||'—'}</td>
              {can('products_view_cost')&&<td className="p-2">{money(l.unitCostPaise)}</td>}{can('mrp_view')&&<td className="p-2">{money(l.group.mrpPaise)}</td>}
              <td className="p-2 whitespace-nowrap">{l.group.expiryDate||'—'}</td><td className="p-2">{l.quantity}</td><td className="p-2">{damagedUnits(l)}</td>
              <td className="p-2"><input data-adjust-next data-adjust-quantity={l.id} aria-label={'Adjust quantity for '+(l.group.batchNumber||l.batchId)} type="text" inputMode="decimal" className="form-input w-24" value={quantities[l.id]||''} onChange={e=>setRow(l.id,e.target.value)} disabled={busy}/></td>
            </tr>)}</tbody></table></div>}
            {rows.length>0&&<p className="text-slate-500 mt-2">Selected {rows.length} batch(es) · {rows.reduce((s,r)=>s+Number(r.quantity),0)} units</p>}
          </div>}
          {preview&&<div className="rounded-lg border border-slate-200 p-3">
            <h3 className="font-semibold mb-2">Before / after preview</h3>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              {[['Physical','physical'],['Sellable','sellable'],['Blocked / expired','blocked']].map(([label,key])=><span key={key}>{label}: {preview.before?.[key]??0} → {preview.after?.[key]??0}</span>)}
            </div>
          </div>}
          {field('Reason',reason,setReason)}
        </div>
        <footer className="adjust-stock-footer shrink-0 border-t border-slate-200 bg-white px-6 py-4 flex justify-end gap-2"><Button type="submit" disabled={busy||!target}>{busy?'Saving…':'Record adjustment'}</Button></footer>
      </Form>
    </section>
  </div></ModalPortal>;
}
