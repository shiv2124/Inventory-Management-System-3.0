import Icon from './Icon';
import { useState } from 'react';
import { useSuccessTimeout } from '../../hooks/useSuccessTimeout';

export default function SuccessNotice({ children, onDismiss, className = '', ref }) {
  if (!children) return null;
  return <TimedNotice key={typeof children === 'string' ? children : 'notice'} onDismiss={onDismiss} className={className} ref={ref}>{children}</TimedNotice>;
}

function TimedNotice({ children, onDismiss, className, ref }) {
  const [dismissed, setDismissed] = useState(false);
  useSuccessTimeout(!dismissed && children, () => { setDismissed(true); onDismiss?.(); });
  if (dismissed) return null;
  return <div ref={ref} role="status" className={`p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center justify-between gap-3 ${className}`}>
    <span className="flex items-center gap-2"><Icon name="check" />{children}</span>
    {onDismiss && <button type="button" onClick={onDismiss} className="text-emerald-600 hover:text-emerald-900 px-2 py-0.5 rounded cursor-pointer" aria-label="Dismiss message" title="Dismiss message"><Icon name="x" /></button>}
  </div>;
}
