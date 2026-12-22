const names = [
  { value: 'name-asc', label: 'Name A–Z', field: 'name' },
  { value: 'name-desc', label: 'Name Z–A', field: 'name', direction: 'desc' },
];
const dates = [
  { value: 'newest', label: 'Newest first', field: 'createdAt', type: 'date', direction: 'desc' },
  { value: 'oldest', label: 'Oldest first', field: 'createdAt', type: 'date' },
];
export const PRODUCT_SORTS = [...names, ...dates,
  { value: 'price-low', label: 'Selling price: low to high', field: 'sellingPrice', type: 'number' },
  { value: 'price-high', label: 'Selling price: high to low', field: 'sellingPrice', type: 'number', direction: 'desc' },
  { value: 'stock-low', label: 'Stock: low to high', field: 'stockQuantity', type: 'number' },
  { value: 'stock-high', label: 'Stock: high to low', field: 'stockQuantity', type: 'number', direction: 'desc' },
];
export const STAFF_SORTS = [...names, ...dates.map(option => ({ ...option, field: item => item.createdAt || item['createdAt '] })), { value: 'email', label: 'Email A–Z', field: 'email' }];
export const SUPPLIER_SORTS = [...names, ...dates];
export const MOVEMENT_SORTS = [
  { value: 'product', label: 'Product A–Z', field: 'productName' },
  ...dates,
  { value: 'quantity', label: 'Quantity change: high to low', field: 'deltaQuantity', type: 'number', direction: 'desc' },
];
export const PR_SORTS = [...dates, { value: 'product', label: 'Product A–Z', field: item => item.items?.[0]?.productName || '' }, { value: 'number', label: 'PR number', field: 'prNumber' }, { value: 'requester', label: 'Requested by A–Z', field: 'createdBy' }];
export const PO_SORTS = [...dates, { value: 'supplier', label: 'Supplier A–Z', field: 'supplierName' }, { value: 'product', label: 'Product A–Z', field: item => item.items?.[0]?.productName || '' }, { value: 'number', label: 'PO number', field: 'poNumber' },
  { value: 'value-high', label: 'Order value: high to low', field: 'totalAmount', type: 'number', direction: 'desc' },
  { value: 'value-low', label: 'Order value: low to high', field: 'totalAmount', type: 'number' },
];

export const DIRECTORY_SORTS = [...names, ...dates, { value: 'count', label: 'Most products', field: 'productCount', type: 'number', direction: 'desc' }];
export const ROLE_SORTS = [...names, ...dates];
export const SALES_SORTS = [...dates, { value: 'number', label: 'Bill number', field: 'number' }, { value: 'total', label: 'Highest total', field: 'totalPaise', type: 'number', direction: 'desc' }];
