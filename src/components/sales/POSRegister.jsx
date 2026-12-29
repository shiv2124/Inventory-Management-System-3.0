import { matchesDetails, productDetailValues } from '../../utils/detailSearch';
import Form from '../ui/Form';
import { usePricing } from '../../context/PricingContext';
import NumberInput from '../ui/NumberInput';
import Select from '../ui/Select';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useSales } from '../../hooks/useSales';
import useSalesTask from '../../hooks/useSalesTask';
import usePaginatedList from '../../hooks/usePaginatedList';
import { DIRECTORY_SORTS } from '../../data/listSortOptions';
import PageHeader from '../patterns/PageHeader';
import ListToolbar from '../patterns/ListToolbar';
import ListPanel from '../patterns/ListPanel';
import SearchInput from '../ui/SearchInput';
import FilterSelect from '../ui/FilterSelect';
import Pagination, { SortSelect } from '../ui/Pagination';
import Table, { TableScroll } from '../ui/Table';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Icon from '../ui/Icon';
import SuccessNotice from '../ui/SuccessNotice';
import SaleDetails from './SaleDetails';
import CustomerContactFields from './CustomerContactFields';
import { customerCountry, phoneFromParts, phoneParts } from '../../utils/customerPhone';
import { expectedCash, money, paise, fractionalUnit } from './salesFormatting';

