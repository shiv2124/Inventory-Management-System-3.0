import { publishAction } from '../../hooks/actionFeedback';
import { matchesDetails } from '../../utils/detailSearch';
import ModalPortal from '../ui/ModalPortal';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import ModalCloseButton from '../ui/ModalCloseButton';
import GRNDetailsModal from './GRNDetailsModal';
import { matchesReceivingOrder, receivingProgress, RECEIVING_SORTS } from '../../utils/receivingOrders';
import PRDetailsModal from './PRDetailsModal';
import { useNavigate, useSearchParams } from 'react-router-dom';
import PreparePRModal from './PreparePRModal';
import { isApprovedPR, prAllocation } from '../../utils/prAllocation';
import Icon from '../ui/Icon';
import Badge from '../ui/Badge';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination, { SortSelect } from '../ui/Pagination';
import { PR_SORTS, PO_SORTS } from '../../data/listSortOptions';
import ListToolbar from '../patterns/ListToolbar';
import Table from '../ui/Table';
import { TableScroll } from '../ui/Table';
import ListPanel from '../patterns/ListPanel';
import FilterSelect from '../ui/FilterSelect';
import SearchInput from '../ui/SearchInput';
import PageHeader from '../patterns/PageHeader';
import Button from '../ui/Button';
// src/components/purchases/PurchasesDashboard.jsx
import { useDeleteAction } from '../../hooks/useDeleteAction';
import { useState, useRef, useEffect } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import SuppliersList from './SuppliersList';
import AddSupplierModal from './AddSupplierModal';
import CreatePRModal from './CreatePRModal';
import CreatePOModal from './CreatePOModal';
import ReceiveGRNModal from './ReceiveGRNModal';
import ViewPOModal from './ViewPOModal';
import PODetailsModal from './PODetailsModal';
import DirectInwardModal from './DirectInwardModal';

