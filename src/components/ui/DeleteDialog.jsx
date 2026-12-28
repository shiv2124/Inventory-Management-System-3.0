import { useId, useRef } from 'react';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import ModalPortal from './ModalPortal';
import ModalCloseButton from './ModalCloseButton';
import Icon from './Icon';
import Button from './Button';

export default function DeleteDialog({ title, subtitle, children, onClose, onConfirm,
  busy = false, error, confirmLabel = 'Delete', busyLabel = 'Deleting…', canConfirm = true, initialFocusRef, onInvalidConfirm }) {
  const dialogRef = useRef(null);
  const confirmRef = useRef(null);
  const closeRef = useRef(null);
  const titleId = useId();
  useModalFocusTrap(true, () => { if (!busy) onClose(); }, dialogRef, initialFocusRef ?? closeRef);

  function advanceToConfirm(event) {
    if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing ||
        event.target !== initialFocusRef?.current) return;
    event.preventDefault();
    if (canConfirm && !busy) confirmRef.current?.focus();
    else onInvalidConfirm?.();
  }

  return <ModalPortal onClose={() => { if (!busy) onClose(); }}>
    <div className="fixed inset-0 z-50 delete-dialog-overlay">
      <section ref={dialogRef} className="delete-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-busy={busy}>
        <header className="delete-dialog-header">
          <span className="delete-dialog-icon" aria-hidden="true"><Icon name="trash" /></span>
          <div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <span ref={node=>{closeRef.current=node?.querySelector('button')||null;}}><ModalCloseButton disabled={busy} onClick={onClose} aria-label="Close deletion dialog" /></span>
        </header>
        <div className="delete-dialog-body">
          <div className="delete-dialog-content" onKeyDown={advanceToConfirm}>{children}</div>
          {error && <p role="alert" className="delete-dialog-error">{error}</p>}
          {busy && <p role="status" className="delete-dialog-progress">{busyLabel}</p>}
        </div>
        <footer className="delete-dialog-footer">
          <Button ref={confirmRef} variant="destructive" disabled={busy} aria-disabled={!canConfirm || busy}
            className={!canConfirm ? 'delete-dialog-unavailable' : ''}
            onClick={() => { if (!canConfirm) { onInvalidConfirm?.(); return; } if (!busy) onConfirm(); }}>
            {busy ? busyLabel : confirmLabel}
          </Button>
        </footer>
      </section>
    </div>
  </ModalPortal>;
}
