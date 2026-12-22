import { useState } from 'react';
import { useSales } from '../../hooks/useSales';
import usePaginatedList from '../../hooks/usePaginatedList';
import PageHeader from '../patterns/PageHeader';
import ListToolbar from '../patterns/ListToolbar';
import ListPanel from '../patterns/ListPanel';
import SearchInput from '../ui/SearchInput';
import Pagination, { SortSelect } from '../ui/Pagination';
import Table, { TableScroll } from '../ui/Table';
import DateRangeField from '../ui/DateRangeField';
import Button from '../ui/Button';
import Card from '../ui/Card';
import SalesNotice from './SalesNotice';
import { day, downloadCsv, money } from './salesFormatting';
import { matchesDetails } from '../../utils/detailSearch';

const sorts = [{ value: 'name', label: 'Product A–Z', field: 'name' }, { value: 'net', label: 'Net sales: high to low', field: 'netPaise', type: 'number', direction: 'desc' }, { value: 'quantity', label: 'Quantity sold: high to low', field: 'soldMilli', type: 'number', direction: 'desc' }];
export default function SalesReports() {
  const { sales, refunds } = useSales();
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [search, setSearch] = useState('');
  const inPeriod = record => (!from || day(record.createdAt) >= from) && (!to || day(record.createdAt) <= to);
  const bills = sales.filter(inPeriod), returns = refunds.filter(inPeriod);
  const sold = bills.reduce((s,b) => s + b.totalPaise, 0), returned = returns.reduce((s,r) => s + r.totalPaise, 0);
  const map = new Map();
  function item(line) { if (!map.has(line.productId)) map.set(line.productId, { id: line.productId, name: line.productName, unit: line.unit || sales.find(s => s.lines.some(l => l.productId === line.productId))?.lines.find(l => l.productId === line.productId)?.unit || '', soldMilli: 0, returnedMilli: 0, netPaise: 0 }); return map.get(line.productId); }
  bills.forEach(s => s.lines.forEach(l => { const row = item(l); row.soldMilli += l.quantityMilli; row.netPaise += l.totalPaise; }));
  returns.forEach(r => r.lines.forEach(l => { const row = item(l); row.returnedMilli += l.quantityMilli; row.netPaise -= l.amountPaise; }));
  const rows = [...map.values()].filter(r => matchesDetails(search, r.name, r.unit, r.soldMilli / 1000, r.returnedMilli / 1000, money(r.netPaise)));
  const list = usePaginatedList(rows, { resetKey: JSON.stringify([from, to, search]), sortOptions: sorts });
  return <div ref={node => list.attachTop(node)} tabIndex={-1} className="page outline-none"><PageHeader title="Sales Reports" subtitle="Sales and refunds are counted on their own transaction dates. Totals include configured tax." actions={<Button variant="secondary" disabled={!rows.length} onClick={() => downloadCsv(`sales-${from || 'all'}-${to || 'all'}.csv`, [['Product','Unit','Sold quantity','Returned quantity','Net sales INR'],...rows.map(r => [r.name,r.unit,r.soldMilli/1000,r.returnedMilli/1000,(r.netPaise/100).toFixed(2)])])}>Export product report</Button>} /><SalesNotice />
    <Card className="sales-date-filter p-4 flex flex-wrap gap-3 items-center text-xs"><DateRangeField from={from} to={to} onFromChange={e => setFrom(e.target.value)} onToChange={e => setTo(e.target.value)} onClear={() => {setFrom('');setTo('');}} /></Card>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[['Sales',money(sold)],['Refunds',money(returned)],['Net sales',money(sold-returned)],['Bills',bills.length]].map(([label,value]) => <Card className="p-4" key={label}><p className="page-subtitle">{label}</p><p className="text-xl font-bold mt-2">{value}</p></Card>)}</div>
    <Card className="p-4 space-y-2"><h2 className="panel-title">Payments recorded</h2>{['CASH','UPI','CARD'].map(method => { const received = bills.reduce((sum,b) => sum + (method === 'CASH' ? b.payment.cashPaise : method === 'UPI' ? (b.payment.upiPaise || (b.payment.electronicMethod === 'UPI' ? b.payment.electronicPaise : 0)) : (b.payment.cardPaise || (b.payment.electronicMethod === 'CARD' ? b.payment.electronicPaise : 0))), 0); const paidBack = returns.filter(r => r.method === method).reduce((sum,r) => sum+r.totalPaise,0); return <p className="text-xs" key={method}>{method}: received {money(received)} · refunded {money(paidBack)} · net {money(received-paidBack)}</p>; })}<p className="text-xs text-slate-500">UPI/card amounts are manually recorded terminal payments, not bank settlement reconciliation. Net sales includes tax and is not profit.</p></Card>
    <ListPanel><ListToolbar><SearchInput placeholder="Search product report..." value={search} onChange={e => setSearch(e.target.value)} onClear={() => setSearch('')} /><div className="toolbar-controls"><SortSelect list={list} /></div></ListToolbar><TableScroll><Table><thead><tr><th>Product</th><th>Sold</th><th>Returned</th><th>Net sales</th></tr></thead><tbody>{list.items.map(r => <tr key={r.id}><td>{r.name}</td><td>{r.soldMilli/1000} {r.unit}</td><td>{r.returnedMilli/1000} {r.unit}</td><td>{money(r.netPaise)}</td></tr>)}</tbody></Table></TableScroll>{!list.total && <p className="panel-empty">No sales or returns in this period.</p>}<Pagination list={list} label="products" /></ListPanel>
  </div>;
}
