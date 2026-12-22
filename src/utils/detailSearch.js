// Search only values supplied by the caller, so restricted fields stay private.
export function matchesDetails(query, ...values) {
  const normalize = value => String(value ?? '').trim().toLocaleLowerCase().replace(/[₹%]/g, '').trim();
  const term = normalize(query);
  if (!term) return true;
  return values.flat(Infinity).some(value => {
    if (value == null) return false;
    if (value instanceof Date) return normalize(value.toISOString()).includes(term);
    if (typeof value === 'object') {
      if (typeof value.toDate === 'function') return normalize(value.toDate().toISOString()).includes(term);
      if (typeof value.seconds === 'number') return normalize(new Date(value.seconds * 1000).toISOString()).includes(term);
      return false;
    }
    return normalize(value).includes(term);
  });
}

export function productDetailValues(product, categories, { sellingPrice = false, mrp = false, cost = false } = {}) {
  const category = categories.find(item => item.id === product.categoryId);
  const parent = categories.find(item => item.id === (product.departmentId || category?.parentId));
  return [
    product.name, product.sku, product.barcode, product.brand, category?.name, parent?.name,
    product.unit, product.gstPercent, product.stockRotation, product.returnable ? 'Accepted Returnable' : 'Not returnable',
    product.status, product.stockQuantity, product.reorderLevel, product.createdAt,
    sellingPrice ? product.sellingPrice : null, mrp ? product.mrp : null,
    cost ? [product.purchasePrice, product.costPrice, product.marginPercent] : [],
  ];
}
