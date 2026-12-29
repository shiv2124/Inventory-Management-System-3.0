import { receiptProgress } from './receiptProgress.js';
import {payloadIssue} from './fieldPolicy.js';
import { validIdentifier } from './identifierPolicy.js';
import { purchaseCostIssue, receiptMrpIssue } from './purchaseCost.js';
import { may, minimumMargin, stockSummary, stockEligibility, marginPercent } from './pricingPolicy.js';
import { reviewPRLines, reservePR, prAllocation, isApprovedPR } from './prAllocation.js';
import { supplierOrderIssue } from './supplierProducts.js';
import { deliveryDateIssue, storeCalendarDate } from './purchaseDeliveryDate.js';
const fail = (message, code = 'failed-precondition') => { throw Object.assign(new Error(message), { code }); };
const identifier = value => { if (typeof value !== 'string' || !/^[\w-]{1,128}$/.test(value)) fail('Invalid record identifier.', 'invalid-argument'); return value; };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const rows = snapshot => snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
const hash = async parts => 'BAT-' + [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts))))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
const cents = value => { const number = Number(value); if (!Number.isFinite(number) || number < 0 || Math.abs(number * 100 - Math.round(number * 100)) > 0.00001) fail('Enter a non-negative amount with up to two decimal places.', 'invalid-argument'); return Math.round(number * 100); };
async function actorFor(db, uid) {
  const snap = await db.doc(`users/${uid}`).get();
  if (!snap.exists) fail('Staff profile is missing.', 'permission-denied');
  const actor = { ...snap.data(), uid };
  if ((actor.isActive ?? actor['isActive ']) !== true) fail('Staff account is inactive.', 'permission-denied');
  const role = await db.doc(`roles/${identifier(actor.roleId)}`).get();
  return { ...actor, permissions: role.exists ? role.data().permissions || [] : [] };
}
const requirePerm = (actor, permission) => { if (!may(actor, permission)) fail(`Permission required: ${permission}.`, 'permission-denied'); };
const validateBusiness = work => { try { return work(); } catch(error) { fail(error.message); } };
async function transactionFor(db,actor,work) {
  return db.runTransaction(async tx=>{
    const fresh=await actorFor({doc:path=>({get:()=>tx.get(db.doc(path))})},actor.uid);
    if(fresh.roleId!==actor.roleId || JSON.stringify(fresh.permissions)!==JSON.stringify(actor.permissions))fail('Your permissions changed. Reload before continuing.','permission-denied');
    return work(tx);
  });
}

