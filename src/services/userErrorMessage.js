export const GENERIC_ERROR = 'Something went wrong. Please try again.';

// Firebase sometimes returns only an HTTP status or SDK error name. Keep
// application validation messages intact while hiding those technical details.
export function userErrorMessage(error, fallback = GENERIC_ERROR) {
  const message = typeof error === 'string' ? error : error?.message;
  if (!message) return fallback;
  const text = message.trim();
  const technical = /^(?:firebase(?:error)?\s*:\s*)?(?:internal(?:\s*\[\d+\])?|unknown|unavailable|not found|404(?:\s+not found)?|failed to fetch|networkerror(?: when attempting to fetch resource\.)?|load failed)\.?$/i.test(text)
    || /^(?:firebase(?:error)?\s*:|\[?(?:functions|firestore|auth)\/[\w-]+\]?\s*:|https?:\/\/.*(?:404|failed to fetch))/i.test(text)
    || /^(?:missing or insufficient permissions\.?|permission_denied|7 permission_denied\b)/i.test(text);
  return technical ? GENERIC_ERROR : text;
}
