import { userErrorMessage } from '../../services/userErrorMessage.js';
import {Children, isValidElement, useRef,useState,useLayoutEffect} from 'react';
import {formIssue} from '../../utils/formValidation';
import {ensureFieldVisible,focusInvalidField} from '../../utils/fieldVisibility';
import Icon from './Icon';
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
export default function Form({onSubmit,children,className='',ref:forwardedRef,validationAtEnd=false,...props}){
  const local=useRef(null),busy=useRef(false),[pending,setPending]=useState(false),[error,setError]=useState('');
  const previousNotice=useRef('');
  const modalEntry = className.split(/\s+/).includes('modal-entry-form');
  const childList = Children.toArray(children);
  const actionIndex = modalEntry ? childList.findIndex(child => isValidElement(child) && child.props.className?.includes('sticky-form-actions')) : -1;
  const actions = actionIndex >= 0 ? childList[actionIndex] : null;
  const body = actionIndex >= 0 ? childList.filter((_, index) => index !== actionIndex) : childList;
  const scrollBody = () => local.current?.querySelector('.modal-entry-body') || local.current;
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
    const noticeParent = form.querySelector('.modal-entry-content') || form;
    const notice = [...noticeParent.children].find(element =>
      element.getAttribute('role') === 'alert' || element.classList.contains('bg-rose-50') ||
      element.classList.contains('bg-emerald-50')
    );
    const text = notice?.textContent || '';
    if (text && text !== previousNotice.current) {
      notice.setAttribute('role', notice.classList.contains('bg-emerald-50') ? 'status' : 'alert');
      const active = document.activeElement;
      if (notice.getAttribute('role') !== 'status' && form.contains(active) && active.matches('input,textarea,select,[role=combobox],[aria-haspopup=listbox]')) {
        window.requestAnimationFrame(() => ensureFieldVisible(active));
      } else if (notice.getAttribute('role') === 'status') {
        scrollBody()?.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
    previousNotice.current = text;
  });
  const validationNotice = error&&<div role="alert" className={`form-validation-error feedback-error${validationAtEnd ? ' sticky bottom-2 z-10' : ''}`}><Icon name="alert" /> <span>{error}</span></div>;
  const content = <>{!validationAtEnd&&validationNotice}{body}{validationAtEnd&&validationNotice}</>;
  const layoutClass = modalEntry ? `modal-entry-form modal-entry-layout ${className.includes('-mx-6') ? 'modal-entry-inset' : ''}` : className;
  const contentClass = className.split(/\s+/).filter(token => token && !['modal-entry-form','-mx-6'].includes(token)).join(' ');
  return <form {...props} className={layoutClass} autoComplete={props.autoComplete ?? 'off'} noValidate aria-busy={pending} ref={node=>{local.current=node;if(typeof forwardedRef==='function')forwardedRef(node);else if(forwardedRef)forwardedRef.current=node;}} onChange={event=>{setError('');props.onChange?.(event);}} onSubmit={async event=>{
    event.preventDefault();if(busy.current)return;const issue=formIssue(local.current);
    if(issue){setError(issue.message);focusInvalidField(issue.field);return;}
    setError('');busy.current=true;setPending(true);
    try { await onSubmit?.(event); } catch(failure) {setError(userErrorMessage(failure, 'Unable to save. Please try again.'));}
    finally {busy.current=false;setPending(false);}
  }}>{modalEntry ? <><div className="modal-entry-body"><div className={`modal-entry-content ${contentClass}`}>{content}</div></div>{actions}</> : content}</form>;
}
