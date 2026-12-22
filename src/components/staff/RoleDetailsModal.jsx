import Button from '../ui/Button';
import AccountStatusBadge from '../ui/AccountStatusBadge';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import { useRef } from 'react';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { SYSTEM_PERMISSIONS, expandPermissions } from '../../data/permissions';

export default function RoleDetailsModal({
  role,
  requestMeta = null,
  footerActions = null,
  users = [],
  canViewStaffCount = false,
  onClose,
  onEdit,
  onDelete,
  canEdit = false,
  canDelete = false,
}) {
  const modalRef = useRef(null);
  useModalFocusTrap(Boolean(role), onClose, modalRef);

  if (!role) return null;

  const isSystemRole = role.isSystem || role.id === 'role_admin';
  const rawPerms = Array.isArray(role.permissions) ? role.permissions : [];
  const hasAllAccess = role.id === 'role_admin' || rawPerms.includes('ALL');
  const expandedPerms = expandPermissions(rawPerms);

  const assignedStaff = users.filter((u) => u.roleId === role.id);
  const activeAssignedStaff = assignedStaff.filter(
    (u) => u.status !== 'PENDING_APPROVAL' && u.isActive === true
  );
  const categories = ['Products', 'Stock', 'Sales', 'Purchases', 'Administration'];

  const resolvedPermissions = hasAllAccess
    ? SYSTEM_PERMISSIONS
    : SYSTEM_PERMISSIONS.filter((p) => expandedPerms.includes(p.id));

  return (
    <ModalPortal onClose={onClose}>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-100"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg shrink-0">{"\n              "}<Icon name="shield" />{"\n            "}</div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900 truncate">{role.name}</h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 uppercase">
                  {isSystemRole ? 'System Role' : 'Custom Role'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {canViewStaffCount ? `${activeAssignedStaff.length} Active Staff • ` : ''}
                {hasAllAccess ? `All ${SYSTEM_PERMISSIONS.length}` : resolvedPermissions.length} Permissions
              </p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {requestMeta}
          {/* Full Description */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
              Role Description
            </span>
            <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
              {role.description || 'No description provided for this role.'}
            </p>
          </div>

          {/* Assigned Staff */}
          {canViewStaffCount && (
            <div>
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-2">
                Assigned Staff ({activeAssignedStaff.length} Active{assignedStaff.length > activeAssignedStaff.length ? ` • ${assignedStaff.length} Total` : ''})
              </span>
              {assignedStaff.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No staff members are currently assigned to this role.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {assignedStaff.map((staff) => (
                    <div
                      key={staff.id}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[10px]">
                        {(staff.name || staff.email || 'S').charAt(0).toUpperCase()}
                      </span>
                      <span className="font-semibold text-slate-800">{staff.name}</span>
                      <span className="text-[10px] text-slate-400">{staff.email}</span>
                      {staff.status === 'PENDING_APPROVAL' ? <AccountStatusBadge status="PENDING_APPROVAL" /> :
                        !staff.isActive ? <AccountStatusBadge status="DEACTIVATED" /> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* All Permissions */}
          <div>
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-2">
              {requestMeta ? 'Proposed Permissions' : 'Granted Permissions'} ({hasAllAccess ? SYSTEM_PERMISSIONS.length : resolvedPermissions.length})
            </span>

            {hasAllAccess && (
              <div className="mb-3 p-3 rounded-xl bg-purple-50 border border-purple-200 text-purple-800 font-medium text-xs">{"\n                "}<Icon name="crown" />{" Full System Owner Access — Includes every permission across all modules.\n              "}</div>
            )}

            {resolvedPermissions.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No permissions assigned.</p>
            ) : (
              <div className="space-y-3">
                {categories.map((category) => {
                  const permsInCat = resolvedPermissions.filter((p) => p.category === category);
                  if (permsInCat.length === 0) return null;

                  return (
                    <div key={category} className="border border-slate-200 rounded-xl p-3 bg-slate-50/40">
                      <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider block mb-2">
                        {category} ({permsInCat.length})
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {permsInCat.map((perm) => (
                          <div
                            key={perm.id}
                            className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-start gap-2"
                          >
                            <span className="text-emerald-600 font-bold mt-0.5"><Icon name="check" /></span>
                            <div>
                              <p className="font-semibold text-slate-800 leading-tight">{perm.label}</p>
                              <p className="text-[10px] text-slate-400 leading-tight mt-0.5">{perm.description}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between gap-3 shrink-0">
          {footerActions || (!isSystemRole ? (
            <div className="flex items-center gap-2">
              {canEdit && (
                <Button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit?.(role);
                  }}
                  variant="edit"
                >
                  <span><Icon name="edit" /></span> Edit Role
                </Button>
              )}
              {canDelete && (
                <Button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDelete?.(role);
                  }}
                  variant="danger"
                >
                  <span><Icon name="trash" /></span> Delete Role
                </Button>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-slate-400 italic bg-slate-100 px-2.5 py-1 rounded-md">
              System Protected Role
            </span>
          ))}

          
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
