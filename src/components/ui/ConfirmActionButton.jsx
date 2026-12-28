import {useState} from 'react';
import Button from './Button';
import ActionConfirmDialog from './ActionConfirmDialog';

export default function ConfirmActionButton({confirmation,onClick,children,...props}) {
  const [open,setOpen]=useState(false);
  return <><Button {...props} onClick={event=>{event.stopPropagation();setOpen(true);}}>{children}</Button>
    {open&&<ActionConfirmDialog {...confirmation} onClose={()=>setOpen(false)} onConfirm={onClick}/>}</>;
}
