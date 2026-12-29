import { useState } from 'react';
import { useSales } from '../../hooks/useSales';
import usePaginatedList from '../../hooks/usePaginatedList';
import { SALES_SORTS } from '../../data/listSortOptions';
import PageHeader from '../patterns/PageHeader';
import ListToolbar from '../patterns/ListToolbar';
import ListPanel from '../patterns/ListPanel';
import SearchInput from '../ui/SearchInput';
import FilterSelect from '../ui/FilterSelect';
import Pagination, { SortSelect } from '../ui/Pagination';
import Table, { TableScroll } from '../ui/Table';
import DateRangeField from '../ui/DateRangeField';
import Badge from '../ui/Badge';
import SalesNotice from './SalesNotice';
import SaleDetails from './SaleDetails';
import { day, money, when } from './salesFormatting';
import { matchesDetails } from '../../utils/detailSearch';

export default function SalesHistory() {
  const { sales } = useSales();
  const [search, setSearch] = useState(''), [status, setStatus] = useState('ALL'), [payment, setPayment] = useState('ALL');
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [selectedId, setSelectedId] = useState(null);
  const filtered = sales.filter(s => (!from || day(s.createdAt) >= from) && (!to || day(s.createdAt) <= to) && (status === 'ALL' || s.status === status) && (payment === 'ALL' || payment === 'CASH' && s.payment.cashPaise > 0 || payment === 'UPI' && (s.payment.upiPaise > 0 || s.payment.electronicMethod === 'UPI' && s.payment.electronicPaise > 0) || payment === 'CARD' && (s.payment.cardPaise > 0 || s.payment.electronicMethod === 'CARD' && s.payment.electronicPaise > 0)) &&
    matchesDetails(search, s.number, s.customer || 'Walk-in customer', s.customerPhone, s.cashierName, s.status, s.createdAt,
      money(s.totalPaise), money(s.refundedPaise), money(s.taxPaise), s.payment?.reference, s.payment?.electronicMethod,
      s.shop?.name, s.shop?.address, s.shop?.gstin, s.lines.map(l => [l.productName, l.sku, l.unit, l.gstPercent,
        l.quantityMilli / 1000, money(l.unitPricePaise), money(l.mrpPaise), money(l.discountPaise), money(l.totalPaise)])));
  const list = usePaginatedList(filtered, { resetKey: JSON.stringify([search, status, payment, from, to]), sortOptions: SALES_SORTS });
  const selected = sales.find(s => s.id === selectedId);
  return <div ref={node => list.attachTop(node)} tabIndex={-1} className="page outline-none"><PageHeader title="Sales History" subtitle="Review completed bills and reprint receipts." /><SalesNotice />
    <ListPanel><ListToolbar><SearchInput placeholder="Search bill, product, customer or cashier..." value={search} onChange={e => setSearch(e.target.value)} onClear={() => setSearch('')} /><div className="toolbar-controls"><FilterSelect label="Sale status" value={status} onChange={setStatus} options={['ALL','COMPLETED','PARTIALLY_REFUNDED','REFUNDED'].map(value => ({ value, label: value === 'ALL' ? 'All statuses' : value.replaceAll('_',' ') }))} /><FilterSelect label="Payment method" value={payment} onChange={setPayment} options={['ALL','CASH','UPI','CARD'].map(value => ({ value, label: value === 'ALL' ? 'All payments' : value }))} /><SortSelect list={list} /></div></ListToolbar>
      <div className="sales-date-filter p-4 flex flex-wrap items-center gap-3 text-xs"><DateRangeField from={from} to={to} onFromChange={e => setFrom(e.target.value)} onToChange={e => setTo(e.target.value)} onClear={() => { setFrom(''); setTo(''); }} /><span className="text-slate-500">{filtered.length} bills · Net {money(filtered.reduce((sum,s) => sum + s.totalPaise - s.refundedPaise, 0))}</span></div>
      <TableScroll><Table><thead><tr><th>Bill / Date</th><th>Customer / Cashier</th><th>Total</th><th>Refunded</th><th>Status</th></tr></thead><tbody>{list.items.map(s => <tr key={s.id} className="interactive-row" tabIndex={0} aria-label={`Open receipt for ${s.number}`} onClick={() => setSelectedId(s.id)} onKeyDown={event => {
        if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); setSelectedId(s.id); }
      }}><td className="break-all">{s.number}<br /><span className="text-slate-400">{when(s.createdAt)}</span></td><td>{s.customer || 'Walk-in customer'}<br />{s.cashierName}</td><td>{money(s.totalPaise)}</td><td>{money(s.refundedPaise)}</td><td><Badge tone={s.status === 'COMPLETED' ? 'success' : 'neutral'}>{s.status.replaceAll('_',' ')}</Badge></td></tr>)}</tbody></Table></TableScroll>{!list.total && <p className="panel-empty">No bills match these filters.</p>}<Pagination list={list} label="bills" />
    </ListPanel>{selected && <SaleDetails key={selected.id} sale={selected} onClose={() => setSelectedId(null)} />}
  </div>;
}
