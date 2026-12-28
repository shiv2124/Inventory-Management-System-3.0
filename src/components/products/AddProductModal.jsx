import { userErrorMessage } from '../../services/userErrorMessage.js';
import { brandCategoryIds } from '../../data/catalogPolicy';
import { finishAction } from '../../hooks/actionFeedback';
import Form from '../ui/Form';
import NumberInput from '../ui/NumberInput';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
// src/components/modals/AddProductModal.jsx
import { useState, useEffect, useRef } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import CustomSelect from '../common/CustomSelect';
import AddCategoryModal from './AddCategoryModal';
import AddBrandModal from './AddBrandModal';
import { editableStockRotation, STOCK_ROTATIONS } from '../../services/stockRotation';

const UNIT_OPTIONS = [
  { value: 'pcs', label: 'Pieces (pcs)' },
  { value: 'kg', label: 'Kilogram (kg)' },
  { value: 'gm', label: 'Gram (gm)' },
  { value: 'litre', label: 'Litre (L)' },
  { value: 'ml', label: 'Millilitre (ml)' },
  { value: 'pack', label: 'Pack / Packet' },
  { value: 'box', label: 'Box / Carton' },
];

const GST_OPTIONS = [
  { value: 0, label: '0% (Exempt / Grains)' },
  { value: 5, label: '5% (Dairy & Staples)' },
  { value: 12, label: '12% (Packaged Food)' },
  { value: 18, label: '18% (Personal Care)' },
  { value: 28, label: '28% (Luxury / Aerated)' },
];

const ROTATION_OPTIONS = [
  { value: 'FIFO', label: 'FIFO (First In, First Out) [Recommended]' },
  { value: 'FEFO', label: 'FEFO (First Expired, First Out) [Perishables]' },
];

const INITIAL_FORM_STATE = {
  name: '',
  departmentId: '',
  subCategoryId: '',
  brand: '',
  barcode: '',
  sku: '',
  unit: 'pcs',
  purchasePrice: '',
  mrp: '',
  sellingPrice: '',
  gstPercent: 5,
  returnable: false,
  stockRotation: 'FIFO',
  stockQuantity: '0',
  reorderLevel: '10'
};

