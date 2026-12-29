import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import SuccessNotice from '../components/ui/SuccessNotice';
import { SUCCESS_DURATION } from './useSuccessTimeout';

// eslint-disable-next-line react-refresh/only-export-components -- Shared provider hooks and action helpers intentionally live with their UI module.
export function publishAction(message, options = {}) {
  if (message) window.dispatchEvent(new CustomEvent('pulse:action-success', { detail: { message, ...options } }));
}

// eslint-disable-next-line react-refresh/only-export-components -- Shared provider hooks and action helpers intentionally live with their UI module.
export function finishAction({ message, onClose, onSaved, onSuccess, item }) {
  if (onSaved) onSaved({ message, item });
  else if (onSuccess) onSuccess(item);
  else publishAction(message, { id: item?.id });
  onClose();
}

export default function ActionNotice() {
  const [notice, setNotice] = useState(null);
  const timer = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    function receive(event) {
      const { message, path, id } = event.detail;
      const destination = path || location.pathname;
      if (id) navigate({ pathname: destination, search: '?focus=' + encodeURIComponent(id) });
      else if (path && path !== location.pathname) navigate(path);
      setNotice({ message, path: destination, id });
      window.requestAnimationFrame(() => document.querySelector('.page-viewport')?.scrollTo({top:0,behavior:'smooth'}));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setNotice(null);
        if (id && window.location.pathname === destination && new URLSearchParams(window.location.search).get('focus') === id) navigate(destination, { replace: true });
      }, SUCCESS_DURATION);
    }
    window.addEventListener('pulse:action-success', receive);
    return () => window.removeEventListener('pulse:action-success', receive);
  }, [location.pathname, navigate]);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!notice || notice.path !== location.pathname) return null;
  return <SuccessNotice className="mb-4" onDismiss={() => setNotice(null)}>{notice.message}</SuccessNotice>;
}
