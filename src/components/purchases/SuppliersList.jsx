import { matchesDetails } from '../../utils/detailSearch';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { publishAction } from '../../hooks/actionFeedback';
import Icon from '../ui/Icon';
import DeleteDialog from '../ui/DeleteDialog';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination, { SortSelect } from '../ui/Pagination';
import { SUPPLIER_SORTS } from '../../data/listSortOptions';
import ActivationButton from '../ui/ActivationButton';
import AccountStatusBadge from '../ui/AccountStatusBadge';
import Table from '../ui/Table';
import { TableScroll } from '../ui/Table';
import ListPanel from '../patterns/ListPanel';
import ListToolbar from '../patterns/ListToolbar';
import FilterSelect from '../ui/FilterSelect';
import SearchInput from '../ui/SearchInput';
import Button from '../ui/Button';
// src/components/purchases/SuppliersList.jsx
import { useDeleteAction } from '../../hooks/useDeleteAction';
import { useState } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import SupplierDetailsModal from './SupplierDetailsModal';
import { supplierProductIds } from '../../utils/supplierProducts';

export default function SuppliersList({ onOpenAddSupplier, onEditSupplier }) {
  const { suppliers, products, brands, deleteSupplier, toggleSupplierStatus, purchaseOrders } = useData();
  const { can } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const focusId = new URLSearchParams(useLocation().search).get('focus');
  /* eslint-disable react-hooks/set-state-in-effect -- Reset filters when navigating to a newly focused record. */
  useEffect(() => { if (focusId) { setSearchQuery(''); setStatusFilter('ALL'); } }, [focusId]); // 'ALL', 'ACTIVE', 'INACTIVE'
  /* eslint-enable react-hooks/set-state-in-effect */
  const [deleteConfirm, setDeleteConfirm] = useState(null); // supplier object
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const { isDeleting, runDelete } = useDeleteAction();

  // Filter suppliers
  const filteredSuppliers = suppliers.filter(supplier => {
    // 1. Status Filter
    if (statusFilter !== 'ALL' && supplier.status !== statusFilter) return false;

    // 2. Search Query
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;

    const matchesName = supplier.name?.toLowerCase().includes(q);
    const matchesContact = supplier.contactPerson?.toLowerCase().includes(q);
    const matchesPhone = supplier.phone?.toLowerCase().includes(q);
    const matchesGstin = supplier.gstin?.toLowerCase().includes(q);
    const matchesBrands = Array.isArray(supplier.brands) && supplier.brands.some(b => b.toLowerCase().includes(q));
    const suppliedProductIds = new Set(supplierProductIds(supplier));
    const matchesProducts = products.some(product => {
      if (!suppliedProductIds.has(product.id)) return false;
      const brandName = brands.find(brand => brand.id === product.brandId)?.name || product.brand;
      return [product.name, brandName].some(value => value?.toLowerCase().includes(q));
    });

    return matchesName || matchesContact || matchesPhone || matchesGstin || matchesBrands || matchesProducts ||
      matchesDetails(q, supplier.email, supplier.address, supplier.paymentTerms, supplier.status, supplier.createdAt,
        supplier.categories, supplier.brands, purchaseOrders.filter(po => po.supplierId === supplier.id).length);
  });

  const supplierList = usePaginatedList(filteredSuppliers, { resetKey: JSON.stringify([searchQuery, statusFilter]), sortOptions: SUPPLIER_SORTS });

  async function handleDelete(supplier) {
    setDeleteError('');
    const res = await runDelete(() => deleteSupplier(supplier.id));
    if (!res) return;
    if (!res.success) {
      setDeleteError(res.message || 'Unable to delete supplier.');
      return;
    } else {
      setFeedbackMessage({ type: 'success', text: res.message });
      setTimeout(() => setFeedbackMessage(null), 3000);
    }
    setDeleteConfirm(null);
  }

  // Count metrics
  const totalCount = suppliers.length;
  const activeCount = suppliers.filter(s => s.status === 'ACTIVE').length;
  const inactiveCount = suppliers.filter(s => s.status === 'INACTIVE').length;

  return (
    <div ref={node => supplierList.attachTop(node)} tabIndex={-1} className="space-y-4 outline-none">
      {/* Feedback Alert */}
      {feedbackMessage && (
        <div className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between animate-in fade-in ${
          feedbackMessage.type === 'error'
            ? 'bg-rose-50 border-rose-200 text-rose-700'
            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
        }`}>
          <span>{feedbackMessage.type === 'error' ? <><Icon name="alert" /></> : <><Icon name="check" /></>} {feedbackMessage.text}</span>
          <button onClick={() => setFeedbackMessage(null)} className="text-slate-400 hover:text-slate-600" aria-label="Dismiss message" title="Dismiss message"><Icon name="x" /></button>
        </div>
      )}

      {/* Top Search & Filter Bar */}
      <ListPanel>
<ListToolbar>
        {/* Search */}
        <SearchInput label="Search suppliers by company, contact, phone, GSTIN, product or brand" placeholder="Search supplier, product or brand..."
value={searchQuery}
onChange={e => setSearchQuery(e.target.value)} onClear={() => setSearchQuery('')} />

        {/* Status Filters & Action Button */}
        <div className="toolbar-controls">
          <FilterSelect label="Supplier status" value={statusFilter} onChange={setStatusFilter} options={[
            { value: 'ALL', label: `All (${totalCount})` },
            { value: 'ACTIVE', label: `Active (${activeCount})` },
            { value: 'INACTIVE', label: `Deactivated (${inactiveCount})` },
          ]} />
          <SortSelect list={supplierList} />
        </div>
          </ListToolbar>

        {filteredSuppliers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-xl mx-auto">{"\n              "}<Icon name="cart" />{"\n            "}</div>
            <h3 className="text-sm font-bold text-slate-800">No Suppliers Found</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              {suppliers.length === 0
                ? 'Your supplier directory is empty. Add your first FMCG distributor or dairy vendor to start placing Purchase Orders.'
                : 'No suppliers match your active search or status filter.'}
            </p>
            {can('suppliers_manage') && (
              <Button
                onClick={onOpenAddSupplier}
                variant="primary"
              >
                <span>+</span> Add First Supplier
              </Button>
            )}
          </div>
        ) : (
          <TableScroll>
            <Table>
              <thead >
                <tr>
                  <th >Supplier & GSTIN</th>
                  <th >Contact Details</th>
                  <th >Payment Terms</th>
                  <th >Status</th>
                  {can('suppliers_manage') && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {supplierList.items.map(supplier => {
                  const poCount = purchaseOrders.filter(po => po.supplierId === supplier.id).length;

                  return (
                    <tr
                      key={supplier.id}
                      data-record-focused={focusId === supplier.id || undefined}
                      onClick={() => setSelectedSupplier(supplier)}
                      className="interactive-row"
                    >
                      {/* Name & GSTIN */}
                      <td >
                        <div className="font-bold text-slate-900 text-xs">{supplier.name}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {supplier.gstin ? (
                            <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                              GST: {supplier.gstin}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400 italic">No GSTIN registered</span>
                          )}
                          <span className="text-[10px] text-blue-600 font-semibold">
                            • {poCount} {poCount === 1 ? 'Order' : 'Orders'}
                          </span>
                        </div>
                        {supplier.address && (
                          <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-1 max-w-xs">{"\n                            "}<Icon name="map-pin" />{" "}{supplier.address}
                          </div>
                        )}
                      </td>

                      {/* Contact Details */}
                      <td >
                        <div className="font-semibold text-slate-800">
                          {supplier.contactPerson || 'Sales Desk'}
                        </div>
                        {supplier.phone && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{"\n                            "}<Icon name="phone" />{" "}{supplier.phone}
                          </div>
                        )}
                        {supplier.email && (
                          <div className="text-[10px] text-slate-400 mt-0.5">{"\n                            "}<Icon name="mail" />{" "}{supplier.email}
                          </div>
                        )}
                      </td>

                      {/* Payment Terms */}
                      <td >
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/60">{"\n                          "}<Icon name="credit-card" />{" "}{supplier.paymentTerms || 'Net 15 Days'}
                        </span>
                      </td>

                      {/* Status Toggle */}
                      <td >
                        <AccountStatusBadge status={supplier.status} />
                      </td>

                      {/* Actions */}
                      {can('suppliers_manage') && (
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <ActivationButton confirm isActive={supplier.status === 'ACTIVE'} onClick={async event => {
                              event.stopPropagation();
                              const result = await toggleSupplierStatus(supplier.id);
                              if (result?.success) publishAction(`${supplier.name} ${supplier.status === 'ACTIVE' ? 'deactivated' : 'activated'} successfully.`);
                              else if (result?.success === false) setFeedbackMessage({ type: 'error', text: result.message });
                            }} />
                            <Button variant="edit"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditSupplier(supplier);
                              }}

                              title="Edit Supplier Profile"
                            >{"\n                              "}<Icon name="edit" />{" Edit\n                            "}</Button>
                            <Button variant="danger"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteError('');
                                setDeleteConfirm(supplier);
                              }}

                              title="Delete Supplier"
                             aria-label="Delete">{"\n                              "}<Icon name="trash" />{"\n                            "}</Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </TableScroll>
        )}

<Pagination list={supplierList} label="suppliers" />
          </ListPanel>

      <SupplierDetailsModal
        supplier={selectedSupplier}
        purchaseOrders={purchaseOrders}
        canManage={can('suppliers_manage')}
        onClose={() => setSelectedSupplier(null)}
        onEdit={sup => onEditSupplier(sup)}
        onDelete={sup => {
          setDeleteError('');
          setDeleteConfirm(sup);
        }}
      />

      {deleteConfirm && <DeleteDialog title="Delete Supplier?" subtitle="Permanent supplier removal"
        onClose={() => setDeleteConfirm(null)} onConfirm={() => handleDelete(deleteConfirm)}
        busy={isDeleting} error={deleteError} confirmLabel="Yes, Delete Supplier">
        <p>Are you sure you want to permanently delete <strong>"{deleteConfirm.name}"</strong>?</p>
      </DeleteDialog>}

    </div>
  );
}
