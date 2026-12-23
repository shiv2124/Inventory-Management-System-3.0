import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { acceptsNumericText, spinnerMinimum } from '../../utils/numericInput';

// Native spinner, one visual style, and non-negative input without exponent notation.
export default function NumberInput({ className = '', step = 1, min = 0, max, precision, wheelStep, allowOverflow = false, reserveErrorSpace = false, hideErrorMessage = false, onValidationError, ref: forwardedRef, onChange, onKeyDown, onPaste, onBeforeInput, value, error, id, 'aria-describedby': describedBy, ...props }) {
  const inputRef = useRef(null);
  const [entryError,setEntryError]=useState('');
  const upper=max??(precision || String(step).includes('.')?1000000:100000);
  const message=error||entryError;
  useEffect(() => {
    const input=inputRef.current;
    if (!input || !wheelStep) return;
    const wheel=event=>{
      if (document.activeElement!==input || input.disabled || input.readOnly || !event.deltaY) return;
      event.preventDefault();
      const next=Math.max(Number(min),Math.min(Number(upper),(Number(value)||0)+(event.deltaY<0?Number(wheelStep):-Number(wheelStep))));
      onChange?.({target:{value:String(Math.round(next*1000)/1000)},currentTarget:input});
    };
    input.addEventListener('wheel',wheel,{passive:false});
    return()=>input.removeEventListener('wheel',wheel);
  },[wheelStep,min,upper,value,onChange]);
  const generatedId = useId();
  const controlId = id || generatedId;
  useLayoutEffect(()=>{const field=inputRef.current;if(!field||field.hasAttribute('aria-label'))return;const label=field.closest('label')||field.closest('div')?.querySelector('label');if(!label)return;const parts=[];for(const node of label.childNodes){if(node.nodeType===1&&node.matches('input,textarea,select,button'))break;parts.push(node.textContent);}const text=parts.join('').trim();if(text)field.setAttribute('aria-label',text);if(!label.htmlFor)label.htmlFor=controlId;},[controlId]);
  const places = precision ?? (String(step).includes('.') ? String(step).split('.')[1].length : step === 'any' ? 3 : 0);
  return <><input {...props} ref={node=>{inputRef.current=node;if(typeof forwardedRef==='function')forwardedRef(node);else if(forwardedRef)forwardedRef.current=node;}} id={controlId} aria-invalid={message ? true : undefined} aria-describedby={[describedBy, message && !hideErrorMessage ? controlId + '-error' : ''].filter(Boolean).join(' ') || undefined} type="number" min={spinnerMinimum(value, min, places)} data-min={min} data-precision={places} max={upper} step="1" value={value}
    inputMode={places ? 'decimal' : 'numeric'} autoComplete={props.autoComplete ?? 'off'} className={`form-input number-input ${className}`.trim()}
    onKeyDown={event => {
      if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1 && !/\d/.test(event.key) && !(places && event.key === '.')) { event.preventDefault(); return; }
      onKeyDown?.(event);
    }}
    onBeforeInput={event => {
      const data = event.nativeEvent.data;
      if (data && !acceptsNumericText(data, places)) { event.preventDefault(); return; }
      onBeforeInput?.(event);
    }}
    onPaste={event => {
      if (!acceptsNumericText(event.clipboardData.getData('text'), places)) { event.preventDefault(); return; }
      onPaste?.(event);
    }}
    onChange={event => {
      if (!acceptsNumericText(event.target.value, places)) { event.currentTarget.value = value ?? ''; return; }
      if(!allowOverflow && event.target.value!==''&&(!Number.isFinite(Number(event.target.value))||Number(event.target.value)>Number(upper))){const validationMessage=`Maximum allowed value is ${upper}.`;setEntryError(validationMessage);onValidationError?.(validationMessage);event.currentTarget.value=value??'';return;}
      setEntryError('');
      onChange?.(event);
    }} />{!hideErrorMessage && (message || reserveErrorSpace) && <p id={message ? controlId + '-error' : undefined} className={message ? 'field-error' : 'field-error field-error-placeholder'} role={message ? 'alert' : undefined} aria-hidden={!message || undefined}>{message || '\u00a0'}</p>}</>;
}
