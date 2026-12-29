import { useSales } from '../../hooks/useSales';
import Button from '../ui/Button';
import { useEffect, useState } from 'react';
import { publishAction } from '../../hooks/actionFeedback';
import Icon from '../ui/Icon';
function TimedSalesFeedback({ message, success, task }) {
  const [dismissedMessage, setDismissedMessage] = useState(false);
  useEffect(() => {
    if (!message || task?.pending) return undefined;
    const timer = setTimeout(() => setDismissedMessage(true), 4500);
    return () => clearTimeout(timer);
  }, [message, task?.pending]);
  useEffect(() => {
    if (success) publishAction(success);
  }, [success]);
  return <>{message && !dismissedMessage && <div role="alert" className="feedback-error text-xs"><Icon name="alert" />{" "}{message}{task?.pending && <div className="mt-3 space-y-2"><p>The result is uncertain. Retry this same request before starting another operation.</p><Button disabled={task.busy} onClick={task.retry}>Retry same operation</Button></div>}</div>}</>;
}
export default function SalesNotice({ error, notice, task, hideSuccess = false }) {
  const sales = useSales();
  const message = error || task?.error || sales.error;
  const success = hideSuccess ? '' : notice || task?.notice;
  return <TimedSalesFeedback key={`${message || ''}|${success || ''}`} message={message} success={success} task={task} />;
}
