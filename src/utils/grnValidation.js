import { receiptMrpIssue } from '../../functions/purchaseCost.js';
function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function grnEntryIssue({ invoiceNumber, invoiceDate, receivedItems = [] }) {
  if (!String(invoiceNumber || '').trim()) return { field: 'invoiceNumber', message: 'Enter the supplier invoice number.' };
  if (!validDate(invoiceDate)) return { field: 'invoiceDate', message: 'Enter a valid invoice date.' };
  for (const item of receivedItems) {
    for (const field of ['receivedQty', 'damagedQty']) {
      const qty = Number(item[field]);
      if (!Number.isFinite(qty) || qty < 0 || !Number.isInteger(qty)) return { field, productId: item.productId, message: 'Enter a whole quantity of zero or more.' };
    }
    if (item.remainingQty !== undefined && Number(item.receivedQty) + Number(item.damagedQty) > Number(item.remainingQty)) return { field: 'receivedQty', productId: item.productId, message: `Accepted plus damaged quantity cannot exceed ${item.remainingQty} outstanding units.` };
    if (item.expiryGroups !== undefined) {
      const issue = message => ({ field: 'expiryGroups', productId: item.productId, message });
      if (!Array.isArray(item.expiryGroups)) return issue('Enter valid expiry groups.');
      for (const group of item.expiryGroups) {
        if (!Number.isSafeInteger(Number(group.quantity)) || Number(group.quantity) <= 0) return issue('Each expiry group must contain a positive whole quantity.');
        if ('mrp' in group && (!Number.isFinite(Number(group.mrp)) || Number(group.mrp) <= 0)) return issue('Enter the printed MRP for every accepted group.');
        const priceIssue = item.unitCost == null ? '' : receiptMrpIssue(group.mrp, item.unitCost, group.mrpConfirmed);
        if (priceIssue) return issue(priceIssue);
        if (group.expiryDate && !validDate(group.expiryDate)) return issue('Enter a valid expiry date, or leave it blank for goods without expiry.');
        if (group.expiryDate && group.expiryDate < localDateInputMinimum()) return issue('Expiry date cannot be in the past.');
      }
      if (item.expiryGroups.reduce((sum, group) => sum + Number(group.quantity), 0) !== Number(item.receivedQty)) return issue('Expiry-group quantities must equal the accepted quantity.');
    }
    if (item.expiryDate && !validDate(item.expiryDate)) return { field: 'expiryDate', productId: item.productId, message: 'Enter a valid expiry date.' };
  }
  if (!receivedItems.some(item => Number(item.receivedQty) > 0 || Number(item.damagedQty) > 0)) return { field: 'receivedQty', productId: receivedItems[0]?.productId, message: 'Enter at least one accepted or damaged unit.' };
  return null;
}
import { localDateInputMinimum } from './purchaseDeliveryDate.js';

