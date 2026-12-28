import { userErrorMessage } from '../../services/userErrorMessage.js';
import { publishAction } from '../../hooks/actionFeedback';
import { matchesDetails } from '../../utils/detailSearch';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination,{SortSelect} from '../ui/Pagination';
import SearchInput from '../ui/SearchInput';
import ListToolbar from '../patterns/ListToolbar';
import Icon from '../ui/Icon';
import Badge from '../ui/Badge';
import ListPanel from '../patterns/ListPanel';
import PageHeader from '../patterns/PageHeader';
import Button from '../ui/Button';
// src/pages/approvals/ApprovalsQueue.jsx
import { useState, useRef, useEffect } from 'react';
import { useData } from '../../context/DataContext';
import { catalogDependencyIssue } from '../../data/catalogPolicy';
import { useAuth } from '../../context/AuthContext';
import ApprovalDetailsModal from './ApprovalDetailsModal';
import { requestAttribution, requestDate } from '../../data/approvalPresentation';
import { proposalPermission } from '../../data/duplicatePolicy';
import { canUserApproveTicket, hasCriticalPermissions } from '../../data/permissions';

export default function ApprovalsQueue() {
  const { approvals, categories, brands, products, approveItem, rejectItem } = useData();
  const { currentUser, users, roles, can, activateUser, createRole, updateRole } = useAuth();

  // Category filter: 'ALL', 'USER', 'PRODUCT', 'CATEGORY', 'RESOLVED'
  const [query,setQuery]=useState('');
  const [filter, setFilter] = useState('ALL');
  const [rejectingId, setRejectingId] = useState(null);
  const [processingId, setProcessingId] = useState(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [actionError, setActionError] = useState('');
  const [selectedRequestId, setSelectedRequestId] = useState(null);

  const isOwner = currentUser?.roleId === 'role_admin';
  const currentUid = currentUser?.uid || currentUser?.id;

  // Only show tickets relevant to the user's approval permissions or their own submissions
  const canViewTicket = (a) => {
    if (isOwner) return true;
    if (a.submittedByUid && a.submittedByUid === currentUid) return true;
    if (a.status === 'PENDING' && can(proposalPermission(a.type))) return true;
    if (a.type === 'USER') return can('approve_staff');
    if (a.type === 'ROLE' || a.type === 'ROLE_EDIT') return can('approve_roles');
    if (a.type === 'CATEGORY') {
      return a.itemData?.parentId ? can('subcategories_approve') : can('categories_approve');
    }
    if (a.type === 'SUBCATEGORY') return can('subcategories_approve');
    if (a.type === 'BRAND') return can('brands_approve');
    if (a.type === 'PRODUCT') return can('products_approve');
    return false;
  };

  // Filter out stale USER tickets if the user is already ACTIVE in Staff Directory
  const isStaleActiveUserTicket = (a) => {
    if (a.type !== 'USER' || a.status !== 'PENDING') return false;
    const matched = users.find(
      u => u.id === a.itemData?.id || u.id === a.itemData?.uid || u.email === a.itemData?.email
    );
    return Boolean(matched && matched.isActive && matched.status === 'ACTIVE');
  };

  const visibleApprovals = approvals.filter(canViewTicket);

  // Counts
  const pendingList = visibleApprovals.filter(a => a.status === 'PENDING' && !isStaleActiveUserTicket(a));
  const userPendingCount = pendingList.filter(a => a.type === 'USER').length;
  const rolePendingCount = pendingList.filter(a => a.type === 'ROLE' || a.type === 'ROLE_EDIT').length;
  const productPendingCount = pendingList.filter(a => a.type === 'PRODUCT').length;
  const categoryOnlyPendingCount = pendingList.filter(a => a.type === 'CATEGORY' || a.type === 'SUBCATEGORY').length;
  const brandPendingCount = pendingList.filter(a => a.type === 'BRAND').length;
  const resolvedList = visibleApprovals.filter(a => a.status !== 'PENDING');

  // Filtered list to display
  const displayList = visibleApprovals.filter(a => {
    if (filter === 'ALL') return a.status === 'PENDING' && !isStaleActiveUserTicket(a);
    if (filter === 'USER') return a.status === 'PENDING' && !isStaleActiveUserTicket(a) && a.type === 'USER';
    if (filter === 'ROLE') return a.status === 'PENDING' && (a.type === 'ROLE' || a.type === 'ROLE_EDIT');
    if (filter === 'PRODUCT') return a.status === 'PENDING' && a.type === 'PRODUCT';
    if (filter === 'CATEGORY') return a.status === 'PENDING' && (a.type === 'CATEGORY' || a.type === 'SUBCATEGORY');
    if (filter === 'BRAND') return a.status === 'PENDING' && a.type === 'BRAND';
    if (filter === 'RESOLVED') return a.status !== 'PENDING';
    return true;
  });

  const approvalList=usePaginatedList(displayList.filter(r=>matchesDetails(query,r.title,r.submittedBy,r.type,r.status,r.submittedAt,r.submittedRoleName,r.rejectionReason,r.itemData?.name,r.itemData?.email,r.itemData?.sku,r.itemData?.brand,r.itemData?.description)),{resetKey:JSON.stringify([query,filter]),sortOptions:[{value:'newest',label:'Newest first',field:'submittedAt',type:'date',direction:'desc'},{value:'title',label:'Title A–Z',field:'title'}]});

  // Handle Approve
  async function handleApprove(approvalId) {
    if (processingId) return;
    setActionError('');
    setProcessingId(approvalId);
    try {
      const res = await approveItem(approvalId, {
        activateUser,
        createRole,
        updateRole
      });
      if (res && res.success === false) {
        setActionError(res.message || 'Unable to approve request.');
      } else {
        const request = displayList.find(item => item.id === approvalId);
        publishAction(`${request?.title || 'Request'} approved successfully.`);
      }
    } catch (err) {
      setActionError(userErrorMessage(err, 'Unable to approve request. Please try again.'));
    } finally {
      setProcessingId(null);
    }
  }

  // Handle Reject Initiated
  function handleOpenReject(reqId) {
    setRejectingId(reqId);
    setReason('');
    setReasonError(false);
    setActionError('');
  }

  // Handle Reject Confirmation
  async function handleConfirmReject(approvalId) {
    if (processingId) return;
    if (!reason.trim()) {
      setReasonError(true);
      return;
    }
    setActionError('');
    setProcessingId(approvalId);
    try {
      const res = await rejectItem(approvalId, reason.trim());
      if (res && res.success === false) {
        setActionError(res.message || 'Unable to reject request.');
        return;
      }
      const request = displayList.find(item => item.id === approvalId);
      publishAction(`${request?.title || 'Request'} rejected.`);
      setRejectingId(null);
      setReason('');
      setReasonError(false);
    } catch (err) {
      setActionError(userErrorMessage(err, 'Unable to reject request. Please try again.'));
    } finally {
      setProcessingId(null);
    }
  }

  const selectedRequest = visibleApprovals.find(request => request.id === selectedRequestId) || null;

  function closeDetails() {
    if (processingId) return;
    setSelectedRequestId(null);
    setRejectingId(null);
    setReason('');
    setReasonError(false);
  }

  function requestActions(req, inDialog = false) {
    if (req.status !== 'PENDING') return null;
    if (!canUserApproveTicket(req, currentUser, can)) {
      const own = req.submittedByUid === currentUid;
      const restricted = (req.type === 'ROLE' || req.type === 'ROLE_EDIT') && hasCriticalPermissions(req.itemData?.permissions || []);
      return inDialog ? <span className="text-[11px] text-amber-700">{own ? 'Your request - awaiting another approver' : restricted ? 'Requires Super Admin approval' : 'Awaiting approval'}</span> : null;
    }
    const issue = catalogDependencyIssue(req.type, req.itemData || {}, categories, brands);
    return <ApprovalActions
      request={req} issue={issue} processingId={processingId}
      isRejecting={rejectingId === req.id && (inDialog || !selectedRequest)}
      reason={reason} reasonError={reasonError}
      onReasonChange={value => { setReason(value); if (value.trim()) setReasonError(false); }}
      onOpenReject={() => handleOpenReject(req.id)} onReject={() => handleConfirmReject(req.id)}
      onCancelReject={() => { setRejectingId(null); setReason(''); setReasonError(false); }}
      onApprove={() => handleApprove(req.id)} />;
  }

  return (
    <div className="page">

      {/* 1. Header */}
      <PageHeader title="Store Approvals Desk" subtitle={<>
            {(can('products_approve') || can('categories_approve') || can('subcategories_approve') || can('brands_approve') || can('approve_staff') || can('approve_roles'))
              ? 'Review and sign-off on items, categories, and staff proposed by store teams.'
              : 'Track your submissions and pending requests proposed by colleagues with the same proposal permissions.'}
          </>}  />

      <ListToolbar><SearchInput label="Search approvals" placeholder="Search request or submitter..." value={query} onChange={e=>setQuery(e.target.value)} /><SortSelect list={approvalList}/></ListToolbar>
      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center justify-between">
          <span><Icon name="alert" />{" "}{actionError}</span>
          <button
            onClick={() => setActionError('')}
            className="text-rose-500 hover:text-rose-800 text-xs px-2 py-0.5 rounded cursor-pointer"
           aria-label="Dismiss message" title="Dismiss message">
            <Icon name="x" />
          </button>
        </div>
      )}

      {/* 2. Categorized Filter Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setFilter('ALL')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
            filter === 'ALL'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <span>All Pending</span>
          <Badge tone={filter === 'ALL' ? 'bg-white/20 text-white' : "neutral"} >
            {pendingList.length}
          </Badge>
        </button>

        {(can('approve_staff') || can('users_manage') || userPendingCount > 0) && (
          <button
            onClick={() => setFilter('USER')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
              filter === 'USER'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span><Icon name="user" />{" Staff Accounts"}</span>
            {userPendingCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-bold">
                {userPendingCount}
              </span>
            )}
          </button>
        )}

        {(can('approve_roles') || can('roles_manage') || rolePendingCount > 0) && (
          <button
            onClick={() => setFilter('ROLE')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
              filter === 'ROLE'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span><Icon name="shield" />{" Roles"}</span>
            {rolePendingCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-bold">
                {rolePendingCount}
              </span>
            )}
          </button>
        )}

        {(can('products_approve') || can('products_propose') || productPendingCount > 0) && (
          <button
            onClick={() => setFilter('PRODUCT')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
              filter === 'PRODUCT'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span><Icon name="package" />{" Products"}</span>
            {productPendingCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-bold">
                {productPendingCount}
              </span>
            )}
          </button>
        )}

        {(can('categories_approve') ||
          can('subcategories_approve') ||
          can('categories_propose') ||
          can('subcategories_propose') ||
          categoryOnlyPendingCount > 0) && (
          <button
            onClick={() => setFilter('CATEGORY')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
              filter === 'CATEGORY'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span><Icon name="grid" />{" Categories"}</span>
            {categoryOnlyPendingCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-bold">
                {categoryOnlyPendingCount}
              </span>
            )}
          </button>
        )}

        {(can('brands_approve') || can('brands_propose') || brandPendingCount > 0) && (
          <button
            onClick={() => setFilter('BRAND')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
              filter === 'BRAND'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span><Icon name="tag" />{" Brands"}</span>
            {brandPendingCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-bold">
                {brandPendingCount}
              </span>
            )}
          </button>
        )}

        <div className="h-5 w-px bg-slate-200 mx-1" />

        <button
          onClick={() => setFilter('RESOLVED')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
            filter === 'RESOLVED'
              ? 'bg-slate-800 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <span><Icon name="clipboard" />{" Audit History"}</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600">
            {resolvedList.length}
          </span>
        </button>
      </div>

      <ListPanel>
        <div className="hidden lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_110px_minmax(0,1.1fr)_180px] items-center gap-4 px-5 py-3 bg-slate-50/75 border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          <span>Request</span><span>Submitted by</span><span>Submitted on</span><span>Status</span><span className="text-right">Actions</span>
        </div>
      {/* 3. Empty State */}
      {displayList.length === 0 && (
        <div className="p-8 text-center space-y-2">
          <span className="text-3xl"><Icon name="check" /></span>
          <h3 className="font-bold text-sm text-slate-800">Everything is up to date!</h3>
          <p className="text-xs text-slate-400">
            {filter === 'RESOLVED'
              ? 'No resolved history yet.'
              : 'There are no pending requests in this section.'}
          </p>
        </div>
      )}

        <div className="divide-y divide-slate-100">
        {approvalList.items.map(req => {
          const attribution = requestAttribution(req, currentUser, users, roles);
          const issue = req.status === 'PENDING' ? catalogDependencyIssue(req.type, req.itemData || {}, categories, brands) : '';
          const icon = { PRODUCT: "", CATEGORY: "", SUBCATEGORY: "", BRAND: "", USER: "", ROLE: "", ROLE_EDIT: "" }[req.type];
          const statusText = req.status === 'PENDING'
            ? issue || (req.submittedByUid === currentUid && !isOwner ? 'Awaiting another approver' : 'Awaiting approval')
            : req.status === 'APPROVED' ? 'Approved' : 'Rejected';
          return <div key={req.id} role="button" tabIndex={0} aria-label={'View request: ' + req.title}
            onClick={() => { setRejectingId(null); setReason(''); setReasonError(false); setActionError(''); setSelectedRequestId(req.id); }}
            onKeyDown={event => {
              if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault(); setRejectingId(null); setReason(''); setReasonError(false); setActionError(''); setSelectedRequestId(req.id);
              }
            }}
            className="interactive-row grid grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_110px_minmax(0,1.1fr)_180px] items-center gap-x-4 gap-y-2 px-5 py-3 text-xs focus-visible:outline-2 focus-visible:outline-blue-500 focus-visible:-outline-offset-2">
            <div className="col-span-2 lg:col-span-1 flex items-center gap-3 min-w-0" title={req.title}>
              <span className="w-8 h-8 shrink-0 rounded-lg bg-slate-50 flex items-center justify-center text-sm">{icon}</span>
              <div className="min-w-0">
                <h3 className="font-semibold text-slate-900 leading-tight truncate">{req.itemData?.name || req.title}</h3>
                <p className="text-[10px] text-slate-500 mt-0.5">{req.type.replaceAll('_', ' ')} request</p>
              </div>
            </div>
            <div className="min-w-0 text-slate-600">
              <p className="truncate" title={attribution.name}><span className="lg:hidden text-slate-400">Submitted by </span>{attribution.name}</p>
              <p className="mt-1 text-[10px] text-slate-400 truncate" title={attribution.roleLabel}>{attribution.role}</p>
            </div>
            <p className="text-[11px] text-slate-500 whitespace-nowrap">{requestDate(req.submittedAt)}</p>
            <p className={'text-[11px] leading-snug ' + (req.status === 'APPROVED' ? 'text-emerald-700' : req.status === 'REJECTED' ? 'text-rose-700' : 'text-amber-700')}>{statusText}</p>
            <div className={(rejectingId === req.id && !selectedRequest ? "col-span-2 lg:col-span-5" : "col-span-2 lg:col-span-1") + " flex justify-end items-center gap-2 min-w-0"} onClick={event => { if (event.target.closest('button, input')) event.stopPropagation(); }} onKeyDown={event => { if (event.target.closest('button, input')) event.stopPropagation(); }}>
              {req.status === 'PENDING' ? requestActions(req) : <span className="text-slate-400">&mdash;</span>}
            </div>
          </div>;
        })}
        </div>
      </ListPanel>
      <Pagination list={approvalList} label="requests"/>
      <ApprovalDetailsModal request={selectedRequest} currentUser={currentUser} users={users} roles={roles}
        categories={categories} products={products} can={can} onClose={closeDetails} actionError={actionError}
        dependencyIssue={selectedRequest?.status === 'PENDING' ? catalogDependencyIssue(selectedRequest.type, selectedRequest.itemData || {}, categories, brands) : ''}
        actions={selectedRequest ? requestActions(selectedRequest, true) : null} />
    </div>
  );
}