export default function POSRegister() {
  const { currentUser, can } = useAuth();
  const { products, categories } = useData();
  const { error: pricingError } = usePricing();
  const { sessions, heldCarts, sales } = useSales();
  const uid = currentUser.uid || currentUser.id;
  const session = sessions.find(s => s.cashierUid === uid && s.status === 'OPEN');
  const task = useSalesTask();
  const [search, setSearch] = useState(''), [category, setCategory] = useState('ALL');
  const [cart, setCart] = useState([]), [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState({ iso: 'IN', digits: '' });
  const customerPhone = phoneFromParts(customerCountry(phone.iso), phone.digits);
  const [hold, setHold] = useState(null), [holdChoice, setHoldChoice] = useState('');
  const [error, setError] = useState('');
  const [method, setMethod] = useState('CASH'), [cashAllocation, setCashAllocation] = useState(''), [cardAllocation, setCardAllocation] = useState(''), [upiAllocation, setUpiAllocation] = useState('');
  const [tendered, setTendered] = useState('');
  const [receipt, setReceipt] = useState(null);
  const feedbackRef = useRef(null);
  const feedbackError = error || task.error || pricingError;
  const tooManyProducts = cart.length > 8;
  useEffect(() => {
    if (!feedbackError) return;
    const notice = feedbackRef.current;
    notice?.focus({ preventScroll: true });
    notice?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [feedbackError]);
  const filtered = products.filter(p => p.status === 'ACTIVE' && Number(p.sellableQuantity) > 0 && Number(p.sellingPrice) > 0 && (category === 'ALL' || p.departmentId === category || p.categoryId === category || categories.find(c => c.id === p.categoryId)?.parentId === category) && matchesDetails(search, productDetailValues(p, categories, { sellingPrice: true }), p.sellableQuantity));
  const list = usePaginatedList(filtered, { resetKey: JSON.stringify([search, category]), sortOptions: DIRECTORY_SORTS.filter(s => s.value !== 'count') });
  const total = cart.reduce((sum, line) => sum + Math.max(0, Math.round(paise(line.price) * Math.round(Number(line.quantity) * 1000) / 1000)), 0);
  const splitKeys = method === 'CASH_CARD' ? ['cash','card'] : method === 'CASH_UPI' ? ['cash','upi'] : method === 'CARD_UPI' ? ['card','upi'] : method === 'CASH_CARD_UPI' ? ['cash','upi','card'] : [];
  const allocationValue = key => key === 'cash' ? paise(cashAllocation) : key === 'card' ? paise(cardAllocation) : paise(upiAllocation);
  const splitTotal = splitKeys.reduce((sum, key) => sum + allocationValue(key), 0);
  const cash = method === 'CASH' ? total : splitKeys.length ? allocationValue('cash') : 0;
  const card = method === 'CARD' ? total : splitKeys.length ? allocationValue('card') : 0;
  const upi = method === 'UPI' ? total : splitKeys.length ? allocationValue('upi') : 0;
  const electronic = card + upi;
  function updateAllocation(key, value) {
    const setters = { cash: setCashAllocation, card: setCardAllocation, upi: setUpiAllocation };
    setters[key](value);
    const others = splitKeys.filter(item => item !== key);
    const balanceKey = splitKeys.length === 3 ? splitKeys[splitKeys.length - 1] : others[0];
    if (key !== balanceKey) {
      const manualTotal = splitKeys.filter(item => item !== balanceKey).reduce((sum, item) => sum + (item === key ? paise(value) : allocationValue(item)), 0);
      const remaining = Math.max(0, total - manualTotal);
      setters[balanceKey](remaining ? (remaining / 100).toFixed(2) : '');
    } else if (splitKeys.length === 2 && others.length === 1) {
      const remaining = Math.max(0, total - paise(value));
      const other = others[0];
      ({ cash: setCashAllocation, card: setCardAllocation, upi: setUpiAllocation }[other])(remaining ? String((remaining / 100).toFixed(2)) : '');
    }
  }
  const stockIssue = line => {
    const product = products.find(item => item.id === line.productId);
    const available = Number(product?.sellableQuantity) || 0;
    return Number(line.quantity) > available ? `Only ${available} ${line.unit} available for sale.` : '';
  };
  const hasStockIssue = cart.some(line => stockIssue(line));
  function add(product) {
    if (task.locked) return;
    setError('');
    const existing = cart.find(line => line.productId === product.id);
    const weighted = fractionalUnit(product.unit);
    const available = Number(product.sellableQuantity || 0) - (Number(existing?.quantity) || 0);
    const increment = weighted ? Math.min(1, Math.round(available * 1000) / 1000) : 1;
    if (increment <= 0 || increment > available) { setError(`Not enough stock for ${product.name}.`); return; }
    setTendered('');
    setCart(existing ? cart.map(line => line.productId === product.id ? { ...line, quantity: Math.round((Number(line.quantity) + increment) * 1000) / 1000 } : line) : [...cart, { productId: product.id, name: product.name, unit: product.unit || 'pcs', quantity: increment, price: Number(product.sellingPrice), expectedPricePaise: paise(product.sellingPrice), overrideReason: '' }]);
    setSearch('');
  }
  function changeLine(index, key, value) {
    if (task.locked) return;
    setTendered('');
    setCart(cart.map((line, i) => i === index ? { ...line, [key]: value } : line));
  }
  function validateCartStock() {
    const invalidIndex = cart.findIndex(line => stockIssue(line));
    if (invalidIndex < 0) return true;
    const line = cart[invalidIndex];
    setError(`${line.name}: ${stockIssue(line)}`);
    [...document.querySelectorAll('[data-pos-quantity]')].find(input => input.dataset.posQuantity === line.productId)?.focus();
    return false;
  }
  function lines() { return cart.map(line => ({ productId: line.productId, quantity: Number(line.quantity), expectedPricePaise: line.expectedPricePaise, unitPricePaise: paise(line.price), discountPaise: 0, overrideReason: line.overrideReason })); }
  function holdBill() {
    const holdId = hold?.id || crypto.randomUUID();
    task.run('holdCart', {
      lines: lines(), customer, customerPhone,
      label: hold?.label || customer || `Bill ${holdId.slice(0, 8).toUpperCase()}`,
      holdId, holdRevision: hold?.revision || ''
    }, reset);
  }
  function reset() { setCart([]); setCustomer(''); setPhone({ iso: 'IN', digits: '' }); setHold(null); setHoldChoice(''); setTendered(''); setCashAllocation(''); setCardAllocation(''); setUpiAllocation(''); setError(''); }
  function resume() {
    if (cart.length) { setError('Hold or clear the current bill before resuming another bill.'); return; }
    const saved = heldCarts.find(h => h.id === holdChoice);
    if (!saved) return;
    setCart(saved.lines.map(line => { const p = products.find(p => p.id === line.productId); return { productId: line.productId, name: p?.name || 'Unavailable product', unit: p?.unit || 'pcs', quantity: line.quantityMilli / 1000, expectedPricePaise: line.expectedPricePaise, price: line.unitPricePaise / 100, overrideReason: line.overrideReason }; }));
    setTendered('');
    setCustomer(saved.customer || ''); setPhone(phoneParts(saved.customerPhone)); setHold(saved); setError('');
  }
  return <div ref={node => list.attachTop(node)} tabIndex={-1} className="page outline-none">
    {task.notice && task.noticeAction !== 'checkout' && !task.pending && <SuccessNotice className="mb-4">{task.notice}</SuccessNotice>}
    <PageHeader title="POS Register" subtitle="Scan products, prepare a bill and record payment. Prices include the product's configured tax." actions={<Link className="button-secondary" to="/sales/registers">{session ? 'View register session' : 'Open register session'}</Link>} />
    {session && <Card className="pos-register-summary text-slate-600"><strong className="text-slate-900">Register open: {session.registerName}</strong><span aria-hidden="true">·</span><span>Opening {money(session.openingPaise)}</span><span aria-hidden="true">·</span><span>Expected cash {money(expectedCash(session))}</span></Card>}
    {!session && <Card className="p-4 text-xs text-slate-600">Open a register session to record completed sales against this cashier and reconcile cash at closing. You can prepare or hold a bill while it is closed.</Card>}
      <Card className="pos-session-toolbar"><div className="pos-session-toolbar-left"><Select aria-label="Held bills" className="form-select" disabled={task.locked} value={holdChoice} onChange={e => setHoldChoice(e.target.value)}><option value="">Held bills ({heldCarts.length})</option>{heldCarts.map(h => <option key={h.id} value={h.id}>{h.label} · {h.customer || h.cashierName}</option>)}</Select><Button variant="secondary" disabled={!holdChoice || task.locked} onClick={resume}>Resume bill</Button>{can('pos_void') && <Button variant="danger" disabled={!holdChoice || task.locked} onClick={() => task.run('discardHold', { holdId: holdChoice }, () => { if (hold?.id === holdChoice) reset(); setHoldChoice(''); })}>Discard held bill</Button>}</div><label className="pos-recent-receipts">Recent receipts <Select aria-label="Recent receipts" className="form-select" value="" onChange={e => setReceipt(sales.find(s => s.id === e.target.value) || null)}><option value="">Choose a recent bill</option>{sales.filter(s => s.cashierUid === uid).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,20).map(s => <option key={s.id} value={s.id}>{s.number} · {money(s.totalPaise)}</option>)}</Select></label></Card>
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)] gap-5 items-start">
      <ListPanel className="pos-products-panel"><ListToolbar className="pos-product-toolbar"><SearchInput label="Scan or search products" placeholder="Scan barcode, search name or SKU..." value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const exact = filtered.find(p => p.barcode === search.trim() || p.sku === search.trim()); if (exact || filtered.length === 1) add(exact || filtered[0]); } }} onClear={() => setSearch('')} /><div className="toolbar-controls pos-product-filters"><FilterSelect label="POS category" value={category} onChange={setCategory} options={[{ value: 'ALL', label: 'All Categories' }, ...categories.filter(c => !c.parentId && c.status === 'ACTIVE').map(c => ({ value: c.id, label: c.name }))]} /><SortSelect list={list} /></div></ListToolbar><TableScroll><Table><thead><tr><th>Product / SKU</th><th>Stock</th><th>Unit price</th><th>Action</th></tr></thead><tbody>{list.items.map(p => <tr key={p.id}><td>{p.name}<br /><span className="text-slate-400">{p.sku}</span></td><td>{p.sellableQuantity || 0} {p.unit}</td><td>{money(paise(p.sellingPrice))}</td><td><Button size="small" disabled={Number(p.sellableQuantity || 0) <= 0 || task.locked} onClick={() => add(p)}>Add</Button></td></tr>)}</tbody></Table></TableScroll>{!list.total && <p className="panel-empty">No matching products.</p>}<Pagination list={list} label="products" /></ListPanel>
      <Card className="p-4 space-y-4">
        <h2 className="panel-title">Current bill {hold && '· Resumed held bill'}</h2>
        <Form validationAtEnd onChange={() => { setError(''); task.clearError(); }} onSubmit={e => { e.preventDefault(); if (tooManyProducts) { setError('A sale can contain at most 8 different products. Remove a product before completing the sale.'); return; } if (!validateCartStock()) return; if (splitKeys.length && splitTotal !== total) { setError('Payment portions must equal the bill total.'); return; } setError(''); task.run('checkout', { lines: lines(), customer, customerPhone, holdId: hold?.id || '', holdRevision: hold?.revision || '', payment: { cashPaise: cash, electronicPaise: electronic, cardPaise: card, upiPaise: upi, cashTenderedPaise: cash ? (splitKeys.length ? cash : paise(tendered || cash / 100)) : 0, electronicMethod: electronic ? (card && upi ? 'MIXED' : card ? 'CARD' : 'UPI') : '' } }, result => { reset(); setReceipt(result.sale); }); }} className="space-y-4">
          <fieldset disabled={task.locked} className="space-y-4">
            <CustomerContactFields name={customer} onName={setCustomer} iso={phone.iso} digits={phone.digits}
              onPhone={(iso, digits) => setPhone({ iso, digits })} />
            {!cart.length && <p className="panel-empty">Scan or add products to begin.</p>}
            {cart.map((line, index) => <div className="border-b border-slate-100 pb-3 space-y-2" key={line.productId}><div className="flex justify-between gap-2"><strong className="text-xs">{line.name}</strong>{can('pos_void') && <Button variant="danger" size="small" onClick={() => { setTendered(''); setCart(cart.filter((_, i) => i !== index)); }}>Remove</Button>}</div><div className="grid grid-cols-2 gap-2"><label className="text-xs"><span className="field-label">Qty ({line.unit})</span><NumberInput data-pos-quantity={line.productId} aria-label={`Quantity for ${line.name}`} required max={100000} min={fractionalUnit(line.unit) ? '0.001' : '1'} step={fractionalUnit(line.unit) ? '0.001' : '1'} error={task.busyAction === 'checkout' ? '' : stockIssue(line)} value={line.quantity} onChange={e => changeLine(index, 'quantity', e.target.value)} /></label><label className="text-xs"><span className="field-label">Unit price (₹)</span><NumberInput required min="0" step="0.01" readOnly value={line.price} /></label></div></div>)}
            <p className="text-xl font-bold">Total {money(total)}</p>
            <label className="block text-xs">Payment method<Select className="form-input" value={method} onChange={e => { setMethod(e.target.value); setCashAllocation(''); setCardAllocation(''); setUpiAllocation(''); setTendered(''); }}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option><option value="CASH_CARD">Split: Cash + Card</option><option value="CASH_UPI">Split: Cash + UPI</option><option value="CARD_UPI">Split: Card + UPI</option><option value="CASH_CARD_UPI">Split: Cash + Card + UPI</option></Select></label>
            {total > 0 && !splitKeys.length && method === 'CASH' && <label className="block text-xs"><span className="field-label">Cash received (₹)</span><NumberInput required min={total / 100} step="0.01" value={tendered || (total / 100).toFixed(2)} onChange={e => setTendered(e.target.value)} /></label>}
            {total > 0 && !splitKeys.length && method === 'CARD' && <label className="block text-xs"><span className="field-label">Card amount received (₹)</span><NumberInput required min={total / 100} max={total / 100} step="0.01" readOnly value={(total / 100).toFixed(2)} /></label>}
            {total > 0 && !splitKeys.length && method === 'UPI' && <label className="block text-xs"><span className="field-label">UPI amount received (₹)</span><NumberInput required min={total / 100} max={total / 100} step="0.01" readOnly value={(total / 100).toFixed(2)} /></label>}
            {splitKeys.map(key => {
              const balanceKey = splitKeys.length === 3 ? splitKeys[splitKeys.length - 1] : null;
              const value = key === 'cash' ? cashAllocation : key === 'card' ? cardAllocation : upiAllocation;
              return total > 0 ? <label className="block text-xs" key={key}><span className="field-label">{key === 'cash' ? 'Cash portion (₹)' : key === 'card' ? 'Card portion (₹)' : 'UPI portion (₹)'}</span><NumberInput required min="0" max={total / 100} step="0.01" readOnly={key === balanceKey} value={value} onChange={e => updateAllocation(key, e.target.value)} /></label> : null;
            })}
            {feedbackError && <div ref={feedbackRef} tabIndex={-1} role="alert" className="feedback-error text-xs"><Icon name="alert" /> {feedbackError}{task.pending && <div className="mt-2"><Button variant="secondary" disabled={task.busy} onClick={task.retry}>Retry same operation</Button></div>}</div>}
            {tooManyProducts && <p role="alert" className="feedback-error text-xs">A sale can contain at most 8 different products. Remove a product before completing the sale.</p>}
            {splitKeys.length > 0 && splitTotal !== total && <p role="status" className="text-xs text-slate-500">Payment portions must equal the bill total.</p>}
            <div className="pos-bill-actions"><Button variant="secondary" disabled={!cart.length || task.locked} onClick={holdBill}>Hold bill</Button><div className="flex flex-wrap gap-2"><Button type="submit" disabled={!can('selling_price_view') || !cart.length || !session || tooManyProducts || cash < 0 || electronic < 0 || (splitKeys.length && splitTotal !== total) || hasStockIssue || task.locked}>Complete sale</Button>{can('pos_void') && <Button variant="secondary" disabled={!cart.length || task.locked} onClick={reset}>Clear current bill</Button>}</div></div>
          </fieldset>
        </Form>
      </Card>
    </div>
    {receipt && <SaleDetails key={receipt.id} sale={sales.find(s => s.id === receipt.id) || receipt} onClose={() => setReceipt(null)} />}
  </div>;
}
