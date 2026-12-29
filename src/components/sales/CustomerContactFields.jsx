import { CountryCodePicker } from '../purchases/AddSupplierModal';
import { customerCountry } from '../../utils/customerPhone';
import Input from '../ui/Input';
export default function CustomerContactFields({ name, onName, iso, digits, onPhone }) {
  const country = customerCountry(iso);
  return <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
    <label className="text-xs"><span className="field-label">Customer name</span>
      <Input required maxLength={100} placeholder="Enter customer name" value={name} onChange={e => onName(e.target.value)} />
    </label>
    <div className="text-xs"><label htmlFor="pos-customer-mobile" className="field-label">Mobile number *</label>
      <div className="flex rounded-lg border border-slate-300 focus-within:border-blue-500 bg-white">
        <CountryCodePicker selectedCountry={country} onSelect={next => onPhone(next.iso, digits.slice(0, next.max))} />
        <input id="pos-customer-mobile" type="tel" inputMode="numeric" required minLength={country.min} maxLength={country.max}
          pattern={'[0-9]{' + country.min + ',' + country.max + '}'} placeholder="Mobile number" value={digits}
          onChange={e => onPhone(country.iso, e.target.value.replace(/\D/g, '').slice(0, country.max))}
          className="flex-1 min-w-0 px-3 py-2 text-xs text-slate-900 focus:outline-none bg-white rounded-r-lg font-mono" />
      </div>
    </div>
  </div>;
}
