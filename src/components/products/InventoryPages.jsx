import Icon from '../ui/Icon';
import { matchesDetails } from '../../utils/detailSearch';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination, { SortSelect } from '../ui/Pagination';
import { MOVEMENT_SORTS } from '../../data/listSortOptions';
import Table from '../ui/Table';
import { TableScroll } from '../ui/Table';
import ListToolbar from '../patterns/ListToolbar';
import ListPanel from '../patterns/ListPanel';
import FilterSelect from '../ui/FilterSelect';
import SearchInput from '../ui/SearchInput';
import PageHeader from '../patterns/PageHeader';
// src/components/products/InventoryPages.jsx
import { useState } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useSearchParams } from 'react-router-dom';

const movementLabels={PURCHASE_INWARD:'Goods received',ADJUST_ADD:'Stock added',ADJUST_DEDUCT:'Stock deducted',STOCK_DAMAGE:'Marked damaged',SALE:'Sale',SALE_RETURN:'Customer return'};

export default function InventoryPages() {
  const { stockMovements, products } = useData();
  const { users = [], currentUser } = useAuth();
  const staffName = movement => movement.userName || users.find(user => (user.id || user.uid) === movement.userId)?.name
    || (currentUser?.uid === movement.userId ? currentUser.name : null) || movement.userId || 'Staff not recorded';
  const [params, setParams] = useSearchParams();
  const selectedProduct = params.get('product');
  const selectedMovement = params.get('movement');


  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL'); // 'ALL' | 'ADJUST_ADD' | 'ADJUST_DEDUCT'
  const filteredMovements = stockMovements.filter(m => {
    if (selectedProduct && m.productId !== selectedProduct) return false;
    if (selectedMovement && m.id !== selectedMovement) return false;
    if (typeFilter !== 'ALL' && m.type !== typeFilter) return false;

    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return matchesDetails(q, m.productName, m.referenceId, m.reason, m.batchNumber, m.batchAllocations?.batchId, m.userName, m.type, m.createdAt,
      m.quantity, m.qty, products.find(product => product.id === m.productId)?.sku);
  });

  const movementList = usePaginatedList(filteredMovements, { resetKey: JSON.stringify([searchQuery, typeFilter, selectedProduct, selectedMovement]), sortOptions: MOVEMENT_SORTS });

  const pageMeta = { icon: 'history', title: 'Stock Ledger', subtitle: 'Quantity movements from verified GRNs, spot purchases, adjustments, sales and returns. PRs and PO approvals do not change stock.' };

  return (
    <div ref={node => movementList.attachTop(node)} tabIndex={-1} className="page outline-none">
      <PageHeader title={pageMeta.title} subtitle={pageMeta.subtitle} />
      <ListPanel>
        <ListToolbar>
          <SearchInput placeholder="Search product, reference, reason, staff..."
value={searchQuery}
onChange={e => setSearchQuery(e.target.value)}  />

          <div className="toolbar-controls">
          <FilterSelect label="Movement type" value={typeFilter} onChange={setTypeFilter} options={[{ value: 'ALL', label: 'All Movements' }, { value: 'PURCHASE_INWARD', label: 'Goods Received' }, { value: 'ADJUST_ADD', label: 'Adjustment: Add' }, { value: 'ADJUST_DEDUCT', label: 'Adjustment: Deduct' }, { value:'STOCK_DAMAGE',label:'Marked damaged' }, { value: 'SALE', label: 'Sale' }, { value: 'SALE_RETURN', label: 'Customer Return' }]} />
          {selectedProduct && <button type="button" className="button-ghost" onClick={() => setParams({})}>All Products</button>}
          {selectedMovement && <button type="button" className="button-ghost" onClick={() => {const next=new URLSearchParams(params);next.delete('movement');setParams(next);}}>Show all movements</button>}
        <SortSelect list={movementList} />
          </div>
          </ListToolbar>

        {filteredMovements.length === 0 ? (
          <div className="p-14 text-center">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-2xl mx-auto mb-3">
              {<Icon name={pageMeta.icon} />}
            </div>
            <h3 className="text-sm font-bold text-slate-800">
              No Stock Movements Recorded Yet
            </h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 leading-relaxed">
              Stock movements appear after a verified receipt, adjustment, sale or return.
            </p>
          </div>
        ) : (
          <TableScroll>
            <Table>
              <thead >
                <tr>
                  <th >Date & Time</th>
                  <th >Product</th>
                  <th >Type & Reason</th>
                  <th className="text-center">Qty Changed</th>
                  <th className="text-center">Balance After</th>
                  <th >Reference</th><th >Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movementList.items.map(m => (
                  <tr key={m.id} className="hover:bg-slate-50/50">
                    <td className="text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(m.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="font-bold text-slate-900">{m.productName}</td>
                    <td >
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        m.type === 'PURCHASE_INWARD' ? 'bg-emerald-50 text-emerald-700' :
                        m.type === 'ADJUST_DEDUCT' ? 'bg-rose-50 text-rose-700' :
                        'bg-blue-50 text-blue-700'
                      }`}>
                        {movementLabels[m.type]||String(m.type||'Movement').replaceAll('_',' ')}
                      </span>
                      <span className="text-[11px] text-slate-500 ml-2">{m.reason}</span>
                      {m.batchNumber&&<p className="text-[11px] text-slate-500">Batch {m.batchNumber}{m.batchAllocations?.quantity?' · '+m.batchAllocations.quantity+' units':''}</p>}
                      {Array.isArray(m.batchAllocations?.rows)&&m.batchAllocations.rows.map(row=><p key={row.layerId} className="text-[11px] text-slate-500">Batch {row.batchNumber||row.batchId} · {row.quantity} {Number(row.quantity)===1?'unit':'units'}</p>)}
                    </td>
                    <td className={`px-5 py-3 text-center font-bold ${
                      Number(m.deltaQuantity) >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}>
                      {Number(m.deltaQuantity) >= 0 ? `+${m.deltaQuantity}` : m.deltaQuantity}
                    </td>
                    <td className="text-center font-bold text-slate-900">{m.balanceAfter} {m.unit || products.find(product => product.id === m.productId)?.unit || ''}</td>
                    <td>{m.referenceId || m.invoiceNumber || (['ADJUST_ADD','ADJUST_DEDUCT','STOCK_DAMAGE'].includes(m.type)?`ADJ-${m.id}`:m.batchNumber?'Batch adjustment':'Manual adjustment')}{m.poId && <p className="text-[10px] text-slate-400">PO linked</p>}</td>
                    <td className="text-slate-600">{staffName(m)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
        )}
      <Pagination list={movementList} label="movements" />
          </ListPanel>

    </div>
  );
}
