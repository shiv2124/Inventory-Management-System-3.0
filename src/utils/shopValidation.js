import { validateEmail } from './validation.js';

export function normalizeShopInput(field, value) {
  if (field === 'phone') return value.replace(/[^0-9]/g, '').slice(0, 10);
  if (field === 'gstin') return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
  return value;
}

export function shopFieldError(field, value = '') {
  const text = String(value).trim();
  const max={name:100,legalName:150,email:150,phone:10,address:250,gstin:15}[field];
  if(max&&text.length>max)return `${field} must be ${max} characters or fewer.`;
  if (field === 'name' && !text) return 'Shop name is required.';
  if (field === 'email' && text && !validateEmail(text).isValid) return 'Enter a valid business email address.';
  if (field === 'phone' && text && !/^[0-9]{10}$/.test(text)) return 'Contact number must contain exactly 10 digits.';
  if (field === 'gstin' && text && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(text)) return 'Enter a valid GSTIN.';
  return '';
}
