import CustomSelect from '../common/CustomSelect';

export default function ProductMultiSelect({ inputRef, label, products, selectedIds, onToggle, onDone, disabled, incoming }) {
  const options = products.map(product => ({
    value: product.id,
    label: [product.name, product.sku, product.barcode, product.brand, product.categoryName].filter(Boolean).join(' · '),
    product,
  }));
  return <CustomSelect ref={inputRef} multiple searchable disabled={disabled}
    ariaLabel={label} placeholder="Search products by name, SKU or barcode..."
    selectionLabel={selectedIds.length + ' products selected'}
    options={options} value={selectedIds} onSelectAndNext={onDone}
    onChange={(_, changedId) => onToggle(products.find(product => product.id === changedId))}
    renderOption={({ product }) => {
      const stock = Number(product.stockQuantity || 0);
      const upcoming = incoming?.(product.id);
      return <span className="flex flex-1 justify-between items-center gap-3 text-left min-w-0">
        <span className="min-w-0">
          <strong className="block truncate">{product.name}</strong>
          <span className="block text-[11px] truncate">{incoming
            ? 'Stock: ' + stock + ' ' + (product.unit || 'pcs') + ' · Reorder ≤ ' + (product.reorderLevel ?? 10)
            : [product.sku || product.barcode, product.brand, product.categoryName].filter(Boolean).join(' · ')}</span>
        </span>
        {product.unavailable && <span>Unavailable</span>}
        {incoming && <span className="text-right text-[11px]">
          {stock <= 0 ? 'Out of stock' : stock <= (product.reorderLevel ?? 10) ? 'Low stock' : 'In stock'}
          {upcoming > 0 && <span className="block">{upcoming} on upcoming PO</span>}
        </span>}
      </span>;
    }} />;
}