// Public operation gateway. Financial data is filtered before it reaches the browser.
export async function handleInventoryAction(db, uid, data) {
  const limitIssue=payloadIssue(data);if(limitIssue)throw Object.assign(new Error(limitIssue),{code:'invalid-argument'});
  const actor = await actorFor(db, uid), action = data?.action;
  if (action === 'receivingData') {
    const result={};
    if(may(actor,'products_view_cost'))result.productCosts=rows(await db.collection('product_costs').get()).map(cost=>redactFinancial(cost,actor));
    if (['pr_view','pr_create','pr_approve','po_create','po_approve'].some(p=>may(actor,p))) result.requisitions=rows(await db.collection('purchase_requisitions').get()).map(pr=>redactFinancial(pr,actor));
    if (['purchases_view','po_create','po_approve','grn_create','grn_verify'].some(p=>may(actor,p))) {
      const orders=rows(await db.collection('purchase_orders').get());
      result.orders=orders.filter(po=>may(actor,'purchases_view')||may(actor,'po_create')||may(actor,'po_approve')||may(actor,'grn_verify')||['ORDERED','PARTIALLY_RECEIVED'].includes(po.status)).map(po=>redactFinancial(po,actor));
    }
    if (['grn_view','grn_create','grn_verify','spot_purchase'].some(p=>may(actor,p))) result.receipts=rows(await db.collection('goods_receipts').get()).map(grn=>redactFinancial(grn,actor));
    if (may(actor,'stock_ledger_view')) result.movements=rows(await db.collection('stock_movements').get()).map(movement=>redactFinancial(movement,actor));
    return result;
  }
  if (action === 'reviewPR') {
    requirePerm(actor,'pr_approve');
    const ref=db.doc(`purchase_requisitions/${identifier(data.prId)}`);
    if(!['APPROVE','REJECT','REVIEW_LINES'].includes(data.decision))fail('Invalid PR review decision.');
    return transactionFor(db,actor,async tx=>{
      const snap=await tx.get(ref);
      if(!snap.exists||snap.data().status!=='PENDING_APPROVAL')fail('This PR was already reviewed. Refresh the requisition.');
      const pr=snap.data();
      if(actor.roleId!=='role_admin'&&pr.createdByUid===uid)fail('You cannot approve your own Purchase Requisition.','permission-denied');
      const note=String(data.note||'').trim().slice(0,500);
      const reviews=data.lineReviews||Object.fromEntries(pr.items.map(line=>[line.productId,{decision:data.decision==='APPROVE'?'APPROVE':'REJECT',approvedQty:data.decision==='APPROVE'?line.requestedQty:0,reason:note}]));
      const result=validateBusiness(()=>reviewPRLines(pr,reviews));
      tx.update(ref,{...result,reviewNote:note,reviewedBy:actor.name||'Purchase Manager',reviewedByUid:uid,reviewedAt:new Date().toISOString()});
      return {success:true,message:'PR review saved.'};
    });
  }
  if (action === 'availability') {
    if (!['stock_view','pos_billing','pricing_approve','margin_manage'].some(p=>may(actor,p))) fail('Stock access denied.','permission-denied');
    const [products,batches,costs,prices,categories,policies]=await Promise.all(['products','batch_stock','inventory_costs','retail_prices','categories','margin_policies'].map(name=>db.collection(name).get()));
    const map=snapshot=>Object.fromEntries(rows(snapshot).map(row=>[row.id,row]));
    const batchMap=map(batches),costMap=map(costs),priceMap=map(prices),policyMap=map(policies);
    return Object.fromEntries(rows(products).map(product=>[product.id,stockSummary(batchMap[product.id]?.groups||{},costMap[product.id]?.layers||{},priceMap[product.id]?.pricePaise,minimumMargin(product,rows(categories),policyMap),today(),Number(product.stockQuantity)||0)]));
  }
  if (action === 'receive') return receive(db, actor, data);
  if (action === 'spotPurchase') return spotPurchase(db, actor, data);
  if (action === 'dispatchStatus') {
    if(!['purchases_view','po_create','po_approve'].some(p=>may(actor,p)))fail('Purchasing access denied.','permission-denied');
    const snap=await db.doc(`purchase_order_dispatches/${identifier(data.poId)}`).get();
    return {record:snap.exists?Object.fromEntries(['status','recipient','sentAt','lastError'].filter(key=>snap.data()[key]!=null).map(key=>[key,snap.data()[key]])):null};
  }
  if (action === 'createPO') return createPO(db,actor,data);
  if (action === 'reviewPO') return reviewPO(db,actor,data);
  if (action === 'stock') return inspectStock(db, actor, identifier(data.productId));
  if (action === 'setPolicy') {
    requirePerm(actor, 'margin_manage');
    const scope = identifier(data.scope);
    if (scope !== 'store' && !/^(product|category)_[\w-]+$/.test(scope)) fail('Invalid margin scope.');
    const minimum = data.minimum === '' || data.minimum === null ? null : Number(data.minimum);
    if (minimum !== null && (!Number.isFinite(minimum) || minimum < 0 || minimum >= 100)) fail('Minimum margin must be from 0 to less than 100%.', 'invalid-argument');
    if (scope === 'store' && (minimum === null || minimum <= 0)) fail('Store minimum margin must be greater than 0%.', 'invalid-argument');
    if (scope.startsWith('category_') && minimum !== null && minimum <= 0) fail('Category minimum margin must be greater than 0%.', 'invalid-argument');
    if (scope !== 'store') {
      const kind = scope.startsWith('product_') ? 'products' : 'categories';
      const target = await db.doc(`${kind}/${scope.slice(scope.indexOf('_') + 1)}`).get();
      if (!target.exists || target.data().status !== 'ACTIVE') fail('Set a margin policy only after this catalog record is approved and active.');
    }
    await transactionFor(db,actor,async tx=>{
      if(scope!=='store') {
        const kind=scope.startsWith('product_')?'products':'categories';
        const target=await tx.get(db.doc(`${kind}/${scope.slice(scope.indexOf('_')+1)}`));
        if(!target.exists||target.data().status!=='ACTIVE')fail('Catalog record is no longer active.');
      }
      tx.set(db.doc(`margin_policies/${scope}`),{ minimum, updatedBy: uid, updatedAt: new Date().toISOString() });
    });
    return { success: true, message: 'Margin policy saved. Catalog information and approval status were not changed.' };
  }
  if (action === 'setPrice' || action === 'activatePrice') {
    if(!may(actor,'pricing_approve'))fail('Manage selling prices permission is required.','permission-denied');
    requirePerm(actor, 'selling_price_view');
    const productId = identifier(data.productId), pricePaise = cents(data.price);
    if (!pricePaise) fail('Selling price must be greater than zero.');
    return transactionFor(db,actor,async tx => {
      const ref = db.doc(`retail_prices/${productId}`), current = await tx.get(ref);
      const product = await tx.get(db.doc(`products/${productId}`));
      const batches = await tx.get(db.doc(`batch_stock/${productId}`));
      const costs = await tx.get(db.doc(`inventory_costs/${productId}`));
      const categories = rows(await tx.get(db.collection('categories'))), policyRows = rows(await tx.get(db.collection('margin_policies')));
      if (!product.exists || product.data().status !== 'ACTIVE') fail('Product is not active.');
      if (data.expectedVersion !== (current.exists ? current.data().version : 0)) fail('The price changed. Reload before saving.');
      const tracked = Object.values(batches.data()?.groups || {}).reduce((sum,group)=>sum+group.quantity,0);
      if ((Number(product.data().stockQuantity)||0) > tracked) fail('Set up existing stock details and MRPs before activating another selling price.');
      const groups=batches.data()?.groups||{},layers=costs.data()?.layers||{},rule=minimumMargin({...product.data(),id:productId},categories,Object.fromEntries(policyRows.map(policy=>[policy.id,policy])));
      if(policyRows.find(policy=>policy.id==='store')?.minimum==null)fail('Set the required store minimum margin in Settings before saving a selling price.');
      for (const group of Object.values(groups)) {
        const batchLayers=Object.values(layers).filter(layer=>layer.batchId===group.id&&layer.quantity>(layer.damagedQuantity||0));
        const available=batchLayers.reduce((sum,layer)=>sum+layer.quantity-(layer.damagedQuantity||0),0);
        if(group.quantity>0&&!Object.values(layers).some(layer=>layer.batchId===group.id))fail('Cannot save this price: a batch is missing receipt details.');
        if (!(available > 0) || group.blocked || group.expiryDate && group.expiryDate < today()) continue;
        if (!(group.mrpPaise > 0)) fail('Cannot save this price: a remaining sellable batch is missing its printed MRP.');
        // A lower-MRP batch remains pricing pending. Other batches may use
        // the new product price after their own eligibility review.
        if (pricePaise > group.mrpPaise) continue;
        if(!batchLayers.length||batchLayers.some(layer=>!Number.isSafeInteger(layer.unitCostPaise)||layer.unitCostPaise<=0))fail('Cannot save this price: a remaining sellable batch is missing its purchase cost.');
        if(rule.minimum===null)fail('Cannot save this price until a store minimum margin is set.');
        for(const layer of batchLayers)if(marginPercent(pricePaise,layer.unitCostPaise)+1e-8<rule.minimum)fail(`Cannot save this price: ${group.quantity} remaining units would fall below the ${rule.minimum}% minimum margin. Increase the price or change the applicable margin policy.`);
      }
      const previousHistory=[...(current.data()?.history||[])];
      if(current.data()?.pricePaise>0&&previousHistory.at(-1)?.pricePaise!==current.data().pricePaise)previousHistory.push({pricePaise:current.data().pricePaise,approvedBy:current.data().approvedBy||'',approvedAt:current.data().updatedAt||new Date().toISOString()});
      const history = [...previousHistory, { pricePaise, approvedBy: uid, approvedAt: new Date().toISOString() }];
      tx.set(ref, { pricePaise, version: (current.data()?.version || 0) + 1, history: history.slice(-100), approvedBy: uid, updatedAt: new Date().toISOString() });
      return { success: true, message: 'Active selling price saved. Stock is checked against its MRP, expiry and margin policy.' };
    });
  }
  if (action === 'allowMargin') fail('Stock below the minimum margin cannot be approved for sale.');
  fail('Unknown inventory operation.', 'invalid-argument');
}

