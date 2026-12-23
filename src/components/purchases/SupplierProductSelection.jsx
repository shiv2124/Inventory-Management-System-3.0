import ProductMultiSelect from './ProductMultiSelect';
import { supplierProductCategory } from '../../utils/supplierProducts';

const normalize = value => String(value || '').trim().toLowerCase();

export default function SupplierProductSelection({ products, brands, categories, selectedIds, onChange, inputRef, disabled, onMoveToSubmit }) {
  const selected = new Set(selectedIds);
  const rows = products.filter(product => !product.status || product.status === 'ACTIVE' || selected.has(product.id)).map(product => {
    const brand = brands.find(item => item.id === product.brandId) || brands.find(item => normalize(item.name) === normalize(product.brand));
    const category = supplierProductCategory(product, categories);
    return { ...product, brand: brand?.name || product.brand || 'No brand',
      categoryName: category?.name || 'Uncategorized',
      unavailable: Boolean(product.status && product.status !== 'ACTIVE') };
  });
  // Keep old unavailable assignments visible and removable; never silently drop saved IDs.
  selectedIds.filter(id => !products.some(product => product.id === id)).forEach(id => rows.push({ id, name: 'Unavailable product', sku: id, brand: '—', categoryName: '—', unavailable: true }));
  return <section>
    <div className="flex justify-between mb-1">
      <strong>Products supplied</strong>
      <span>{selectedIds.length} selected</span>
    </div>
    <ProductMultiSelect inputRef={inputRef} label="Products supplied" disabled={disabled}
      products={rows} selectedIds={selectedIds} onDone={onMoveToSubmit}
      onToggle={product => onChange(selected.has(product.id)
        ? selectedIds.filter(id => id !== product.id)
        : [...selectedIds, product.id])} />
  </section>;
}