export default function AddProductModal({ isOpen, onClose, productToEdit = null, onSaved }) {
  const { products = [], categories, brands, addProduct, editProduct } = useData();
  const { currentUser, can } = useAuth();
  const modalRef = useRef(null);
  const nameRef = useRef(null);
  const deptRef = useRef(null);
  const subCatRef = useRef(null);
  const brandRef = useRef(null);
  const barcodeRef = useRef(null);
  const skuRef = useRef(null);
  const unitRef = useRef(null);
  const gstRef = useRef(null);
  const reorderLevelRef = useRef(null);
  const stockRotationRef = useRef(null);
  const nonReturnableRef = useRef(null);
  const submitBtnRef = useRef(null);

  // Primary Form State (Preserved when opening nested sub-modals!)
  const [formData, setFormData] = useState(INITIAL_FORM_STATE);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sub-modal triggers for on-the-fly creation
  const [isAddDeptOpen, setIsAddDeptOpen] = useState(false);
  const [isAddSubCatOpen, setIsAddSubCatOpen] = useState(false);
  const [isAddBrandOpen, setIsAddBrandOpen] = useState(false);
  const [catalogInitialName, setCatalogInitialName] = useState('');
  const [returnFocusTarget, setReturnFocusTarget] = useState(null);

  const returnFocusRefMap = {
    dept: deptRef,
    subCat: subCatRef,
    brand: brandRef,
    barcode: barcodeRef,
  };
  const effectiveInitialFocusRef = returnFocusRefMap[returnFocusTarget] || nameRef;

  const isChildModalOpen = isAddDeptOpen || isAddSubCatOpen || isAddBrandOpen;
  useModalFocusTrap(isOpen && !isChildModalOpen, onClose, modalRef, effectiveInitialFocusRef);

  const isEditing = Boolean(productToEdit && productToEdit.id);
  const canEditDetails = !isEditing || can('products_edit');
  const canViewCostField = !isEditing || can('products_view_cost');
  const canCreateCategory = can('categories_create') || can('categories_propose');
  const canCreateSubCategory = can('subcategories_create') || can('subcategories_propose');
  const canCreateBrand = can('brands_create') || can('brands_propose');

  // Departments (Root categories where parentId is null)
  const departments = categories.filter(c => !c.parentId);

  // Sub-categories filtered by selected Department
  const availableSubCategories = categories.filter(c =>
    formData.departmentId && c.parentId === formData.departmentId
  );

  const availableBrands = brands.filter(b => brandCategoryIds(b).includes(formData.departmentId) && b.status !== 'REJECTED');

  // Track open state so we ONLY reset/populate when the modal transitions from closed -> open
  const wasOpenRef = useRef(false);

  // Pre-fill when editing, or reset when opening clean
  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- Initialize the form once when opened; live catalog updates must not overwrite the draft. */
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setReturnFocusTarget(null);
      if (productToEdit) {
        // Find if categoryId belongs to a sub-category or department
        const cat = categories.find(c => c.id === productToEdit.categoryId);
        const deptId = cat?.parentId || cat?.id || '';
        const subCatId = cat?.parentId ? cat.id : '';

        setFormData({
          name: productToEdit.name || '',
          departmentId: deptId,
          subCategoryId: subCatId,
          brand: productToEdit.brand || '',
          barcode: productToEdit.barcode || '',
          sku: productToEdit.sku || '',
          unit: productToEdit.unit || 'pcs',
          purchasePrice: productToEdit.purchasePrice !== undefined ? String(productToEdit.purchasePrice) : '',
          mrp: Number(productToEdit.mrp) > 0 ? String(productToEdit.mrp) : '',
          sellingPrice: productToEdit.sellingPrice !== undefined ? String(productToEdit.sellingPrice) : '',
          gstPercent: productToEdit.gstPercent !== undefined ? productToEdit.gstPercent : 5,
          returnable: productToEdit.returnable !== undefined ? productToEdit.returnable : false,
          stockRotation: editableStockRotation(productToEdit.stockRotation),
          stockQuantity: productToEdit.stockQuantity !== undefined ? String(productToEdit.stockQuantity) : '0',
          reorderLevel: productToEdit.reorderLevel !== undefined ? String(productToEdit.reorderLevel) : '10'
        });
      } else {
        // Reset to completely blank so fresh entry starts clean
        setFormData(INITIAL_FORM_STATE);
      }
      setError('');
      setSuccess('');
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, productToEdit]);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  useEffect(() => {
    if (!success) return;
    modalRef.current?.querySelector('.modal-entry-body')?.scrollTo({top:0,behavior:'smooth'});
    const timer = setTimeout(() => setSuccess(''), 4000);
    return () => clearTimeout(timer);
  }, [success]);
  if (!isOpen) return null;

  // Generic Field Updater
  function updateField(key, value) {
    setFormData(prev => ({ ...prev, [key]: value }));
    setError('');
  }

  function handleNumberWheel(e, field, min = 0) {
    if (document.activeElement !== e.currentTarget) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1 : -1;
    const current = parseFloat(formData[field]) || 0;
    const next = Math.max(min, current + delta);
    updateField(field, String(next));
  }

  // Form Submit Handler
  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    setError('');
    setSuccess('');

    // Validations
    if (!formData.name.trim()) {
      setError('Please enter a Product Name.');
      nameRef.current?.focus();
      return;
    }

    if (!formData.departmentId) {
      setError('Please select or add a Category for this product.');
      deptRef.current?.focus();
      return;
    }
    if (canEditDetails && !formData.sku.trim()) {
      setError('Please enter an SKU code.');
      skuRef.current?.focus();
      return;
    }
    if (canEditDetails && !STOCK_ROTATIONS.includes(formData.stockRotation)) {
      setError('Select FIFO or FEFO for stock rotation.');
      stockRotationRef.current?.focus();
      return;
    }



    // Duplicate barcode validation
    if (formData.barcode.trim()) {
      const isBarcodeTaken = products.some(p =>
        (!isEditing || p.id !== productToEdit.id) &&
        p.barcode &&
        p.barcode.trim() === formData.barcode.trim()
      );
      if (isBarcodeTaken) {
        setError(`Barcode "${formData.barcode.trim()}" is already assigned to another product.`);
        barcodeRef.current?.focus();
        return;
      }
    }

    // Duplicate SKU validation
    if (formData.sku.trim()) {
      const isSkuTaken = products.some(p =>
        (!isEditing || p.id !== productToEdit.id) &&
        p.sku &&
        p.sku.trim().toLowerCase() === formData.sku.trim().toLowerCase()
      );
      if (isSkuTaken) {
        setError(`SKU "${formData.sku.trim()}" is already assigned to another product.`);
        skuRef.current?.focus();
        return;
      }
    }

    // Determine target category ID: Use sub-category if selected, else department
    const finalCategoryId = formData.subCategoryId || formData.departmentId;

    const payload = {
      name: formData.name.trim(),
      brand: formData.brand.trim() || 'Store Brand',
      categoryId: finalCategoryId,
      departmentId: formData.departmentId,
      subCategoryId: formData.subCategoryId || null,
      barcode: formData.barcode.trim(),
      sku: formData.sku.trim(),
      unit: formData.unit,
      purchasePrice: 0,
      mrp: 0,
      sellingPrice: 0,
      gstPercent: Number(formData.gstPercent),
      marginPercent: 0,
      returnable: Boolean(formData.returnable),
      stockRotation: formData.stockRotation,
      stockQuantity: 0,
      reorderLevel: formData.reorderLevel === '' ? 10 : Number(formData.reorderLevel)
    };

    setIsSubmitting(true);
    try {
      if (isEditing) {
        // Exclude stockQuantity on edit so stock changes only happen via stock movements
        const editablePayload = { ...payload };
        delete editablePayload.stockQuantity;
        delete editablePayload.sellingPrice;
        delete editablePayload.mrp;
        delete editablePayload.purchasePrice;
        delete editablePayload.marginPercent;
        if (!canViewCostField) {
          delete editablePayload.purchasePrice;
          delete editablePayload.marginPercent;
        }
        const res = await editProduct(productToEdit.id, editablePayload);
        if (res?.success) {
          setIsSubmitting(false);
        finishAction({ message: `Product "${payload.name}" updated successfully.`, onClose, onSaved, item: res.item });
          return;
        } else {
          setError(res?.message || 'Failed to update product.');
          setIsSubmitting(false);
        }
      } else {
        const res = await addProduct(payload, currentUser);
        if (res?.success) {
          setIsSubmitting(false);
        finishAction({ message: res.message?.toLowerCase().includes('approval') ? res.message : `Product "${payload.name}" created successfully.`, onClose, onSaved, item: res.item });
          return;
        } else {
          setError(res?.message || 'Failed to add product.');
          setIsSubmitting(false);
        }
      }
    } catch (err) {
      setError(userErrorMessage(err, 'An unexpected error occurred.'));
      setIsSubmitting(false);
    }
  }

  return (
    <ModalPortal onClose={onClose}>
    <>
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-hidden">
        <div ref={modalRef} className="bg-white rounded-2xl max-w-2xl w-full px-6 pt-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150 max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col">

          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-xl font-bold">{"\n                "}<Icon name="package" />{"\n              "}</div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {isEditing ? 'Edit Supermarket Product' : 'Add New Supermarket Item'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isEditing
                    ? 'Update prices, barcode, margins, and stock parameters'
                    : 'Register an item with categories, brand, barcode, and tax details'}
                </p>
              </div>
            </div>
            <ModalCloseButton onClick={() => {
                setFormData(INITIAL_FORM_STATE);
                onClose();
              }} />
          </div>

          {/* Scrollable Form Body */}
          <Form onSubmit={handleSubmit} className="modal-entry-form -mx-6 pt-4 space-y-4 text-xs">
          {/* Notifications */}
          {error && (
            <div role="alert" className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium shrink-0">{"\n              "}<Icon name="alert" />{" "}{error}
            </div>
          )}

          {success && (
            <div role="status" className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium shrink-0">{"\n              "}<Icon name="check" />{" "}{success}
            </div>
          )}

            {/* 1. BASIC IDENTITY */}
            <div className="p-4 bg-slate-50/70 border border-slate-200/70 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">1. Product Identity</h4>
                {!canEditDetails && (
                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">{"\n                    "}<Icon name="lock" />{" Details Locked (Requires products_edit)\n                  "}</span>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Product Name <span className="text-rose-500">*</span>
                </label>
                <Input maxLength={100}
                  ref={nameRef}
                  required
                  type="text"
                  disabled={!canEditDetails}
                  placeholder="e.g. Amul Taaza Toned Milk 1L, Tata Salt 1kg, Royal Basmati Rice"
                  value={formData.name}
                  onChange={e => updateField('name', e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      deptRef.current?.focus();
                    }
                  }}
                  className="w-full disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>

              {/* Department, Sub-Category & Brand (With inline Quick-Create Buttons!) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">

                {/* Category Select */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">Category <span className="text-rose-500">*</span></label>
                    {canEditDetails && canCreateCategory && (
                      <button
                        type="button"
                        onClick={() => setIsAddDeptOpen(true)}
                        className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                      >
                        + New
                      </button>
                    )}
                  </div>
                  <CustomSelect
                    ref={deptRef} required={canEditDetails}
                    searchable menuPlacement="floating" ariaLabel="Category"
                    disabled={!canEditDetails}
                    value={formData.departmentId}
                    onChange={val => {
                      updateField('departmentId', val);
                      updateField('subCategoryId', '');
                      updateField('brand', '');
                    }}
                    onSelectAndNext={() => subCatRef.current?.focus()}
                    options={departments.map(d => ({
                      value: d.id,
                      label: `${d.name}${d.status === 'PENDING_APPROVAL' ? ' (Pending Approval)' : ''}`
                    }))}
                    placeholder="Select Category..."
                    createLabel={canEditDetails && canCreateCategory ? 'Create Custom Category' : ''}
                    onCreateCustom={name => { setCatalogInitialName(name || ''); setIsAddDeptOpen(true); }}
                  />
                </div>

                {/* Sub-Category Select */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">Sub-Category</label>
                    {canEditDetails && canCreateSubCategory && (
                      <button
                        type="button"
                        onClick={() => setIsAddSubCatOpen(true)}
                        className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                      >
                        + New
                      </button>
                    )}
                  </div>
                  <CustomSelect
                    ref={subCatRef}
                    searchable menuPlacement="floating" ariaLabel="Sub-Category"
                    value={formData.subCategoryId}
                    onChange={val => updateField('subCategoryId', val)}
                    onSelectAndNext={() => brandRef.current?.focus()}
                    disabled={!canEditDetails || !formData.departmentId}
                    disabledPlaceholder={!canEditDetails ? 'Locked' : 'Pick Category First'}
                    placeholder="Select Sub-Category..."
                    options={[...availableSubCategories.map(s => ({
                      value: s.id,
                      label: `${s.name}${s.status === 'PENDING_APPROVAL' ? ' (Pending Approval)' : ''}`
                    })), { value: '', label: 'No sub-category' }]}
                    createLabel={canEditDetails && canCreateSubCategory ? 'Create Custom Sub-Category' : ''}
                    onCreateCustom={name => { setCatalogInitialName(name || ''); setIsAddSubCatOpen(true); }}
                  />
                </div>

                {/* Brand Select */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">Brand</label>
                    {canEditDetails && canCreateBrand && formData.departmentId && (
                      <button
                        type="button"
                        onClick={() => setIsAddBrandOpen(true)}
                        className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                      >
                        + New
                      </button>
                    )}
                  </div>
                  <CustomSelect
                    ref={brandRef}
                    searchable menuPlacement="floating" ariaLabel="Brand"
                    disabled={!canEditDetails || !formData.departmentId}
                    disabledPlaceholder={!canEditDetails ? 'Locked' : 'Pick Category First'}
                    value={formData.brand}
                    onChange={val => updateField('brand', val)}
                    onSelectAndNext={() => barcodeRef.current?.focus()}
                    placeholder="Select Brand..."
                    options={[
                      ...(formData.brand && !brands.some(b => b.name === formData.brand)
                        ? [{ value: formData.brand, label: `${formData.brand} (Unavailable — choose another)` }]
                        : []),
                      ...availableBrands.map(b => ({
                        value: b.name,
                        label: `${b.name}${b.status === 'PENDING_APPROVAL' ? ' (Pending Approval)' : ''}`
                      })),
                      { value: '', label: 'No brand' }
                    ]}
                    createLabel={canEditDetails && canCreateBrand && formData.departmentId ? 'Create Custom Brand' : ''}
                    onCreateCustom={name => { setCatalogInitialName(name || ''); setIsAddBrandOpen(true); }}
                  />
                </div>
              </div>

              {/* Barcode, SKU & Unit */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Barcode */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Barcode</label>
                  <Input maxLength={40}
                    ref={barcodeRef}
                    type="text"
                    disabled={!canEditDetails}
                    placeholder="Scan or enter barcode"
                    value={formData.barcode}
                    onChange={e => updateField('barcode', e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        skuRef.current?.focus();
                      }
                    }}
                    className="w-full disabled:bg-slate-100 disabled:text-slate-400 font-mono"
                  />
                </div>

                {/* SKU Code */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SKU Code <span className="text-rose-500">*</span></label>
                  <Input
                    ref={skuRef}
                    type="text"
                    required={canEditDetails}
                    maxLength={40}
                    disabled={!canEditDetails}
                    placeholder="e.g. AML-TZ-1L"
                    value={formData.sku}
                    onChange={e => updateField('sku', e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        unitRef.current?.focus();
                      }
                    }}
                    className="w-full disabled:bg-slate-100 disabled:text-slate-400 font-mono"
                  />
                </div>

                {/* Unit of Measure */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unit of Measure</label>
                  <CustomSelect
                    ref={unitRef}
                    menuPlacement="floating"
                    disabled={!canEditDetails}
                    value={formData.unit}
                    onChange={val => updateField('unit', val)}
                    onSelectAndNext={() => gstRef.current?.focus()}
                    options={UNIT_OPTIONS}
                  />
                </div>
              </div>

            </div>

            {/* 3. INVENTORY, ROTATION & RETURN POLICY */}
            <div className="p-4 bg-slate-50/70 border border-slate-200/70 rounded-xl space-y-3">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                2. Tax & Inventory Policy
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><label className="block font-semibold text-slate-700 mb-1">GST Tax Slab</label>
                  <CustomSelect ref={gstRef} menuPlacement="floating" disabled={!canEditDetails} value={Number(formData.gstPercent)} onChange={val => updateField('gstPercent', Number(val))} onSelectAndNext={() => reorderLevelRef.current?.focus()} options={GST_OPTIONS} />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Low Stock Alert Level
                  </label>
                  <NumberInput max={10000}
                    ref={reorderLevelRef}
                    
                    min="0"
                    disabled={!canEditDetails}
                    placeholder="10"
                    value={formData.reorderLevel}
                    onWheel={e => handleNumberWheel(e, 'reorderLevel', 0)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        stockRotationRef.current?.focus();
                      }
                    }}
                    onChange={e => updateField('reorderLevel', e.target.value)}
                    className="w-full"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">Alerts dashboard when stock ≤ this</p>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Stock Rotation Method</label>
                  <CustomSelect
                    ref={stockRotationRef}
                    menuPlacement="floating"
                    onFocus={event => {
                      const form = event.target.closest('form');
                      const body = form?.querySelector('.modal-entry-body');
                      if (body) body.scrollTo({ top: body.scrollHeight, behavior: 'auto' });
                    }}
                    onOpenChange={open => {
                      const form = modalRef.current?.querySelector('form');
                      const body = form?.querySelector('.modal-entry-body');
                      if (open && body) body.scrollTo({ top: body.scrollHeight, behavior: 'auto' });
                    }}
                    disabled={!canEditDetails}
                    value={formData.stockRotation}
                    onChange={val => updateField('stockRotation', val)}
                    onSelectAndNext={() => {
                      nonReturnableRef.current?.focus();
                    }}
                    options={ROTATION_OPTIONS}
                  />
                </div>
              </div>

              {/* Returnable Policy Radio Buttons */}
              <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-700">Is this item returnable by customers?</span>
                  <p className="text-[10px] text-slate-400">Controls whether cashier can process refunds at POS</p>
                </div>
                <div className="flex items-center gap-4">
                  <label className={`flex items-center gap-1.5 font-medium ${canEditDetails ? 'cursor-pointer text-slate-800' : 'cursor-not-allowed text-slate-400'}`}>
                    <input
                      type="radio"
                      name="returnable"
                      onKeyDown={event => {
                        if (event.key === 'Enter') { event.preventDefault(); submitBtnRef.current?.focus(); }
                      }}
                      disabled={!canEditDetails}
                      checked={formData.returnable === true}
                      onChange={() => updateField('returnable', true)}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    <span>Yes, Returnable</span>
                  </label>

                  <label className={`flex items-center gap-1.5 font-medium ${canEditDetails ? 'cursor-pointer text-slate-800' : 'cursor-not-allowed text-slate-400'}`}>
                    <input
                      type="radio"
                      name="returnable"
                      onKeyDown={event => {
                        if (event.key === 'Enter') { event.preventDefault(); submitBtnRef.current?.focus(); }
                      }}
                      disabled={!canEditDetails}
                      ref={nonReturnableRef}
                      checked={formData.returnable === false}
                      onChange={() => updateField('returnable', false)}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    <span>No, Non-Returnable</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="sticky-form-actions flex items-center justify-end gap-2 pt-3 border-t border-slate-100 shrink-0">
              
              <button
                ref={submitBtnRef}
                type="submit"
                disabled={isSubmitting}
                className={
                  isSubmitting
                    ? 'text-xs font-semibold px-5 py-2 rounded-lg bg-slate-300 text-slate-500 cursor-not-allowed'
                    : 'button-primary'
                }
                
              >
                {isSubmitting
                  ? 'Saving Product...'
                  : isEditing
                  ? 'Save Product Changes'
                  : can('products_create') ? 'Create & Save Product' : 'Propose Product'}
              </button>
            </div>
          </Form>
        </div>
      </div>

      {/* 4. NESTED SUB-MODALS (Preserves all formData input when saving!) */}
      <AddCategoryModal
        isOpen={isAddDeptOpen}
        initialName={catalogInitialName}
        onClose={() => {
          setReturnFocusTarget(prev => prev || 'dept');
          setIsAddDeptOpen(false);
        }}
        presetParentId={null}
        forceSubCategory={false}
        onSuccess={newDept => {
          setSuccess('Category added and selected.');
          setFormData(prev => ({
            ...prev,
            departmentId: newDept.id,
            subCategoryId: ''
          }));
          setReturnFocusTarget('subCat');
        }}
      />

      <AddCategoryModal
        isOpen={isAddSubCatOpen}
        initialName={catalogInitialName}
        onClose={() => {
          setReturnFocusTarget(prev => prev || 'subCat');
          setIsAddSubCatOpen(false);
        }}
        presetParentId={formData.departmentId || null}
        forceSubCategory={true}
        onSuccess={newSubCat => {
          setSuccess('Sub-category added and selected.');
          setFormData(prev => ({
            ...prev,
            departmentId: newSubCat.parentId || prev.departmentId,
            ...(newSubCat.parentId && newSubCat.parentId !== prev.departmentId ? { brand: '' } : {}),
            subCategoryId: newSubCat.id
          }));
          setReturnFocusTarget('brand');
        }}
      />

      <AddBrandModal
        presetCategoryId={formData.departmentId}
        isOpen={isAddBrandOpen}
        initialName={catalogInitialName}
        onClose={() => {
          setReturnFocusTarget(prev => prev || 'brand');
          setIsAddBrandOpen(false);
        }}
        onSuccess={newBrand => {
          setSuccess('Brand added and selected.');
          setFormData(prev => ({
            ...prev,
            brand: newBrand.name
          }));
          setReturnFocusTarget('barcode');
        }}
      />
    </>
    </ModalPortal>
  );
}