async function reservedPR(tx,db,prId) {
  const ref=db.doc(`purchase_requisitions/${identifier(prId)}`),snap=await tx.get(ref);
  if(!snap.exists)fail('Requisition not found.');
  const pr={...snap.data(),id:prId};
  if(!pr.poAllocations){
    pr.poAllocations={};
    // Older records used one linkedPoId instead of the allocation map. Read
    // only that referenced PO; listing every private PO here adds an
    // unnecessary collection read to a transaction and requires broad PO
    // visibility from a buyer who only needs to prepare this requisition.
    if(pr.linkedPoId){
      const linkedId=identifier(pr.linkedPoId),linked=await tx.get(db.doc(`purchase_orders/${linkedId}`));
      if(linked.exists&&!['CANCELLED','REJECTED'].includes(linked.data().status))pr.poAllocations[linkedId]=linked.data().items||[];
    }
  }
  return {ref,pr};
}

async function createPO(db,actor,data) {
  requirePerm(actor,'po_create');requirePerm(actor,'products_view_cost');
  const input=data.order||{},operationId=identifier(data.operationId),supplierId=identifier(input.supplierId);
  if(input.asDraft||input.id)fail('Prepare and submit a new supplier PO. Draft editing is no longer available.');
  if(!Array.isArray(input.items)||!input.items.length||input.items.length>200)fail('Add valid products, quantities and costs.');
  const dateIssue=deliveryDateIssue(input.expectedDeliveryDate);if(dateIssue)fail(dateIssue);
  const seen=new Set(),items=input.items.map(line=>{
    const costIssue=purchaseCostIssue(line.unitCost);if(costIssue)fail(`${line.productName||'Product'}: ${costIssue}`,'invalid-argument');
    const productId=identifier(line.productId),orderQty=Number(line.orderQty),unitCost=cents(line.unitCost)/100;
    if(seen.has(productId)||!Number.isSafeInteger(orderQty)||orderQty<=0)fail('Enter unique products and positive whole quantities.');seen.add(productId);
    return {productId,productName:String(line.productName||'Product'),sku:String(line.sku||''),barcode:String(line.barcode||''),orderQty,unitCost,subtotal:Math.round(orderQty*unitCost*100)/100,receivedQty:0,damagedQty:0};
  });
  return transactionFor(db,actor,async tx=>{
    const ref=db.doc(`purchase_orders/${actor.uid}_${operationId}`),existing=await tx.get(ref);
    if(existing.exists)return {success:true,item:redactFinancial({...existing.data(),id:ref.id},actor),message:'This purchase order was already submitted.'};
    const supplier=await tx.get(db.doc(`suppliers/${supplierId}`)),issue=supplierOrderIssue(supplier.data(),items);if(issue)fail(issue);
    const requisitions=rows(await tx.get(db.collection('purchase_requisitions')));
    if(!input.prId&&requisitions.some(pr=>isApprovedPR(pr)&&prAllocation(pr).lines.some(line=>line.remaining>0&&seen.has(line.productId)))&&!String(input.directReason||'').trim())fail('Approved requisitions already request these products. Select a PR or explain why a separate direct PO is needed.');
    const reserved=input.prId?await reservedPR(tx,db,input.prId):null;
    // The PR allocation is deliberately public (no supplier costs), matching
    // the receiving projection stored on the PO. Firestore Rules validate both
    // copies atomically; storing the private PO item objects here made that
    // equality fail because the PR map also contained unitCost/subtotal.
    const receivingItems=items.map(({productId,productName,sku,barcode,orderQty,receivedQty,damagedQty})=>({productId,productName,sku,barcode,orderQty,receivedQty,damagedQty}));
    const patch=reserved?validateBusiness(()=>reservePR(reserved.pr,ref.id,receivingItems)):null;
    const productRefs=items.map(line=>db.doc(`products/${line.productId}`));
    const snapshots=await tx.getAll(...productRefs);
    const productSnaps=items.map((line,index)=>{
      const snap=snapshots[index];if(!snap.exists||snap.data().status!=='ACTIVE')fail('Select active products.');
      return {ref:productRefs[index],snap,line};
    });
    const counterRef=db.doc('counters/po'),counter=await tx.get(counterRef),value=(counter.data()?.value||0)+1;
    const now=new Date().toISOString(),poNumber=`PO-${today().slice(0,4)}-${String(value).padStart(5,'0')}`,status=may(actor,'po_approve')&&!input.requireApproval&&!input.prId?'ORDERED':'PENDING_APPROVAL';
    const po={id:ref.id,poNumber,prId:input.prId||null,prNumber:reserved?.pr.prNumber||null,supplierId,supplierName:supplier.data().name,supplierGstin:supplier.data().gstin||'',paymentTerms:supplier.data().paymentTerms||'Net 15 Days',expectedDeliveryDate:input.expectedDeliveryDate||'',deliveryNotes:[input.directReason?`Direct PO reason: ${String(input.directReason).slice(0,500)}`:'',String(input.deliveryNotes||'').slice(0,1000)].filter(Boolean).join('\n'),items,totalQty:items.reduce((sum,i)=>sum+i.orderQty,0),totalAmount:Math.round(items.reduce((sum,i)=>sum+i.subtotal,0)*100)/100,totalReceivedQty:0,status,createdBy:actor.name||'Purchase Executive',createdByUid:actor.uid,createdAt:now,...(status==='ORDERED'?{approvedBy:actor.name||'Store Manager',approvedByUid:actor.uid,approvedAt:now}:{})};
    tx.create(ref,po);tx.set(counterRef,{value,updatedAt:now});
    if(reserved){const next={...reserved.pr,...patch};delete next.linkedPoId;delete next.linkedPoNumber;tx.set(reserved.ref,next);}
    for(const {ref:productRef,snap,line} of productSnaps)tx.update(productRef,{incomingQty:(Number(snap.data().incomingQty)||0)+line.orderQty,updatedAt:now});
    return {success:true,item:redactFinancial(po,actor),...(reserved?{requisition:redactFinancial({...reserved.pr,...patch},actor)}:{}),message:`PO ${poNumber} ${status==='ORDERED'?'placed':'submitted for approval'}.`};
  });
}

