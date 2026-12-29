import { userErrorMessage } from '../services/userErrorMessage.js';
import { useRef, useState } from 'react';
import { useSales } from './useSales';
import { useAuth } from '../context/AuthContext';
import { useSuccessTimeout } from './useSuccessTimeout';

// Preserve the exact request and id after an uncertain network result.
export default function useSalesTask(scope = 'page') {
  const { perform } = useSales();
  const { currentUser } = useAuth();
  const storageKey = 'sales_pending_' + (currentUser?.uid || currentUser?.id || '') + '_' + (typeof window === 'undefined' ? '' : window.location.pathname) + '_' + scope;
  const [restored] = useState(() => { try { return JSON.parse(sessionStorage.getItem(storageKey) || 'null'); } catch { return null; } });
  const attempt = useRef(restored);
  function remember(request) { try { if (request) sessionStorage.setItem(storageKey, JSON.stringify(request)); else sessionStorage.removeItem(storageKey); } catch { /* The in-memory retry id still protects this tab. */ } }
  const busyRef = useRef(false);
  const [busyAction, setBusyAction] = useState(null);
  const busy = busyAction !== null;
  const [pending, setPending] = useState(Boolean(restored));
  const [error, setError] = useState(restored ? 'A previous operation still needs confirmation. Retry the same operation.' : '');
  const [notice, setNotice] = useState('');
  const [noticeAction, setNoticeAction] = useState('');
  useSuccessTimeout(notice, () => setNotice(''));
  async function execute(request) {
    if (busyRef.current) return;
    busyRef.current = true; setBusyAction(request.action); setError(''); setNotice('');
    try {
      const result = await perform(request.action, request.values, request.id);
      attempt.current = null; remember(null); setPending(false); setNoticeAction(request.action); setNotice(result.message);
      request.onSuccess?.(result);
      return result;
    } catch (failure) {
      if (failure.uncertain) { attempt.current = request; setPending(true); }
      else { attempt.current = null; remember(null); setPending(false); }
      setError(userErrorMessage(failure));
    } finally { busyRef.current = false; setBusyAction(null); }
  }
  return { busy, busyAction, pending, locked: busy || pending, error, notice, noticeAction,
    clearError() { if (!attempt.current) setError(''); },
    run(action, values, onSuccess) {
      if (attempt.current || busyRef.current) return;
      const request = { action, values, onSuccess, id: crypto.randomUUID() };
      attempt.current = request; remember(request);
      return execute(request);
    },
    retry() { if (attempt.current) return execute(attempt.current); },
  };
}
