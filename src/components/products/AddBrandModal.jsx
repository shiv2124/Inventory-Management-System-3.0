import { useSuccessTimeout } from '../../hooks/useSuccessTimeout';
import { userErrorMessage } from '../../services/userErrorMessage.js';
import { finishAction } from '../../hooks/actionFeedback';
import Form from '../ui/Form';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
// src/components/modals/AddBrandModal.jsx
import { useState, useEffect, useRef } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import CustomSelect from '../common/CustomSelect';
import AddCategoryModal from './AddCategoryModal';
import { suggestedBrandCategoryIds } from '../../data/catalogPolicy';

const ORIGIN_OPTIONS = [
  { value: 'India', label: 'Domestic / Indian Brand' },
  { value: 'Imported', label: 'Imported / Global Brand' },
  { value: 'In-House Private Label', label: 'In-House / Store Brand (e.g. PulseStore Fresh)' },
];

export default function AddBrandModal({ isOpen, onClose, brandToEdit = null, onSuccess = null, initialName = '', presetCategoryId = '', onSaved }) {
  const { categories, products, addBrand, editBrand } = useData();
  const { currentUser, can } = useAuth();
  const modalRef = useRef(null);
  const nameRef = useRef(null);
  const categoryRef = useRef(null);
  const originRef = useRef(null);
  const submitRef = useRef(null);
  const [categoryDraft, setCategoryDraft] = useState(null);
  const [returnToCategories, setReturnToCategories] = useState(false);
  useModalFocusTrap(isOpen && categoryDraft === null, onClose, modalRef, returnToCategories ? categoryRef : nameRef);

  const isEditing = Boolean(brandToEdit && brandToEdit.id);

  const [name, setName] = useState('');
  const [origin, setOrigin] = useState('India');
  const [categoryIds, setCategoryIds] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useSuccessTimeout(success, () => setSuccess(''));
  const [isSubmitting, setIsSubmitting] = useState(false);

  const wasOpenRef = useRef(false);

  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- Initialize the form once when opened; live catalog updates must not overwrite the draft. */
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (brandToEdit) {
        setName(brandToEdit.name || '');
        setOrigin(brandToEdit.origin || 'India');
        setCategoryIds(suggestedBrandCategoryIds(brandToEdit, products, categories).slice(0, 3));
      } else {
        setName(initialName || '');
        setCategoryIds(presetCategoryId ? [presetCategoryId] : []);
        setOrigin('India');
      }
      setError('');
      setSuccess('');
      setReturnToCategories(false);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, brandToEdit, initialName, presetCategoryId]);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    setError('');
    setSuccess('');

    if (!name.trim()) {
      setError('Please provide a brand name.');
      nameRef.current?.focus();
      return;
    }

    if (!categoryIds.length) { setError('Select at least one category for this brand.'); categoryRef.current?.focus(); return; }

    setIsSubmitting(true);
    try {
      const res = isEditing
        ? await editBrand(brandToEdit.id, {
            name: name.trim(),
            categoryId: categoryIds[0],
            categoryIds,
            origin: origin.trim() || 'India'
          })
        : await addBrand(
            {
              name: name.trim(),
              categoryId: categoryIds[0],
              categoryIds,
              origin: origin.trim() || 'India'
            },
            currentUser
          );

      if (res.success) {
        setIsSubmitting(false);
        finishAction({ message: res.message, onClose, onSaved, onSuccess, item: res.item });
        return;
      } else {
        setError(res.message || 'Failed to save brand.');
        requestAnimationFrame(() => nameRef.current?.focus());
        setIsSubmitting(false);
      }
    } catch (err) {
      setError(userErrorMessage(err, 'An unexpected error occurred.'));
      setIsSubmitting(false);
    }
  }

  return (
    <>
    <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div ref={modalRef} className="bg-white rounded-2xl max-w-md max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col w-full px-6 pt-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">

        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg font-bold">{"\n              "}<Icon name="tag" />{"\n            "}</div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isEditing ? `Edit Brand: ${brandToEdit.name}` : 'Add New Brand / Manufacturer'}
              </h3>
              <p className="text-xs text-slate-500">
                Register brand labels (e.g. Amul, Tata, Nestle, Britannia, Store Fresh)
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        {/* Form */}
        <Form onSubmit={handleSubmit} className="modal-entry-form -mx-6 pt-4 space-y-4">
        {/* Notifications */}
        {error && (
          <div role="alert" className="form-validation-error feedback-error">{"\n            "}<Icon name="alert" />{" "}{error}
          </div>
        )}

        {success && (
          <div role="status" className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium">{"\n            "}<Icon name="check" />{" "}{success}
          </div>
        )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Brand Name <span className="text-rose-500">*</span>
            </label>
            <Input maxLength={50}
              ref={nameRef}
              type="text"
              placeholder="e.g. Amul, Tata, Britannia, Parle, Fortune"
              value={name}
              onChange={e => { setName(e.target.value); setError(''); }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  categoryRef.current?.focus();
                }
              }}
              className="w-full placeholder:text-slate-400"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Categories <span className="text-rose-500">*</span></label>
            <CustomSelect ref={categoryRef} searchable multiple menuPlacement="floating" ariaLabel="Brand categories"
              value={categoryIds} onChange={val => { if (val.length <= 3) setCategoryIds(val); else setError('Select up to 3 categories.'); }}
              selectionLabel={categoryIds.map(id => categories.find(c => c.id === id)?.name).filter(Boolean).join(', ')}
              onSelectAndNext={() => originRef.current?.focus()}
              placeholder="Select categories..."
              createLabel={categoryIds.length < 3 && (can('categories_create') || can('categories_propose')) ? 'Create category' : ''}
              createWhenNoMatch
              onCreateCustom={setCategoryDraft}
              options={categories.filter(c => !c.parentId && c.status !== 'REJECTED').map(c => ({
                value: c.id, label: c.name + (c.status === 'PENDING_APPROVAL' ? ' (Pending Approval)' : '')
              }))} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Brand Origin
            </label>
            <CustomSelect
              ref={originRef}
              menuPlacement="floating"
              value={origin}
              onChange={val => setOrigin(val)}
              onSelectAndNext={() => submitRef.current?.focus()}
              options={ORIGIN_OPTIONS}
            />
          </div>

          {/* Actions */}
          <div className="sticky-form-actions flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            
            <button
              ref={submitRef}
              type="submit"
              disabled={isSubmitting}
              className={`button-primary ${isSubmitting ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              {isSubmitting
                ? 'Saving...'
                : (isEditing ? 'Save Brand Changes' : (can('brands_create') ? '+ Save Brand' : '+ Propose Brand'))}
            </button>
          </div>
        </Form>
      </div>
    </div>
    </ModalPortal>
    <AddCategoryModal
      isOpen={categoryDraft !== null}
      initialName={categoryDraft || ''}
      onClose={() => { setReturnToCategories(true); setCategoryDraft(null); }}
      onSuccess={category => {
        if (category?.id) setCategoryIds(previous => [...new Set([...previous, category.id])].slice(0, 3));
        setCategoryDraft(null);
      }}
    />
    </>
  );
}