async function reviewPO(db,actor,data) {
  requirePerm(actor,'po_approve');requirePerm(actor,'products_view_cost');
  if(!['APPROVE','REJECT','CANCEL'].includes(data.decision))fail('Invalid review decision.');
  return transactionFor(db,actor,async tx=>{
    const ref=db.doc(`purchase_orders/${identifier(data.poId)}`),snap=await tx.get(ref);
    if(!snap.exists||!['PENDING_APPROVAL','CHANGES_REQUESTED'].includes(snap.data().status))fail('This PO is no longer awaiting approval.');
    const po=snap.data();if(actor.roleId!=='role_admin'&&po.createdByUid===actor.uid)fail('You cannot approve a Purchase Order you created.','permission-denied');
    const release=data.decision!=='APPROVE',reserved=release&&po.prId?await reservedPR(tx,db,po.prId):null;
    const products=[];if(release)for(const line of po.items){const productRef=db.doc(`products/${line.productId}`),product=await tx.get(productRef);if(product.exists)products.push({ref:productRef,incomingQty:Math.max(0,(Number(product.data().incomingQty)||0)-line.orderQty)});}
    if(!release){const supplier=await tx.get(db.doc(`suppliers/${po.supplierId}`)),issue=supplierOrderIssue(supplier.data(),po.items);if(issue)fail(issue);}
    const now=new Date().toISOString(),status=data.decision==='APPROVE'?'ORDERED':data.decision==='REJECT'?'REJECTED':'CANCELLED';
    const updates={status,approvalNote:String(data.note||'').trim().slice(0,500),updatedAt:now,...(!release?{approvedBy:actor.name||'Purchase Manager',approvedByUid:actor.uid,approvedAt:now}:{})};
    tx.update(ref,updates);
    let nextPR=null;
    if(reserved){nextPR={...reserved.pr,...validateBusiness(()=>reservePR(reserved.pr,ref.id,[]))};delete nextPR.linkedPoId;delete nextPR.linkedPoNumber;tx.set(reserved.ref,nextPR);}
    for(const product of products)tx.update(product.ref,{incomingQty:product.incomingQty,updatedAt:now});
    return {success:true,item:redactFinancial({...po,...updates,id:ref.id},actor),...(nextPR?{requisition:redactFinancial(nextPR,actor)}:{}),message:`PO ${po.poNumber} ${status.toLowerCase()}.${release?' PR quantities released; no supplier email will be sent.':''}`};
  });
}

