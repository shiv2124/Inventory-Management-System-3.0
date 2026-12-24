import Form from '../ui/Form';
import { MarginPolicyEditor } from '../products/PricingControls';
import Input from '../ui/Input';
import PageHeader from '../patterns/PageHeader';
import Button from '../ui/Button';
import { useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useShop } from '../../hooks/useShop';
import { normalizeShopInput, shopFieldError } from '../../utils/shopValidation';

const FIELDS = [
  ['name', 'Shop name', 'text', 100],
  ['legalName', 'Legal company name', 'text', 150],
  ['email', 'Business email', 'email', 150],
  ['phone', 'Contact number', 'tel', 10],
  ['gstin', 'GSTIN', 'text', 15],
];
const FIELD_ORDER = [...FIELDS.map(([key]) => key), 'address', 'submit'];

function ShopForm({ shop, saveShop, loadError }) {
  const [values, setValues] = useState(shop);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [errors, setErrors] = useState({});
  const fieldRefs = useRef({});

  function changeField(key, value) {
    setValues(previous => ({ ...previous, [key]: normalizeShopInput(key, value) }));
    setErrors(previous => ({ ...previous, [key]: '' }));
    setFeedback(null);
  }

  function nextOnEnter(event, key) {
    if (event.key !== 'Enter' || event.nativeEvent?.isComposing) return;
    if (key === 'address' && event.shiftKey) return;
    event.preventDefault();
    const message = shopFieldError(key, values[key]);
    setErrors(previous => ({ ...previous, [key]: message }));
    if (message) return;
    fieldRefs.current[FIELD_ORDER[FIELD_ORDER.indexOf(key) + 1]]?.focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (saving || loadError) return;
    const validationErrors = Object.fromEntries(FIELD_ORDER.filter(key => key !== 'submit').map(key => [key, shopFieldError(key, values[key])]));
    setErrors(validationErrors);
    const firstInvalid = FIELD_ORDER.find(key => validationErrors[key]);
    if (firstInvalid) {
      setFeedback(null);
      fieldRefs.current[firstInvalid]?.focus();
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await saveShop(values);
      setFeedback({ success: true, message: 'Shop settings saved.' });
    } catch (error) {
      setFeedback({ success: false, message: error.message || 'Unable to save shop settings.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Form onSubmit={submit} noValidate className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 min-w-0">
      <div><h3 className="font-semibold text-slate-900">Company & shop details</h3><p className="text-xs text-slate-500 mt-1">Used in your shop identity and purchase order documents.</p></div>
      {loadError && <p role="alert" className="text-sm text-rose-700">{loadError}</p>}
      {feedback && <p role="status" className={`rounded-xl border px-4 py-3 text-sm ${feedback.success ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>{feedback.message}</p>}
      <div className="grid sm:grid-cols-2 gap-5">
        {FIELDS.map(([key, label, type, maxLength]) => (
          <label key={key} className="block text-xs font-medium text-slate-700">
            {label}{['name', 'phone', 'gstin'].includes(key) && <span className="text-rose-500"> *</span>}
            <Input
              ref={element => { fieldRefs.current[key] = element; }}
              name={key}
              autoFocus={key === 'name'}
              type={type}
              required={['name', 'phone', 'gstin'].includes(key)}
              maxLength={maxLength}
              minLength={key === 'phone' ? 10 : key === 'gstin' ? 15 : undefined}
              inputMode={key === 'phone' ? 'numeric' : undefined}
              pattern={key === 'phone' ? '[0-9]{10}' : key === 'gstin' ? '[A-Z0-9]{15}' : undefined}
              value={values[key]}
              disabled={saving || !!loadError}
              aria-invalid={!!errors[key]}
              aria-describedby={errors[key] ? `${key}-error` : undefined}
              onChange={event => changeField(key, event.target.value)}
              onKeyDown={event => nextOnEnter(event, key)}

            />
            {errors[key] && <span id={`${key}-error`} role="alert" className="block mt-1 text-rose-600">{errors[key]}</span>}
          </label>
        ))}
        <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
          Shop address
          <Input as="textarea" ref={element => { fieldRefs.current.address = element; }} name="address" rows={3} maxLength={250} value={values.address} disabled={saving || !!loadError} onChange={event => changeField('address', event.target.value)} onKeyDown={event => nextOnEnter(event, 'address')}  />
          <span className="block mt-1 text-slate-400">Enter to continue · Shift+Enter for a new line</span>
        </label>
      </div>
      <div className="page-form-actions"><Button variant="primary" ref={element => { fieldRefs.current.submit = element; }} type="submit" disabled={saving || !!loadError} className="disabled:opacity-50">{saving ? 'Saving…' : 'Save settings'}</Button></div>
    </Form>
  );
}

export default function ShopSettings() {
  const { isAdmin } = useAuth();
  const { shop, loading, error, saveShop } = useShop();
  if (!isAdmin) return <div className="page"><PageHeader title="Margin Policy" subtitle="Manage the store minimum margin." /><MarginPolicyEditor variant="panel" scope="store" label="Store fallback minimum gross margin" /></div>;
  return <div className="page"><PageHeader title={<>Shop Settings</>} subtitle={<>Manage company details and the store pricing fallback.</>} />
    <div className="space-y-5">
      {loading ? <p role="status">Loading shop settings...</p> : <ShopForm shop={shop} saveShop={saveShop} loadError={error} />}
      <MarginPolicyEditor variant="panel" scope="store" label="Store fallback minimum gross margin" />
    </div>
  </div>;
}
