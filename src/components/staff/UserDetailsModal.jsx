import { StatusBadge } from '../ui/Badge';
import Icon from '../ui/Icon';
import ModalCloseButton from '../ui/ModalCloseButton';
import ModalPortal from '../ui/ModalPortal';
import { useRef } from 'react';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { SYSTEM_PERMISSIONS, expandPermissions } from '../../data/permissions';

function formatJoinedDate(val) {
  if (!val) return 'Not recorded';
  if (typeof val === 'string') return val.split('T')[0];
  if (typeof val?.toDate === 'function') {
    try {
      return val.toDate().toISOString().split('T')[0];
    } catch {
      return 'Not recorded';
    }
  }
  if (typeof val === 'object' && val?.seconds) {
    return new Date(val.seconds * 1000).toISOString().split('T')[0];
  }
  return 'Not recorded';
}

export default function UserDetailsModal({
  user,
  requestMeta = null,
  footerActions = null,
  role,
  isCurrentUser = false,
  platformView = false,
  onClose,
}) {
  const modalRef = useRef(null);
  useModalFocusTrap(Boolean(user), onClose, modalRef);

  if (!user) return null;

  const isStoreOwner = user.roleId === 'role_admin';
  const isPending = user.status === 'PENDING_APPROVAL';
  const rawPerms = Array.isArray(role?.permissions) ? role.permissions : [];
  const hasAllAccess = isStoreOwner || rawPerms.includes('ALL');
  const expandedPerms = expandPermissions(rawPerms);
  const resolvedPermissions = hasAllAccess
    ? SYSTEM_PERMISSIONS
    : SYSTEM_PERMISSIONS.filter((p) => expandedPerms.includes(p.id));
  const categories = ['Products', 'Stock', 'Sales', 'Purchases', 'Administration'];

  return (
    <ModalPortal onClose={onClose}>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-base shrink-0">
              {(user.name || user.email || 'S').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900 truncate">
                  {user.name}
                </h2>
                {isCurrentUser && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    You
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate">{user.email}</p>
            </div>
          </div>
          <ModalCloseButton onClick={onClose} />
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {requestMeta}
          {/* Staff Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Account Status
              </span>
              <StatusBadge value={user.status === 'REJECTED' ? 'REJECTED' : isPending ? 'PENDING_APPROVAL' : user.isActive ? 'ACTIVE' : 'INACTIVE'}>
                {isPending && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                {!isPending && user.isActive && user.status !== 'REJECTED' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                {user.status === 'REJECTED' ? 'Rejected' : isPending ? 'Pending Approval' : user.isActive ? 'Active' : 'Deactivated'}
              </StatusBadge>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Joined Date
              </span>
              <span className="font-semibold text-slate-800">
                {formatJoinedDate(user.createdAt || user['createdAt '])}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Store Branch
              </span>
              <span className="font-semibold text-slate-800">
                {user.storeName || 'Store not recorded'}
              </span>
            </div>
          </div>

          {/* Assigned Role Details */}
          <div className="staff-assigned-role p-4 rounded-xl bg-blue-50/50 border border-blue-200">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                Assigned Role
              </span>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                isStoreOwner
                  ? 'bg-purple-50 text-purple-700 border border-purple-200'
                  : 'bg-blue-100 text-blue-800 border border-blue-200'
              }`}>{"\n                "}<Icon name="shield" />{" "}{role?.name || 'Custom Staff'}
              </span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
              {role?.description || (platformView ? 'Role assigned within this store.' : 'Permissions are inherited from this role.')}
            </p>
          </div>

          {/* Role Permissions */}
          {platformView && !isStoreOwner && !Array.isArray(role?.permissions) && <p className="text-slate-500">Role permissions are unavailable.</p>}
          {(!platformView || isStoreOwner || Array.isArray(role?.permissions)) && <div>
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-2">
              Effective Permissions ({hasAllAccess ? SYSTEM_PERMISSIONS.length : resolvedPermissions.length})
            </span>

            {resolvedPermissions.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No operational permissions assigned to this role.</p>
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
          </div>}
        </div>

        {/* Footer */}
        {footerActions && <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/50 flex items-center justify-end gap-3 shrink-0">
          {footerActions && <div className="mr-auto flex flex-wrap items-center gap-2">{footerActions}</div>}
          
        </div>}
      </div>
    </div>
    </ModalPortal>
  );
}
