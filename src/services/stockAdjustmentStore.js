import { runTransaction } from 'firebase/firestore';
import { tenantDoc, tenantCollection } from './tenantFirestore.js';
import { planStockAdjustment } from './stockAdjustments.js';

// One transaction and one ledger entry for up to four existing batches.
export async function saveMultiStockAdjustment(db, uid, {productId, action, rows, reason,userName}) {
  if(!uid||!productId||!reason?.trim()||reason.trim().length>250)throw new Error('Enter a reason for this adjustment.');
  if(!Array.isArray(rows)||rows.length<2||rows.length>4)throw new Error('Select two to four batches.');
  const movement=tenantDoc(tenantCollection(db,'stock_movements'));
  const ref=name=>tenantDoc(db,name,productId);
  return runTransaction(db,async tx=>{
    const [p,b,r,l]=await Promise.all(['products','batch_stock','receipt_stock','batch_labels'].map(name=>tx.get(ref(name))));
    if(!p.exists()||!b.exists()||!r.exists()||!l.exists())throw new Error('Batch details are incomplete.');
    const product=p.data(),groups=structuredClone(b.data().groups),layers=structuredClone(r.data().layers),labels=l.data().groups;
    const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
    const seen=new Set(), allocations=[];let delta=0;
    for(const row of rows){
      const layer=layers[row.layerId],batchId=layer?.batchId,label=labels[batchId],group=groups[batchId];
      if(!layer||!label||!group||seen.has(batchId))throw new Error('Select each complete batch only once.');
      seen.add(batchId);
      const plan=planStockAdjustment({action,quantity:row.quantity,layer,group:{...group,...label},today});
      layers[row.layerId]={...layer,quantity:plan.layerQuantity,damagedQuantity:plan.damagedQuantity};
      groups[batchId]={...group,quantity:Math.round((group.quantity+plan.delta)*1000)/1000};
      allocations.push({action,layerId:row.layerId,batchId,quantity:plan.quantity,batchNumber:label.batchNumber||batchId});
      delta=Math.round((delta+plan.delta)*1000)/1000;
    }
    const balance=Math.round((product.stockQuantity+delta)*1000)/1000;
    if(balance<0||balance>100000)throw new Error('Stock changed. Refresh and check quantities.');
    const now=new Date().toISOString(),operation={type:'ADJUSTMENT',id:movement.id};
    tx.set(ref('receipt_stock'),{...r.data(),layers,quantity:Math.round((r.data().quantity+delta)*1000)/1000,lastOperation:operation,updatedAt:now,hasDamage:true});
    tx.set(ref('batch_stock'),{...b.data(),groups,quantity:Math.round((b.data().quantity+delta)*1000)/1000,lastOperation:operation,updatedAt:now});
    if(delta)tx.update(ref('products'),{stockQuantity:balance,lastStockOperation:{...operation,deltaQuantity:delta}});
    tx.set(movement,{id:movement.id,productId,productName:product.name,deltaQuantity:delta,balanceAfter:balance,
      type:action==='MARK_DAMAGED'?'STOCK_DAMAGE':delta>0?'ADJUST_ADD':'ADJUST_DEDUCT',
      reason:reason.trim(),batchNumber:'Multiple batches',batchAllocations:{action:'MULTI',rows:allocations},
      userId:uid,userName:userName||'Staff',createdAt:now});
    return {success:true,newStock:balance};
  });
}

