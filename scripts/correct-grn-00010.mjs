import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';

const apply = process.argv.includes('--apply');
const projectId = process.env.VITE_FIREBASE_PROJECT_ID;
if (!projectId) throw new Error('Set VITE_FIREBASE_PROJECT_ID to the intended project.');
const target = 'GRN-2026-00010';
// Values inspected on the product pricing pages at the same PO unit cost.
const expected = [
  ['Dettol Handwash Original 200ml', 78, 56787, 95],
  ['Dove Cream Beauty Bathing Bar 125g', 32, 363453, 45],
  ['Amul Butter 100g', 50, 245252, 60],
  ['Dove Original Beauty Bar 75g', 25, 232235, 35],
  ['Amul Gold Milk 1L', 64, 245252, 82],
];
const batchId = (id, paise, expiry) => 'BAT-' + createHash('sha256').update(JSON.stringify([id,paise,expiry])).digest('hex');
const shard = id => /^[0-9A-F]/.test(id)?'0':/^[G-V]/.test(id)?'1':/^[W-Za-j]/.test(id)?'2':'3';
const check = (condition, message) => { if (!condition) throw new Error(message); };
const db = getFirestore(initializeApp({ credential: applicationDefault(), projectId }));
const hits = await db.collectionGroup('goods_receipts').where('grnNumber','==',target).get();
check(hits.size === 1, 'Expected exactly one matching GRN across stores.');
const receiptRef = hits.docs[0].ref;
check(/^stores\/[^/]+\/goods_receipts\/[^/]+$/.test(receiptRef.path), 'Unexpected receipt path.');
const root = receiptRef.parent.parent;
const ref = (collection, id) => root.collection(collection).doc(id);
async function plan(tx) {
  const receipt = (await tx.get(receiptRef)).data();
  check(receipt?.grnNumber === target, 'Receipt changed.');
  const po = (await tx.get(ref('purchase_orders',receipt.poId))).data();
  const mrpRef = ref('grn_mrp',receiptRef.id);
  const mrpDoc = (await tx.get(mrpRef)).data();
  check(po && mrpDoc?.groups, 'PO or GRN MRP projection missing.');
  const nextReceipt = structuredClone(receipt);
  const nextMrp = structuredClone(mrpDoc);
  const updates = [], guards = new Map(), report = [];
  const used = new Set();
  for (const [name,cost,wrong,right] of expected) {
    const matches = nextReceipt.receivedItems.filter(item=>item.productName===name);
    check(matches.length===1, 'Missing or duplicate product: '+name);
    const item=matches[0], id=item.productId;
    check(!used.has(id), 'Duplicate product.'); used.add(id);
    const poLine=po.items?.find(line=>line.productId===id);
    const costPaise=po.unitCosts?.[id] ?? Math.round(Number(poLine?.unitCost)*100);
    check(costPaise===cost*100, 'PO cost changed: '+name);
    const [stockSnap,batchSnap,labelSnap,approvalSnap,moveSnap,requestSnap]=await Promise.all([
      'receipt_stock','batch_stock','batch_labels','stock_approvals','stock_movements','receipt_pricing_requests'
    ].map(c=>tx.get(ref(c,c==='stock_movements'?receiptRef.id+'_'+id:id))));
    const stock=stockSnap.data(), batch=batchSnap.data(), labels=labelSnap.data();
    check(stock?.layers && batch?.groups && labels?.groups, 'Stock records missing: '+name);
    const guardRef=ref('spark_sale_guards',shard(id));
    if(!guards.has(guardRef.path)) guards.set(guardRef.path,{ref:guardRef,data:structuredClone((await tx.get(guardRef)).data()||{products:{}}),layers:[]});
    const guard=guards.get(guardRef.path);
    const approval=structuredClone(approvalSnap.data()||{productId:id,layers:{}});
    const nextStock=structuredClone(stock), nextBatch=structuredClone(batch), nextLabels=structuredClone(labels);
    const movement=structuredClone(moveSnap.data());
    const allocations=item.batchAllocations||[];
    const bad=allocations.filter(a=>Number(nextMrp.groups[a.batchId]?.mrp)===wrong || labels.groups[a.batchId]?.mrpPaise===wrong*100);
    check(bad.length===1, 'Expected one incorrect batch: '+name);
    const a=bad[0], oldId=a.batchId, oldLabel=labels.groups[oldId];
    check(oldLabel && oldLabel.mrpPaise===wrong*100 && oldLabel.expiryDate, 'Unexpected original label: '+name);
    const matching=Object.entries(stock.layers).filter(([,l])=>l.grnId===receiptRef.id && l.batchId===oldId);
    check(matching.length===1, 'Expected one receipt layer: '+name);
    const [layerId,layer]=matching[0];
    check(layer.quantity===layer.receivedQuantity && layer.quantity===a.quantity && layer.quantity>0, 'Stock already moved; reconcile manually: '+name);
    const candidates=Object.values(stock.layers).filter(l=>l.grnId!==receiptRef.id && labels.groups[l.batchId]?.mrpPaise===right*100);
    let previous=false;
    for(const l of candidates){
      let historicalCost=l.unitCostPaise;
      if(!Number.isSafeInteger(historicalCost) && l.poId){
        const historicalPO=(await tx.get(ref('purchase_orders',l.poId))).data();
        historicalCost=historicalPO?.unitCosts?.[id] ?? Math.round(Number(historicalPO?.items?.find(line=>line.productId===id)?.unitCost)*100);
      }
      if(historicalCost===costPaise) previous=true;
    }
    check(previous, 'Matching-cost historical MRP missing: '+name);
    const newId=batchId(id,right*100,oldLabel.expiryDate);
    check(newId!==oldId && nextBatch.groups[oldId]?.quantity>=layer.quantity, 'Invalid batch balance: '+name);
    const number=oldLabel.batchNumber ? oldLabel.batchNumber.replace(/-[0-9A-F]{10}$/,'-'+newId.slice(-10).toUpperCase()) : '';
    const newLabel={...oldLabel,id:newId,mrpPaise:right*100,...(number?{batchNumber:number}:{})};
    if(nextLabels.groups[newId]) check(nextLabels.groups[newId].mrpPaise===right*100 && nextLabels.groups[newId].expiryDate===oldLabel.expiryDate,'Conflicting destination label.');
    nextLabels.groups[newId]=nextLabels.groups[newId]||newLabel;
    nextBatch.groups[oldId].quantity-=layer.quantity;
    if(nextBatch.groups[oldId].quantity===0) delete nextBatch.groups[oldId];
    nextBatch.groups[newId]={id:newId,quantity:(nextBatch.groups[newId]?.quantity||0)+layer.quantity};
    nextStock.layers[layerId].batchId=newId;
    a.batchId=newId; if(number) a.batchNumber=number;
    delete nextMrp.groups[oldId]; nextMrp.groups[newId]={mrp:right,...(number?{batchNumber:number}:{})};
    if(movement?.batchAllocations) for(const m of movement.batchAllocations) if(m.batchId===oldId){m.batchId=newId;if(number)m.batchNumber=number;if('mrp' in m)m.mrp=right;}
    if(approval.layers) delete approval.layers[layerId];
    if(guard.data.products?.[id]?.layers) delete guard.data.products[id].layers[layerId];
    guard.layers.push(layerId);
    updates.push({id,nextStock,nextBatch,nextLabels,approval,movement,request:requestSnap.data(),layerId,hasApproval:approvalSnap.exists,hasMovement:moveSnap.exists});
    report.push({product:name,cost,oldMrp:wrong,newMrp:right,quantity:layer.quantity});
  }
  return {nextReceipt,nextMrp,updates,guards,report};
}
try {
  const result=await db.runTransaction(async tx=>{
    const p=await plan(tx);
    if(apply){
      const now=new Date().toISOString();
      tx.set(receiptRef,p.nextReceipt); tx.set(ref('grn_mrp',receiptRef.id),p.nextMrp);
      for(const u of p.updates){
        tx.set(ref('receipt_stock',u.id),{...u.nextStock,updatedAt:now});
        tx.set(ref('batch_stock',u.id),{...u.nextBatch,updatedAt:now});
        tx.set(ref('batch_labels',u.id),u.nextLabels);
        if(u.hasApproval) tx.set(ref('stock_approvals',u.id),{...u.approval,changedLayerIds:[u.layerId],updatedAt:now});
        if(u.hasMovement) tx.set(ref('stock_movements',receiptRef.id+'_'+u.id),u.movement);
        tx.set(ref('receipt_pricing_requests',u.id),{...(u.request||{}),productId:u.id,status:'PENDING',reason:'MRP_CORRECTION_REVIEW',updatedAt:now});
      }
      for(const g of p.guards.values()) if(g.data.products) tx.set(g.ref,{...g.data,changedLayerIds:g.layers});
      tx.create(ref('mrp_correction_audits',receiptRef.id+'_'+Date.now()),{grnNumber:target,receiptId:receiptRef.id,reason:'Correct mistyped MRP using same-cost historical receipts',changes:p.report,createdAt:now});
    }
    return p.report;
  });
  console.log(JSON.stringify({mode:apply?'APPLIED':'DRY RUN',store:root.id,changes:result},null,2));
} finally { await db.terminate(); }
