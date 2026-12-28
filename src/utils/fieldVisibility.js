// Focus without moving the page when the field is already visible. Scroll only
// the nearest container when the field is outside its usable viewport.
export function ensureFieldVisible(field) {
  if (!field?.isConnected) return;
  let parent = field.parentElement;
  while (parent && parent !== document.body) {
    const style = window.getComputedStyle(parent);
    if (/(auto|scroll)/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight) break;
    parent = parent.parentElement;
  }
  const rect = field.getBoundingClientRect();
  const bounds = parent && parent !== document.body ? parent.getBoundingClientRect() : {top:0,bottom:window.innerHeight};
  const layer = field.closest('[data-modal-layer]');
  const notice = layer?.querySelector('[data-field-error-notice]') ||
    (!layer ? document.querySelector('body > [data-field-error-notice]') : null) ||
    (parent && parent !== document.body ? parent.querySelector('.modal-entry-content > [role="alert"], .sa-validation-notice, :scope > [role="alert"]:first-child') : null);
  const noticeRect = notice?.getBoundingClientRect();
  const topbar = parent === document.body && document.querySelector('.sa-topbar')?.getBoundingClientRect();
  const top = Math.max(bounds.top + 8, topbar?.bottom || 0, noticeRect && noticeRect.top <= bounds.top + 48 ? noticeRect.bottom + 8 : bounds.top + 8);
  const bottom = bounds.bottom - 8;
  const delta = rect.top < top ? rect.top - top : rect.bottom > bottom ? rect.bottom - bottom : 0;
  if (delta && parent && parent !== document.body) parent.scrollTop += delta;
  else if (delta) window.scrollBy(0, delta);
}

export function focusInvalidField(field) {
  field=field?.element||field;
  if (!field) return;
  field.focus({preventScroll:true});
  window.requestAnimationFrame(() => ensureFieldVisible(field));
}
