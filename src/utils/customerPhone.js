import { COUNTRY_PHONE_CODES } from '../data/countryPhoneCodes';

export const defaultCountry = COUNTRY_PHONE_CODES.find(country => country.iso === 'IN');
export function phoneFromParts(country, digits) {
  return digits ? country.code.replace(/\D/g, '').replace(/^/, '+') + digits : '';
}
export function phoneParts(phone = '') {
  const country = [...COUNTRY_PHONE_CODES].sort((a, b) => b.code.length - a.code.length)
    .find(item => phone.startsWith(item.code.replace(/\D/g, '').replace(/^/, '+')));
  return country
    ? { iso: country.iso, digits: phone.slice(country.code.replace(/\D/g, '').length + 1) }
    : { iso: defaultCountry.iso, digits: '' };
}
export function customerCountry(iso) {
  return COUNTRY_PHONE_CODES.find(country => country.iso === iso) || defaultCountry;
}
