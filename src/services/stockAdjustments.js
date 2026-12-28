// One receipt layer per adjustment. Physical quantity includes damaged units.
const milli = value => {
  const n = Number(value), m = Math.round(n * 1000);
  if (!Number.isFinite(n) || !Number.isSafeInteger(m) || Math.abs(n * 1000 - m) > 0.00001) throw new Error('Enter a valid quantity.');
  return m;
};
export const damagedUnits = layer => Number(layer?.damagedQuantity) || 0;
export function planStockAdjustment({ action, quantity, layer, group, today }) {
  const q = milli(quantity), physical = milli(layer?.quantity || 0), damaged = milli(damagedUnits(layer));
  if (q <= 0 || q > 100000000 || damaged < 0 || damaged > physical) throw new Error('Enter a valid quantity.');
  const expired = Boolean(group?.expiryDate && group.expiryDate < today);
  let nextPhysical = physical, nextDamaged = damaged, delta = 0;
  if (action === 'MARK_DAMAGED') {
    if (expired || q > physical - damaged) throw new Error('Not enough undamaged units in this batch.');
    nextDamaged += q;
  } else if (action === 'DISCARD_DAMAGED') {
    if (q > damaged) throw new Error('Not enough damaged units in this batch.');
    nextPhysical -= q; nextDamaged -= q; delta = -q;
  } else if (action === 'DISCARD_EXPIRED') {
    if (!expired || q > physical - damaged) throw new Error('Not enough expired units in this batch.');
    nextPhysical -= q; delta = -q;
  } else if (action === 'REMOVE') {
    if (q > physical - damaged) throw new Error('Not enough units in this batch.');
    nextPhysical -= q; delta = -q;
  } else if (action === 'FOUND') {
    nextPhysical += q; delta = q;
  } else throw new Error('Unknown adjustment action.');
  return { quantity: q / 1000, layerQuantity: nextPhysical / 1000, damagedQuantity: nextDamaged / 1000, delta: delta / 1000 };
}
