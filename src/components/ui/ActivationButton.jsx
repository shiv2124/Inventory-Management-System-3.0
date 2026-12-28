import {useState} from 'react';
import ActionConfirmDialog from './ActionConfirmDialog';

export default function ActivationButton({ isActive, className = '', confirm=false, onClick, ...props }) {
  const [open,setOpen]=useState(false);
  return <><button type="button" className={`activation-button ${isActive ? 'activation-button-deactivate' : 'activation-button-activate'} ${className}`.trim()} {...props} onClick={event=>{event.stopPropagation();if(confirm)setOpen(true);else onClick?.(event);}}>
    {isActive ? 'Deactivate' : 'Activate'}
  </button>{open&&<ActionConfirmDialog title={isActive?'Deactivate account?':'Activate account?'} description="Confirm this status change." label={isActive?'Deactivate':'Activate'} danger={isActive} onClose={()=>setOpen(false)} onConfirm={onClick}/>}</>;
}
