import {payloadIssue} from './fieldPolicy.js';
import { minimumMargin, allocateSale } from './pricingPolicy.js';
// Trusted business operations. The browser cannot write sales, refunds or registers directly.
const fail = (message, code = 'invalid-argument') => { throw Object.assign(new Error(message), { code }); };
const text = (value, max = 150) => { const result = String(value ?? '').trim(); if (result.length > max) fail('A text field is too long.'); return result; };
const id = value => { const result = text(value, 100); if (!/^[A-Za-z0-9_-]{1,100}$/.test(result)) fail('Invalid document identifier.'); return result; };
const integer = (value, max = 1000000000) => { if (!Number.isSafeInteger(value) || value < 0 || value > max) fail('Invalid monetary amount or quantity.'); return value; };
const milli = value => { const n = Number(value); const units = Math.round(n * 1000); if (!Number.isFinite(n) || units <= 0 || units > 100000000 || Math.abs(n * 1000 - units) > 0.00001) fail('Quantity must be positive with at most three decimal places.'); return units; };
const wholeUnits = unit => !['kg', 'g', 'l', 'litre', 'liter', 'ml', 'm', 'meter', 'metre'].includes(String(unit || 'pcs').toLowerCase());
const expired = product => product.expiryDate && String(product.expiryDate).slice(0, 10) < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export function permitted(actor, permission) {
  // Keep the trusted checkout permission model aligned with Firestore Rules
  // and the role editor: legacy cashier roles often store only pos_billing,
  // while their read-only catalog/price/MRP access is implied by that grant.
  return actor.roleId === 'role_admin' || actor.permissions.includes(permission)
    || (actor.permissions.includes('pos_billing') && ['products_view', 'selling_price_view', 'mrp_view'].includes(permission));
}
function requirePermission(actor, permission) { if (!permitted(actor, permission)) fail(`Permission required: ${permission}.`, 'permission-denied'); }
async function actorFor(tx, db, uid) {
  const profile = await tx.get(db.doc(`users/${uid}`));
  if (!profile.exists) fail('Staff profile is missing.', 'permission-denied');
  const actor = { ...profile.data(), uid };
  if ((actor.isActive ?? actor['isActive ']) !== true) fail('Staff account is inactive.', 'permission-denied');
  const role = await tx.get(db.doc(`roles/${id(actor.roleId)}`));
  actor.permissions = role.exists && Array.isArray(role.data().permissions) ? role.data().permissions : [];
  return actor;
}
async function activeSession(tx, db, uid) {
  const pointer = await tx.get(db.doc(`register_owners/${uid}`));
  if (!pointer.exists) fail('Open your register session before taking payments or refunds.', 'failed-precondition');
  const ref = db.doc(`register_sessions/${pointer.data().sessionId}`);
  const snap = await tx.get(ref);
  if (!snap.exists || snap.data().status !== 'OPEN' || snap.data().cashierUid !== uid) fail('Your register session is closed.', 'failed-precondition');
  return { ref, data: snap.data() };
}
function cartLines(input) {
  if (!Array.isArray(input) || !input.length) fail('A bill must contain at least one product.');
  const lines = input.map(line => ({ productId: id(line.productId), quantityMilli: milli(line.quantity), expectedPricePaise: integer(line.expectedPricePaise), unitPricePaise: integer(line.unitPricePaise), discountPaise: integer(line.discountPaise || 0), overrideReason: text(line.overrideReason, 250) }));
  if (new Set(lines.map(line => line.productId)).size !== lines.length) fail('Combine repeated products into one bill line.');
  return lines;
}
function payment(data, total) {
  const cashPaise = integer(data.cashPaise || 0), electronicPaise = integer(data.electronicPaise || 0);
  const explicitBreakdown = data.cardPaise != null || data.upiPaise != null;
  const cardPaise = explicitBreakdown ? integer(data.cardPaise || 0) : (data.electronicMethod === 'CARD' ? electronicPaise : 0);
  const upiPaise = explicitBreakdown ? integer(data.upiPaise || 0) : (data.electronicMethod === 'UPI' ? electronicPaise : 0);
  if (cashPaise + electronicPaise !== total) fail('Payment allocations must equal the bill total.');
  if (cardPaise + upiPaise !== electronicPaise) fail('Card and UPI portions must equal the electronic payment amount.');
  const cashTenderedPaise = integer(data.cashTenderedPaise || 0);
  if (cashTenderedPaise < cashPaise) fail('Cash tendered is less than the cash allocation.');
  const method = data.electronicMethod;
  const reference = text(data.reference, 100);
  if (electronicPaise && !['UPI', 'CARD', 'MIXED'].includes(method)) fail('Select a valid electronic payment method.');
  return { cashPaise, electronicPaise, cardPaise, upiPaise, cashTenderedPaise, changePaise: cashTenderedPaise - cashPaise, electronicMethod: electronicPaise ? method : '', reference, verification: electronicPaise ? 'MANUALLY_RECORDED' : 'CASH_RECORDED' };
}
function movement(db, tx, product, delta, balance, actor, referenceId, now, suffix, type) {
  const ref = db.doc(`stock_movements/${referenceId}_${suffix}`);
  tx.create(ref, { id: ref.id, productId: product.id, productName: product.name, deltaQuantity: delta, balanceAfter: balance, type, reason: `${type === 'SALE' ? 'Sale' : 'Customer return'} ${referenceId}`, referenceId, userId: actor.uid, userName: actor.name || 'Staff', createdAt: now });
}

