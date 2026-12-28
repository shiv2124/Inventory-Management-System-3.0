import { finishAction } from '../../hooks/actionFeedback';
import Form from '../ui/Form';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import Input from '../ui/Input';
// src/components/modals/AddUserModal.jsx
import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { validateEmail, validatePassword } from '../../utils/validation';
import { useShop } from '../../hooks/useShop';
import { expandPermissions } from '../../data/permissions';
import CustomSelect from '../common/CustomSelect';
import AddRoleModal from './AddRoleModal';

export default function AddUserModal({ isOpen, onClose , onOpenAddRole, onSaved}) {
  const { roles, currentUser, createUser, isAdmin, hasPermission } = useAuth();
  const { addApprovalTicket } = useData();

  // Form State
  const [childOpen,setChildOpen]=useState(false);
  const [roleCreated,setRoleCreated]=useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [selectedRoleId, setRoleId] = useState('');
  const [previousIsOpen, setPreviousIsOpen] = useState(isOpen);
  const { shop } = useShop();
  const [tempPassword, setTempPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const modalRef = useRef(null);
  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const createRoleRef = useRef(null);
  const roleRef = useRef(null);
  const passwordRef = useRef(null);

  useModalFocusTrap(isOpen && !childOpen, () => { if (!isSubmitting) onClose(); }, modalRef, roleCreated ? roleRef : nameRef);
  useEffect(()=>{if(!childOpen&&roleCreated)roleRef.current?.focus({preventScroll:true});},[childOpen,roleCreated]);
  /* eslint-disable react-hooks/set-state-in-effect -- Clear nested-form state when the dialog closes. */
  useEffect(() => {
    if (!isOpen) {
      setRoleCreated(false);
      setChildOpen(false);
      return undefined;
    }
    const frame = requestAnimationFrame(() => nameRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);
  /* eslint-enable react-hooks/set-state-in-effect */


  useEffect(() => {
    if (!success) return;
    modalRef.current?.querySelector('.modal-entry-body')?.scrollTo({top:0});
    const timer = setTimeout(() => setSuccess(''), 4000);
    return () => clearTimeout(timer);
  }, [success]);
  const currentRole = roles.find(r => r.id === currentUser?.roleId);
  const ownPerms = expandPermissions(currentRole?.permissions || []);

  const availableRoles = roles.filter(r => {
    if (r.id === 'role_admin') return false;

    // Non-admins cannot create users with their same role or higher/extra permissions
    if (!isAdmin) {
      if (r.id === currentUser?.roleId) return false;
      const targetPerms = expandPermissions(r.permissions || []);
      if (!targetPerms.every(p => ownPerms.includes(p))) return false;
    }

    return true;
  });

  // Require an explicit role choice on each opening.
  if (previousIsOpen !== isOpen) {
    setPreviousIsOpen(isOpen);
    setRoleId('');
  }
  const roleId = availableRoles.some(role => role.id === selectedRoleId)
    ? selectedRoleId
    : '';

  if (!isOpen) return null;

  // Form Submission
  // Form Submission
  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    setError('');
    setSuccess('');

    // 1. Name Check
    if (!name.trim()) {
      setError('Staff name is required.');
      nameRef.current?.focus();
      return;
    }

    if (name.trim().length > 60) {
      setError('Staff name cannot exceed 60 characters.');
      nameRef.current?.focus();
      return;
    }

    // 2. Email Validation
    const emailCheck = validateEmail(email);
    if (!emailCheck.isValid) {
      setError(emailCheck.message);
      emailRef.current?.focus();
      return;
    }

    // 3. Role Check
    if (!roleId) {
      setError('Please select a role to assign.');
      (availableRoles.length ? roleRef : createRoleRef).current?.focus();
      return;
    }

    // 4. Temporary Password Validation (8+ chars, letter, number, special char)
    const passwordCheck = validatePassword(tempPassword);
    if (!passwordCheck.isValid) {
      setError(`Temporary Password: ${passwordCheck.message}`);
      passwordRef.current?.focus();
      return;
    }

    // 5. Execute createUser with await
    setIsSubmitting(true);
    try {
      const res = await createUser(
        {
          name: name.trim(),
          email: email.trim(),
          roleId,
          temporaryPassword: tempPassword
        },
        currentUser,
        addApprovalTicket // Passed callback for manager requests
      );

      if (res.success) {
        setName(''); setEmail(''); setTempPassword(''); setSuccess('');
        setIsSubmitting(false);
        finishAction({ message: res.message, onClose, onSaved, item: res.item });
        return;
      } else {
        setError(res.message);
        setIsSubmitting(false);
        const msg = (res.message || '').toLowerCase();
        if (msg.includes('password')) {
          passwordRef.current?.focus();
        } else if (msg.includes('name')) {
          nameRef.current?.focus();
        } else if (msg.includes('role')) {
          roleRef.current?.focus();
        } else {
          emailRef.current?.focus();
        }
      }
    } catch {
      setError('An unexpected error occurred while creating the account.');
      setIsSubmitting(false);
    }
  }

  return (
    <ModalPortal onClose={() => { if (!isSubmitting && !childOpen) onClose(); }}>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
      <div ref={modalRef} className="bg-white w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl shadow-2xl border border-slate-200 flex flex-col animate-in fade-in zoom-in-95 duration-100">

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span><Icon name="user" /></span> Add Store User
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Create a staff login and assign their store operational role.
            </p>
          </div>
          <ModalCloseButton disabled={isSubmitting} onClick={onClose} />
        </div>

        {/* Form Body */}
        <Form onSubmit={handleSubmit} noValidate className="modal-entry-form pt-6 space-y-4 text-xs font-medium">

          {error && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium leading-relaxed">{"\n              "}<Icon name="alert" />{" "}{error}
            </div>
          )}

          {success && (
            <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium leading-relaxed">{"\n              "}<Icon name="check" />{" "}{success}
            </div>
          )}

          {/* Notice Banner based on who is creating the user */}
          {!isAdmin && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] leading-relaxed">{"\n              "}<Icon name="info" />{" "}<strong>Manager Notice:</strong> Since you are not a Super Admin, this staff account will be sent to the Store Owner for approval before they are allowed to log in.
            </div>
          )}

          {/* Full Name */}
          <div>
            <label className="block text-slate-700 mb-1 font-semibold">
              Staff Full Name <span className="text-rose-500">*</span>
            </label>
            <Input
              ref={nameRef}
              autoFocus
              type="text"
              placeholder="e.g. Ramesh Patel"
              value={name}
              onChange={e => { setName(e.target.value); setError(''); }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  emailRef.current?.focus();
                }
              }}
              className="w-full"
            />
          </div>

          {/* Email Address */}
          <div>
            <label className="block text-slate-700 mb-1 font-semibold">
              Staff Email Address <span className="text-rose-500">*</span>
            </label>
            <Input maxLength={150}
              ref={emailRef}
              type="text"
              placeholder="e.g. ramesh.billing@supermarket.com"
              value={email}
              onChange={e => { setEmail(e.target.value); setError(''); }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (availableRoles.length) roleRef.current?.focus();
                  else createRoleRef.current?.focus();
                }
              }}
              className="w-full"
            />
            <p className="text-[10px] text-slate-400 mt-0.5">They will use this email to sign in.</p>
          </div>

          {/* Assign Role (DYNAMIC DROPDOWN READING FROM ROLES STATE) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-slate-700 font-semibold">
                Assign Role <span className="text-rose-500">*</span>
              </label>
              {(isAdmin || currentUser?.roleId === 'role_admin' || hasPermission('roles_manage')) && onOpenAddRole && (
                <button
                  ref={createRoleRef} type="button"
                  onClick={() => {
                    setRoleCreated(true);setChildOpen(true);
                  }}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer flex items-center gap-1"
                >
                  <span>+</span> Create New Role
                </button>
              )}
            </div>
            <CustomSelect
              ref={roleRef}
              searchable
              menuPlacement="floating"
              value={roleId}
              onChange={val => { setRoleId(val); setError(''); }}
              onSelectAndNext={() => passwordRef.current?.focus()}
              options={availableRoles.map(r => ({
                value: r.id,
                label: `${r.name} (${r.permissions.length} permissions)`
              }))}
              placeholder="Select a role..."
              disabled={availableRoles.length === 0}
              disabledPlaceholder={isAdmin ? 'No assignable roles available. Create a role first!' : 'No assignable roles within your permission scope'}
              createLabel={
                (isAdmin || currentUser?.roleId === 'role_admin' || hasPermission('roles_manage')) && onOpenAddRole
                  ? 'Create Custom Role'
                  : ''
              }
              onCreateCustom={() => {
                setRoleCreated(true);setChildOpen(true);
              }}
            />
            <p className="text-[10px] text-slate-400 mt-0.5">
              Permissions are derived automatically from the selected role.
            </p>
          </div>

          {/* Temporary Password */}
          <div>
            <label className="block text-slate-700 mb-1 font-semibold">
              Temporary Initial Password <span className="text-rose-500">*</span>
            </label>
            <Input maxLength={64}
              ref={passwordRef}
              type="password"
              autoComplete="new-password"
              placeholder="e.g. Market@2026"
              value={tempPassword}
              onChange={e => { setTempPassword(e.target.value); setError(''); }}
              className="w-full font-mono"
            />
            <p className="text-[10px] text-slate-400 mt-0.5">
              At least 8 characters, including A–Z, a–z, 0–9 and a symbol.
            </p>
          </div>

          {/* Store Branch Display */}
          <div className="pt-1">
            <span className="text-[11px] text-slate-400">
              Assigned Store Branch: <strong className="text-slate-600">{shop.name || 'Store name unavailable'}</strong>
            </span>
          </div>

          {/* Footer Buttons */}
          <div className="sticky-form-actions pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            
            <button
              type="submit"
              disabled={isSubmitting}
              className="button-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Creating Account...' : 'Create Staff Account'}
            </button>
          </div>

        </Form>

      </div>
    </div>
    <AddRoleModal isOpen={childOpen} onClose={()=>setChildOpen(false)} onSuccess={role=>{if(role?.id){setRoleId(role.id);setSuccess(`Role "${role.name}" created and selected.`);}else setSuccess('Role proposed for approval. Choose an active role to continue.');}} />
    </ModalPortal>
  );
}
