import { userErrorMessage } from '../../services/userErrorMessage.js';
import { finishAction } from '../../hooks/actionFeedback';
import Form from '../ui/Form';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
// src/components/modals/AddCategoryModal.jsx
import { useState, useEffect, useRef } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import CustomSelect from '../common/CustomSelect';

export default function AddCategoryModal({
  isOpen,
  onClose,
  presetParentId = null,
  forceSubCategory = false,
  categoryToEdit = null,
  onSuccess = null,
  onSaved,
  initialName = '',
}) {
  const { categories, addCategory, editCategory } = useData();
  const { currentUser, can } = useAuth();
  const modalRef = useRef(null);
  const deptSelectRef = useRef(null);
  const nameRef = useRef(null);
  const submitRef = useRef(null);
  const [isNestedDeptOpen, setIsNestedDeptOpen] = useState(false);
  const [nestedDeptInitialName, setNestedDeptInitialName] = useState('');
  const [returnToName, setReturnToName] = useState(false);

  const isEditing = Boolean(categoryToEdit && categoryToEdit.id);
  const isCreatingSubCategory = forceSubCategory || Boolean(presetParentId) || Boolean(categoryToEdit?.parentId);
  useModalFocusTrap(
    isOpen && !isNestedDeptOpen,
    onClose,
    modalRef,
    returnToName
      ? nameRef
      : isCreatingSubCategory
      ? deptSelectRef
      : nameRef
  );

  const [name, setName] = useState('');
  const [parentId, setParentId] = useState(presetParentId || '');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filter root categories (where parentId is null)
  const departments = categories.filter(c => !c.parentId);

  const wasOpenRef = useRef(false);

  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- Initialize the form once when opened; live category updates must not overwrite the draft. */
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (categoryToEdit) {
        setName(categoryToEdit.name || '');
        setParentId(categoryToEdit.parentId || '');
      } else {
        setName(initialName || '');
        setParentId(presetParentId || (forceSubCategory && departments.length > 0 ? departments[0].id : ''));
      }
      setError('');
      setSuccess('');
      setReturnToName(false);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, presetParentId, forceSubCategory, categoryToEdit, initialName]);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  useEffect(() => {
    if (!success) return;
    modalRef.current?.querySelector('.modal-entry-body')?.scrollTo({top:0});
    const timer = setTimeout(() => setSuccess(''), 4000);
    return () => clearTimeout(timer);
  }, [success]);
  if (!isOpen) return null;

  function handleNameKeyDown(event) {
    if (event.key !== 'Enter' || event.nativeEvent?.isComposing) return;
    event.preventDefault();
    if (isSubmitting) return;
    if (!name.trim()) {
      setError('Please enter a name.');
      return;
    }
    if (isCreatingSubCategory && !parentId) {
      setError('Please select a parent Category for this sub-category.');
      deptSelectRef.current?.focus();
      return;
    }
    setError('');
    submitRef.current?.focus();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    setError('');
    setSuccess('');

    if (!name.trim()) {
      setError('Please enter a name.');
      nameRef.current?.focus();
      return;
    }

    if (isCreatingSubCategory && !parentId) {
      setError('Please select a parent Category for this sub-category.');
      deptSelectRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const res = isEditing
        ? await editCategory(categoryToEdit.id, {
            name: name.trim(),
            parentId: isCreatingSubCategory && parentId ? String(parentId) : null
          })
        : await addCategory(
            {
              name: name.trim(),
              parentId: isCreatingSubCategory && parentId ? String(parentId) : null
            },
            currentUser
          );

      if (res.success) {
        setIsSubmitting(false);
        finishAction({ message: res.message, onClose, onSaved, onSuccess, item: res.item });
        return;
      } else {
        setError(res.message || 'Failed to save category.');
        setIsSubmitting(false);
        nameRef.current?.focus();
      }
    } catch (err) {
      setError(userErrorMessage(err, 'An unexpected error occurred.'));
      setIsSubmitting(false);
    }
  }

  return (
    <ModalPortal onClose={onClose}>
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div ref={modalRef} className="bg-white rounded-2xl max-w-md max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col w-full px-6 pt-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">

        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg font-bold">
              {isCreatingSubCategory ? <><Icon name="folder-tree" /></> : <><Icon name="grid" /></>}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isEditing
                  ? isCreatingSubCategory
                    ? `Edit Sub-Category: ${categoryToEdit.name}`
                    : `Edit Category: ${categoryToEdit.name}`
                  : isCreatingSubCategory
                  ? 'Add Sub-Category'
                  : 'Add Category (Main Category)'}
              </h3>
              <p className="text-xs text-slate-500">
                {isCreatingSubCategory
                  ? 'Organize items under a parent category (e.g. Milk under Dairy)'
                  : 'Root category for store aisles (e.g. Dairy, Grocery, Snacks)'}
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        {/* Form */}
        <Form onSubmit={handleSubmit} className="modal-entry-form -mx-6 pt-4 space-y-4">
        {/* Notifications */}
        {error && (
          <div role="alert" className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">{"\n            "}<Icon name="alert" />{" "}{error}
          </div>
        )}

        {success && (
          <div role="status" className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium">{"\n            "}<Icon name="check" />{" "}{success}
          </div>
        )}

          {/* Category Selector (ONLY shown when adding/editing a Sub-Category) */}
          {isCreatingSubCategory && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Parent Category <span className="text-rose-500">*</span>
              </label>
              <CustomSelect
                ref={deptSelectRef} required ariaLabel="Parent category"
                menuPlacement="floating"
                searchable
                value={parentId}
                onChange={val => { setParentId(val); setError(''); }}
                onSelectAndNext={() => nameRef.current?.focus()}
                options={departments.map(dept => ({
                  value: dept.id,
                  label: `${dept.name}`
                }))}
                placeholder="Select Parent Category..."
                createLabel={(can('categories_create') || can('categories_propose')) ? 'Create Custom Category' : ''}
                onCreateCustom={typedName => {
                  setNestedDeptInitialName(typedName || '');
                  setIsNestedDeptOpen(true);
                }}
              />
            </div>
          )}

          {/* Name Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {isCreatingSubCategory ? 'Sub-Category Name' : 'Category Name'}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <Input maxLength={50}
              ref={nameRef}
              type="text"
              placeholder={isCreatingSubCategory ? 'e.g. Fresh Milk, Paneer, Butter' : 'e.g. Dairy & Refrigerated, Grocery, Beverages'}
              value={name}
              onChange={e => { setName(e.target.value); setError(''); }}
              onKeyDown={handleNameKeyDown}
              className="w-full placeholder:text-slate-400"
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
                : isEditing
                ? 'Save Changes'
                : `+ Save ${isCreatingSubCategory ? 'Sub-Category' : 'Category'}`}
            </button>
          </div>
        </Form>

      </div>
    </div>

    {isNestedDeptOpen && (
      <AddCategoryModal
        isOpen={isNestedDeptOpen}
        onClose={() => setIsNestedDeptOpen(false)}
        forceSubCategory={false}
        initialName={nestedDeptInitialName}
        onSuccess={newDept => {
          setSuccess('Category added and selected.');
          if (newDept?.id) {
            setParentId(newDept.id);
          }
          setReturnToName(true);
        }}
      />
    )}
    </>
    </ModalPortal>
  );
}
