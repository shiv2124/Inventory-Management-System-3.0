import { userErrorMessage } from '../services/userErrorMessage.js';
import { useRef, useState } from 'react';

// The ref blocks repeated events immediately, before React renders disabled buttons.
export function useDeleteAction() {
  const pending = useRef(false);
  const [isDeleting, setIsDeleting] = useState(false);

  async function runDelete(action) {
    if (pending.current) return null;
    pending.current = true;
    setIsDeleting(true);
    try {
      return await action();
    } catch (err) {
      return { success: false, message: userErrorMessage(err, 'Unable to delete. Please try again.') };
    } finally {
      pending.current = false;
      setIsDeleting(false);
    }
  }

  return { isDeleting, runDelete };
}
