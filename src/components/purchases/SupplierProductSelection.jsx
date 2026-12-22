import { matchesDetails, productDetailValues } from '../../utils/detailSearch';
import { useRef, useState } from 'react';
import usePaginatedList from '../../hooks/usePaginatedList';
import { supplierProductCategory, supplierProductMetadata } from '../../utils/supplierProducts';
import ListPanel from '../patterns/ListPanel';
import ListToolbar from '../patterns/ListToolbar';
import SearchInput from '../ui/SearchInput';
import Pagination, { SortSelect } from '../ui/Pagination';
import Table, { TableScroll } from '../ui/Table';
import CustomSelect from '../common/CustomSelect';
import Button from '../ui/Button';
import Badge from '../ui/Badge';

const SORTS = [{ value: 'name-asc', label: 'Name A–Z', field: 'name' }, { value: 'name-desc', label: 'Name Z–A', field: 'name', direction: 'desc' }];
const normalize = value => String(value || '').trim().toLowerCase();

export default function SupplierProductSelection({ products, brands, categories, selectedIds, onChange, inputRef, disabled, onMoveToSubmit }) {
  const [search, setSearch] = useState('');
  const [brandFilters, setBrandFilters] = useState([]);
  const [categoryFilters, setCategoryFilters] = useState([]);
  const sectionRef = useRef(null);
  const brandRef = useRef(null);
  const categoryRef = useRef(null);
  const clearRef = useRef(null);
  const selected = new Set(selectedIds);
  const metadata = supplierProductMetadata(selectedIds, products, categories, brands);
  const rows = products.filter(product => !product.status || product.status === 'ACTIVE' || selected.has(product.id)).map(product => {
    const brand = brands.find(item => item.id === product.brandId) || brands.find(item => normalize(item.name) === normalize(product.brand));
    const category = supplierProductCategory(product, categories);
    return { ...product, brandKey: brand?.id || `name:${normalize(product.brand)}`, brandName: brand?.name || product.brand || 'No brand',
      categoryKey: category?.id || 'uncategorized', categoryName: category?.name || 'Uncategorized',
      unavailable: Boolean(product.status && product.status !== 'ACTIVE') };
  });
  // Keep old unavailable assignments visible and removable; never silently drop saved IDs.
  selectedIds.filter(id => !products.some(product => product.id === id)).forEach(id => rows.push({ id, name: 'Unavailable product', sku: id, brandKey: '', categoryKey: '', brandName: '—', categoryName: '—', unavailable: true }));
  const matchesSearch = product => matchesDetails(search, productDetailValues(product, categories), product.brandName, product.categoryName);
  const matchesBrand = product => !brandFilters.length || brandFilters.includes(product.brandKey);
  const matchesCategory = product => !categoryFilters.length || categoryFilters.includes(product.categoryKey);
  const filtered = rows.filter(product => matchesSearch(product) && matchesBrand(product) && matchesCategory(product));
  const list = usePaginatedList(filtered, { resetKey: JSON.stringify([search, brandFilters, categoryFilters]), sortOptions: SORTS });
  const filterOptions = (key, name, otherMatches, values) => [...new Map(rows.filter(product => product[key]).map(product => [product[key], { value: product[key], name: product[name] }])).values()]
    .sort((a, b) => a.name.localeCompare(b.name)).map(option => {
      const count = rows.filter(product => !product.unavailable && product[key] === option.value && otherMatches(product) && matchesSearch(product)).length;
      return { ...option, label: `${option.name} (${count})`, disabled: !values.includes(option.value) && !count };
    });
  const brandOptions = filterOptions('brandKey', 'brandName', matchesCategory, brandFilters);
  const categoryOptions = filterOptions('categoryKey', 'categoryName', matchesBrand, categoryFilters);
  const merge = ids => onChange([...new Set([...selectedIds, ...ids])]);
  const matchingIds = filtered.filter(product => !product.unavailable).map(product => product.id);
  const allMatchingSelected = matchingIds.length > 0 && matchingIds.every(id => selected.has(id));
  const someMatchingSelected = matchingIds.some(id => selected.has(id));
  const toggleProduct = product => {
    if (disabled || product.unavailable && !selected.has(product.id)) return;
    selected.has(product.id)
      ? onChange(selectedIds.filter(id => id !== product.id))
      : merge([product.id]);
  };
  function revealProducts() {
    const section = sectionRef.current;
    const form = section?.closest('form');
    if (form) form.scrollTop += section.getBoundingClientRect().top - form.getBoundingClientRect().top - 12;
  }

  return <section ref={sectionRef} aria-label="Products supplied" className="space-y-3" style={{ '--list-search-width': '18rem', '--list-select-width': '9rem', '--list-panel-padding': '0.875rem' }}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold text-slate-800">Products supplied</h4><span className="text-slate-500" role="status">{selectedIds.length} products selected</span></div>
    <ListPanel>
      <div ref={node => list.attachTop(node)} tabIndex={-1} className="outline-none"
        onFocusCapture={event => { if (event.target.matches(':focus-visible')) revealProducts(); }}
        onClickCapture={revealProducts}>
        <ListToolbar className="md:flex-nowrap">
          <SearchInput ref={inputRef} label="Search supplier products" placeholder="Search name, SKU or barcode..." value={search} disabled={disabled} onChange={event => setSearch(event.target.value)} onClear={() => setSearch('')} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); brandRef.current?.focus(); } }} />
          <div className="toolbar-controls md:flex-nowrap md:shrink-0">
            <CustomSelect ref={brandRef} advanceOnSelect onTabNext={() => categoryRef.current?.focus()} ariaLabel="Filter supplier products by brand" className="list-select" triggerClassName="list-control" value={brandFilters} multiple selectionLabel={`Brands: ${brandFilters.length}`} disabled={disabled} placeholder="All Brands" typeahead menuPlacement="floating" options={brandOptions} onChange={setBrandFilters} />
            <CustomSelect ref={categoryRef} advanceOnSelect onTabNext={() => clearRef.current?.focus()} ariaLabel="Filter supplier products by category" className="list-select" triggerClassName="list-control" value={categoryFilters} multiple selectionLabel={`Categories: ${categoryFilters.length}`} disabled={disabled} placeholder="All Categories" typeahead menuPlacement="floating" options={categoryOptions} onChange={setCategoryFilters} />
            <SortSelect list={list} />
            <Button ref={clearRef} variant="ghost" size="small" className="whitespace-nowrap" disabled={disabled}
              onKeyDown={event => { if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && onMoveToSubmit) { event.preventDefault(); onMoveToSubmit(); } }}
              onClick={() => { setSearch(''); setBrandFilters([]); setCategoryFilters([]); }}>Clear filters</Button>
          </div>
        </ListToolbar>
      </div>
      <TableScroll><Table><thead><tr><th><input type="checkbox"
        ref={node => { if (node) node.indeterminate = someMatchingSelected && !allMatchingSelected; }}
        aria-label={`${allMatchingSelected ? 'Deselect' : 'Select'} all ${matchingIds.length} matching products`}
        title={`${allMatchingSelected ? 'Deselect' : 'Select'} all matching products across all pages`}
        checked={allMatchingSelected} disabled={disabled || !matchingIds.length}
        onChange={() => allMatchingSelected ? onChange(selectedIds.filter(id => !matchingIds.includes(id))) : merge(matchingIds)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.click(); } }} className="accent-blue-600 h-4 w-4" /></th><th>Product / SKU</th><th>Brand / Category</th></tr></thead>
        <tbody>{list.items.map(product => <tr key={product.id} className="interactive-row supplier-product-row" tabIndex={0} aria-label={`Toggle ${product.name} for this supplier`} onClick={event => { if (!event.target.closest('input,button,a,select')) toggleProduct(product); }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter',' '].includes(event.key)) { event.preventDefault(); toggleProduct(product); } }}>
          <td><input type="checkbox" aria-label={`Select ${product.name} ${product.sku || ''}`} disabled={disabled || product.unavailable && !selected.has(product.id)} checked={selected.has(product.id)}
            onClick={event => event.stopPropagation()}
            onChange={event => event.target.checked ? merge([product.id]) : onChange(selectedIds.filter(id => id !== product.id))}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.click(); } }} className="accent-blue-600 h-4 w-4" /></td>
          <td><p className="font-semibold">{product.name}</p><p className="text-slate-400 text-[11px] break-all">{product.sku || 'No SKU'}</p>{product.unavailable && <Badge tone="warning">Unavailable — remove or review</Badge>}</td>
          <td>{product.brandName}<p className="text-slate-500 text-[11px]">{product.categoryName}</p></td>
        </tr>)}</tbody>
      </Table></TableScroll>
      {!list.total && <p className="panel-empty">No products match these filters.</p>}
      <Pagination list={list} label="supplier products" />
    </ListPanel>
    {selectedIds.length > 0 && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-slate-500">
      <p><span className="font-semibold text-slate-700">Supplied brands: </span>{metadata.brands.join(', ') || 'None available'}</p>
      <p><span className="font-semibold text-slate-700">Supplied categories: </span>{metadata.categories.join(', ') || 'None available'}</p>
    </div>}
    <p className="text-[11px] text-slate-500">Only selected products will be available for this supplier in purchase orders. Changing filters keeps your selections. You can assign products later.</p>
  </section>;
}