function ApprovalActions({ request, issue, processingId, isRejecting, reason, reasonError, onReasonChange, onOpenReject, onReject, onCancelReject, onApprove }) {
  const confirmRef = useRef(null);
  const inputRef = useRef(null);
  useEffect(() => { if (isRejecting) inputRef.current?.focus(); }, [isRejecting, reasonError]);
  const busy = Boolean(processingId);
  if (isRejecting) return <div className="flex flex-wrap items-center gap-2">
    <div>
      <label className="block text-xs">Reason for rejection <span className="text-rose-500">*</span>
      <input maxLength={250} ref={inputRef} aria-label="Reason for rejection" aria-required="true" value={reason}
        disabled={busy} onChange={event => onReasonChange(event.target.value.slice(0,250))}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); confirmRef.current?.focus(); } }}
        className={'block w-52 max-w-full border rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-rose-500 ' + (reasonError ? 'border-rose-500 bg-rose-50' : 'border-slate-300 bg-slate-50')} />
      </label>
      {reasonError && <p role="alert" className="text-[10px] text-rose-700 mt-1">A rejection reason is required.</p>}
    </div>
    <Button ref={confirmRef} type="button" disabled={busy} onClick={onReject} variant="destructive" size="small">{processingId === request.id ? 'Rejecting...' : 'Confirm Reject'}</Button>
    <Button type="button" disabled={busy} onClick={onCancelReject} variant="ghost" size="small">Cancel</Button>
  </div>;
  return <div className="flex items-center gap-2">
    <Button variant="danger" type="button" disabled={busy} onClick={onOpenReject} >Reject</Button>
    <Button type="button" disabled={busy || Boolean(issue)} title={issue || undefined} onClick={onApprove} variant="success" size="small">{processingId === request.id ? 'Processing...' : 'Approve'}</Button>
  </div>;
}
