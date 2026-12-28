import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import { useRef } from 'react';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import RequestDetailsMeta from './RequestDetailsMeta';

export default function PendingRequestPreview({ request, currentUser, users, roles, categories = [], onClose }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  useModalFocusTrap(true, onClose, dialogRef, closeRef);
  return <ModalPortal onClose={onClose}><div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" onClick={onClose}>
    <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="pending-preview-title" className="card w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden" onClick={event => event.stopPropagation()}>
      <header className="flex items-start justify-between gap-3 p-6 border-b border-slate-200 shrink-0">
        <div><h2 id="pending-preview-title" className="text-xl font-semibold mb-2">{request.itemData?.name}</h2>
        <p className="text-sm text-slate-500">{request.type.toLowerCase()} proposal awaiting approval</p></div>
        <ModalCloseButton ref={closeRef} onClick={onClose} />
      </header>
      <div className="p-6 overflow-y-auto min-h-0">
      <RequestDetailsMeta request={request} currentUser={currentUser} users={users} roles={roles} />
      {request.itemData?.parentId && <p className="text-sm mb-2">Parent category: {categories.find(category => category.id === request.itemData.parentId)?.name || 'Not available'}</p>}
      {request.itemData?.brand && <p className="text-sm mb-2">Brand: {request.itemData.brand}</p>}
      {request.itemData?.sku && <p className="text-sm mb-2">SKU: {request.itemData.sku}</p>}
      {request.itemData?.barcode && <p className="text-sm mb-2">Barcode: {request.itemData.barcode}</p>}
      <p className="text-sm text-slate-500 mt-4">This item has already been proposed. Follow this request instead of submitting another one. Your manager will review it.</p>
      </div>
    </section>
  </div></ModalPortal>;
}
