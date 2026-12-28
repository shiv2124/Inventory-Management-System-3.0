import { userErrorMessage } from '../../services/userErrorMessage.js';
import { useRef, useState } from 'react';
import { auth } from '../../config/firebase';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import Input from '../ui/Input';
import DeleteDialog from '../ui/DeleteDialog';

export default function StoreLifecycleDialog({ store, action, onClose, onSuccess }) {
  const ref = useRef(null);
  const actionRef = useRef(null);
  const confirmationRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const deleting = action === 'delete';
  const storeName = store.name || store.id;
  const label = deleting ? 'Delete' : action === 'activate' ? 'Activate' : 'Deactivate';
  useModalFocusTrap(!deleting, () => { if (!busy) onClose(); }, ref, actionRef);

  async function submit(event) {
    event?.preventDefault();
    if (busy || deleting && confirmation.trim() !== storeName) return;
    setBusy(true);
    setError('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Please sign in again.');
      const response = await fetch('/api/manage-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ storeId: store.id, action })
      });
      let result;
      try { result = await response.json(); }
      catch { throw new Error('The store management server could not complete the request. Check the store status before retrying.'); }
      if (!response.ok) throw new Error(result.message || 'Store operation failed.');
      onSuccess(`${storeName} was ${deleting ? 'deleted' : action === 'activate' ? 'activated' : 'deactivated'}.`);
    } catch (failure) {
      setError(userErrorMessage(failure, 'Store operation failed. Please retry.'));
      setBusy(false);
    }
  }

  if (deleting) return <DeleteDialog title="Delete Store?" subtitle="Permanent store and account removal"
    onClose={onClose} onConfirm={() => submit()} busy={busy} error={error} confirmLabel="Yes, Delete Store"
    initialFocusRef={confirmationRef} canConfirm={confirmation.trim() === storeName} onInvalidConfirm={() => confirmationRef.current?.focus()}>
    <p>Permanently delete <strong>{storeName}</strong>, its store data and all associated Firebase Authentication accounts? This cannot be undone.</p>
    <label>Type the store name to confirm
      <Input ref={confirmationRef} value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" />
    </label>
  </DeleteDialog>;

  return <ModalPortal onClose={() => { if (!busy) onClose(); }}>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <section ref={ref} className="store-action-dialog" role="dialog" aria-modal="true" aria-labelledby="store-action-title">
        <header><h2 id="store-action-title">{label} store?</h2><ModalCloseButton onClick={() => { if (!busy) onClose(); }} aria-label="Close store action" /></header>
        <form onSubmit={submit}>
          <div className="store-action-body"><p>{action === 'deactivate' ? <>Deactivate <strong>{storeName}</strong>? Store users will lose access until the store is activated.</> :
            <>Activate <strong>{storeName}</strong>? Users suspended with the store will regain access. Individually deactivated users will remain deactivated.</>}</p>
          {error && <p role="alert" className="feedback-error">{error}</p>}
          </div>
          <footer><button type="button" className="button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
            <button ref={actionRef} type="submit" className="button-primary" disabled={busy}>{busy ? 'Please wait…' : `${label} store`}</button></footer>
        </form>
      </section>
    </div>
  </ModalPortal>;
}