export function redactFinancial(value, actor) {
  if(Array.isArray(value))return value.map(v=>redactFinancial(v,actor));
  if(!value||typeof value!=='object')return value;
  const costs=new Set(['unitCost','unitCostPaise','unitCosts','purchasePrice','costPrice','estimatedCost','subtotal','totalAmount','totalValue','landedCost']);
  return Object.fromEntries(Object.entries(value).filter(([key])=>
    (!costs.has(key)||may(actor,'products_view_cost'))&&
    (!['sellingPrice','pricePaise','proposedPricePaise'].includes(key)||may(actor,'selling_price_view'))&&
    (!['mrp','mrpPaise'].includes(key)||may(actor,'mrp_view'))&&
    (!['marginPercent','grossMargin','minimumMargin','exception','minimum'].includes(key)||may(actor,'margin_view'))
  ).map(([key,entry])=>[key,redactFinancial(entry,actor)]));
}

async function inspectStock(db, actor, productId) {
  if (!['stock_view', 'grn_create', 'pricing_request', 'pricing_approve', 'margin_manage', 'pos_billing'].some(p => may(actor, p))) fail('Stock access denied.', 'permission-denied');
  const [product, batches, costs, price, categories, policyDocs] = await Promise.all([
    db.doc(`products/${productId}`).get(), db.doc(`batch_stock/${productId}`).get(), db.doc(`inventory_costs/${productId}`).get(),
    db.doc(`retail_prices/${productId}`).get(), db.collection('categories').get(), db.collection('margin_policies').get(),
  ]);
  if (!product.exists) fail('Product not found.');
  const groups = batches.data()?.groups || {}, layers = costs.data()?.layers || {};
  const rule = minimumMargin({ ...product.data(), id: productId }, rows(categories), Object.fromEntries(rows(policyDocs).map(p => [p.id, p])));
  const summary = stockSummary(groups, layers, price.data()?.pricePaise, rule, today(), Number(product.data().stockQuantity) || 0);
  return { success: true, summary,
    groups: Object.values(groups).map(group => ({ id: group.id, batchNumber: group.batchNumber || group.id, quantity: group.quantity, expiryDate: group.expiryDate, ...(may(actor, 'mrp_view') ? { mrpPaise: group.mrpPaise } : {}) })),
    ...(may(actor, 'products_view_cost') ? { layers: Object.entries(layers).map(([id, layer]) => ({ ...redactFinancial(layer,actor), id, eligibility:stockEligibility(layer,groups[layer.batchId],price.data()?.pricePaise,rule,today()), ...(may(actor,'margin_view')?{grossMargin:marginPercent(price.data()?.pricePaise,layer.unitCostPaise)}:{}) })) } : {}),
    ...(may(actor, 'margin_view') ? { rule } : {}),
  };
}

