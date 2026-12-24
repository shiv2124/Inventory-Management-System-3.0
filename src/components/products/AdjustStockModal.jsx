import { finishAction } from '../../hooks/actionFeedback';
import Form from '../ui/Form';
import NumberInput from '../ui/NumberInput';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import Button from '../ui/Button';
import Select from '../ui/Select';
import ModalPortal from '../ui/ModalPortal';
import CustomSelect from '../common/CustomSelect';
// src/components/products/AdjustStockModal.jsx
import { useState, useEffect, useRef, useMemo } from 'react';
import { useData } from '../../context/DataContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';

export default function AdjustStockModal({ isOpen, onClose, product = null, onSaved }) {
  const { products, adjustStock } = useData();
  const modalRef = useRef(null);
  const productSearchRef = useRef(null);
  const qtyRef = useRef(null);
  const reasonRef = useRef(null);
  const submitBtnRef = useRef(null);
  const closeTimerRef = useRef(null);

  useModalFocusTrap(isOpen, onClose, modalRef, productSearchRef);

  const activeProducts = useMemo(
    () => products.filter(p => p.status !== 'ARCHIVED'),
    [products]
  );

  const [selectedProductId, setSelectedProductId] = useState('');
  const [adjustmentType, setAdjustmentType] = useState('ADD'); // 'ADD' or 'DEDUCT'
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('Restock / Shipment Arrival');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const initialProd = product || activeProducts[0] || null;
      setSelectedProductId(initialProd?.id || '');
      setAdjustmentType('ADD');
      setQuantity('');
      setReason('Restock / Shipment Arrival');
      setError('');
      setSuccess('');
      setIsSubmitting(false);
    }
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [isOpen, product?.id]);

  if (!isOpen) return null;

  const targetProduct = activeProducts.find(p => p.id === selectedProductId) || null;
  const unitLabel = targetProduct?.unit || 'pcs';
  const currentQty = Number(targetProduct?.stockQuantity) || 0;
  const fractional = ['kg','gm','g','litre','l','ml'].includes(unitLabel);
  const inputQty = Number(quantity) || 0;
  const delta = adjustmentType === 'ADD' ? inputQty : -inputQty;
  const projectedStock = Math.max(0, currentQty + delta);

  function validateQuantity() {
    if (!targetProduct) {
      setError('Please select a product to adjust.');
      productSearchRef.current?.focus();
      return false;
    }

    if (!quantity.toString().trim() || !Number.isFinite(Number(quantity)) || inputQty <= 0 || inputQty > 100000 || (!fractional && !Number.isInteger(inputQty))) {
      setError('Please enter a valid quantity of at least 1.');
      qtyRef.current?.focus();
      return false;
    }

    if (adjustmentType === 'DEDUCT' && inputQty > currentQty) {
      setError(`Cannot deduct ${inputQty} ${unitLabel}. Current stock is only ${currentQty} ${unitLabel}.`);
      qtyRef.current?.focus();
      return false;
    }

    return true;
  }

  function handleQtyKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      setError('');
      if (validateQuantity()) {
        reasonRef.current?.focus();
      }
    }
  }


  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting || success) return;

    setError('');
    setSuccess('');

    if (!validateQuantity()) return;

    setIsSubmitting(true);
    try {
      const res = await adjustStock(targetProduct.id, delta, reason);
      if (res.success) {
        finishAction({ message: 'Stock adjusted successfully.', onClose, onSaved, item: targetProduct });
        return;
      } else {
        setError(res.message || 'Failed to update stock.');
      }
    } catch (err) {
      setError(err?.message || 'Unexpected error while updating stock.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalPortal onClose={onClose}>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div
        ref={modalRef}
        aria-busy={isSubmitting}
        className="bg-white rounded-2xl max-w-md max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col w-full px-6 pt-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center text-lg font-bold">{"\n              "}<Icon name="sliders" />{"\n            "}</div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Adjust Inventory Stock</h3>
              <p className="text-xs text-slate-500">
                {targetProduct ? `${targetProduct.name} (${unitLabel})` : 'Search & select a product'}
              </p>
            </div>
          </div>
          <ModalCloseButton disabled={isSubmitting} onClick={onClose} />
        </div>

        {/* Custom Error / Success Notifications */}
        {error && (
          <div role="alert" className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">{"\n            "}<Icon name="alert" />{" "}{error}
          </div>
        )}

        {success && (
          <div role="status" className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium">{"\n            "}<Icon name="check" />{" "}{success}
          </div>
        )}

        {/* Form */}
        <Form noValidate onSubmit={handleSubmit} className="modal-entry-form -mx-6 pt-4 space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Select Product <span className="text-rose-500">*</span></label>
            <CustomSelect ref={productSearchRef} searchable menuPlacement="floating"
              ariaLabel="Select product" placeholder="Search product by name, SKU or barcode..."
              disabled={isSubmitting} value={selectedProductId}
              options={activeProducts.map(p => ({
                value: p.id, label: [p.name, p.sku, p.barcode].filter(Boolean).join(' · '),
                stock: Number(p.stockQuantity || 0) + ' ' + (p.unit || 'pcs'),
              }))}
              renderOption={option => <><span className="truncate">{option.label}</span><strong>{option.stock}</strong></>}
              onChange={id => {
                if (id !== selectedProductId) setQuantity('');
                setSelectedProductId(id);
                setError('');
              }}
              onSelectAndNext={() => qtyRef.current?.focus()} />
          </div>

          {/* Current Stock Banner */}
          {targetProduct && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">Current Shelf Stock:</span>
              <span className="text-sm font-bold text-slate-900">{currentQty} {unitLabel}</span>
            </div>
          )}

          {/* Action Type: Add or Deduct */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">Adjustment Action</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setAdjustmentType('ADD');
                  setReason('Restock / Shipment Arrival');
                  setError('');
                }}
                className={`py-2 px-3 rounded-xl font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 ${
                  adjustmentType === 'ADD'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span><Icon name="plus" /></span> Add Stock (Restock)
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setAdjustmentType('DEDUCT');
                  setReason('Damaged / Leaked / Broken');
                  setError('');
                }}
                className={`py-2 px-3 rounded-xl font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 ${
                  adjustmentType === 'DEDUCT'
                    ? 'bg-rose-50 border-rose-300 text-rose-700 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span><Icon name="minus" /></span> Deduct (Loss/Damage)
              </button>
            </div>
          </div>

          {/* Quantity Input */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Quantity to {adjustmentType === 'ADD' ? 'Add' : 'Deduct'} ({unitLabel}) <span className="text-rose-500">*</span>
            </label>
            <NumberInput step={fractional ? 0.001 : 1} precision={fractional ? 3 : 0} min={fractional ? 0.001 : 1} max={100000}
              ref={qtyRef}
              
              disabled={isSubmitting}
              placeholder="e.g. 10"
              value={quantity}
              onWheel={e => e.currentTarget.blur()}
              onChange={e => {
                setQuantity(e.target.value);
                setError('');
              }}
              onKeyDown={handleQtyKeyDown}
              className="w-full font-bold"
            />
          </div>

          {/* Reason Selector */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Reason / Note</label>
            <Select
              ref={reasonRef}
              disabled={isSubmitting}
              value={reason}
              onChange={e => setReason(e.target.value)}
              onSelectAndNext={() => submitBtnRef.current?.focus()}
              className="form-select w-full disabled:opacity-60"
            >
              {adjustmentType === 'ADD' ? (
                <>
                  <option value="Restock / Shipment Arrival">New Restock / Shipment Arrival</option>
                  <option value="Stock Audit / Count Correction">Stock Audit Count (+)</option>
                  <option value="Customer Return to Shelf">Customer Return to Shelf</option>
                  <option value="Sample / Promo Inward">Supplier Sample Inward</option>
                </>
              ) : (
                <>
                  <option value="Damaged / Leaked / Broken">Damaged / Broken Packaging</option>
                  <option value="Expired / Past Best-Before Date">Expired / Best-Before Date</option>
                  <option value="Shrinkage / Thefts / Lost">Lost / Inventory Shrinkage</option>
                  <option value="Audit Count Correction (-)">Audit Correction (-)</option>
                </>
              )}
            </Select>
          </div>

          {/* Projected Stock Preview */}
          {targetProduct && inputQty > 0 && (
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-blue-900 flex items-center justify-between">
              <span className="font-semibold">Projected New Stock:</span>
              <span className="font-bold text-sm">
                {currentQty} {adjustmentType === 'ADD' ? '+' : '-'} {inputQty} = {projectedStock} {unitLabel}
              </span>
            </div>
          )}

          {/* Actions */}
          <div className="sticky-form-actions flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            
            <Button
              ref={submitBtnRef}
              type="submit"
              disabled={isSubmitting || Boolean(success) || !targetProduct}
            >
              {isSubmitting
                ? adjustmentType === 'ADD'
                  ? 'Processing Restock...'
                  : 'Processing Deduction...'
                : adjustmentType === 'ADD'
                ? 'Confirm Restock'
                : 'Confirm Deduction'}
            </Button>
          </div>
        </Form>
      </div>
    </div>
    </ModalPortal>
  );
}
