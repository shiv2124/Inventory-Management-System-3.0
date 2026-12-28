import { userErrorMessage } from '../../services/userErrorMessage.js';
import { finishAction } from '../../hooks/actionFeedback';
import Form from '../ui/Form';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
// src/components/modals/AddRoleModal.jsx
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import {
  SYSTEM_PERMISSIONS,
  CRITICAL_PERMISSIONS,
  expandPermissions,
  getPrerequisitePermissions
} from '../../data/permissions';

const CATALOG_MATRIX_ROWS = [
  {
    label: 'Products (Items)',
    perms: ['products_view', 'products_propose', 'products_create', 'products_edit', 'products_delete', 'products_approve']
  },
  {
    label: 'Categories',
    perms: ['categories_view', 'categories_propose', 'categories_create', 'categories_edit', 'categories_delete', 'categories_approve']
  },
  {
    label: 'Sub-Categories',
    perms: ['subcategories_view', 'subcategories_propose', 'subcategories_create', 'subcategories_edit', 'subcategories_delete', 'subcategories_approve']
  },
  {
    label: 'Brands',
    perms: ['brands_view', 'brands_propose', 'brands_create', 'brands_edit', 'brands_delete', 'brands_approve']
  }
];

const CATALOG_SPECIAL_IDS = ['selling_price_view', 'pricing_request', 'pricing_approve', 'mrp_view', 'mrp_record', 'margin_view', 'margin_manage', 'margin_exceptions', 'products_view_cost', 'products_price_edit', 'products_archive'];
const STOCK_IDS = ['stock_view', 'stock_ledger_view', 'stock_adjust'];

const PROCUREMENT_MATRIX_ROWS = [
  { label: 'Purchase Requisitions (PR)', perms: ['pr_view', 'pr_create', 'pr_approve'] },
  { label: 'Purchase Orders (PO)', perms: ['purchases_view', 'po_create', 'po_approve'] },
  { label: 'Goods Inward (GRN)', perms: ['grn_view', 'grn_create'] }
];
const PROCUREMENT_EXTRA_IDS = ['suppliers_manage', 'spot_purchase'];

const SALES_IDS = [
  'pos_billing',
  'pos_void',
  'sales_returns',
  'register_manage',
  'sales_view'
];

const ADMIN_MATRIX_ROWS = [
  { label: 'Staff Accounts', perms: ['users_manage', 'approve_staff'] },
  { label: 'Roles & Permissions', perms: ['roles_manage', 'approve_roles'] }
];
const ADMIN_EXTRA_IDS = ['reports_view', 'audit_log_view'];

