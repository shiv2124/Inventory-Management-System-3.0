// New found-stock layers use the movement ID to retain their audit reference.
export function stockAdjustmentReference(layer) {
  if (layer?.costSource !== 'EXISTING_STOCK_SETUP' || !layer.id?.startsWith('adj_') || layer.id.length <= 4) return null;
  const id = layer.id.slice(4);
  return { id, number: `ADJ-${id}` };
}
