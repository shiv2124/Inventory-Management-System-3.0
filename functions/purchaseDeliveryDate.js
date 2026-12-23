// Server-side date validation follows the store calendar. Browser date inputs
// use the device-local date through src/utils/purchaseDeliveryDate.js.
export function earliestDeliveryDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = type => parts.find(part => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function suggestedDeliveryDate(days = 5, now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function deliveryDateIssue(value, now = new Date()) {
  if (!value) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Enter a valid expected delivery date.';
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return 'Enter a valid expected delivery date.';
  return value < earliestDeliveryDate(now) ? 'Expected delivery must be today or a future date.' : '';
}

// PO creation and goods receipt timestamps are stored as UTC instants.
export function storeCalendarDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? earliestDeliveryDate(date) : '';
}