export async function handleSalesAction(db, uid, data) {
  const limitIssue=payloadIssue(data);if(limitIssue)throw Object.assign(new Error(limitIssue),{code:'invalid-argument'});
  if (!data || typeof data !== 'object') fail('Missing operation.');
  const operationId = id(data.operationId);
  const opRef = db.doc(`sales_operations/${uid}_${operationId}`);
  return db.runTransaction(async tx => {
    const actor = await actorFor(tx, db, uid);
    const action = data.action;
    requirePermission(actor, action === 'refund' ? 'sales_returns' : 'pos_billing');
    const previous = await tx.get(opRef);
    if (previous.exists) {
      if (previous.data().action !== action) fail('Operation identifier already used.', 'already-exists');
      return previous.data().result;
    }
    const now = new Date().toISOString();
    let result;
    if (action === 'openRegister') {
      if (!text(data.registerName, 80)) fail('Enter a register name.');
      const pointer = db.doc(`register_owners/${uid}`);
      if ((await tx.get(pointer)).exists) fail('A register session is already open.', 'failed-precondition');
      const sessionId = `${uid}_${operationId}`;
      tx.create(db.doc(`register_sessions/${sessionId}`), { id: sessionId, cashierUid: uid, cashierName: actor.name || 'Staff', registerName: text(data.registerName || 'Main counter', 80), openingPaise: integer(data.openingPaise), cashSalesPaise: 0, cashRefundsPaise: 0, cashInPaise: 0, cashOutPaise: 0, status: 'OPEN', createdAt: now });
      tx.set(pointer, { sessionId });
      result = { sessionId, message: 'Register opened.' };
    } else if (action === 'closeRegister' || action === 'cashMovement') {
      const session = await activeSession(tx, db, uid);
      if (action === 'closeRegister') {
        const expectedPaise = session.data.openingPaise + session.data.cashSalesPaise - session.data.cashRefundsPaise + session.data.cashInPaise - session.data.cashOutPaise;
        const countedPaise = integer(data.countedPaise), note = text(data.note, 500);
        if (countedPaise !== expectedPaise && !note) fail('Explain the closing cash difference.');
        tx.update(session.ref, { status: 'CLOSED', expectedPaise, countedPaise, differencePaise: countedPaise - expectedPaise, closingNote: note, closedAt: now });
        tx.delete(db.doc(`register_owners/${uid}`));
        result = { message: 'Register closed.', expectedPaise, differencePaise: countedPaise - expectedPaise };
      } else {
        requirePermission(actor, 'register_manage');
        const amount = integer(data.amountPaise), reason = text(data.reason, 250);
        if (!amount || !reason || !['IN', 'OUT'].includes(data.direction)) fail('Enter cash direction, positive amount and reason.');
        const available = session.data.openingPaise + session.data.cashSalesPaise - session.data.cashRefundsPaise + session.data.cashInPaise - session.data.cashOutPaise;
        if (data.direction === 'OUT' && amount > available) fail('Cash out exceeds the expected drawer balance.');
        const field = data.direction === 'IN' ? 'cashInPaise' : 'cashOutPaise';
        tx.update(session.ref, { [field]: session.data[field] + amount });
        tx.create(db.doc(`register_movements/${uid}_${operationId}`), { id: `${uid}_${operationId}`, sessionId: session.ref.id, cashierUid: uid, cashierName: actor.name || 'Staff', direction: data.direction, amountPaise: amount, reason, createdAt: now });
        result = { message: 'Cash movement recorded.' };
      }
    } else if (action === 'holdCart' || action === 'discardHold') {
      const holdRef = db.doc(`held_carts/${id(data.holdId || operationId)}`);
      const hold = await tx.get(holdRef);
      if (hold.exists && hold.data().cashierUid !== uid) fail('This held bill belongs to another cashier.', 'permission-denied');
      if (action === 'discardHold') {
        requirePermission(actor, 'pos_void');
        if (!hold.exists) fail('Held bill no longer exists.', 'not-found');
        tx.delete(holdRef);
        result = { message: 'Held bill discarded.' };
      } else {
        const lines = cartLines(data.lines);
        if (data.holdRevision && !hold.exists) fail('This held bill was already completed or discarded in another tab.', 'failed-precondition');
        if (hold.exists && hold.data().revision !== data.holdRevision) fail('This held bill was changed in another tab. Reload it before continuing.', 'failed-precondition');
        // Saved lines are only a draft; all prices, permissions and stock are rechecked at checkout.
        tx.set(holdRef, { id: holdRef.id, cashierUid: uid, cashierName: actor.name || 'Staff', label: text(data.label || 'Held bill', 80), customer: text(data.customer, 100), customerPhone: text(data.customerPhone, 16), lines, revision: operationId, createdAt: hold.exists ? hold.data().createdAt : now, updatedAt: now });
        result = { holdId: holdRef.id, message: 'Bill held. Stock has not been deducted.' };
      }
    } else if (action === 'checkout') {
      if (Array.isArray(data.lines) && data.lines.length > 8) fail('A sale can contain at most 8 different products. Remove a product before completing the sale.');
      const session = await activeSession(tx, db, uid);
      const inputLines = cartLines(data.lines);
      const productRefs = inputLines.map(line => db.doc(`products/${line.productId}`));
      const products = await tx.getAll(...productRefs);
      requirePermission(actor, 'selling_price_view');
      const retail = await tx.getAll(...inputLines.map(line => db.doc(`retail_prices/${line.productId}`)));
      const batchRefs = inputLines.map(line => db.doc(`batch_stock/${line.productId}`));
      const costRefs = inputLines.map(line => db.doc(`inventory_costs/${line.productId}`));
      const batchSnaps = await tx.getAll(...batchRefs), costSnaps = await tx.getAll(...costRefs);
      const categoryDocs = await tx.get(db.collection('categories')), policyDocs = await tx.get(db.collection('margin_policies'));
      const categories = categoryDocs.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      const policies = Object.fromEntries(policyDocs.docs.map(doc => [doc.id,doc.data()]));
      const allocationPlans = [];

      const shop = await tx.get(db.doc('shop_settings/default'));
      const store = db.storeId ? await tx.get(db.doc(`stores/${db.storeId}`)) : null;
      const year = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 4);
      const counterRef = db.doc(`counters/sales_${year}`);
      const counter = await tx.get(counterRef);
      const sequence = (counter.exists ? Number(counter.data().value) || 0 : 0) + 1;
      let holdRef;
      if (data.holdId) {
        holdRef = db.doc(`held_carts/${id(data.holdId)}`);
        const held = await tx.get(holdRef);
        if (!held.exists || held.data().cashierUid !== uid || held.data().revision !== data.holdRevision) fail('This held bill was changed or completed in another tab.', 'failed-precondition');
      }
      const lines = inputLines.map((input, index) => {
        const snap = products[index];
        if (!snap.exists) fail('A product no longer exists.', 'not-found');
        const product = { id: snap.id, ...snap.data() };
        if (product.status !== 'ACTIVE' || expired(product)) fail(`${product.name} is unavailable or expired.`, 'failed-precondition');
        if (wholeUnits(product.unit) && input.quantityMilli % 1000) fail(`${product.name} must use whole ${product.unit || 'pcs'} quantities.`);
        const basePricePaise = retail[index].data()?.pricePaise;
        if (!Number.isSafeInteger(basePricePaise) || basePricePaise <= 0) fail('Product price is invalid.', 'failed-precondition');
        if (input.expectedPricePaise !== basePricePaise) fail(`${product.name}'s price changed. Remove and add it again.`, 'failed-precondition');
        if (input.unitPricePaise !== basePricePaise) fail('Use the approved selling price.');
        if (input.discountPaise) fail('Manual POS discounts are not available.');
        const grossPaise = Math.round(input.unitPricePaise * input.quantityMilli / 1000);
        if (input.discountPaise > grossPaise) fail('Discount exceeds line value.');
        const totalPaise = grossPaise - input.discountPaise;
        const rate = product.gstPercent === undefined ? 0 : Number(product.gstPercent);
        if (!Number.isFinite(rate) || rate < 0 || rate > 100) fail('Product tax rate is invalid.', 'failed-precondition');
        const stockMilli = Math.round((Number(product.stockQuantity) || 0) * 1000);
        if (stockMilli < input.quantityMilli) fail(`Insufficient stock for ${product.name}. Available: ${stockMilli / 1000}.`, 'failed-precondition');
        const groups = batchSnaps[index].data()?.groups || {}, layers = costSnaps[index].data()?.layers || {};
        const unitNet = Math.floor(totalPaise * 1000 / input.quantityMilli);
        const allocations = allocateSale(groups, layers, input.quantityMilli / 1000, unitNet, minimumMargin(product,categories,policies), new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}), product.stockRotation);
        allocationPlans.push(allocations);
        return { ...input, batchAllocations: allocations.map(({ layerId, batchId, quantity }) => ({ layerId, batchId, quantity })), productName: product.name, sku: product.sku || '', unit: product.unit || 'pcs', basePricePaise, grossPaise, totalPaise, gstPercent: rate, taxPaise: Math.round(totalPaise * rate / (100 + rate)), returnable: product.returnable === true, returnedMilli: 0, refundedPaise: 0 };
      });
      const totalPaise = integer(lines.reduce((sum, line) => sum + line.totalPaise, 0));
      const tender = payment(data.payment || {}, totalPaise);
      const saleId = `${uid}_${operationId}`;
      const customer = text(data.customer, 100), customerPhone = text(data.customerPhone, 16);
      if (customerPhone && !/^\+[1-9][0-9]{6,14}$/.test(customerPhone)) fail('Enter a valid customer mobile number.');
      const sale = { id: saleId, number: `SALE-${year}-${String(sequence).padStart(6, '0')}`, cashierUid: uid, cashierName: actor.name || 'Staff', sessionId: session.ref.id, customer, customerPhone, lines, totalPaise, taxPaise: lines.reduce((s, l) => s + l.taxPaise, 0), discountPaise: lines.reduce((s, l) => s + l.discountPaise, 0), refundedPaise: 0, payment: tender, status: 'COMPLETED', createdAt: now, shop: { ...(shop.exists ? shop.data() : {}), name: store?.data()?.name || (shop.exists && store.data().name) || 'PulseStore' } };
      tx.set(counterRef, { value: sequence, updatedAt: now });
      products.forEach((snap, index) => {
        const balance = (Math.round((Number(snap.data().stockQuantity) || 0) * 1000) - lines[index].quantityMilli) / 1000;
        tx.update(snap.ref, { stockQuantity: balance });
        const groups = structuredClone(batchSnaps[index].data().groups), layers = structuredClone(costSnaps[index].data().layers);
        for (const allocation of allocationPlans[index]) { groups[allocation.batchId].quantity -= allocation.quantity; layers[allocation.layerId].quantity -= allocation.quantity; }
        tx.update(batchRefs[index], { groups, updatedAt: now });
        tx.update(costRefs[index], { layers, updatedAt: now });

        movement(db, tx, { id: snap.id, name: snap.data().name }, -lines[index].quantityMilli / 1000, balance, actor, saleId, now, index, 'SALE');
      });
      tx.create(db.doc(`sales/${saleId}`), sale);
      // Firestore forbids an array directly inside another array. Keep each
      // product's private allocations in a named map instead.
      tx.create(db.doc(`sale_costs/${saleId}`), { allocations: Object.fromEntries(lines.map((line,index)=>[line.productId,allocationPlans[index]])) });
      tx.update(session.ref, { cashSalesPaise: session.data.cashSalesPaise + tender.cashPaise });
      if (holdRef) tx.delete(holdRef);
      result = { saleId, message: 'Sale completed.', sale };
    } else if (action === 'refund') {
      const session = await activeSession(tx, db, uid);
      const saleRef = db.doc(`sales/${id(data.saleId)}`);
      const snapshot = await tx.get(saleRef);
      if (!snapshot.exists) fail('Original bill was not found.', 'not-found');
      const sale = snapshot.data();
      const reason = text(data.reason, 500);
      if (!reason) fail('Enter the return reason.');
      if (!['CASH', 'UPI', 'CARD'].includes(data.method)) fail('Choose a refund method.');
      if (data.method !== 'CASH' && (!text(data.reference, 100) || data.confirmed !== true)) fail('Confirm the refund externally and enter its reference.');
      if (!Array.isArray(data.returns) || !data.returns.length || data.returns.length > 100) fail('Select returned products.');
      const requested = data.returns.map(item => ({ productId: id(item.productId), quantityMilli: milli(item.quantity), restock: item.restock === true }));
      if (new Set(requested.map(r => r.productId)).size !== requested.length) fail('Duplicate return lines.');
      const productSnaps = await tx.getAll(...requested.map(r => db.doc(`products/${r.productId}`)));
      const returnBatchRefs = requested.map(r=>db.doc(`batch_stock/${r.productId}`)), returnCostRefs = requested.map(r=>db.doc(`inventory_costs/${r.productId}`));
      const returnBatches = await tx.getAll(...returnBatchRefs), returnCosts = await tx.getAll(...returnCostRefs);
      const restorationPlans = [];

      const lines = sale.lines.map(line => ({ ...line }));
      let totalPaise = 0;
      const returned = requested.map((item, index) => {
        const line = lines.find(l => l.productId === item.productId);
        if (!line || !line.returnable && actor.roleId !== 'role_admin') fail('This item is not eligible for return.', 'failed-precondition');
        if (wholeUnits(line.unit) && item.quantityMilli % 1000) fail('Use whole units for packaged returns.');
        const newQuantity = (line.returnedMilli || 0) + item.quantityMilli;
        if (newQuantity > line.quantityMilli) fail('Return exceeds the remaining purchased quantity.', 'failed-precondition');
        const cumulative = Math.round(line.totalPaise * newQuantity / line.quantityMilli);
        const amountPaise = cumulative - (line.refundedPaise || 0);
        const start = line.returnedMilli || 0;
        let cursor = 0;
        const restoration = [];
        for (const allocation of line.batchAllocations || []) {
          const end = cursor + Math.round(allocation.quantity * 1000);
          const overlap = Math.max(0, Math.min(end,newQuantity)-Math.max(cursor,start));
          if(overlap) restoration.push({...allocation,quantity:overlap/1000});
          cursor=end;
        }
        if(item.restock && restoration.reduce((sum,a)=>sum+Math.round(a.quantity*1000),0)!==item.quantityMilli) fail('Legacy return cannot be assigned to a batch automatically. Set up these existing stock details separately.');
        if(item.restock && restoration.some(a=>!returnBatches[index].data()?.groups?.[a.batchId] || !returnCosts[index].data()?.layers?.[a.layerId] || returnBatches[index].data().groups[a.batchId].blocked || (returnBatches[index].data().groups[a.batchId].expiryDate && returnBatches[index].data().groups[a.batchId].expiryDate < new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})))) fail('Expired or blocked batches cannot be restocked.');
        restorationPlans.push(restoration);
        line.returnedMilli = newQuantity;
        line.refundedPaise = cumulative;
        totalPaise += amountPaise;
        const product = productSnaps[index];
        if (item.restock && (!product.exists || product.data().status !== 'ACTIVE' || expired(product.data()))) fail('Unavailable/expired products cannot return to sellable stock.', 'failed-precondition');
        return { ...item, productName: line.productName, amountPaise, taxPaise: Math.round(line.taxPaise * newQuantity / line.quantityMilli) - Math.round(line.taxPaise * (newQuantity - item.quantityMilli) / line.quantityMilli) };
      });
      const available = session.data.openingPaise + session.data.cashSalesPaise - session.data.cashRefundsPaise + session.data.cashInPaise - session.data.cashOutPaise;
      if (data.method === 'CASH' && totalPaise > available) fail('Insufficient expected cash in the register.');
      const refundId = `${uid}_${operationId}`;
      const refund = { id: refundId, saleId: sale.id, saleNumber: sale.number, cashierUid: uid, cashierName: actor.name || 'Staff', sessionId: session.ref.id, reason, lines: returned, totalPaise, method: data.method, reference: text(data.reference, 100), verification: data.method === 'CASH' ? 'CASH_RECORDED' : 'MANUALLY_RECORDED', createdAt: now };
      tx.create(db.doc(`sales_refunds/${refundId}`), refund);
      tx.update(saleRef, { lines, refundedPaise: sale.refundedPaise + totalPaise, status: lines.every(l => l.returnedMilli === l.quantityMilli) ? 'REFUNDED' : 'PARTIALLY_REFUNDED' });
      returned.forEach((item, index) => {
        if (!item.restock) return;
        const product = productSnaps[index];
        const balance = (Math.round((Number(product.data().stockQuantity) || 0) * 1000) + item.quantityMilli) / 1000;
        tx.update(product.ref, { stockQuantity: balance });
        const groups = structuredClone(returnBatches[index].data().groups), layers = structuredClone(returnCosts[index].data().layers);
        for(const allocation of restorationPlans[index]) {groups[allocation.batchId].quantity+=allocation.quantity;layers[allocation.layerId].quantity+=allocation.quantity;}
        tx.update(returnBatchRefs[index],{groups,updatedAt:now});tx.update(returnCostRefs[index],{layers,updatedAt:now});

        movement(db, tx, { id: product.id, name: product.data().name }, item.quantityMilli / 1000, balance, actor, refundId, now, index, 'SALE_RETURN');
      });
      if (data.method === 'CASH') tx.update(session.ref, { cashRefundsPaise: session.data.cashRefundsPaise + totalPaise });
      result = { refundId, message: 'Return and refund recorded.', refund };
    } else fail('Unknown sales operation.');
    tx.create(opRef, { uid, action, createdAt: now, result });
    return result;
  });
}
