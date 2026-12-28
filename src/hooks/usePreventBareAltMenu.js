import { useEffect } from 'react';

// Keep a bare Alt press inside the application. Modified shortcuts and
// AltGraph input remain available to the browser and operating system.
export function installBareAltGuard(target) {
  let altDown = false;
  let chord = false;
  const down = event => {
    if (event.key === 'Alt' && event.location !== 2 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.getModifierState?.('AltGraph')) {
      if (!altDown) chord = false;
      altDown = true;
      event.preventDefault();
    } else if (altDown) {
      chord = true;
    }
  };
  const up = event => {
    if (event.key !== 'Alt' || !altDown) return;
    if (!chord && event.location !== 2) event.preventDefault();
    altDown = false;
    chord = false;
  };
  const reset = () => { altDown = false; chord = false; };
  target.addEventListener('keydown', down, { capture: true });
  target.addEventListener('keyup', up, { capture: true });
  target.addEventListener('blur', reset);
  return () => {
    target.removeEventListener('keydown', down, { capture: true });
    target.removeEventListener('keyup', up, { capture: true });
    target.removeEventListener('blur', reset);
  };
}

export default function usePreventBareAltMenu() {
  useEffect(() => installBareAltGuard(window), []);
}