export async function saveStockAdjustment(db, uid, input) {
  const { productId, action, quantity, reason } = input;
  if (!uid || !productId || !reason?.trim() || reason.trim().length > 250) throw new Error('Enter a reason for this adjustment.');
  const movement = tenantDoc(tenantCollection(db, 'stock_movements'));
  const ref = (name, id = productId) => tenantDoc(db, name, id);
  const newLayerId = 'adj_' + movement.id;
  const layerId = input.newBatch ? newLayerId : input.layerId;
  return runTransaction(db, async tx => {
    const snapshots=[];
    for(const name of ['products','batch_stock','receipt_stock','batch_labels']) snapshots.push(await tx.get(ref(name)));
    const [p,b,r,labels]=snapshots;
    if (!p.exists()) throw new Error('Product not found.');
    const product=p.data(), batches=b.data() || {groups:{}}, receipts=r.data() || {layers:{}};
    const layers=structuredClone(receipts.layers || {}), groups=structuredClone(batches.groups || {});
    let layer=layers[layerId], batchId=layer?.batchId, group=groups[batchId], costs;
    let label=labels.data()?.groups?.[batchId];
    if (input.newBatch) {
      if (action !== 'FOUND' || layer) throw new Error('A new batch can only be used for found stock.');
      const cost=Number(input.unitCost), mrp=Number(input.mrp), expiry=String(input.expiryDate || '');
      if (!(cost > 0 && mrp > cost && mrp <= 1000000) || ![cost,mrp].every(n=>Number.isSafeInteger(Math.round(n*100))&&Math.abs(n*100-Math.round(n*100))<0.00001) || !/^\d{4}-\d{2}-\d{2}$/.test(expiry)
        || !Number.isFinite(Date.parse(expiry)) || new Date(expiry).toISOString().slice(0,10)!==expiry) throw new Error('Enter a valid cost, MRP above cost, and expiry date.');
      batchId=newLayerId; group={id:batchId,quantity:0}; layer={batchId,quantity:0,damagedQuantity:0,receivedAt:new Date().toISOString(),expiryDate:expiry,costSource:'EXISTING_STOCK_SETUP',supplierName:'Stock adjustment'};
      costs=await tx.get(ref('product_costs'));
      label={id:batchId,batchNumber:`ADJ-${movement.id}`,mrpPaise:Math.round(mrp*100),expiryDate:expiry};
    }
    if (!layer || !group || !label) throw new Error('Select a batch with complete receipt details.');
    const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
    const plan=planStockAdjustment({action,quantity,layer,group:{...group,...label},today});
    const balance=Math.round(((Number(product.stockQuantity)||0)+plan.delta)*1000)/1000;
    if (balance < 0 || balance > 100000 || (groups[batchId]?.quantity || 0)+plan.delta < 0) throw new Error('Stock changed. Refresh and check the batch quantity.');
    layers[layerId]={...layer,quantity:plan.layerQuantity,damagedQuantity:plan.damagedQuantity};
    groups[batchId]={...group,quantity:Math.round(((group.quantity||0)+plan.delta)*1000)/1000};
    const now=new Date().toISOString(), operation={type:'ADJUSTMENT',id:movement.id};
    if (input.newBatch) {
      tx.set(ref('batch_labels'),{productId,groups:{[batchId]:label}},{merge:true});
      const old=costs.data() || {productId,purchasePrice:0};
      tx.set(ref('product_costs'),{...old,openingCosts:{...(old.openingCosts||{}),[layerId]:{unitCostPaise:Math.round(Number(input.unitCost)*100),initialQuantity:plan.quantity}},updatedAt:now});
    }
    tx.set(ref('receipt_stock'),{productId,layers,quantity:Math.round(Object.values(layers).reduce((s,l)=>s+l.quantity,0)*1000)/1000,lastOperation:operation,updatedAt:now,
      ...(receipts.hasDamage||action==='MARK_DAMAGED'?{hasDamage:true}:{})});
    tx.set(ref('batch_stock'),{productId,groups,quantity:Math.round(Object.values(groups).reduce((s,g)=>s+g.quantity,0)*1000)/1000,lastOperation:operation,updatedAt:now});
    if (plan.delta) tx.update(ref('products'),{stockQuantity:balance,lastStockOperation:{...operation,deltaQuantity:plan.delta}});
    tx.set(movement,{id:movement.id,productId,productName:product.name,deltaQuantity:plan.delta,balanceAfter:balance,
      type:action==='MARK_DAMAGED'?'STOCK_DAMAGE':plan.delta>0?'ADJUST_ADD':'ADJUST_DEDUCT',
      reason:reason.trim(),batchNumber:label.batchNumber||batchId,expiryDate:label.expiryDate||'',
      batchAllocations:{action,layerId,batchId,quantity:plan.quantity},userId:uid,userName:input.userName||'Staff',createdAt:now});
    return {success:true,newStock:balance};
  });
}
