import { useEffect, useRef } from 'react';

export const SUCCESS_DURATION = 2500;

export function useSuccessTimeout(message, clear) {
  const clearRef = useRef(clear);
  useEffect(() => { clearRef.current = clear; }, [clear]);
  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(() => clearRef.current(), SUCCESS_DURATION);
    return () => window.clearTimeout(timer);
  }, [message]);
}
