import { deliveryDateIssue } from '../../functions/purchaseDeliveryDate.js';
export * from '../../functions/purchaseDeliveryDate.js';

export function localDateInputMinimum(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function expectedDateIssue(value, today = localDateInputMinimum()) {
  if (value && value < today) return 'Expected delivery must be today or a future date.';
  return deliveryDateIssue(value);
}
