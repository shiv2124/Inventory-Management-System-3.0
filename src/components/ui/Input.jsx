import NumberInput from './NumberInput';
import {useId,useRef,useLayoutEffect} from 'react';
import { FIELD_LIMITS } from '../../../functions/fieldPolicy';
import { cleanIdentifier } from '../../../functions/identifierPolicy';

export default function Input({ as: Element = 'input', className = '', ref:forwardedRef, identifier, ...props }) {
  const generated=useId(),local=useRef(null),id=props.id||generated;
  useLayoutEffect(()=>{const node=local.current;if(!node)return;const label=node.closest('label')||node.closest('div')?.querySelector('label');if(label&&!label.htmlFor)label.htmlFor=id;},[id]);
  if (Element === 'input' && props.type === 'number') return <NumberInput ref={forwardedRef} className={className} {...props} />;
  const limit=props.maxLength ?? (Element==='textarea'?FIELD_LIMITS.note:props.type==='email'?FIELD_LIMITS.email:props.type==='password'?FIELD_LIMITS.password:FIELD_LIMITS.text);
  return <Element className={`form-input ${props.type === 'date' ? 'modern-date-input' : ''} ${className}`.trim()} {...props} autoComplete={props.autoComplete ?? 'off'} min={props.min??(props.type==='date'?'2000-01-01':undefined)} max={props.max??(props.type==='date'?'2100-12-31':undefined)} id={id} ref={node=>{local.current=node;if(typeof forwardedRef==='function')forwardedRef(node);else if(forwardedRef)forwardedRef.current=node;}} inputMode={props.inputMode ?? (identifier === 'barcode' ? 'numeric' : undefined)} maxLength={identifier ? undefined : limit} onChange={event=>{if(identifier)event.target.value=cleanIdentifier(event.target.value,identifier);else if(!['date','checkbox','radio'].includes(props.type)&&event.target.value.length>limit)event.target.value=event.target.value.slice(0,limit);props.onChange?.(event);}} />;
}
