import {useLayoutEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import Icon from './Icon';

// Keep errors at the top of the owning dialog or page while the field stays focused.
export default function FieldErrorNotice({anchorRef,message}) {
  const [placement,setPlacement]=useState(null);
  useLayoutEffect(()=>{
    if(!message)return undefined;
    const anchor=anchorRef.current;
    if(!anchor)return undefined;
    const layer=anchor.closest('[data-modal-layer]');
    const dialog=anchor.closest('[role="dialog"]');
    const viewport=anchor.closest('.page-viewport')||document.querySelector('.page-viewport');
    const update=()=>{
      const box=(dialog||viewport)?.getBoundingClientRect();
      if(!box)return;
      const header=dialog?.querySelector(':scope > header')?.getBoundingClientRect();
      const next={target:layer||document.body,top:Math.max(0,header?.bottom??box.top)+8,left:box.left+16,width:Math.max(0,box.width-32)};
      setPlacement(old=>old&&old.target===next.target&&old.top===next.top&&old.left===next.left&&old.width===next.width?old:next);
    };
    update();
    window.addEventListener('resize',update);
    window.addEventListener('scroll',update,true);
    return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);};
  },[anchorRef,message]);
  if(!message||!placement)return null;
  return createPortal(<div data-field-error-notice="" role="alert" className="feedback-error fixed z-[110] shadow-md" style={{top:placement.top,left:placement.left,width:placement.width}}><Icon name="alert"/> {message}</div>,placement.target);
}
