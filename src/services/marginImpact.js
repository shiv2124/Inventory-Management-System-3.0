/** Blank inherits. Only a product override may explicitly use zero. */
export function normalizeMarginCandidate(scope, raw) {
  let candidate = raw === '' || raw == null ? null : Number(raw);
  if (scope === 'store' && (candidate == null || !Number.isFinite(candidate) || candidate <= 0 || candidate >= 100)) {
    throw new Error('Store minimum margin must be greater than 0% and less than 100%.');
  }
  if (candidate !== null && (!Number.isFinite(candidate) || candidate < 0 || candidate >= 100)) {
    throw new Error('Minimum margin must be from 0 to less than 100%.');
  }
  if (scope.startsWith('category_') && candidate !== null && candidate <= 0)
    throw new Error('Category minimum margin must be greater than 0%. Clear the field to inherit.');
  return candidate;
}

/** Whether a product currently inherits the policy being edited. */
export function marginPolicyAffectsProduct(scope, product, categories, currentSource) {
  if (product?.status !== 'ACTIVE') return false;

  if (scope.startsWith('product_')) {
    return product.id === scope.slice('product_'.length);
  }

  const sources = scope === 'store'
    ? ['store', 'Not configured']
    : (() => {
        const target = categories.find(item => `category_${item.id}` === scope);
        if (!target) return [];
        const productCategory = categories.find(item => item.id === product.categoryId);
        const productRoot = product.departmentId || productCategory?.parentId || product.categoryId;
        const belongs = target.parentId
          ? product.categoryId === target.id
          : productRoot === target.id;
        if (!belongs) return [];
        return [scope, ...(target.parentId ? [`category_${target.parentId}`] : []), 'store', 'Not configured'];
      })();

  return sources.includes(currentSource);
}
