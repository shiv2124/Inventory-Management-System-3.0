import {useRef,useState,useLayoutEffect} from 'react';
import {formIssue} from '../../utils/formValidation';
// Required controls can be rendered by shared inputs or by custom pickers.
function markRequiredLabels(form) {
  const marked = new Set();
  for (const field of form.querySelectorAll('[required], [aria-required="true"]')) {
    if (field.disabled) continue;
    const label = field.labels?.[0] || field.closest('label') ||
      field.closest('div')?.querySelector(':scope > label') ||
      field.parentElement?.parentElement?.querySelector(':scope > label');
    if (!label || label.textContent.includes('*')) continue;
    const target = label.querySelector('.field-label') ||
      (label.firstElementChild?.tagName === 'SPAN' ? label.firstElementChild : label);
    marked.add(target);
  }
  for (const label of form.querySelectorAll('.auto-required-label')) {
    if (!marked.has(label)) label.classList.remove('auto-required-label');
  }
  for (const label of marked) label.classList.add('auto-required-label');
}
export default function Form({onSubmit,children,ref:forwardedRef,...props}){
  const local=useRef(null),busy=useRef(false),[pending,setPending]=useState(false),[error,setError]=useState('');
  const previousNotice=useRef('');
  useLayoutEffect(() => {
    const form = local.current;
    if (!form) return;
    const update = () => markRequiredLabels(form);
    update();
    const observer = new MutationObserver(update);
    observer.observe(form, {subtree:true, childList:true, attributes:true, attributeFilter:['required','aria-required','disabled']});
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const form = local.current;
    const notice = [...form.children].find(element =>
      element.getAttribute('role') === 'alert' || element.classList.contains('bg-rose-50') ||
      element.classList.contains('bg-emerald-50')
    );
    const text = notice?.textContent || '';
    if (text && text !== previousNotice.current) {
      notice.setAttribute('role', notice.classList.contains('bg-emerald-50') ? 'status' : 'alert');
      const active = document.activeElement;
      if (form.contains(active) && active.matches('input,textarea,select,[role=combobox],[aria-haspopup=listbox]')) {
        active.scrollIntoView({ block: 'nearest' });
      } else {
        form.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
    previousNotice.current = text;
  });
  return <form {...props} autoComplete={props.autoComplete ?? 'off'} noValidate aria-busy={pending} ref={node=>{local.current=node;if(typeof forwardedRef==='function')forwardedRef(node);else if(forwardedRef)forwardedRef.current=node;}} onChange={event=>{setError('');props.onChange?.(event);}} onSubmit={async event=>{
    event.preventDefault();if(busy.current)return;const issue=formIssue(local.current);
    if(issue){setError(issue.message);issue.field.focus();issue.field.scrollIntoView({block:'center'});return;}
    setError('');busy.current=true;setPending(true);
    try { await onSubmit?.(event); } catch(failure) {setError(failure.message||'Unable to save. Please try again.');local.current?.scrollTo({top:0,behavior:'instant'});}
    finally {busy.current=false;setPending(false);}
  }}>{error&&<div role="alert" className="form-validation-error">{error}</div>}{children}</form>;
}
