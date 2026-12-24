// Close every open line once. Only accepted units count as stock received.
export function receiptIssue(line, remaining, submitting = true) {
  const fields = ['receivedQty', 'damagedQty', 'missingQty'];
  const quantities = fields.map(field => {
    const value = line[field] ?? 0;
    return typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  });
  const invalid = quantities.findIndex(q => !Number.isSafeInteger(q) || q < 0);
  if (invalid >= 0) return { field: fields[invalid], message: 'Enter whole quantities of zero or more.' };
  const total = quantities.reduce((sum, q) => sum + q, 0);
  if (remaining != null && (total > remaining || (submitting && total !== remaining))) {
    const excess = quantities.findIndex(q => q > remaining);
    const field = total === 0 ? 'receivedQty' : total < remaining ? 'missingQty'
      : fields[excess] || line.lastQuantityField || 'receivedQty';
    return { field, message: `Accepted, rejected and missing quantities must total ${remaining} units. Entered ${total}.` };
  }
  if (submitting && quantities[1] && (typeof line.rejectionReason !== 'string' ||
      !line.rejectionReason.trim() || line.rejectionReason.length > 250)) {
    return { field: 'rejectionReason', message: 'Enter a rejection reason (up to 250 characters).' };
  }
  return null;
}

export function receiptProgress(poItems, receivedItems) {
  const seen = new Set();
  for (const line of receivedItems) {
    if (seen.has(line.productId) || !poItems.some(item => item.productId === line.productId)) {
      throw new Error('Invalid or repeated product in this delivery.');
    }
    seen.add(line.productId);
  }
  const items = poItems.map(item => {
    const receipt = receivedItems.find(line => line.productId === item.productId);
    const remaining = Number(item.orderQty) - Number(item.receivedQty || 0);
    if (remaining === 0 && !receipt) return item;
    if (!receipt || remaining <= 0) throw new Error('Account for every outstanding product exactly once.');
    const issue = receiptIssue(receipt, remaining);
    if (issue) throw new Error(issue.message);
    return {
      ...item,
      receivedQty: Number(item.receivedQty || 0) + Number(receipt.receivedQty || 0),
      damagedQty: Number(item.damagedQty || 0) + Number(receipt.damagedQty || 0),
      missingQty: Number(receipt.missingQty || 0)
    };
  });
  return {
    items,
    totalReceivedQty: items.reduce((sum, item) => sum + Number(item.receivedQty || 0), 0),
    status: 'COMPLETED'
  };
}