// Direct purchases use the same batch identity and receipt layers as PO receiving.
async function spotPurchase(db, actor, data) {
  requirePerm(actor, 'spot_purchase');
  const operationId = identifier(data.operationId), supplierId = identifier(data.supplierId);
  const invoiceNumber = String(data.invoiceNumber || '').trim();
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') &&
    Number.isFinite(Date.parse(value)) && new Date(value+'T00:00:00Z').toISOString().slice(0,10) === value;
  if (!validIdentifier(invoiceNumber, 'invoice')) fail('Enter a valid bill number (up to 16 letters, digits, hyphens or slashes).');
  if (!Array.isArray(data.items) || !data.items.length || data.items.length > 200) fail('Add valid products.');
  const seen = new Set();
  const lines = data.items.map(item => {
    const productId = identifier(item.productId), quantity = Number(item.quantity), costIssue = purchaseCostIssue(item.unitCost);
    if (seen.has(productId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) fail('Enter unique products with valid quantities.');
    seen.add(productId);
    if (costIssue) fail(costIssue);
    const unitCostPaise = cents(item.unitCost);
    if (!Array.isArray(item.expiryGroups) || !item.expiryGroups.length) fail('Enter batch details.');
    const groups = item.expiryGroups.map(group => {
      const qty = Number(group.quantity), mrpPaise = cents(group.mrp);
      const mrpIssue = receiptMrpIssue(group.mrp, item.unitCost);
      if (mrpIssue) fail(mrpIssue);
      if (!Number.isSafeInteger(qty) || qty < 1) fail('Enter a positive whole batch quantity.');
      if (!validDate(group.expiryDate) || group.expiryDate < today()) fail('Enter a valid expiry date today or later.');
      return { quantity: qty, mrpPaise, expiryDate: group.expiryDate };
    });
    if (groups.reduce((sum,g) => sum+g.quantity,0) !== quantity) fail('Batch quantities must equal inward quantity.');
    return { productId, quantity, unitCostPaise, groups };
  });
  return transactionFor(db, actor, async tx => {
    const receiptRef = db.doc(`goods_receipts/${actor.uid}_${operationId}`), previous = await tx.get(receiptRef);
    if (previous.exists) return { success:true, grnNumber:previous.data().grnNumber, message:'This spot purchase was already recorded.' };
    const supplier = await tx.get(db.doc(`suppliers/${supplierId}`));
    const issue = supplierOrderIssue(supplier.data(), lines);
    if (issue) fail(issue);
    const poCounterRef = db.doc('counters/po'), grnCounterRef = db.doc('counters/grn');
    const poCounter = await tx.get(poCounterRef), grnCounter = await tx.get(grnCounterRef);
    const poValue = (poCounter.data()?.value || 0)+1, grnValue = (grnCounter.data()?.value || 0)+1;
    const now = new Date().toISOString(), year = today().slice(0,4);
    const invoiceDate = storeCalendarDate(now);
    const poId = `spot_${actor.uid}_${operationId}`, poNumber = `SPOT-${year}-${String(poValue).padStart(5,'0')}`;
    const grnNumber = `GRN-${year}-${String(grnValue).padStart(5,'0')}`;
    const prepared = [];
    const documents=await tx.getAll(...lines.flatMap(line=>['products','receipt_stock','batch_stock','batch_labels'].map(name=>db.doc(`${name}/${line.productId}`))));
    for (const [index,line] of lines.entries()) {
      const id = line.productId, productRef = db.doc(`products/${id}`);
      const stockRef = db.doc(`receipt_stock/${id}`), batchRef = db.doc(`batch_stock/${id}`), labelRef = db.doc(`batch_labels/${id}`);
      const [product,stock,batch,labels]=documents.slice(index*4,index*4+4);
      if (!product.exists || product.data().status !== 'ACTIVE') fail('Select active products.');
      const layers = structuredClone(stock.data()?.layers || {}), groups = structuredClone(batch.data()?.groups || {}), labelGroups = structuredClone(labels.data()?.groups || {});
      const allocations = [];
      for (const group of line.groups) {
        const batchId = await hash([id,group.mrpPaise,group.expiryDate]);
        const layerId = await hash([receiptRef.id,batchId]);
        const prefix = String(product.data().sku || id).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12) || 'PRODUCT';
        const batchNumber = `B-${prefix}-${batchId.slice(-10).toUpperCase()}`;
        groups[batchId] = {id:batchId, quantity:(groups[batchId]?.quantity || 0)+group.quantity};
        labelGroups[batchId] = {id:batchId, batchNumber, mrpPaise:group.mrpPaise, expiryDate:group.expiryDate};
        layers[layerId] = {batchId, quantity:(layers[layerId]?.quantity || 0)+group.quantity, receivedQuantity:(layers[layerId]?.receivedQuantity || 0)+group.quantity,
          receivedAt:now, expiryDate:group.expiryDate, grnId:receiptRef.id, grnNumber, poId, poNumber, supplierName:supplier.data().name, invoiceNumber};
        allocations.push({batchId,batchNumber,quantity:group.quantity,expiryDate:group.expiryDate,mrp:group.mrpPaise/100});
      }
      prepared.push({line, productRef, product:product.data(), hadDamage:stock.data()?.hasDamage===true, stockRef,batchRef,labelRef,layers,groups,labelGroups,allocations});
    }
    const items = prepared.map(p => ({productId:p.line.productId,productName:p.product.name,sku:p.product.sku || '',barcode:p.product.barcode || '',
      orderQty:p.line.quantity,receivedQty:p.line.quantity,damagedQty:0,unitCost:p.line.unitCostPaise/100,subtotal:p.line.quantity*p.line.unitCostPaise/100}));
    const publicItems = items.map(item => Object.fromEntries(Object.entries(item).filter(([key]) => !['unitCost','subtotal'].includes(key))));
    const totalQty = items.reduce((s,i)=>s+i.orderQty,0);
    const po = {id:poId,spotReceiptId:receiptRef.id,poNumber,supplierId,supplierName:supplier.data().name,supplierGstin:supplier.data().gstin || '',
      paymentTerms:'Cash on Delivery',expectedDeliveryDate:invoiceDate,deliveryNotes:'Direct spot purchase',items,receivingItems:publicItems,
      unitCosts:Object.fromEntries(items.map(i=>[i.productId,Math.round(i.unitCost*100)])),totalQty,totalReceivedQty:totalQty,
      totalAmount:items.reduce((s,i)=>s+i.subtotal,0),status:'COMPLETED',createdBy:actor.name || 'Staff',createdByUid:actor.uid,createdAt:now};
    const operation = {type:'GRN',id:receiptRef.id};
    for (const p of prepared) {
      const id=p.line.productId, quantity=(Number(p.product.stockQuantity)||0)+p.line.quantity;
      tx.set(p.stockRef,{productId:id,layers:p.layers,quantity:Object.values(p.layers).reduce((s,l)=>s+l.quantity,0),lastOperation:operation,updatedAt:now,...(p.hadDamage?{hasDamage:true}:{})});
      tx.set(p.batchRef,{productId:id,groups:p.groups,quantity:Object.values(p.groups).reduce((s,g)=>s+g.quantity,0),lastOperation:operation,updatedAt:now});
      tx.set(p.labelRef,{productId:id,groups:p.labelGroups});
      tx.update(p.productRef,{stockQuantity:quantity,lastStockOperation:operation,updatedAt:now});
      tx.set(db.doc(`receipt_pricing_requests/${id}`),{productId:id,productName:p.product.name,status:'PENDING',reason:'RECEIPT_PRICING_REVIEW',updatedAt:now});
      tx.create(db.doc(`stock_movements/${receiptRef.id}_${id}`),{productId:id,productName:p.product.name,deltaQuantity:p.line.quantity,balanceAfter:quantity,
        type:'PURCHASE_INWARD',referenceId:grnNumber,userId:actor.uid,userName:actor.name || 'Staff',createdAt:now,
        batchAllocations:p.allocations.map(allocation=>Object.fromEntries(Object.entries(allocation).filter(([key])=>key!=='mrp')))});
    }
    const receivedItems=prepared.map(p=>({productId:p.line.productId,productName:p.product.name,receivedQty:p.line.quantity,damagedQty:0,
      batchAllocations:p.allocations.map(allocation=>Object.fromEntries(Object.entries(allocation).filter(([key])=>key!=='mrp')))}));
    tx.create(db.doc(`purchase_orders/${poId}`),po);
    tx.create(db.doc(`purchase_order_receiving/${poId}`),{id:poId,poNumber,supplierId,supplierName:po.supplierName,items:publicItems,
      totalQty,totalReceivedQty:totalQty,status:'COMPLETED',createdAt:now,createdByUid:actor.uid});
    tx.create(db.doc(`grn_mrp/${receiptRef.id}`),{groups:Object.fromEntries(prepared.flatMap(p=>p.allocations.map(g=>[g.batchId,{mrp:g.mrp,batchNumber:g.batchNumber}])))});
    tx.create(receiptRef,{id:receiptRef.id,grnNumber,poId,poNumber,supplierId,supplierName:po.supplierName,invoiceNumber,invoiceDate,
      notes:String(data.notes || '').slice(0,250),receivedItems,quantityByProduct:Object.fromEntries(items.map(i=>[i.productId,i.receivedQty])),
      batchCredits:Object.fromEntries(items.map(i=>[i.productId,i.receivedQty])),totalAcceptedQty:totalQty,totalDamagedQty:0,status:'VERIFIED',
      receivedBy:actor.name || 'Staff',receivedByUid:actor.uid,createdAt:now});
    tx.set(poCounterRef,{value:poValue,updatedAt:now}); tx.set(grnCounterRef,{value:grnValue,updatedAt:now});
    return {success:true,grnNumber,message:`Spot purchase ${grnNumber} recorded successfully.`};
  });
}

