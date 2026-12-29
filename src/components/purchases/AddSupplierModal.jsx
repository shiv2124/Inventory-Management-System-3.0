import { useSuccessTimeout } from '../../hooks/useSuccessTimeout';
import { userErrorMessage } from '../../services/userErrorMessage.js';
import { finishAction } from '../../hooks/actionFeedback';
import { validateEmail } from '../../utils/validation';
import Form from '../ui/Form';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import Button from '../ui/Button';
import Select from '../ui/Select';
import CustomSelect from '../common/CustomSelect';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
// src/components/purchases/AddSupplierModal.jsx
import { useState, useEffect, useLayoutEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import { useData } from '../../context/DataContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { COUNTRY_PHONE_CODES } from '../../data/countryPhoneCodes';
import { duplicateIssue } from '../../data/duplicatePolicy';
import { supplierProductIds, supplierProductMetadata } from '../../utils/supplierProducts';
import SupplierProductSelection from './SupplierProductSelection';

const DEFAULT_PAYMENT_TERMS = [
  { value: 'Cash on Delivery', label: 'Cash on Delivery (Immediate)' },
  { value: 'Net 7 Days', label: 'Net 7 Days Credit' },
  { value: 'Net 15 Days', label: 'Net 15 Days Credit (Standard)' },
  { value: 'Net 30 Days', label: 'Net 30 Days Credit (Wholesale)' },
  { value: 'Net 60 Days', label: 'Net 60 Days Credit' },
  { value: 'Advance Payment', label: '100% Advance Payment' }
];

const CODES_BY_LENGTH = [...COUNTRY_PHONE_CODES].sort((a, b) => b.code.length - a.code.length);

const EMAIL_REGEX = {test:email=>validateEmail(email).isValid};

function parseStoredPhone(rawPhone) {
  const cleaned = (rawPhone || '').trim();
  if (!cleaned) return { iso: 'IN', countryCode: '+91', digits: '' };
  const matched = CODES_BY_LENGTH.find(c => cleaned.startsWith(c.code));
  if (matched) {
    const restDigits = cleaned.slice(matched.code.length).replace(/\D/g, '').slice(0, matched.max);
    return { iso: matched.iso, countryCode: matched.code, digits: restDigits };
  }
  const digitsOnly = cleaned.replace(/\D/g, '').slice(0, 10);
  return { iso: 'IN', countryCode: '+91', digits: digitsOnly };
}

function makeRoomForCountryMenu(field) {
  let scroller = field?.parentElement;
  while (scroller && scroller !== document.body) {
    if (/(auto|scroll)/.test(window.getComputedStyle(scroller).overflowY) &&
        scroller.scrollHeight > scroller.clientHeight) break;
    scroller = scroller.parentElement;
  }
  if (field && scroller && scroller !== document.body) {
    const bounds = scroller.getBoundingClientRect();
    const available = Math.min(bounds.bottom, window.innerHeight) - field.getBoundingClientRect().bottom;
    if (available < 244) scroller.scrollTop += 244 - available;
  }
}

export function CountryCodePicker({ selectedCountry, onSelect, inputRef, disabled = false, className = '' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [menuStyle, setMenuStyle] = useState(null);
  const wrapper = useRef(null), list = useRef(null);
  const listId = useId();
  const q = query.toLowerCase().trim();
  const digits = q.replace(/[^0-9]/g, '');
  const matches = COUNTRY_PHONE_CODES.filter(country => !q ||
    country.name.toLowerCase().includes(q) || country.iso.toLowerCase().includes(q) ||
    (digits && /^[+0-9 -]+$/.test(q) && country.code.replace(/[^0-9]/g, '').includes(digits)));
  const active = Math.min(highlight, Math.max(0, matches.length - 1));
  function close() { setOpen(false); setQuery(''); setHighlight(0); }
  function choose(country) { if (!country) return; close(); onSelect(country); }
  function keyDown(event) {
    if (event.isComposing) return;
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'Tab') close();
    else if (event.key === 'Enter' || event.key === ' ' && !open) {
      event.preventDefault(); event.stopPropagation();
      if (!open) { setQuery(''); setHighlight(0); setOpen(true); }
      else choose(matches[active]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { setOpen(true); setQuery(''); setHighlight(0); }
      else if (matches.length) setHighlight((active + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
    } else if (event.key === 'Backspace') {
      event.preventDefault(); setQuery(value => value.slice(0, -1)); setHighlight(0); setOpen(true);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault(); setQuery(value => (open ? value : '') + event.key); setHighlight(0); setOpen(true);
    }
  }
  useEffect(() => {
    if (!open) return;
    function outside(event) { if (!wrapper.current?.contains(event.target) && !list.current?.contains(event.target)) { setOpen(false); setQuery(''); setHighlight(0); } }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    // Make room below the field in its scrolling page or dialog before placing the menu.
    makeRoomForCountryMenu(wrapper.current);
    function position() {
      const rect = wrapper.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      const width = Math.min(280, window.innerWidth - 24);
      const next = { position: 'fixed', zIndex: 110, width, left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
        top: rect.bottom + 4, maxHeight: Math.max(32, Math.min(240, below)) };
      const host = wrapper.current.closest('[data-modal-layer]') || document.body;
      const platform = Boolean(wrapper.current.closest('.sa-phone-field'));
      setMenuStyle(previous => previous && previous.host === host && previous.platform === platform &&
        Object.keys(next).every(key => previous.style[key] === next[key]) ? previous : { style: next, host, platform });
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => { window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true); };
  }, [open]);
  useEffect(() => {
    const menu = list.current, option = menu?.children[active];
    if (!open || !menu || !option) return;
    if (option.offsetTop < menu.scrollTop) menu.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > menu.scrollTop + menu.clientHeight)
      menu.scrollTop = option.offsetTop + option.offsetHeight - menu.clientHeight;
  }, [open, active, query, menuStyle]);
  return <div ref={wrapper} className={`relative shrink-0 ${className}`.trim()} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
    <button ref={inputRef} type="button" role="combobox" aria-label="Country code" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-activedescendant={open && matches.length ? listId + '-' + active : undefined}
      disabled={disabled} title={selectedCountry.name + ' (' + selectedCountry.code + ')'} onKeyDown={keyDown}
      onClick={() => { if (open) close(); else { setQuery(''); setHighlight(0); setOpen(true); } }}
      className={'dropdown-trigger h-full rounded-r-none whitespace-nowrap ' + (open ? 'dropdown-open' : '')}>
      {selectedCountry.iso} {selectedCountry.code}<span aria-hidden="true">?</span>
    </button>
    {open && menuStyle && createPortal(<div ref={list} id={listId} role="listbox" aria-label="Countries" className={'dropdown-menu py-0 ' + (menuStyle.platform ? 'sa-dropdown-menu' : '')} style={menuStyle.style}>
      {matches.map((country, index) => <button id={listId + '-' + index} key={country.iso + country.code} role="option" aria-selected={index === active} tabIndex={-1} type="button" title={country.name + ' ' + country.code}
        className={'dropdown-option h-9 ' + (index === active ? 'dropdown-option-highlighted' : '')}
        onMouseEnter={() => setHighlight(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(country)}>
        <span className="truncate">{country.name}</span><span className="shrink-0">{country.code}</span>
      </button>)}
      {!matches.length && <p role="status" className="p-3 text-xs text-slate-500">No matching countries</p>}
    </div>, menuStyle.host)}
  </div>;
}

function initialSupplier(supplier) {
  const phone = parseStoredPhone(supplier?.phone);
  return { name: supplier?.name || '', contactPerson: supplier?.contactPerson || '', phoneIso: phone.iso, phoneCountry: phone.countryCode, phoneDigits: phone.digits, email: supplier?.email || '', gstin: (supplier?.gstin || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15), address: supplier?.address || '', paymentTerms: supplier?.paymentTerms || 'Net 15 Days', categories: Array.isArray(supplier?.categories) ? supplier.categories : [], brands: Array.isArray(supplier?.brands) ? supplier.brands : [], status: supplier?.status || 'ACTIVE' };
}

export default function AddSupplierModal(props) {
  return props.isOpen ? <SupplierForm key={props.supplierToEdit?.id || 'new'} {...props} /> : null;
}

function SupplierForm({ onClose, supplierToEdit = null, onSaved }) {
  const { suppliers, addSupplier, editSupplier, categories, brands, products } = useData();
  const modalRef = useRef(null);
  const formRef = useRef(null);
  const formId = useId();
  const nameRef = useRef(null);
  const contactRef = useRef(null);
  const countryCodeRef = useRef(null);
  const phoneRef = useRef(null);
  const emailRef = useRef(null);
  const gstinRef = useRef(null);
  const paymentTermsRef = useRef(null);
  const customTermsRef = useRef(null);
  const setTermsRef = useRef(null);
  const addressRef = useRef(null);
  const productsRef = useRef(null);
  const submitBtnRef = useRef(null);

  useModalFocusTrap(true, onClose, modalRef, nameRef);

  useEffect(() => {
    const modal = modalRef.current;
    function handleWheel(event) {
      const form = formRef.current;
      if (!form || event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || !event.deltaY) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? form.clientHeight : 1);
      // Let a textarea/menu scroll its own content first. At its edge, continue in the form.
      for (let node = event.target; node && node !== form && node !== modal; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
          const canScroll = delta < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1;
          if (canScroll) return;
        }
      }
      event.preventDefault();
      form.scrollTop += delta;
    }
    modal?.addEventListener('wheel', handleWheel, { passive: false });
    return () => modal?.removeEventListener('wheel', handleWheel);
  }, []);

  const [formData, setFormData] = useState(() => ({ ...initialSupplier(supplierToEdit), productIds: supplierProductIds(supplierToEdit) }));

  const [otherTerms, setOtherTerms] = useState(() => Boolean(supplierToEdit?.paymentTerms &&
    !DEFAULT_PAYMENT_TERMS.some(term => term.value === supplierToEdit.paymentTerms)));
  const [customTerms, setCustomTerms] = useState(() =>
    DEFAULT_PAYMENT_TERMS.some(term => term.value === supplierToEdit?.paymentTerms) ? '' : supplierToEdit?.paymentTerms || '');
  const [editingTerms, setEditingTerms] = useState(false);

  useEffect(() => {
    if (editingTerms) customTermsRef.current?.focus();
  }, [editingTerms]);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useSuccessTimeout(success, () => setSuccess(''));
  const [isSubmitting, setIsSubmitting] = useState(false);




  const selectedCountry =
    COUNTRY_PHONE_CODES.find(c => c.iso === formData.phoneIso && c.code === formData.phoneCountry) ||
    COUNTRY_PHONE_CODES.find(c => c.code === formData.phoneCountry) ||
    COUNTRY_PHONE_CODES[0];

  function moveFocusOnEnter(e, nextRef) {
    if (e.key === 'Enter') {
      e.preventDefault();
      nextRef.current?.focus();
    }
  }

  function setPaymentTerms(value) {
    setOtherTerms(value === '__other__');
    setEditingTerms(value === '__other__');
    setFormData(prev => ({ ...prev, paymentTerms: value === '__other__' ? customTerms : value }));
  }

  function applyCustomTerms() {
    if (!customTerms.trim()) {
      setError('Enter custom payment terms.');
      customTermsRef.current?.focus();
      return;
    }
    setFormData(prev => ({ ...prev, paymentTerms: customTerms.trim() }));
    setError('');
    setEditingTerms(false);
    addressRef.current?.focus();
  }

  const paymentTermOptions = [...DEFAULT_PAYMENT_TERMS, { value: '__other__', label: otherTerms && !editingTerms && formData.paymentTerms ? `Others (${formData.paymentTerms})` : 'Others' }];

  function handleAddressKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      productsRef.current?.focus();
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');
    setSuccess('');

    if (otherTerms && (editingTerms || !customTerms.trim())) {
      setError('Set the custom payment terms before saving the supplier.');
      setEditingTerms(true);
      customTermsRef.current?.focus();
      return;
    }

    if (!formData.name.trim()) {
      setError('Supplier Company / Distributor Name is required.');
      nameRef.current?.focus();
      return;
    }

    const phoneDigits = formData.phoneDigits.trim();
    if (phoneDigits) {
      if (phoneDigits.length < selectedCountry.min || phoneDigits.length > selectedCountry.max) {
        const expectedLen =
          selectedCountry.min === selectedCountry.max
            ? `${selectedCountry.min} digits`
            : `${selectedCountry.min}–${selectedCountry.max} digits`;
        setError(`Mobile number for ${selectedCountry.code} must be exactly ${expectedLen}.`);
        phoneRef.current?.focus();
        return;
      }

    }

    const cleanEmail = formData.email.trim().toLowerCase();
    if (cleanEmail) {
      if (!EMAIL_REGEX.test(cleanEmail)) {
        setError('Please enter a valid email address (e.g. orders@supplier.com).');
        emailRef.current?.focus();
        return;
      }

    }

    const gstin = formData.gstin.trim().toUpperCase();
    if (gstin && gstin.length !== 15) {
      setError('GSTIN must contain exactly 15 characters.');
      gstinRef.current?.focus();
      return;
    }
    if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
      setError('The entered GSTIN is not in the proper format (e.g. 24AAACN1234F1Z5).');
      gstinRef.current?.focus();
      return;
    }
    const duplicate = duplicateIssue('suppliers', { ...formData, id: supplierToEdit?.id }, suppliers || []);
    if (duplicate) {
      setError(duplicate);
      const field = /gst/i.test(duplicate) ? gstinRef : /email/i.test(duplicate) ? emailRef
        : /phone|mobile/i.test(duplicate) ? phoneRef : nameRef;
      field.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim(),
        contactPerson: formData.contactPerson.trim(),
        phone: phoneDigits ? `${selectedCountry.code} ${phoneDigits}` : '',
        email: formData.email.trim(),
        gstin: formData.gstin.trim().toUpperCase(),
        address: formData.address.trim(),
        paymentTerms: otherTerms ? customTerms.trim() : formData.paymentTerms,
        ...supplierProductMetadata(formData.productIds, products || [], categories || [], brands || []),
        productIds: formData.productIds,
        status: formData.status
      };

      if (supplierToEdit) {
        const res = await editSupplier(supplierToEdit.id, payload);
        if (res.success) {
          finishAction({ message: 'Supplier profile updated successfully.', onClose, onSaved, item: res.item });
          return;
        } else {
          setError(res.message || 'Failed to update supplier.');
        }
      } else {
        const res = await addSupplier(payload);
        if (res.success) {
          finishAction({ message: 'Supplier added to directory successfully.', onClose, onSaved, item: res.item });
          return;
        } else {
          setError(res.message || 'Failed to add supplier.');
        }
      }
    } catch (err) {
      setError(userErrorMessage(err, 'An error occurred while saving the supplier.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div
        ref={modalRef}
        aria-busy={isSubmitting}
        className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/75 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-base">{"\n              "}<Icon name="cart" />{"\n            "}</div>
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                {supplierToEdit ? 'Edit Supplier Profile' : 'Add New Supplier / Distributor'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Manage distributor credentials, GSTIN, and credit terms for inventory purchases.
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        {/* Content Form */}
        <Form ref={formRef} id={formId} autoComplete="off" noValidate onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto flex-1 min-h-0 text-xs">
          {error && (
            <div role="alert" className="form-validation-error feedback-error">{"\n              "}<Icon name="alert" />{" "}{error}
            </div>
          )}
          {success && (
            <div role="status" className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">{"\n              "}<Icon name="check" />{" "}{success}
            </div>
          )}

          {/* Row 1: Company Name & Contact Person */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Company / Distributor Name <span className="text-rose-500">*</span>
              </label>
              <Input maxLength={100}
                ref={nameRef} required aria-label="Company / Distributor Name"
                type="text"
                autoFocus
                placeholder="e.g. Nestle India Distributors Ltd"
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                onKeyDown={e => moveFocusOnEnter(e, contactRef)}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Contact Person Name
              </label>
              <Input maxLength={60}
                ref={contactRef} required={!supplierToEdit} aria-label="Contact person name"
                type="text"
                placeholder="e.g. Rajesh Sharma (Area Sales Mgr)"
                value={formData.contactPerson}
                onChange={e => setFormData({ ...formData, contactPerson: e.target.value })}
                onKeyDown={e => moveFocusOnEnter(e, countryCodeRef)}
                className="w-full"
              />
            </div>
          </div>

          {/* Row 2: Country-wise Phone & Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Phone Number / Mobile{!supplierToEdit && <span className="text-rose-500"> *</span>}{' '}
                <span className="text-[10px] font-normal text-slate-400">
                  ({selectedCountry.min === selectedCountry.max ? `${selectedCountry.max}` : `${selectedCountry.min}–${selectedCountry.max}`} digits)
                </span>
              </label>
              <div className="flex rounded-lg border border-slate-300 focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500 bg-white">
                <CountryCodePicker
                  inputRef={countryCodeRef}
                  selectedCountry={selectedCountry}
                  disabled={isSubmitting}
                  onSelect={country => {
                    setFormData(prev => ({
                      ...prev,
                      phoneIso: country.iso,
                      phoneCountry: country.code,
                      phoneDigits: prev.phoneDigits.slice(0, country.max)
                    }));
                    setError('');
                    setTimeout(() => phoneRef.current?.focus(), 0);
                  }}
                />
                <input
                  ref={phoneRef} required={!supplierToEdit} aria-label="Mobile number"
                  type="tel"
                  inputMode="numeric"
                  maxLength={selectedCountry.max}
                  placeholder={'0'.repeat(selectedCountry.max).replace(/^0/, '9')}
                  value={formData.phoneDigits}
                  onChange={e => {
                    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, selectedCountry.max);
                    setFormData({ ...formData, phoneDigits: digitsOnly });
                    setError('');
                  }}
                  onKeyDown={e => moveFocusOnEnter(e, emailRef)}
                  className="flex-1 min-w-0 px-3 py-2 text-xs text-slate-900 focus:outline-none bg-white rounded-r-lg font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Email Address (For PO Dispatch)
              </label>
              <Input maxLength={150}
                ref={emailRef}
                type="email"
                placeholder="orders@nestle-distributors.in"
                value={formData.email}
                onChange={e => {
                  setFormData({ ...formData, email: e.target.value });
                  setError('');
                }}
                onKeyDown={e => moveFocusOnEnter(e, gstinRef)}
                className="w-full"
              />
            </div>
          </div>

          {/* Row 3: GSTIN & Payment Terms */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                GSTIN / Tax ID (15 Characters)
              </label>
              <Input
                ref={gstinRef} required={!supplierToEdit} aria-label="GSTIN"
                type="text"
                maxLength={15}
                placeholder="e.g. 24AAACN1234F1Z5"
                value={formData.gstin}
                onChange={e => {
                  const clean = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
                  setFormData({ ...formData, gstin: clean });
                  setError('');
                }}
                onKeyDown={e => moveFocusOnEnter(e, paymentTermsRef)}
                className="w-full uppercase font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Payment & Credit Terms
              </label>
              <CustomSelect
                ref={paymentTermsRef}
                searchable
                menuPlacement="floating"
                searchMaxLength={60}
                ariaLabel="Payment & Credit Terms"
                placeholder="Search payment terms"
                options={paymentTermOptions}
                value={otherTerms ? '__other__' : formData.paymentTerms}
                onChange={setPaymentTerms}
                createLabel="Others"
                createWhenNoMatch
                onCreateCustom={value => {
                  setCustomTerms(value);
                  setOtherTerms(true);
                  setEditingTerms(true);
                  window.setTimeout(() => customTermsRef.current?.focus(), 0);
                }}
                onSelectAndNext={value => {
                  if (value === '__other__') customTermsRef.current?.focus();
                  else addressRef.current?.focus();
                }}
              />
              {editingTerms && <div className="mt-2 flex items-center gap-2">
                <Input
                  ref={customTermsRef}
                  aria-label="Custom payment terms"
                  maxLength={60}
                  placeholder="e.g. Net 45 Days or 50% Advance"
                  value={customTerms}
                  onChange={event => { setCustomTerms(event.target.value); setError(''); }}
                  onKeyDown={event => {
                    if (event.key === 'Enter' && !event.isComposing) {
                      event.preventDefault();
                      event.stopPropagation();
                      setTermsRef.current?.focus();
                    }
                  }}
                  className="w-full"
                />
                <Button ref={setTermsRef} type="button" onClick={applyCustomTerms}>Set</Button>
              </div>}
            </div>
          </div>

          {/* Row 4: Physical Address */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-slate-700 font-semibold">
                Godown / Warehouse Address
              </label>
            </div>
            <Input as="textarea"
              ref={addressRef}
              name="supplier-address-manual-entry"
              autoComplete="new-password"
              rows={3}
              maxLength={250}
              placeholder="e.g. Plot 42, GIDC Industrial Estate, Sector 25, Gandhinagar, Gujarat"
              value={formData.address}
              onChange={e => setFormData({ ...formData, address: e.target.value })}
              onKeyDown={handleAddressKeyDown}
              className="w-full h-20 min-h-20 max-h-24 overflow-y-auto resize-y"
            />
          </div>

          <SupplierProductSelection products={products || []} brands={brands || []} categories={categories || []}
            selectedIds={formData.productIds} onChange={productIds => setFormData(previous => ({ ...previous, productIds }))}
            inputRef={productsRef} disabled={isSubmitting} onMoveToSubmit={() => submitBtnRef.current?.focus()} />

          {/* Row 6: Active Status */}
          <div className="pt-1 flex items-center justify-between border-t border-slate-100">
            <div>
              <span className="font-semibold text-slate-800">Supplier Account Status</span>
              <p className="text-[11px] text-slate-400">
                Inactive suppliers cannot be selected when creating new Purchase Orders.
              </p>
            </div>
            <Select
              value={formData.status}
              onSelectAndNext={() => submitBtnRef.current?.focus()}
              onChange={e => setFormData({ ...formData, status: e.target.value })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                formData.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Deactivated</option>
            </Select>
          </div>

        </Form>
          {/* Keep the primary action visible, matching the PO popup. */}
          <div className="px-6 py-4 flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/75 shrink-0">
            
            <Button
              ref={submitBtnRef}
              type="submit"
              form={formId}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : (supplierToEdit ? 'Save Changes' : '+ Add Supplier')}
            </Button>
          </div>
      </div>
    </div>
    </ModalPortal>
  );
}
