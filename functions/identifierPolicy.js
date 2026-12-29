// Shared by text inputs and submission validation. Identifiers remain strings.
const policies = {
  sku: { max: 32, remove: /[^A-Z0-9_-]/g, pattern: /^[A-Z0-9][A-Z0-9_-]{2,31}$/ },
  barcode: { max: 14, remove: /[^0-9]/g, pattern: /^(?:[0-9]{8}|[0-9]{12}|[0-9]{13}|[0-9]{14})$/ },
  invoice: { max: 16, remove: /[^A-Za-z0-9/-]/g, pattern: /^[A-Za-z0-9/-]{1,16}$/ },
  reference: { max: 50, remove: /[^A-Za-z0-9/_.-]/g, pattern: /^[A-Za-z0-9/_.-]{1,50}$/ },
  document: { max: 50, remove: /[^A-Za-z0-9-]/g, pattern: /^[A-Za-z0-9-]{1,50}$/ },
};

export function cleanIdentifier(value, kind) {
  const policy = policies[kind];
  if (!policy) return String(value);
  const input = kind === 'sku' ? String(value).toUpperCase() : String(value);
  return input.replace(policy.remove, '').slice(0, policy.max);
}

export function validIdentifier(value, kind) {
  const policy = policies[kind];
  if (!policy || typeof value !== 'string' || !policy.pattern.test(value)) return false;
  if (kind !== 'barcode') return true;
  const digits = [...value].map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === check;
}
