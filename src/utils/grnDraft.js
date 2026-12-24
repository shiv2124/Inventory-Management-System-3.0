export const emptyReceiptGroup = () => ({ quantity:'', mrp:'', expiryDate:'' });

// The visible blank row is a draft, not accepted stock. Damaged-only and
// untouched product lines must not submit a fabricated zero-quantity batch.
export function receiptItemsForValidation(items) {
  return items.map(item => {
    const line = { ...item, expiryGroups: Number(item.receivedQty) > 0 ? item.expiryGroups : [] };
    line.rejectionReason = Number(item.damagedQty) > 0 ? (item.rejectionReason || '').trim() : '';
    delete line.lastQuantityField;
    delete line.lastBatchIndex;
    return line;
  });
}

export function splitReceiptGroup(expiryGroups, quantity) {
  const groups = expiryGroups.map(group => ({ ...group }));
  const assigned = groups.reduce((sum, group) => sum + (Number(group.quantity) || 0), 0);
  const remaining = Number(quantity) - assigned;
  if (remaining > 0) groups.push({ quantity: remaining, expiryDate: '', mrp: expiryGroups[0]?.mrp ?? '' });
  else {
    const split = groups.findLast(group => Number(group.quantity) > 1);
    if (!split || remaining !== 0) return groups;
    split.quantity = Number(split.quantity) - 1;
    groups.push({ quantity: 1, expiryDate: '', mrp: split.mrp ?? '' });
  }
  return groups;
}
