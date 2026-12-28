import {useId,useRef} from 'react';
import {useModalFocusTrap} from '../../hooks/useModalFocusTrap';
import ModalPortal from './ModalPortal';
import ModalCloseButton from './ModalCloseButton';
import Button from './Button';

export default function ActionConfirmDialog({title,description,label,onClose,onConfirm,danger=false}) {
  const dialog=useRef(null),cancel=useRef(null),titleId=useId();
  useModalFocusTrap(true,onClose,dialog,cancel);
  return <ModalPortal onClose={onClose}><div className="fixed inset-0 z-50 delete-dialog-overlay">
    <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} className="delete-dialog">
      <header className="delete-dialog-header"><div><h2 id={titleId}>{title}</h2><p>{description}</p></div><ModalCloseButton onClick={onClose}/></header>
      <footer className="delete-dialog-footer"><Button ref={cancel} variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant={danger?'destructive':'primary'} onClick={event=>{onClose();onConfirm(event);}}>{label}</Button></footer>
    </section>
  </div></ModalPortal>;
}
