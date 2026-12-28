import { userErrorMessage } from '../../services/userErrorMessage.js';
import { publishAction } from '../../hooks/actionFeedback';
import Form from '../ui/Form';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { isApprovedPR, prAllocation, reviewPRLines } from '../../utils/prAllocation';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Table, { TableScroll } from '../ui/Table';
import Select from '../ui/Select';
import NumberInput from '../ui/NumberInput';
import './PRDetailsModal.css';

export default function PRDetailsModal({ prId, onClose, onPrepare, onViewOrders, onRevise }) {
  const { purchaseRequisitions, purchaseOrders, products, reviewPurchaseRequisition } = useData();
  const { can, currentUser, isAdmin } = useAuth();
  const ref = useRef(null);
  const lock = useRef(false);
  const firstDecisionRef = useRef(null);
  const fieldRefs = useRef({});
  const errorRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [reviews, setReviews] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldIssue, setFieldIssue] = useState(null);
  useLayoutEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  const close = useCallback(() => { if (!lock.current) onCloseRef.current(); }, []);
  useLayoutEffect(() => {
    if (busy || !error) return;
    const target = fieldIssue ? fieldRefs.current[`${fieldIssue.productId}-${fieldIssue.field}`] : errorRef.current;
    target?.focus();
    document.activeElement?.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }, [fieldIssue, error, busy]);
  useModalFocusTrap(true, close, ref, firstDecisionRef);
  const pr = purchaseRequisitions.find(item => item.id === prId);
  if (!pr) return null;
  const own = pr.createdByUid === (currentUser?.uid || currentUser?.id);
  const reviewing = pr.status === 'PENDING_APPROVAL' && can('pr_approve') && (isAdmin || !own);
  const progress = prAllocation(pr, purchaseOrders);
  const linked = purchaseOrders.filter(po => po.prId === prId && !['CANCELLED', 'REJECTED'].includes(po.status));
  const change = (id, patch) => {
    setReviews(current => ({ ...current, [id]: { ...current[id], ...patch } }));
    if (!fieldIssue || fieldIssue.productId === id) { setFieldIssue(null); setError(''); }
  };
  const fieldError = (id, field) => fieldIssue?.productId === id && fieldIssue.field === field ? fieldIssue.message : '';

  async function save() {
    if (lock.current) return;
    setError(''); setFieldIssue(null);
    let reviewStatus;
    try {
      reviewStatus = reviewPRLines(pr, reviews).status;
    } catch (failure) {
      setError(userErrorMessage(failure));
      setFieldIssue({ productId: failure.productId, field: failure.field, message: userErrorMessage(failure) });
      return;
    }
    lock.current = true; setBusy(true);
    try {
      const result = await reviewPurchaseRequisition(prId, 'REVIEW_LINES', '', null, reviews);
      if (!result.success) setError(result.message || 'Unable to save this review. Please try again.');
      else {
        const message = reviewStatus === 'REJECTED' ? `PR ${pr.prNumber} rejected successfully.` : reviewStatus === 'PARTIALLY_APPROVED' ? `PR ${pr.prNumber} partially approved.` : `PR ${pr.prNumber} approved successfully.`;
        publishAction(message, { id: prId });
        onCloseRef.current();
      }
    } catch (failure) { setError(userErrorMessage(failure, 'Unable to save this review. Please try again.')); }
    finally { lock.current = false; setBusy(false); }
  }
  return <ModalPortal onClose={close}>
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs p-4 flex items-center justify-center">
      <Form noValidate onSubmit={event => { event.preventDefault(); if (reviewing) save(); }} ref={ref} role="dialog" aria-modal="true" aria-labelledby="pr-details-title" className="bg-white rounded-2xl pr-review-dialog w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <header className="px-6 py-5 border-b border-slate-100 flex justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h3 id="pr-details-title" className="text-lg font-bold">{pr.prNumber}</h3>
              <Badge tone={isApprovedPR(pr) ? 'success' : pr.status === 'REJECTED' ? 'danger' : 'warning'}>{pr.status.replaceAll('_', ' ')}</Badge>
            </div>
            <p className="text-sm text-slate-500 mt-1">{pr.createdBy} · {new Date(pr.createdAt).toLocaleDateString('en-IN')} · {pr.priority || 'NORMAL'}</p>
          </div>
          <ModalCloseButton disabled={busy} onClick={close} />
        </header>
        {error && <div ref={errorRef} tabIndex={-1} role="alert" className="shrink-0 border-b border-rose-200 bg-rose-50 px-6 py-3 text-sm font-medium text-rose-700 outline-none">{error}</div>}
        <div className="p-6 overflow-y-auto min-h-0 space-y-4 text-sm">
          {pr.notes && <p className="text-slate-700"><span className="font-semibold">Note: </span>{pr.notes}</p>}
          <TableScroll><Table className={'pr-review-table' + (reviewing ? '' : ' pr-review-readonly')}>
            <colgroup><col /><col className="pr-requested-col" /><col className="pr-approved-col" /><col className="pr-decision-col" /></colgroup>
            <thead><tr><th>Product</th><th>Requested</th><th>{reviewing ? 'Decision' : 'Review'}</th><th>Approved</th></tr></thead>
            <tbody>{progress.lines.map((line, index) => {
              function focusNextDecision() {
                const next = progress.lines[index + 1];
                const target = next ? fieldRefs.current[next.productId + '-decision'] : ref.current?.querySelector('button[type=submit]');
                target?.focus();
              }
              const product = products.find(p => p.id === line.productId);
              const unit = product?.unit || 'units';
              const review = reviewing ? reviews[line.productId] : pr.lineReviews?.[line.productId];
              return <tr key={line.productId}>
                <td>
                  <strong>{line.productName}</strong>
                  <p className="text-xs text-slate-400 mt-0.5">{product?.sku || line.sku || '—'}</p>

                </td>
                <td><span className="font-medium">{line.requested}</span><span className="text-xs text-slate-400 ml-1">{unit}</span></td>
                <td>{reviewing ? <>
                  <Select onSelectAndNext={decision => {
                    if (decision === 'APPROVE') fieldRefs.current[line.productId + '-approvedQty']?.focus();
                    if (decision === 'REJECT') focusNextDecision();
                  }} ref={node => { fieldRefs.current[`${line.productId}-decision`] = node; if (line.productId === pr.items[0]?.productId) firstDecisionRef.current = node; }} aria-label={'Decision for ' + line.productName} disabled={busy} value={review?.decision || ''} onChange={e => change(line.productId, { decision: e.target.value, approvedQty: e.target.value === 'APPROVE' ? line.requested : 0 })}>
                    <option value="">Select</option><option value="APPROVE">Approve</option><option value="REJECT">Reject</option>
                  </Select>
                  {fieldError(line.productId, 'decision') && <p className="field-error">{fieldError(line.productId, 'decision')}</p>}
                </> : review?.decision === 'REJECT' ? 'Rejected' : review?.decision === 'APPROVE' || isApprovedPR(pr) ? line.approved < line.requested ? 'Reduced' : line.approved > line.requested ? 'Increased' : 'Approved' : 'Awaiting review'}</td>
                <td>{reviewing ? review?.decision === 'REJECT' ? <span className="text-slate-400">0</span> : <NumberInput onKeyDown={event => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      focusNextDecision();
                    }
                  }} ref={node => { fieldRefs.current[`${line.productId}-approvedQty`] = node; }} error={fieldError(line.productId, 'approvedQty')} aria-label={'Approved quantity for ' + line.productName} disabled={busy || review?.decision !== 'APPROVE'} min="1" value={review?.decision === 'APPROVE' ? review.approvedQty : ''} onChange={e => change(line.productId, { approvedQty: e.target.value })} style={{ width: '5rem' }} /> : isApprovedPR(pr) || pr.lineReviews ? line.approved : '—'}</td>
              </tr>;
            })}</tbody>
          </Table></TableScroll>
          {pr.reviewedBy && <p className="text-xs text-slate-500">Reviewed by {pr.reviewedBy}{pr.reviewedAt ? ' · ' + new Date(pr.reviewedAt).toLocaleString('en-IN') : ''}</p>}
        </div>
        <footer className="px-6 py-4 border-t border-slate-100 flex flex-wrap justify-end gap-3">
          {reviewing && <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save review'}</Button>}
          {pr.status === 'CHANGES_REQUESTED' && can('pr_create') && (own || isAdmin) && <Button onClick={() => onRevise(pr)}>Revise & resubmit</Button>}
          {linked.length > 0 && <Button variant="secondary" onClick={() => onViewOrders(pr)}>View purchase orders ({linked.length})</Button>}
          {isApprovedPR(pr) && progress.remaining > 0 && can('po_create') && <Button onClick={() => onPrepare(pr)}>Prepare purchase orders</Button>}
        </footer>
      </Form>
    </div>
  </ModalPortal>;
}