export default function PurchasesDashboard({ viewMode = 'ORDERS' }) {
  const {
    purchaseRequisitions,
    purchaseOrders,
    goodsReceipts,
    products,
    reviewPurchaseOrder,
    deletePurchaseOrder
  } = useData();
  const { can, currentUser, isAdmin } = useAuth();
  const currentUid = currentUser?.uid || currentUser?.id;
  const hasPRRowActions = can('po_create') || can('pr_approve');
  const navigate = useNavigate();
  const [urlParams, setUrlParams] = useSearchParams();
  function closeLinked(kind){const next=new URLSearchParams(urlParams);next.delete(kind);setUrlParams(next);}
  const focusId = urlParams.get('focus');
  const scopedPRId = viewMode === 'ORDERS' ? urlParams.get('pr') : null;
  function viewPROrders(pr) { setPreparingPRId(null); setDetailsPRId(null); navigate('/purchases/orders?pr=' + encodeURIComponent(pr.id)); }

  const [searchQuery, setSearchQuery] = useState('');
  const [prSearch, setPRSearch] = useState('');
  const [prStatus, setPRStatus] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [receivingSearch, setReceivingSearch] = useState('');
  const [receivingStatus, setReceivingStatus] = useState('ALL');
  /* eslint-disable react-hooks/set-state-in-effect -- Reset filters when navigating to a newly focused record. */
  useEffect(() => {
    if (focusId) { setPRSearch(''); setPRStatus('ALL'); setSearchQuery(''); setStatusFilter('ALL'); setReceivingSearch(''); setReceivingStatus('ALL'); }
  }, [focusId]);
  /* eslint-enable react-hooks/set-state-in-effect */
  const [feedback, setFeedback] = useState(null);
  const feedbackTimer=useRef(null),feedbackNode=useRef(null);
  useEffect(()=>()=>clearTimeout(feedbackTimer.current),[]);
  const [deletingPoId, setDeletingPoId] = useState(null);
  const { isDeleting, runDelete } = useDeleteAction();

  // Modals
  const [isAddSupplierOpen, setIsAddSupplierOpen] = useState(false);
  const [supplierToEdit, setSupplierToEdit] = useState(null);
  const [isCreatePROpen, setIsCreatePROpen] = useState(false);
  const [isCreatePOOpen, setIsCreatePOOpen] = useState(false);
  const [sourcePRForPO, setSourcePRForPO] = useState(null);
  const [preparingPRId, setPreparingPRId] = useState(null);
  const [detailsPRId, setDetailsPRId] = useState(null);
  const [prToRevise, setPRToRevise] = useState(null);
  function openPO(pr = null) {
    if (pr) { setPreparingPRId(pr.id); return; }
    setSourcePRForPO(pr);
    setIsCreatePOOpen(true);
  }
  const [isDirectInwardOpen, setIsDirectInwardOpen] = useState(false);
  const [selectedPOForGRN, setSelectedPOForGRN] = useState(null);
  const [receiptOrderId, setReceiptOrderId] = useState('');
  const choosingReceipt = viewMode === 'INWARD' && urlParams.get('record') === '1' && can('grn_create');
  function closeReceiptChooser() { closeLinked('record'); setReceiptOrderId(''); }
  const chooserRef = useRef(null);
  useModalFocusTrap(choosingReceipt, closeReceiptChooser, chooserRef);
  const [selectedGRNId, setSelectedGRNId] = useState(null);
  const [selectedPOForView, setSelectedPOForView] = useState(null);
  const [selectedPOForDetails, setSelectedPOForDetails] = useState(null);
  const [reviewingPO, setReviewingPO] = useState(false);

  function showToast(type, text, persistent=false) {
    clearTimeout(feedbackTimer.current);
    setFeedback({ type, text });
    if(!persistent) feedbackTimer.current=setTimeout(() => setFeedback(null), 4500);
  }
  function recordedGRN(result){
    publishAction('GRN recorded successfully.', { id: result.item?.id || result.grnId });
    return;
  }

  async function handleDeletePO(poId) {
    if (isDeleting) return;
    setDeletingPoId(poId);
    const res = await runDelete(() => deletePurchaseOrder(poId));
    if (res) showToast(res.success ? 'success' : 'error', res.message || (res.success ? 'Purchase order deleted.' : 'Unable to delete purchase order.'));
    setDeletingPoId(null);
  }

  async function handlePOReview(poId, decision) {
    if (reviewingPO) return;
    setReviewingPO(true);
    try {
      const res = await reviewPurchaseOrder(poId, decision);
      if (res.success) publishAction(decision === 'APPROVE' ? `PO ${purchaseOrders.find(po => po.id === poId)?.poNumber || ''} approved successfully.` : 'PO review saved.', { id: poId });
      else showToast('error', res.message || 'Unable to review PO.');
      if (res.success) {setSelectedPOForDetails(null);closeLinked('order');}
    } finally { setReviewingPO(false); }
  }

  // Filtered POs
  const filteredPOs = purchaseOrders.filter(po => {
    if (scopedPRId && po.prId !== scopedPRId) return false;
    if (statusFilter !== 'ALL' && po.status !== statusFilter) return false;
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return matchesDetails(q, po.poNumber, po.prNumber, po.supplierName, po.paymentTerms, po.expectedDeliveryDate,
      po.createdBy, po.approvedBy, po.createdAt, po.status, po.deliveryNotes, po.approvalNote, po.totalQty,
      can('products_view_cost') ? po.totalAmount : null,
      (po.items || []).map(item => [item.productName, item.sku, item.barcode, item.orderQty, item.receivedQty,
        can('products_view_cost') ? [item.unitCost, item.subtotal] : []]));
  });

  const filteredPRs = purchaseRequisitions.filter(pr => {
    const allocation = isApprovedPR(pr) ? prAllocation(pr, purchaseOrders) : null;
    const progressKey = allocation ? allocation.allocated <= 0 ? 'AWAITING_PURCHASING' : allocation.remaining > 0 ? 'PARTIALLY_ALLOCATED' : 'FULLY_ALLOCATED' : '';
    if (prStatus !== 'ALL' && (prStatus === 'APPROVED' ? !isApprovedPR(pr) : prStatus !== pr.status && prStatus !== progressKey)) return false;
    const query = prSearch.trim().toLowerCase();
    return matchesDetails(query, pr.prNumber, pr.createdBy, pr.notes, pr.status, pr.priority, pr.createdAt,
      pr.reviewedBy, pr.reviewedAt, pr.totalQty, (pr.items || []).map(item => [item.productName, item.sku, item.barcode, item.requestedQty, item.approvedQty]));
  });
  const prList = usePaginatedList(filteredPRs, { resetKey: JSON.stringify([viewMode, prSearch, prStatus]), sortOptions: PR_SORTS, defaultSort: 'newest' });
  const poList = usePaginatedList(filteredPOs, { resetKey: JSON.stringify([viewMode, searchQuery, statusFilter, scopedPRId]), sortOptions: PO_SORTS, defaultSort: 'newest' });

  // Open POs for Receiving
  const productsById = new Map((products || []).map(product => [product.id, product]));
  const receivablePOs = purchaseOrders.filter(po => matchesReceivingOrder(po, ''));
  const receivingList = usePaginatedList(receivablePOs.filter(po => matchesReceivingOrder(po, receivingSearch, receivingStatus, productsById)), {
    resetKey: JSON.stringify([receivingSearch, receivingStatus]), sortOptions: RECEIVING_SORTS,
  });
  const verifiedGRNs = goodsReceipts;
  const [grnSearch, setGrnSearch] = useState('');
  const historyList=usePaginatedList(verifiedGRNs.filter(grn => matchesDetails(grnSearch, grn.grnNumber, grn.poNumber,
    grn.supplierName, grn.invoiceNumber, grn.invoiceDate, grn.createdAt, grn.status, grn.receivedBy, grn.verifiedBy,
    grn.notes, grn.totalAcceptedQty, grn.totalDamagedQty, (grn.receivedItems || []).map(item => [
      item.productName, item.sku, item.barcode, item.receivedQty, item.damagedQty, item.missingQty, item.rejectionReason,
      (item.batchAllocations || []).map(batch => [batch.batchNumber, batch.expiryDate, can('mrp_view') ? batch.mrp : null])
    ]))),{resetKey:grnSearch,sortOptions:[{value:'newest',label:'Newest first',field:'createdAt',type:'date',direction:'desc'}]});

  const pageMeta = {
    SUPPLIERS: {
      icon: "building",
      title: 'Suppliers Directory',
      subtitle: 'Manage authorized FMCG distributors, GSTIN details, and credit terms.'
    },
    REQUISITIONS: {
      icon: "clipboard",
      title: 'Purchase Requisitions (PR)',
      subtitle: 'Low-stock replenishment requests raised by Inventory Manager and approved by Purchase Manager.'
    },
    ORDERS: {
      icon: "cart",
      title: 'Purchase Orders (PO)',
      subtitle: 'Prepare orders from approved PRs, verify against PR, and export A4 PDF vouchers.'
    },
    INWARD: {
      icon: "truck",
      title: 'Goods Inward (GRN)',
      subtitle: 'Record physical truck deliveries, record rejected items, and verify entries to credit stock.'
    }
  }[viewMode] || {
    icon: "cart",
    title: 'Purchase Orders',
    subtitle: 'Manage procurement orders.'
  };

  const shownPO=selectedPOForDetails||purchaseOrders.find(po=>po.id===urlParams.get('order'));
  const shownGRN=selectedGRNId||urlParams.get('receipt');
  return (
    <div ref={node => prList.attachTop(node)} tabIndex={-1} className="page outline-none">
      {/* Feedback Banner */}
      {feedback && (
        <div
          ref={feedbackNode} tabIndex={-1} role={feedback.type==='error'?'alert':'status'} className={`focus:outline-none p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between animate-in fade-in ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          <span>{feedback.type === 'error' ? <><Icon name="alert" /></> : <><Icon name="check" /></>} {feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer" aria-label="Dismiss message" title="Dismiss message">
            <Icon name="x" />
          </button>
        </div>
      )}

      {/* Header */}
      <PageHeader title={pageMeta.title} subtitle={<>{pageMeta.subtitle}</>} actions={<>
          {viewMode === 'SUPPLIERS' && can('suppliers_manage') && (
            <Button variant="primary"
              onClick={() => {
                setSupplierToEdit(null);
                setIsAddSupplierOpen(true);
              }}

            >
              <span><Icon name="building" /></span> + Add Supplier
            </Button>
          )}

          {viewMode === 'REQUISITIONS' && can('pr_create') && (
            <Button variant="primary"
              onClick={() => setIsCreatePROpen(true)}

            >
              <span><Icon name="clipboard" /></span> + New Requisition (PR)
            </Button>
          )}

          {viewMode === 'ORDERS' && can('po_create') && (
            <Button variant="primary"
              onClick={() => {
                openPO();
              }}

            >
              <span><Icon name="clipboard" /></span> + New Purchase Order
            </Button>
          )}

          {viewMode === 'INWARD' && can('spot_purchase') && (
            <Button variant="primary"
              onClick={() => setIsDirectInwardOpen(true)}

            >
              <span><Icon name="zap" /></span> Spot Purchase (No PO)
            </Button>
          )}
        </>} />

      {/* ======================================================== */}
      {/* VIEW 1: SUPPLIERS DIRECTORY */}
      {/* ======================================================== */}
      {viewMode === 'SUPPLIERS' && (
        <SuppliersList
          onOpenAddSupplier={() => {
            setSupplierToEdit(null);
            setIsAddSupplierOpen(true);
          }}
          onEditSupplier={sup => {
            setSupplierToEdit(sup);
            setIsAddSupplierOpen(true);
          }}
        />
      )}

      {/* ======================================================== */}
      {/* VIEW 2: PURCHASE REQUISITIONS (PR) */}
      {/* ======================================================== */}
      {viewMode === 'REQUISITIONS' && (
        <ListPanel>
          <ListToolbar>
            <SearchInput placeholder="Search PR #, product, requester..." value={prSearch} onChange={event => setPRSearch(event.target.value)} />
            <div className="toolbar-controls">
            <FilterSelect label="Requisition status" value={prStatus} onChange={setPRStatus} options={[
              { value: 'ALL', label: 'All' }, { value: 'PENDING_APPROVAL', label: 'Awaiting Approval' }, { value: 'APPROVED', label: 'Approved for purchasing' }, { value: 'PARTIALLY_APPROVED', label: 'Partially approved' }, { value: 'CHANGES_REQUESTED', label: 'Returned for changes' }, { value: 'AWAITING_PURCHASING', label: 'Awaiting purchasing' }, { value: 'PARTIALLY_ALLOCATED', label: 'Partially allocated' }, { value: 'FULLY_ALLOCATED', label: 'Fully allocated' }, { value: 'REJECTED', label: 'Rejected' },
            ]} />
            <SortSelect list={prList} />
            </div>
          </ListToolbar>
          {filteredPRs.length === 0 ? (
            <div className="p-14 text-center space-y-2">
              <div className="text-3xl"><Icon name="clipboard" /></div>
              <h3 className="text-sm font-bold text-slate-800">{purchaseRequisitions.length ? 'No matching requisitions' : 'No Purchase Requisitions Yet'}</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {purchaseRequisitions.length ? 'Try another search or status filter.' : 'When stock drops below reorder level and no PO is on the way, the Inventory Manager raises a PR here.'}
              </p>
            </div>
          ) : (
            <TableScroll>
              <Table>
                <thead >
                  <tr>
                    <th >PR Number & Date</th>
                    <th >Requested Items</th>
                    <th >Requested By</th>
                    <th >Status</th>
                    {hasPRRowActions && <th className="text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {prList.items.map(pr => (
                    <tr key={pr.id} data-record-focused={focusId === pr.id || undefined} className="interactive-row" tabIndex={0} role="button" aria-label={'View ' + pr.prNumber} onClick={event => { if (!event.target.closest('button, a, input, select')) setDetailsPRId(pr.id); }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); setDetailsPRId(pr.id); } }}>
                      <td >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">{pr.prNumber}</span>
                          {pr.priority === 'URGENT' && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">URGENT</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {new Date(pr.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </div>
                      </td>

                      <td >
                        <p className="font-semibold">{pr.items?.length || 0} {pr.items?.length === 1 ? 'product' : 'products'} · {pr.totalQty} {Number(pr.totalQty) === 1 ? 'unit' : 'units'} requested</p>
                        <p className="text-xs text-slate-500 max-w-xs truncate">{(pr.items || []).slice(0, 2).map(item => item.productName).join(', ')}{pr.items?.length > 2 ? ' +' + (pr.items.length - 2) + ' more' : ''}</p>
                      </td>

                      <td className="text-slate-700 font-medium">{pr.createdBy}</td>

                      <td >
                        <Badge tone={isApprovedPR(pr) ? 'success' : pr.status === 'REJECTED' ? 'danger' : 'warning'}>{pr.status.replaceAll('_', ' ')}</Badge>
                      </td>

                      {hasPRRowActions && (
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {pr.status === 'PENDING_APPROVAL' && can('pr_approve') && (isAdmin || pr.createdByUid !== currentUid) && <Button size="small" onClick={() => setDetailsPRId(pr.id)}>Review &amp; approve</Button>}
                            {isApprovedPR(pr) && prAllocation(pr, purchaseOrders).remaining > 0 && can('po_create') && <Button size="small" onClick={() => openPO(pr)}>Prepare POs</Button>}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
          )}
        <Pagination list={prList} label="requisitions" />
        </ListPanel>
      )}

      {/* ======================================================== */}
      {/* VIEW 3: PURCHASE ORDERS (PO) */}
      {/* ======================================================== */}
      {viewMode === 'ORDERS' && (
        <div className="space-y-4">
      {viewMode === 'ORDERS' && scopedPRId && <div className="flex items-center justify-between gap-3 text-sm text-slate-500"><span>Showing POs for {purchaseRequisitions.find(pr => pr.id === scopedPRId)?.prNumber || 'selected PR'}</span><Button variant="secondary" size="small" onClick={() => setUrlParams({})}>Show all purchase orders</Button></div>}
          <ListPanel ref={node => poList.attachTop(node)} tabIndex={-1} className="outline-none">
<ListToolbar>
            <SearchInput placeholder="Search PO #, PR #, or supplier..."
value={searchQuery}
onChange={e => setSearchQuery(e.target.value)}  />

            <div className="toolbar-controls">
            <FilterSelect label="Order status" value={statusFilter} onChange={setStatusFilter} options={[
                { value: 'ALL', label: 'All' },
                { value: 'PENDING_APPROVAL', label: 'Awaiting Approval' },
                { value: 'ORDERED', label: 'Ordered' },
                { value: 'PARTIALLY_RECEIVED', label: 'Partial' },
                { value: 'COMPLETED', label: 'Completed' },
                { value: 'DRAFT', label: 'Drafts' }, { value: 'REJECTED', label: 'Rejected' }
              ]} />
          <SortSelect list={poList} />
            </div>
          </ListToolbar>

            {filteredPOs.length === 0 ? (
              <div className="p-14 text-center space-y-2">
                <div className="text-3xl"><Icon name="clipboard" /></div>
                <h3 className="text-sm font-bold text-slate-800">No Purchase Orders Found</h3>
                <p className="text-xs text-slate-500">
                  Convert an approved Purchase Requisition or create a new Purchase Order.
                </p>
              </div>
            ) : (
              <TableScroll>
                <Table>
                  <thead >
                    <tr>
                      <th >PO # & Linked PR</th>
                      <th >Supplier</th>
                      <th >Items</th>
                      <th >Total Value</th>
                      <th >Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {poList.items.map(po => (
                      <tr
                        key={po.id}
                        data-record-focused={focusId === po.id || undefined}
                        onClick={() => setSelectedPOForDetails(po)}
                        className="interactive-row"
                      >
                        <td >
                          <div className="font-mono font-bold text-slate-900">{po.poNumber}</div>
                          {po.prNumber && (
                            <div className="text-[10px] text-indigo-600 font-mono font-semibold mt-0.5">
                              From: {po.prNumber}
                            </div>
                          )}
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(po.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </div>
                        </td>

                        <td >
                          <div className="font-bold text-slate-800">{po.supplierName}</div>
                          <div className="text-[10px] text-slate-500">{po.paymentTerms || 'Net 15 Days'}</div>
                        </td>

                        <td >
                          <div className="font-semibold text-slate-800">
                            {po.totalQty} Units ({(po.items || []).length} Products)
                          </div>
                          {po.totalReceivedQty > 0 && (
                            <div className="text-[10px] text-emerald-600 font-semibold mt-0.5">{"\n                              "}<Icon name="check" />{" "}{po.totalReceivedQty} of {po.totalQty} credited
                            </div>
                          )}
                        </td>

                        <td className="font-bold text-slate-900">
                          {can('products_view_cost') ? `₹${(Number(po.totalAmount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : 'Restricted'}
                        </td>

                        <td >
                          <Badge tone={po.status === 'COMPLETED' ? "success" :
                            po.status === 'ORDERED' ? "info" :
                            po.status === 'PENDING_APPROVAL' ? "warning" :
                            ['CHANGES_REQUESTED', 'REJECTED'].includes(po.status) ? "danger" :
                            po.status === 'PARTIALLY_RECEIVED' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
                            "neutral"} >
                            {po.status}
                          </Badge>
                          {po.approvalNote && (
                            <div className="text-[10px] text-rose-600 italic mt-0.5">Note: "{po.approvalNote}"</div>
                          )}
                        </td>

                        <td className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {['PENDING_APPROVAL', 'CHANGES_REQUESTED'].includes(po.status) && can('po_approve') && (isAdmin || po.createdByUid !== currentUid) && (
                              <Button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedPOForDetails(po);
                                }}
                                variant="secondary" size="small"
                              >{"\n                                "}<Icon name="search" />{" Review PO\n                              "}</Button>
                            )}
                            {can('products_view_cost') && <Button
                              onClick={(e) => {
                                e.stopPropagation();
                                if(can('products_view_cost')) setSelectedPOForView(po);
                              }}
                              variant="secondary" size="small"
                            >{"\n                              "}<Icon name="printer" />{" Voucher\n                            "}</Button>}
                            {po.status === 'DRAFT' && can('po_create') && (
                              <Button variant="danger"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeletePO(po.id);
                                }}
                                disabled={isDeleting}
                                aria-label={deletingPoId === po.id ? 'Deleting purchase order' : 'Delete purchase order'}

                              >
                                {deletingPoId === po.id ? 'Deleting...' : <span aria-hidden="true"><Icon name="trash" /></span>}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
            )}

<Pagination list={poList} label="purchase orders" />
        </ListPanel>
        </div>
      )}

      {/* ======================================================== */}
      {/* VIEW 4: GOODS INWARD (DELIVERY RECORDING) */}
      {/* ======================================================== */}
      {viewMode === 'INWARD' && (
        <div className="space-y-6">
          {/* Section B: Expected Deliveries (Receiving Officer) */}
          {can('grn_create') && (
            <ListPanel>
              <div className="panel-header">
                <h3 className="panel-title">{"\n                  "}<Icon name="truck" />{" Expected Supplier Deliveries ("}{receivablePOs.length})
                </h3>
                <p className="panel-description">
                  Approved Purchase Orders awaiting physical unloading and counting at the store.
                </p>
              </div>

              <ListToolbar
                search={<SearchInput label="Search pending deliveries by PO number, supplier, product, barcode or SKU" placeholder="Search PO #, supplier, product, barcode or SKU..." value={receivingSearch} onChange={event => setReceivingSearch(event.target.value)} onClear={() => setReceivingSearch('')} />}
                filters={<>
                  <FilterSelect label="Receipt status" value={receivingStatus} onChange={setReceivingStatus} options={[
                    { value: 'ALL', label: 'All pending deliveries' },
                    { value: 'NOT_RECEIVED', label: 'Not received' },
                    { value: 'PARTIALLY_RECEIVED', label: 'Partially received' },
                  ]} />
                  <SortSelect list={receivingList} />
                </>}
              />
              {receivingList.total === 0 ? (
                <div className="panel-empty">
                  {receivablePOs.length === 0 ? 'No approved Purchase Orders awaiting delivery right now.' : 'No pending deliveries match your search or filter.'}
                </div>
              ) : (
                <TableScroll><Table>
                  <thead >
                    <tr>
                      <th >PO Number</th>
                      <th >Supplier</th>
                      <th >Items & Progress</th>
                      <th >Status</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {receivingList.items.map(po => (
                      <tr key={po.id} className="hover:bg-slate-50/50">
                        <td>
                          <div className="font-mono font-bold text-slate-900">{po.poNumber}</div>
                          <div className="text-xs text-slate-500">Expected: {po.expectedDeliveryDate ? new Date(po.expectedDeliveryDate + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Not specified'}</div>
                        </td>
                        <td className="font-semibold text-slate-800">{po.supplierName}</td>
                        <td className="text-slate-600">
                          <div>{receivingProgress(po).received} / {receivingProgress(po).ordered} Units Received</div>
                          <div className="text-xs text-slate-500 mt-1">{(po.items || []).filter(item => Number(item.orderQty) > (Number(item.receivedQty) || 0)).slice(0, 2).map(item => item.productName).join(', ')}{(po.items || []).filter(item => Number(item.orderQty) > (Number(item.receivedQty) || 0)).length > 2 ? ' + more' : ''}</div>
                        </td>
                        <td >
                          <Badge tone="info" >
                            {receivingProgress(po).received > 0 ? 'Partially received' : 'Not received'}
                          </Badge>
                        </td>
                        <td className="text-right">
                          <Button
                            size="small"
                            className="whitespace-nowrap"
                            onClick={() => setSelectedPOForGRN(po)}
                          >{"\n                            "}<Icon name="truck" />{" Record Arrived Goods\n                          "}</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table></TableScroll>
              )}
              <Pagination list={receivingList} label="pending deliveries" />
            </ListPanel>
          )}

          {/* Section C: GRN History */}
          <ListPanel>
            <div className="panel-header">
              <h3 className="panel-title">{"\n                "}<Icon name="package" />{" Processed GRN History ("}{verifiedGRNs.length})
              </h3>
            </div>
            <ListToolbar search={<SearchInput label="Search goods receipt history" placeholder="Search receipts, invoices, products..." value={grnSearch} onChange={event => setGrnSearch(event.target.value)} onClear={() => setGrnSearch('')} />} />
            {historyList.total === 0 ? (
              <div className="panel-empty">{grnSearch ? 'No receipts match your search.' : 'No deliveries recorded yet.'}</div>
            ) : (
              <Table>
                <thead >
                  <tr>
                    <th >GRN #</th>
                    <th >PO & Invoice</th>
                    <th >Supplier</th>
                    <th >Accepted / Rejected / Missing</th>
                    <th >Status & Recorded by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyList.items.map(g => (
                    <tr key={g.id} data-record-focused={focusId === g.id || undefined} className="interactive-row" tabIndex={0} role="button" aria-label={`View goods receipt ${g.grnNumber}`} onClick={event => { event.currentTarget.blur(); setSelectedGRNId(g.id); }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); setSelectedGRNId(g.id); } }}>
                      <td className="font-mono font-bold text-slate-900">{g.grnNumber}</td>
                      <td className="text-slate-600 font-mono">
                        {g.poNumber} • #{g.invoiceNumber}
                      </td>
                      <td className="font-semibold text-slate-800">{g.supplierName}</td>
                      <td >
                        <span className="text-slate-700 font-semibold">+{g.totalAcceptedQty}</span>
                        {g.totalDamagedQty > 0 && (
                          <span className="text-rose-600 font-bold ml-2">({g.totalDamagedQty} rejected)</span>
                        )}
                        {g.receivedItems?.some(item => item.missingQty > 0) && (
                          <span className="text-amber-700 font-bold ml-2">({g.receivedItems.reduce((sum, item) => sum + Number(item.missingQty || 0), 0)} missing)</span>
                        )}
                      </td>
                      <td >
                        <Badge tone={g.status === 'VERIFIED' ? 'success' : g.status === 'PENDING_VERIFICATION' ? 'warning' : 'danger'} >
                          {g.status === 'VERIFIED' ? 'RECORDED' : g.status === 'PENDING_VERIFICATION' ? 'LEGACY PENDING' : g.status}
                        </Badge>
                        <span className="text-[10px] text-slate-400 ml-2">by {g.receivedBy || g.verifiedBy}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
            <Pagination list={historyList} label="receipts"/>
          </ListPanel>
        </div>
      )}

      {detailsPRId && <PRDetailsModal key={detailsPRId} prId={detailsPRId} onClose={() => setDetailsPRId(null)} onPrepare={pr => { setDetailsPRId(null); openPO(pr); }} onViewOrders={viewPROrders} onRevise={pr => { setDetailsPRId(null); setPRToRevise(pr); setIsCreatePROpen(true); }} />}
      {shownGRN && goodsReceipts.find(g => g.id === shownGRN) && <GRNDetailsModal receipt={goodsReceipts.find(g => g.id === shownGRN)} onClose={() => {setSelectedGRNId(null);closeLinked('receipt');}} />}
      {/* Modals */}
      <AddSupplierModal
        isOpen={isAddSupplierOpen}
        onClose={() => {
          setIsAddSupplierOpen(false);
          setSupplierToEdit(null);
        }}
        supplierToEdit={supplierToEdit}
      />
      <CreatePRModal isOpen={isCreatePROpen} existingPR={prToRevise} onClose={() => { setIsCreatePROpen(false); setPRToRevise(null); }} />
      {preparingPRId && <PreparePRModal prId={preparingPRId} onClose={() => setPreparingPRId(null)} />}
      <CreatePOModal
        isOpen={isCreatePOOpen}
        onClose={() => {
          setIsCreatePOOpen(false);
          setSourcePRForPO(null);
        }}
        sourcePR={sourcePRForPO}
        onPreparePR={pr => { setIsCreatePOOpen(false); setPreparingPRId(pr.id); }}
      />
      <DirectInwardModal isOpen={isDirectInwardOpen} onClose={() => setIsDirectInwardOpen(false)} />
      {choosingReceipt && <ModalPortal onClose={closeReceiptChooser}>
        <div className="fixed inset-0 z-50 bg-slate-900/60 p-4 flex items-center justify-center">
          <div ref={chooserRef} role="dialog" aria-modal="true" aria-label="Choose purchase order" className="bg-white rounded-2xl p-6 w-full max-w-md space-y-4">
            <header className="flex justify-between items-center"><h2 className="font-bold">Record goods inward</h2><ModalCloseButton onClick={closeReceiptChooser} /></header>
            <label className="block text-sm">Purchase order
              <select className="form-select w-full mt-2" value={receiptOrderId} onChange={event => setReceiptOrderId(event.target.value)}>
                <option value="">Select an order</option>
                {receivablePOs.map(po => <option key={po.id} value={po.id}>{po.poNumber} — {po.supplierName}</option>)}
              </select>
            </label>
            {!receivablePOs.length && <p className="text-sm text-slate-500">No orders are currently available to receive.</p>}
            <Button disabled={!receiptOrderId} onClick={() => { setSelectedPOForGRN(receivablePOs.find(po => po.id === receiptOrderId)); closeReceiptChooser(); }}>Continue to GRN</Button>
          </div>
        </div>
      </ModalPortal>}
      <ReceiveGRNModal onRecorded={recordedGRN} isOpen={Boolean(selectedPOForGRN)} onClose={() => setSelectedPOForGRN(null)} targetPO={selectedPOForGRN} />
      <ViewPOModal isOpen={Boolean(selectedPOForView)} onClose={() => setSelectedPOForView(null)} po={selectedPOForView} />
      <PODetailsModal
        po={shownPO}
        canApprove={Boolean(
          shownPO &&
            can('po_approve') &&
            (isAdmin || shownPO.createdByUid !== currentUid)
        )}
        canDeleteDraft={can('po_create')}
        onClose={() => {setSelectedPOForDetails(null);closeLinked('order');}}
        onPrintVoucher={po => {if(can('products_view_cost')) setSelectedPOForView(po);}}
        reviewing={reviewingPO}
        onApproveClick={po => handlePOReview(po.id, 'APPROVE')}
        onDeleteDraft={poId => handleDeletePO(poId)}
        onCancel={po => handlePOReview(po.id, 'REJECT')}
      />
    </div>
  );
}
