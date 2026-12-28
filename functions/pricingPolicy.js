// Shared, side-effect-free pricing rules. Catalog approval grants no financial authority.
export function may(actor, permission) {
  return actor?.roleId === 'role_admin' || (actor?.permissions || []).includes(permission);
}
export function minimumMargin(product, categories, policies) {
  const category = categories.find(c => c.id === product.categoryId);
  const root = product.departmentId || category?.parentId || product.categoryId;
  const candidates = [`product_${product.id}`, ...(category?.parentId ? [`category_${category.id}`] : []), `category_${root}`, 'store'];
  for (const key of candidates) {
    const value = policies[key]?.minimum;
    if (value !== null && value !== undefined && value !== '') return { minimum: Number(value), source: key };
  }
  return { minimum: null, source: 'Not configured' };
}
export function marginPercent(price, cost) {
  return Number(price) > 0 ? (Number(price) - Number(cost)) / Number(price) * 100 : null;
}
export function stockEligibility(layer, group, pricePaise, rule, today) {
  if (!group || group.blocked || group.expiryDate && group.expiryDate < today) return 'BLOCKED';
  // Spark clients read protected approval metadata, never another role's costs.
  if (typeof layer.sparkEligible === 'boolean') return layer.sparkEligible ? 'READY' : 'PRICING_REVIEW';
  if (!Number.isSafeInteger(layer.unitCostPaise) || layer.unitCostPaise <= 0) return 'COST_MISSING';
  if (!(pricePaise > 0)) return 'PRICE_MISSING';
  if (!(group.mrpPaise > 0)) return 'MRP_MISSING';
  if (layer.unitCostPaise >= group.mrpPaise) return 'MRP_CONFLICT';
  if (group.mrpPaise > 0 && pricePaise > group.mrpPaise) return 'MRP_CONFLICT';
  if (rule.minimum === null) return 'POLICY_MISSING';
  if (marginPercent(pricePaise, layer.unitCostPaise) + 1e-8 < rule.minimum) return 'LOW_MARGIN';
  return 'READY';
}
export function stockSummary(groups, layers, pricePaise, rule, today, physical) {
  const result = { physical, sellable: 0, pending: 0, blocked: 0, unallocated: 0 };
  let tracked = 0;
  for (const layer of Object.values(layers)) {
    const total = Number(layer.quantity) || 0;
    const damaged = Math.min(total, Math.max(0, Number(layer.damagedQuantity) || 0));
    const quantity = total - damaged;
    tracked += total;
    result.blocked += damaged;
    const state = stockEligibility(layer, groups[layer.batchId] || { blocked: true }, pricePaise, rule, today);
    if (state === 'READY') result.sellable += quantity;
    else if (state === 'BLOCKED') result.blocked += quantity;
    else result.pending += quantity;
  }
  result.unallocated = Math.max(0, physical - tracked);
  return result;
}
export function allocateSale(groups, layers, quantity, pricePaise, rule, today, rotation = 'FEFO') {
  const available = layer => Math.max(0, Math.round((layer.quantity - (layer.damagedQuantity || 0)) * 1000) / 1000);
  const eligible = Object.entries(layers).filter(([, layer]) => available(layer) > 0 && stockEligibility(layer, groups[layer.batchId], pricePaise, rule, today) === 'READY');
  eligible.sort(([, a], [, b]) => (rotation === 'FIFO' ? 0 : (groups[a.batchId].expiryDate || '9999').localeCompare(groups[b.batchId].expiryDate || '9999')) || a.receivedAt.localeCompare(b.receivedAt));
  let remaining = quantity;
  const allocations = [];
  for (const [layerId, layer] of eligible) {
    const take = Math.min(remaining, available(layer));
    if (take > 0) allocations.push({ layerId, batchId: layer.batchId, quantity: take, unitCostPaise: layer.unitCostPaise });
    remaining = Math.round((remaining - take) * 1000) / 1000;
    if (remaining <= 0) break;
  }
  if (remaining > 0) throw new Error('Not enough priced, eligible batch stock. Set up existing stock details first.');
  return allocations;
}