async function receive(db, actor, data) {
  requirePerm(actor, 'grn_create'); requirePerm(actor, 'mrp_record');
  // The receiving projection intentionally omits costs. Without the explicit
  // cost permission the client cannot validate MRP against the PO safely.
  if (db.redactsPurchaseCosts && !may(actor, 'products_view_cost')) fail('Receiving requires the products_view_cost permission so MRP can be checked against the purchase cost. Ask an administrator to add this permission to your receiving role.', 'permission-denied');
  const operationId = identifier(data.operationId), poId = identifier(data.poId);
  if (!validIdentifier(String(data.invoiceNumber || '').trim(), 'invoice')) fail('Enter a valid supplier invoice number (up to 16 letters, digits, hyphens or slashes).');
  if (!Array.isArray(data.receivedItems) || !data.receivedItems.length || data.receivedItems.length > 200) fail('Enter delivered products.');
  return transactionFor(db,actor,async tx => {
    const grnRef = db.doc(`goods_receipts/${actor.uid}_${operationId}`), previous = await tx.get(grnRef);
    if (previous.exists) return { success: true, grnNumber: previous.data().grnNumber, message: 'This delivery was already recorded.' };
    const poRef = db.doc(`purchase_orders/${poId}`), poSnap = await tx.get(poRef);
    if (!poSnap.exists || !['ORDERED', 'PARTIALLY_RECEIVED'].includes(poSnap.data().status)) fail('PO is not open for receiving.');
    const po = poSnap.data();
    if (actor.roleId !== 'role_admin' && po.createdByUid === actor.uid) fail('Another officer must receive this PO.', 'permission-denied');
    const categories = rows(await tx.get(db.collection('categories'))), policies = rows(await tx.get(db.collection('margin_policies')));
    const policyMap = Object.fromEntries(policies.map(p => [p.id, p]));
    const counterRef = db.doc('counters/grn'), counter = await tx.get(counterRef);
    const now = new Date().toISOString(), grnNumber = `GRN-${today().slice(0,4)}-${String((counter.data()?.value || 0) + 1).padStart(5,'0')}`;
    const progress = validateBusiness(() => receiptProgress(po.items, data.receivedItems));
    const seen = new Set(), prepared = [];
    const ordersByProduct=new Map(po.items.map(item=>[item.productId,item]));
    const receiptRefs=data.receivedItems.flatMap(input=>['products','batch_stock','inventory_costs','retail_prices','pricing_requests'].map(name=>db.doc(`${name}/${identifier(input.productId)}`)));
    const receiptDocs=await tx.getAll(...receiptRefs);
    for (const [index,input] of data.receivedItems.entries()) {
      const productId = identifier(input.productId), order = ordersByProduct.get(productId);
      if (!order || seen.has(productId)) fail('Invalid or repeated product.'); seen.add(productId);
      if (purchaseCostIssue(order.unitCost)) fail('The PO purchase cost is unavailable or invalid. Ask a purchasing manager to verify the PO before receiving this delivery.');
      const accepted = Number(input.receivedQty || 0), damaged = Number(input.damagedQty || 0);
      if (!Array.isArray(input.expiryGroups) || input.expiryGroups.length > accepted) fail('Enter quantity groups for accepted units.');
      const rawGroups = await Promise.all(input.expiryGroups.map(async g => {
        if (!Number.isSafeInteger(Number(g.quantity)) || Number(g.quantity) <= 0) fail('Each batch needs a positive whole quantity.');
        const mrpIssue = receiptMrpIssue(g.mrp, order.unitCost);
        if (mrpIssue) fail(mrpIssue);
        const mrpPaise = g.mrp === '' || g.mrp == null ? 0 : cents(g.mrp), expiryDate = g.expiryDate || '';
        if (expiryDate && (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate) || Number.isNaN(Date.parse(expiryDate)) || new Date(expiryDate+'T00:00:00Z').toISOString().slice(0,10) !== expiryDate)) fail('Enter a valid expiry date.');
        if (expiryDate && expiryDate < today()) fail('Expiry date cannot be in the past.');
        return { id: await hash([productId,mrpPaise,expiryDate]), mrpPaise, expiryDate, quantity: Number(g.quantity) };
      }));
      const groups = [...rawGroups.reduce((map,group)=>{const previous=map.get(group.id);map.set(group.id,{...group,quantity:(previous?.quantity||0)+group.quantity});return map;},new Map()).values()];
      if (groups.reduce((sum,g) => sum+g.quantity,0) !== accepted) fail('Expiry quantities must equal accepted quantity.');
      const productRef = db.doc(`products/${productId}`), batchRef = db.doc(`batch_stock/${productId}`), costRef = db.doc(`inventory_costs/${productId}`);
      const [product,existing,cost,price,request]=receiptDocs.slice(index*5,index*5+5);
      const requestRef = db.doc(`pricing_requests/${productId}`);
      if (!product.exists) fail('A delivered product no longer exists.');
      const nextGroups = structuredClone(existing.data()?.groups || {}), nextLayers = structuredClone(cost.data()?.layers || {});
      const allocations = [];
      for (const group of groups) {
        if (!group.expiryDate) fail('Expiry date is required for every accepted stock group.');
        if (!group.mrpPaise) fail('Enter the printed MRP for accepted stock.');
        const layerId = await hash([grnRef.id,group.id]);
        const skuPrefix = String(product.data().sku || productId).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'PRODUCT';
        const batchNumber = `B-${skuPrefix}-${group.id.slice(-10).toUpperCase()}`;
        nextGroups[group.id] = { ...group, batchNumber, quantity: (nextGroups[group.id]?.quantity || 0) + group.quantity };
        nextLayers[layerId] = { batchId: group.id, quantity: (nextLayers[layerId]?.quantity || 0) + group.quantity, unitCostPaise: cents(order.unitCost), receivedQuantity: group.quantity, receivedAt: now, grnId: grnRef.id, grnNumber, poId, poNumber: po.poNumber||'', supplierName: po.supplierName, invoiceNumber: data.invoiceNumber };
        allocations.push({ batchId: group.id, batchNumber, quantity: group.quantity, expiryDate: group.expiryDate, mrp: group.mrpPaise / 100 });
      }
      const rule = minimumMargin({ ...product.data(), id: productId }, categories, policyMap);
      const summary = stockSummary(nextGroups, nextLayers, price.data()?.pricePaise, rule, today(), (Number(product.data().stockQuantity) || 0)+accepted);
      prepared.push({ productId, input, order, accepted, damaged, productRef, product, batchRef, costRef, nextGroups, nextLayers, allocations, summary, requestRef, request });
    }
    const receivedItems = prepared.map(p => ({
      productId: p.productId, productName: p.product.data().name, receivedQty: p.accepted,
      damagedQty: p.damaged, missingQty: Number(p.input.missingQty || 0),
      rejectionReason: p.damaged ? p.input.rejectionReason.trim() : '',
      batchAllocations: p.allocations
    }));
    for (const p of prepared) {
      const outstanding = p.order.orderQty - (p.order.receivedQty || 0);
      tx.update(p.productRef, {
        stockQuantity: p.accepted ? p.summary.physical : Number(p.product.data().stockQuantity || 0),
        incomingQty: Math.max(0, Number(p.product.data().incomingQty || 0) - outstanding), updatedAt: now
      });
      if (p.accepted) {
        tx.set(p.batchRef, { productId:p.productId, groups:p.nextGroups, updatedAt:now });
        tx.set(p.costRef, { productId:p.productId, layers:p.nextLayers, updatedAt:now });
        tx.set(db.doc(`product_costs/${p.productId}`),{id:p.productId,productId:p.productId,purchasePrice:Number(p.order.unitCost),costPrice:Number(p.order.unitCost),updatedAt:now},{merge:true});
        tx.create(db.doc(`stock_movements/${grnRef.id}_${p.productId}`), { productId:p.productId, productName:p.product.data().name, deltaQuantity:p.accepted, balanceAfter:p.summary.physical, type:'PURCHASE_INWARD', referenceId:grnNumber, userId:actor.uid, userName:actor.name || 'Receiving Officer', createdAt:now, batchAllocations:p.allocations });
        if (p.summary.pending && p.request.data()?.status !== 'PENDING') tx.set(p.requestRef, { productId:p.productId, productName:p.product.data().name, status:'PENDING', reason:'RECEIPT_PRICING_REVIEW', updatedAt:now });
      }
    }
    tx.update(poRef, { ...progress, lastReceivedAt: now, lastInvoiceNumber: data.invoiceNumber });
    tx.set(counterRef,{value:(counter.data()?.value||0)+1,updatedAt:now});
    tx.create(grnRef,{id:grnRef.id,grnNumber,poId,poNumber:po.poNumber,supplierName:po.supplierName,supplierId:po.supplierId,invoiceNumber:String(data.invoiceNumber).trim(),invoiceDate:storeCalendarDate(po.createdAt),notes:String(data.notes||'').slice(0,1000),receivedItems,totalAcceptedQty:prepared.reduce((s,p)=>s+p.accepted,0),totalDamagedQty:prepared.reduce((s,p)=>s+p.damaged,0),status:'VERIFIED',receivedBy:actor.name || 'Receiving Officer',receivedByUid:actor.uid,createdAt:now});
    return { success:true,grnId:grnRef.id,grnNumber,message:'Delivery recorded. Received stock needs a valid active selling price, MRP and margin before it can be sold.' };
  });
}