export default function AddRoleModal({ isOpen, onClose, roleToEdit = null, onSuccess, onSaved }) {
  const { roles, createRole, updateRole, isAdmin, currentUser } = useAuth();
  const { addApprovalTicket } = useData();

  // Form State
  const [roleName, setRoleName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPermissions, setSelectedPermissions] = useState([]);
  const [dependencyNote, setDependencyNote] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const modalRef = useRef(null);
  const formRef = useRef(null);
  const roleNameRef = useRef(null);
  const descriptionRef = useRef(null);

  // Keep the error visible while focusing the offending field.
  function triggerError(msg, focusTarget = roleNameRef) {
    setError(msg);
    focusInvalidField(focusTarget?.current);
  }

  const isEditing = Boolean(roleToEdit && roleToEdit.id);

  // Auto-fill all details and pre-check assigned permissions when editing
  /* eslint-disable react-hooks/set-state-in-effect -- Initialize the role draft when the form opens. */
  useEffect(() => {
    if (isOpen) {
      if (roleToEdit) {
        setRoleName(roleToEdit.name || '');
        setDescription(roleToEdit.description || '');
        const rawPerms = Array.isArray(roleToEdit.permissions) ? roleToEdit.permissions : [];
        const expanded = expandPermissions(rawPerms);
        const withViewPrereqs = expanded.flatMap(p =>
          getPrerequisitePermissions(p).filter(dep => isAdmin || !CRITICAL_PERMISSIONS.includes(dep))
        );
        setSelectedPermissions([...new Set([...expanded, ...withViewPrereqs])]);
      } else {
        setRoleName('');
        setDescription('');
        setSelectedPermissions([]);
      }
      setDependencyNote('');
      setError('');
      setSuccess('');
    }
  }, [roleToEdit, isOpen, isAdmin]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useModalFocusTrap(isOpen, () => { if (!isSubmitting) onClose(); }, modalRef, roleNameRef);

  if (!isOpen) return null;

  // Toggle permission (Check to grant + auto-tick prerequisites, Uncheck to revoke)
  function togglePermission(permId) {
    if (!isAdmin && CRITICAL_PERMISSIONS.includes(permId)) {
      setError('Only the Super Admin has authority to grant financial or administrative permissions.');
      return;
    }

    setError('');
    setDependencyNote('');

    setSelectedPermissions(prev => {
      if (prev.includes(permId)) {
        // Uncheck -> revoke this permission AND any permission that depends on it
        return prev.filter(id => id !== permId && !getPrerequisitePermissions(id).includes(permId));
      }

      // Check -> Grants access + auto-ticks required prerequisites
      const prereqs = getPrerequisitePermissions(permId).filter(
        dep => isAdmin || !CRITICAL_PERMISSIONS.includes(dep)
      );
      const addedPrereqs = prereqs.filter(dep => !prev.includes(dep));

      if (addedPrereqs.length > 0) {
        const labels = addedPrereqs
          .map(id => SYSTEM_PERMISSIONS.find(p => p.id === id)?.label || id)
          .join(', ');
        setDependencyNote(`Auto-selected prerequisite(s): ${labels}`);
      }

      return [...new Set([...prev, permId, ...addedPrereqs])];
    });
  }

  // Select All / Deselect All
  function handleSelectAll() {
    const selectablePerms = SYSTEM_PERMISSIONS.filter(p =>
      !['pos_discount', 'pos_price_override'].includes(p.id) &&
      (isAdmin || !CRITICAL_PERMISSIONS.includes(p.id))
    ).map(p => p.id);

    if (selectedPermissions.length >= selectablePerms.length) {
      setSelectedPermissions([]); // Deselect all
    } else {
      setSelectedPermissions(selectablePerms); // Select all allowable
    }
  }

  // Form Submit
  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    setError('');
    setSuccess('');

    const trimmedName = roleName.trim();
    if (!trimmedName) {
      triggerError('Please provide a role name.', roleNameRef);
      return;
    }

    // 1. Name Normalization & Duplicate Check (strips whitespace and converts to lowercase)
    // Examples: "Senior   Manager", "Senior Manager", "  senior manager " all become "seniormanager"
    const normalizeRoleName = (str) => (str || '').toLowerCase().replace(/\s+/g, '');
    const normalizedNewName = normalizeRoleName(trimmedName);

    const duplicateNameRole = roles?.find(r =>
      (!isEditing || r.id !== roleToEdit.id) && normalizeRoleName(r.name) === normalizedNewName
    );

    if (duplicateNameRole) {
      triggerError(`A role with the name "${duplicateNameRole.name}" already exists. Please choose a different name.`, roleNameRef);
      return;
    }

    if (selectedPermissions.length === 0) {
      triggerError('A role must have at least one permission assigned.', {
        current: formRef.current?.querySelector('input[type=checkbox]:enabled')
      });
      return;
    }


    // 2. Duplicate Permissions Check (Prevent creating/editing a role with identical permissions to an existing role)
    const arePermissionsIdentical = (p1 = [], p2 = []) => {
      if (p1.length !== p2.length) return false;
      const sorted1 = [...p1].sort();
      const sorted2 = [...p2].sort();
      return sorted1.every((perm, idx) => perm === sorted2[idx]);
    };

    const duplicatePermissionsRole = roles?.find(r =>
      (!isEditing || r.id !== roleToEdit.id) &&
      arePermissionsIdentical(expandPermissions(r.permissions), selectedPermissions)
    );

    if (duplicatePermissionsRole) {
      triggerError(
        `A role named "${duplicatePermissionsRole.name}" already has this exact same set of permissions. Please adjust the permissions or use the existing role.`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      // CASE 1: SUPER ADMIN SAVING
      let res;
      if (isAdmin) {
        if (isEditing) {
          // Update existing role live
          res = await updateRole(roleToEdit.id, {
            name: trimmedName,
            description: description.trim(),
            permissions: selectedPermissions
          });
          if (!res?.success) {
            triggerError(res?.message || 'Failed to update role permissions.');
            setIsSubmitting(false);
            return;
          }
          setSuccess(`Role "${trimmedName}" permissions updated successfully!`);
        } else {
          // Create brand new role live
          res = await createRole({
            name: trimmedName,
            description: description.trim(),
            permissions: selectedPermissions
          });
          if (!res?.success) {
            triggerError(res?.message || 'Failed to create role.');
            setIsSubmitting(false);
            return;
          }
          setSuccess(`Role "${trimmedName}" created successfully!`);
        }
      }
      // CASE 2: STORE MANAGER SAVING (Requires Approval!)
      else {
        if (isEditing) {
          res = await addApprovalTicket({
            type: 'ROLE_EDIT',
            title: `Proposed Permission Changes: ${roleToEdit.name}`,
            itemData: {
              roleId: roleToEdit.id,
              name: trimmedName,
              description: description.trim(),
              permissions: selectedPermissions,
              oldPermissions: roleToEdit.permissions || []
            },
            submittedBy: currentUser?.name || 'Store Manager'
          });
          if (!res?.success) {
            triggerError(res?.message || 'Failed to submit role changes for approval.');
            setIsSubmitting(false);
            return;
          }
          setSuccess('Role changes submitted for approval! Existing permissions remain active until approved.');
        } else {
          res = await addApprovalTicket({
            type: 'ROLE',
            title: `New Role Proposal: ${trimmedName}`,
            itemData: {
              name: trimmedName,
              description: description.trim(),
              permissions: selectedPermissions
            },
            submittedBy: currentUser?.name || 'Store Manager'
          });
          if (!res?.success) {
            triggerError(res?.message || 'Failed to submit role proposal.');
            setIsSubmitting(false);
            return;
          }
          setSuccess('New role proposal sent for approval!');
        }
      }

      setIsSubmitting(false);
        finishAction({ message: isAdmin ? (isEditing ? `Role "${trimmedName}" updated successfully.` : `Role "${trimmedName}" created successfully.`) : `Role "${trimmedName}" submitted for approval.`, onClose, onSaved,
        onSuccess: onSuccess ? () => onSuccess(isAdmin ? res?.item : null) : undefined, item: res?.item });
      return;
    } catch (err) {
      triggerError(userErrorMessage(err, 'An unexpected error occurred while saving the role.'));
      setIsSubmitting(false);
    }
  }

  const permMap = new Map(SYSTEM_PERMISSIONS.map(p => [p.id, p]));

  function renderMatrixCheckbox(permId) {
    const perm = permMap.get(permId);
    const isChecked = selectedPermissions.includes(permId);
    const isLocked = !isAdmin && CRITICAL_PERMISSIONS.includes(permId);

    return (
      <label
        title={isLocked ? 'Admin Only' : perm?.description || permId}
        className={`inline-flex items-center justify-center p-1.5 rounded-lg transition-colors ${
          isLocked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-blue-50'
        }`}
      >
        <input
          type="checkbox" aria-label={perm?.label || permId}
          checked={isChecked}
          disabled={isLocked}
          onChange={() => togglePermission(permId)}
          className="w-4 h-4 rounded text-blue-600 focus:ring-0 cursor-pointer disabled:cursor-not-allowed"
        />
      </label>
    );
  }

  function renderToggleCard(permId) {
    const perm = permMap.get(permId);
    if (!perm) return null;
    const isChecked = selectedPermissions.includes(perm.id);
    const isLocked = !isAdmin && CRITICAL_PERMISSIONS.includes(perm.id);

    return (
      <label
        key={perm.id}
        className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-all ${
          isLocked
            ? 'bg-slate-100/70 border-slate-200 text-slate-400 cursor-not-allowed opacity-75'
            : isChecked
            ? 'bg-blue-50/80 border-blue-200 text-blue-900 shadow-2xs cursor-pointer'
            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer'
        }`}
      >
        <input
          type="checkbox"
          checked={isChecked}
          disabled={isLocked}
          onChange={() => togglePermission(perm.id)}
          className="mt-0.5 rounded text-blue-600 focus:ring-0 cursor-pointer"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <p className="font-semibold text-xs leading-tight">{perm.label}</p>
            {isLocked && (
              <span className="text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded shrink-0">{"\n                "}<Icon name="lock" />{" Admin\n              "}</span>
            )}
          </div>
          <p className="text-[10px] text-slate-400 leading-tight mt-0.5">{perm.description}</p>
        </div>
      </label>
    );
  }

  return (
    <ModalPortal onClose={() => { if (!isSubmitting) onClose(); }}>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
      <div ref={modalRef} className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-100">

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span><Icon name="shield" /></span> {isEditing ? `Edit Role: ${roleToEdit.name}` : 'Create New Store Role'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEditing
                ? 'Check or uncheck boxes below to grant or revoke operational permissions.'
                : 'Define custom permissions for cashiers and store staff.'}
            </p>
          </div>
          <ModalCloseButton disabled={isSubmitting} onClick={onClose} />
        </div>

        {/* Scrollable Form Body */}
        <Form ref={formRef} onSubmit={handleSubmit} noValidate className="modal-entry-form pt-6 space-y-5 text-xs">

          {error && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">{"\n              "}<Icon name="alert" />{" "}{error}
            </div>
          )}

          {success && (
            <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">{"\n              "}<Icon name="check" />{" "}{success}
            </div>
          )}

          {/* Manager Notice */}
          {!isAdmin && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] leading-relaxed">{"\n              "}<Icon name="info" />{" "}<strong>Manager Notice:</strong> Financial and administrative permissions are restricted. Any role modifications will be queued for Super Admin approval before going live.
            </div>
          )}

          {/* Role Name & Description */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Role Name <span className="text-rose-500">*</span>
              </label>
              <Input maxLength={40}
                ref={roleNameRef}
                type="text"
                placeholder="e.g. Senior Cashier"
                value={roleName}
                onChange={e => { setRoleName(e.target.value); setError(''); }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    descriptionRef.current?.focus();
                  }
                }}
                className="w-full"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Role Description
              </label>
              <Input maxLength={200}
                ref={descriptionRef}
                type="text"
                placeholder="e.g. Counter sales & till operations"
                value={description}
                onChange={e => setDescription(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    formRef.current?.querySelector('button[type="submit"]:not([disabled])')?.focus();
                  }
                }}
                className="w-full"
              />
            </div>
          </div>

          {/* Dependency Auto-Tick Notice */}
          {dependencyNote && (
            <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-medium flex items-center justify-between">
              <span><Icon name="info" />{" "}{dependencyNote}</span>
              <button
                type="button"
                onClick={() => setDependencyNote('')}
                className="text-blue-500 hover:text-blue-700 font-bold ml-2 cursor-pointer"
               aria-label="Dismiss message" title="Dismiss message">
                <Icon name="x" />
              </button>
            </div>
          )}

          {/* Permissions Header */}
          <div className="flex items-center justify-between border-b border-slate-200 pb-2 pt-1">
            <div>
              <span className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                {isEditing ? `Permissions for ${roleToEdit.name}` : 'Assign Permissions'} ({selectedPermissions.length} / {SYSTEM_PERMISSIONS.length})
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Check to grant access. Uncheck to revoke access.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSelectAll}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer bg-blue-50 px-2.5 py-1 rounded-md"
            >
              Select / Deselect All
            </button>
          </div>

          {/* Zero-Dash Permission Matrix & Feature Toggles */}
          <div className="space-y-4">
            {/* 1. CATALOG & ITEMS MATRIX */}
            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/40 space-y-3">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                1. Catalog & Items Matrix
              </span>
              <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="text-left px-3 py-2.5">Resource</th>
                      <th className="text-center px-2 py-2.5">View</th>
                      <th className="text-center px-2 py-2.5">Propose</th>
                      <th className="text-center px-2 py-2.5">Create</th>
                      <th className="text-center px-2 py-2.5">Edit</th>
                      <th className="text-center px-2 py-2.5">Delete</th>
                      <th className="text-center px-2 py-2.5">Approve</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {CATALOG_MATRIX_ROWS.map(row => (
                      <tr key={row.label} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-semibold text-slate-800">{row.label}</td>
                        {row.perms.map(permId => (
                          <td key={permId} className="text-center px-2 py-1.5">
                            {renderMatrixCheckbox(permId)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {CATALOG_SPECIAL_IDS.map(renderToggleCard)}
              </div>
            </div>

            {/* 2. STOCK & INVENTORY */}
            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/40 space-y-2.5">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                2. Stock & Inventory
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {STOCK_IDS.map(renderToggleCard)}
              </div>
            </div>

            {/* 3. PROCUREMENT & RECEIVING MATRIX */}
            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/40 space-y-3">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                3. Procurement & Receiving Matrix
              </span>
              <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="text-left px-3 py-2.5">Resource</th>
                      <th className="text-center px-3 py-2.5">View</th>
                      <th className="text-center px-3 py-2.5">Create / Submit</th>
                      <th className="text-center px-3 py-2.5">Approve / Verify</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {PROCUREMENT_MATRIX_ROWS.map(row => (
                      <tr key={row.label} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-semibold text-slate-800">{row.label}</td>
                        {row.perms.map(permId => (
                          <td key={permId} className="text-center px-3 py-1.5">
                            {renderMatrixCheckbox(permId)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PROCUREMENT_EXTRA_IDS.map(renderToggleCard)}
              </div>
            </div>

            {/* 4. SALES & POS */}
            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/40 space-y-2.5">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                4. Sales & POS
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SALES_IDS.map(renderToggleCard)}
              </div>
            </div>

            {/* 5. ADMINISTRATION & GOVERNANCE MATRIX */}
            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/40 space-y-3">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                5. Administration & Governance Matrix
              </span>
              <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="text-left px-3 py-2.5">Resource</th>
                      <th className="text-center px-3 py-2.5">View / Manage</th>
                      <th className="text-center px-3 py-2.5">Approve</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ADMIN_MATRIX_ROWS.map(row => (
                      <tr key={row.label} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-semibold text-slate-800">{row.label}</td>
                        {row.perms.map(permId => (
                          <td key={permId} className="text-center px-3 py-1.5">
                            {renderMatrixCheckbox(permId)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ADMIN_EXTRA_IDS.map(renderToggleCard)}
              </div>
            </div>
          </div>

          {/* Footer Action Buttons */}
          <div className="sticky-form-actions pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              
            <button
                type="submit"
                disabled={isSubmitting}
                className={`button-primary ${isSubmitting ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                {isSubmitting
                  ? (isEditing ? 'Saving Changes...' : (isAdmin ? 'Creating Role...' : 'Submitting Proposal...'))
                  : (isEditing ? `Save Changes to ${roleName || 'Role'}` : 'Save & Create Role')}
              </button>
          </div>

        </Form>

      </div>
    </div>
    </ModalPortal>
  );
}
import {focusInvalidField} from '../../utils/fieldVisibility';
