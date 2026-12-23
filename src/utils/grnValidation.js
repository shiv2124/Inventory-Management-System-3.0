import { localDateInputMinimum } from './purchaseDeliveryDate.js';
import { receiptMrpIssue, purchaseCostIssue } from '../../functions/purchaseCost.js';
function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
// Live checks ignore unfinished fields. Submission also checks required values and totals.
export function grnLineIssues(item, today = localDateInputMinimum(), submitting = false) {
  const issues = [];
  const add = (field, message, control = field) => {
    const issue = { field, productId: item.productId, message };
    if (control !== field) issue.control = control;
    issues.push(issue);
  };
  const accepted = Number(item.receivedQty), damaged = Number(item.damagedQty);
  for (const field of ['receivedQty', 'damagedQty']) {
    const qty = Number(item[field]);
    if (!Number.isSafeInteger(qty) || qty < 0) add(field, 'Enter a whole quantity of zero or more.');
  }
  const limit = Number(item.remainingQty);
  if (accepted + damaged > limit) {
    const field = accepted > limit ? 'receivedQty' : damaged > limit ? 'damagedQty' : item.lastQuantityField || 'receivedQty';
    add(field, `Accepted plus damaged quantity cannot exceed ${limit} outstanding units.`);
  }
  if (item.expiryGroups === undefined || !accepted) return issues;
  const groups = item.expiryGroups;
  if (!Array.isArray(groups)) {
    add('expiryGroups', 'Enter valid expiry groups.');
    return issues;
  }
  const total = groups.reduce((sum, group) => sum + Number(group.quantity), 0);
  const overflowIndex = groups[item.lastBatchIndex] && Number(groups[item.lastBatchIndex].quantity) > 0
    ? item.lastBatchIndex : groups.findLastIndex(group => Number(group.quantity) > 0);
  groups.forEach((group, index) => {
    const batch = (name, message) => add('expiryGroups', message, `expiryGroup${name}-${index}`);
    if ((submitting || group.quantity !== '') && (!Number.isSafeInteger(Number(group.quantity)) || Number(group.quantity) <= 0)) {
      batch('Quantity', 'Each expiry group must contain a positive whole quantity.');
    } else if (total > accepted && index === overflowIndex) {
      batch('Quantity', `Batch quantities cannot exceed the accepted quantity of ${accepted}.`);
    }
    if (submitting || group.mrp !== '') {
      if ('mrp' in group && !(Number(group.mrp) > 0)) batch('Mrp', 'Enter the printed MRP for every accepted group.');
      else if (item.unitCost != null) {
        const message = receiptMrpIssue(group.mrp, item.unitCost);
        if (message) batch('Mrp', message);
      }
    }
    if ((group.expiryDate || (submitting && item.unitCost != null)) && !validDate(group.expiryDate)) {
      batch('Date', 'Enter a valid expiry date.');
    } else if (group.expiryDate && group.expiryDate < today) {
      batch('Date', 'Expiry date cannot be in the past.');
    }
  });
  if (total < accepted && (submitting || groups.some(group => group.quantity !== ''))) {
    const firstBlank = groups.findIndex(group => !Number(group.quantity));
    add('expiryGroups', `Batch quantities must equal the accepted quantity. ${accepted - total} units remaining.`, `expiryGroupQuantity-${Math.max(firstBlank, 0)}`);
  }
  return issues;
}

export function grnEntryIssue({ invoiceNumber, invoiceDate, receivedItems = [] }) {
  if (!String(invoiceNumber || '').trim()) return { field: 'invoiceNumber', message: 'Enter the supplier invoice number.' };
  if (invoiceDate !== undefined && !validDate(invoiceDate)) return { field: 'invoiceDate', message: 'Enter a valid invoice date.' };
  for (const item of receivedItems) {
    const [issue] = grnLineIssues(item, localDateInputMinimum(), true);
    if (issue) return issue;
    if (item.expiryDate && !validDate(item.expiryDate)) return { field: 'expiryDate', productId: item.productId, message: 'Enter a valid expiry date.' };
  }
  if (!receivedItems.some(item => Number(item.receivedQty) > 0 || Number(item.damagedQty) > 0)) return { field: 'receivedQty', productId: receivedItems[0]?.productId, message: 'Enter at least one accepted or damaged unit.' };
  return null;
}


export function spotLineIssues(item, today, submitting = false) {
  const issues = [];
  const quantity = Number(item.quantity);
  if ((submitting || item.quantity !== '') && (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000)) {
    issues.push({ field: 'quantity', message: 'Inward quantity must be a whole number between 1 and 100000.' });
  }
  const costError = purchaseCostIssue(item.unitCost);
  if (costError && (submitting || item.unitCost !== '')) {
    issues.push({ field: 'unitCost', message: costError.replace(/purchase cost/i, 'unit cost') });
  }
  const batches = grnLineIssues({
    receivedQty: item.quantity, damagedQty: 0, expiryGroups: item.expiryGroups,
    unitCost: costError ? undefined : item.unitCost,
  }, today, submitting);
  return [...issues, ...batches].map(issue => ({
    ...issue, productId: item.productId,
    message: item.productName + ': ' + issue.message.replace('accepted quantity', 'inward quantity').replace('purchase cost', 'unit cost'),
  }));
}
