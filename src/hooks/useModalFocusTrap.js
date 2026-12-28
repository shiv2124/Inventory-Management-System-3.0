import { useEffect, useRef } from 'react';

import { websiteTabStops } from './useTabBoundary';
import {ensureFieldVisible} from '../utils/fieldVisibility';

function getFocusableElements(container) {
  return websiteTabStops(container).filter(field =>
    field.type !== 'radio' || field.checked || !field.name ||
    !Array.from(container.querySelectorAll('input[type=radio]:checked')).some(radio => radio.name === field.name)
  );
}

/** Existing modal focus and Enter-key behavior. */
export function useModalFocusTrap(isOpen, onClose, containerRef, initialFocusRef) {
  const closeRef=useRef(onClose);
  useEffect(()=>{closeRef.current=onClose;},[onClose]);
  useEffect(() => {
    if (!isOpen) return;
    const timerId = window.setTimeout(() => {
      const container = containerRef?.current;
      if (!container) return;
      if (container.closest('[inert]')) return;
      if (initialFocusRef?.current && !initialFocusRef.current.disabled) {
        initialFocusRef.current.focus(); return;
      }
      const firstField = container.querySelector('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])');
      if (firstField && firstField.offsetParent !== null) { firstField.focus(); return; }
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) focusables[0].focus();
    }, 0);
    function handleKeyDown(event) {
      if (containerRef?.current?.closest('[inert]')) return;
      if (event.key === 'Enter' && event.repeat && containerRef?.current?.contains(event.target)) {
        event.preventDefault(); event.stopPropagation(); return;
      }
      if (event.key === 'Escape') {
        if(containerRef?.current?.querySelector('[aria-expanded="true"]'))return;
        if(containerRef?.current?.querySelector('[aria-busy="true"]')||containerRef?.current?.getAttribute('aria-busy')==='true')return;
        if (typeof closeRef.current === 'function') { event.preventDefault(); event.stopPropagation(); closeRef.current(); }
        return;
      }
      if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
      const container = containerRef?.current;
      if (!container) return;
      const focusables = getFocusableElements(container);
      if (!focusables.length) { event.preventDefault(); return; }
      const first = focusables[0], last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!container.contains(active)) {
        event.preventDefault(); (event.shiftKey ? last : first).focus(); return;
      }
      if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    }
    function handleEnter(event) {
      const container = containerRef?.current;
      const field = event.target;
      if (container?.closest('[inert]')) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.key !== 'Enter' || event.defaultPrevented || event.isComposing || !container?.contains(field) || !field.matches('input, select')) return;
      const form = field.closest('form');
      if (!form) return;
      event.preventDefault();
      const fields = getFocusableElements(form).filter(element => element.matches('input, select, textarea, button[aria-haspopup="listbox"], button[type="submit"]'));
      const next = fields.find(element => field.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
      (next || Array.from(form.elements).find(el => el.type === 'submit' && !el.disabled))?.focus();
    }
    function handleFocus(event) {
      if (containerRef?.current?.contains(event.target)) ensureFieldVisible(event.target);
    }
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keydown', handleEnter);
    window.addEventListener('focusin', handleFocus);
    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keydown', handleEnter);
      window.removeEventListener('focusin', handleFocus);

    };
  }, [isOpen, containerRef, initialFocusRef]);
}
