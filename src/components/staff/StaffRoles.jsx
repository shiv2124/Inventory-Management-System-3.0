import Icon from '../ui/Icon';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination, { SortSelect } from '../ui/Pagination';
import FilterSelect from '../ui/FilterSelect';
import { STAFF_SORTS, ROLE_SORTS } from '../../data/listSortOptions';
import Badge from '../ui/Badge';
import { StaffIdentity, StaffAccountStatus } from './ReadOnlyStaffTable';
import ActivationButton from '../ui/ActivationButton';
import DirectoryCard from '../patterns/DirectoryCard';
import Table from '../ui/Table';
import { TableScroll } from '../ui/Table';
import ListToolbar from '../patterns/ListToolbar';
import ListPanel from '../patterns/ListPanel';
import SearchInput from '../ui/SearchInput';
import PageHeader from '../patterns/PageHeader';
import Button from '../ui/Button';
// src/pages/staff/StaffRoles.jsx
import { useState, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useDeleteAction } from '../../hooks/useDeleteAction';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import RoleDetailsModal from './RoleDetailsModal';
import UserDetailsModal from './UserDetailsModal';

// Helper: Safe date formatter (handles Firestore Timestamp objects, ISO strings, or nulls)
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

export default function StaffRoles({ viewMode = 'USERS', onOpenAddUser, onOpenAddRole }) {
  const { users, roles, currentUser, can, canReadUsers, activateUser, toggleUserStatus, deleteUser, deleteRole, isAdmin } = useAuth();
  const { approvals, approveItem, closeOrphanUserTicket } = useData();
  const currentTab = viewMode === 'ROLES' ? 'roles' : 'directory';
  const [searchQuery, setSearchQuery] = useState('');

  // Holds the user selected for permanent deletion
  const [userToDelete, setUserToDelete] = useState(null);
  const [deleteNotice, setDeleteNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const { isDeleting, runDelete } = useDeleteAction();

  // Holds the role selected for permanent deletion
  const [roleToDelete, setRoleToDelete] = useState(null);
  const [roleDeleteError, setRoleDeleteError] = useState('');

  // Holds the role or staff member selected for viewing full details
  const [selectedRole, setSelectedRole] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);

  const deleteUserModalRef = useRef(null);
  const deleteRoleModalRef = useRef(null);

  useModalFocusTrap(Boolean(userToDelete), () => { if (!isDeleting) setUserToDelete(null); }, deleteUserModalRef);
  useModalFocusTrap(
    Boolean(roleToDelete),
    () => {
      setRoleToDelete(null);
      setRoleDeleteError('');
    },
    deleteRoleModalRef
  );

  // Helper: Find role object by roleId safely
  function getRole(roleId) {
    const found = roles.find(r => r.id === roleId);
    return {
      name: found?.name || 'Custom Staff',
      description: found?.description || '',
      permissions: Array.isArray(found?.permissions) ? found.permissions : []
    };
  }

  // Filter staff by search query (null-safe against missing fields)
  const filteredUsers = users.filter(u => {
    const name = u.name || '';
    const email = u.email || '';
    const roleName = getRole(u.roleId)?.name || '';
    const q = searchQuery.trim().toLowerCase();
    return name.toLowerCase().includes(q) ||
           email.toLowerCase().includes(q) ||
           roleName.toLowerCase().includes(q);
  });

  const staffList = usePaginatedList(filteredUsers, { resetKey: JSON.stringify([currentTab, searchQuery]), sortOptions: STAFF_SORTS });

  const [roleFilter, setRoleFilter] = useState('ALL');
  const roleList = usePaginatedList(roles.filter(role => {
    if (role.id === 'role_admin' && !isAdmin) return false;
    const system = role.isSystem || role.id === 'role_admin';
    const assigned = users.some(u => u.roleId === role.id);
    return (role.name + ' ' + (role.description || '')).toLowerCase().includes(searchQuery.trim().toLowerCase()) && (roleFilter === 'ALL' || roleFilter === 'SYSTEM' && system || roleFilter === 'CUSTOM' && !system || roleFilter === 'ASSIGNED' && assigned || roleFilter === 'UNASSIGNED' && !assigned);
  }), { resetKey: JSON.stringify([searchQuery, roleFilter]), sortOptions: ROLE_SORTS, defaultPageSize: 9 });

  // Quick Approve right from the Staff Table
  async function handleQuickApprove(user) {
    setActionError('');
    const matchingTickets = approvals.filter(
      a =>
        a.type === 'USER' &&
        a.status === 'PENDING' &&
        (a.itemData?.id === user.id || a.itemData?.uid === user.id || a.itemData?.email === user.email)
    );
    if (matchingTickets.length > 0) {
      for (const ticket of matchingTickets) {
        const res = await approveItem(ticket.id, { activateUser });
        if (res && res.success === false) {
          setActionError(res.message || 'Unable to approve staff account.');
          return;
        }
      }
    } else {
      const res = await activateUser(user.id);
      if (res && res.success === false) {
        setActionError(res.message || 'Unable to activate staff account.');
        return;
      }
    }
    setDeleteNotice(`Staff account "${user.name}" approved and activated!`);
    setTimeout(() => setDeleteNotice(''), 4000);
  }

  // Permanently delete user from Firebase, localStorage, and active sessions
  async function handleConfirmDelete() {
    if (!userToDelete) return;
    setActionError('');
    const target = userToDelete;
    const res = await runDelete(async () => {
      const result = await deleteUser(target.id);
      if (result.success && closeOrphanUserTicket) await closeOrphanUserTicket(target.id, target.email);
      return result;
    });
    if (!res) return;
    if (res.success) {
      setDeleteNotice(res.message || 'Staff account deleted.');
      setTimeout(() => setDeleteNotice(''), 4500);
      setUserToDelete(null);
    } else {
      setActionError(res.message || 'Unable to delete user.');
    }
  }

  return (
    <div ref={node => currentTab === 'roles' ? roleList.attachTop(node) : staffList.attachTop(node)} tabIndex={-1} className="page outline-none">

      {/* 1. Header Banner */}
      <PageHeader title={currentTab === 'roles' ? 'Roles & Permissions' : 'Staff Directory'} subtitle={<>
            {currentTab === 'roles'
              ? 'Define custom store roles and assign granular operational permissions.'
              : 'Manage your store employees, assigned roles, and account statuses.'}
          </>} actions={<>
          {currentTab === 'roles' && can('roles_manage') && (
            <Button variant="primary"
              onClick={() => onOpenAddRole(null)}

            >
              <span><Icon name="shield" /></span> + Add Role
            </Button>
          )}
          {currentTab === 'directory' && can('users_manage') && (
            <Button variant="primary"
              onClick={onOpenAddUser}

            >
              <span><Icon name="user" /></span> + Add User
            </Button>
          )}
        </>} />

      {/* Manager Notice Banner */}
      {!isAdmin && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
          <span><Icon name="info" /></span>
          <span>
            <strong>Store Manager View:</strong> Accounts or role changes you submit will be reviewed and activated by the Store Owner.
          </span>
        </div>
      )}

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center justify-between">
          <span><Icon name="alert" />{" "}{actionError}</span>
          <button
            onClick={() => setActionError('')}
            className="text-rose-500 hover:text-rose-800 text-xs px-2 py-0.5 rounded cursor-pointer"
           aria-label="Dismiss message" title="Dismiss message">
            <Icon name="x" />
          </button>
        </div>
      )}

      {currentTab === 'roles' && deleteNotice && <p role="status" className="form-success">{deleteNotice}</p>}
      {/* TAB 1: STAFF DIRECTORY */}
      {currentTab === 'directory' && (
        <ListPanel>

          {/* Delete Notice Banner */}
          {deleteNotice && (
            <div className="mx-4 mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center justify-between animate-in fade-in">
              <span className="flex items-center gap-2">
                <span><Icon name="check" /></span> {deleteNotice}
              </span>
              <button
                onClick={() => setDeleteNotice('')}
                className="text-emerald-600 hover:text-emerald-900 text-xs px-2 py-0.5 rounded cursor-pointer"
               aria-label="Dismiss message" title="Dismiss message">
                <Icon name="x" />
              </button>
            </div>
          )}

          {/* Search Bar */}
          <ListToolbar>
            <SearchInput placeholder="Search by name, email, or role..."
value={searchQuery}
onChange={e => setSearchQuery(e.target.value)}  />
            <div className="toolbar-controls">
              <SortSelect list={staffList} />
            </div>
          </ListToolbar>

          {/* Table */}
          <TableScroll>
            <Table>
              <thead >
                <tr>
                  <th >Staff Member</th>
                  <th >Assigned Role</th>
                  <th >Account Status</th>
                  <th >Joined Date</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {staffList.items.map(user => {
                  const userRole = getRole(user.roleId);
                  const isStoreOwner = user.roleId === 'role_admin';
                  const isPending = user.status === 'PENDING_APPROVAL';

                  return (
                    <tr
                      key={user.id}
                      onClick={() => setSelectedUser(user)}
                      className="interactive-row"
                    >
                      {/* Name & Email */}
                      <td><StaffIdentity user={user} isCurrent={user.id === currentUser?.id} /></td>

                      {/* Role */}
                      <td >
                        <Badge tone={isStoreOwner
                            ? "accent"
                            : "info"} >
                          {userRole.name}
                        </Badge>
                      </td>

                      {/* Status */}
                      <td><StaffAccountStatus user={user} /></td>

                      {/* Joined Date */}
                      <td className="text-slate-500">
                        {formatJoinedDate(user.createdAt || user['createdAt '])}
                      </td>

                      {/* Actions */}
                      <td className="text-right">
                        {/* 1. If Pending -> Quick Approve (if permitted & not own submission) or Delete (if users_manage) */}
                        {isPending && (can('approve_staff') || can('users_manage')) ? (
                          <div className="flex items-center justify-end gap-1.5">
                            {can('approve_staff') && (isAdmin || user.createdByUid !== (currentUser?.uid || currentUser?.id)) && (
                              <Button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickApprove(user);
                                }}
                                variant="success" size="small"
                              >{"\n                                "}<Icon name="check" />{" Approve\n                              "}</Button>
                            )}
                            {can('users_manage') && user.id !== currentUser?.id && (
                              <Button variant="danger"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setUserToDelete(user);
                                }}

                                title="Delete staff request"
                              >{"\n                                "}<Icon name="trash" />{" Delete\n                              "}</Button>
                            )}
                          </div>
                        ) : isStoreOwner ? (
                          <span className="text-[11px] text-slate-400 italic">Protected</span>
                        ) : (
                          /* 2. Staff Management Actions: Deactivate / Activate AND Delete (never on self) */
                          can('users_manage') && user.id !== currentUser?.id && (
                            <div className="flex items-center justify-end gap-1.5">
                              <ActivationButton isActive={user.isActive}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  setActionError('');
                                  const res = await toggleUserStatus(user.id);
                                  if (res && res.success === false) {
                                    setActionError(res.message || 'Unable to update staff status.');
                                  }
                                }}
                              />
                              <Button variant="danger"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setUserToDelete(user);
                                }}

                                title="Delete user permanently"
                              >
                                <span><Icon name="trash" /></span> Delete
                              </Button>
                            </div>
                          )
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </TableScroll>
        <Pagination list={staffList} label="staff members" />
          </ListPanel>
      )}

            {/* TAB 2: ROLES & PERMISSIONS CARDS */}
      {currentTab === 'roles' && (
        <ListPanel><ListToolbar><SearchInput label="Search roles" placeholder="Search roles and descriptions..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onClear={() => setSearchQuery('')} /><div className="toolbar-controls"><FilterSelect label="Role type" value={roleFilter} onChange={setRoleFilter} options={[{value:'ALL',label:'All roles'},{value:'SYSTEM',label:'System roles'},{value:'CUSTOM',label:'Custom roles'},...(canReadUsers ? [{value:'ASSIGNED',label:'Assigned'},{value:'UNASSIGNED',label:'Unassigned'}] : [])]} /><SortSelect list={roleList} /></div></ListToolbar>
        {!roleList.total && <p className="panel-empty">No matching roles.</p>}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 p-4">
          {roleList.items
            .map(role => {
              const activeStaffCount = users.filter(
                u => u.roleId === role.id && u.status !== 'PENDING_APPROVAL' && u.isActive === true
              ).length;
              const totalStaffCount = users.filter(u => u.roleId === role.id).length;
              const isSystemRole = role.isSystem || role.id === 'role_admin';

              return (
                <DirectoryCard
                  key={role.id}
                  onClick={() => setSelectedRole(role)}
                  className="group"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xl"><Icon name="shield" /></span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 uppercase">
                        {isSystemRole ? 'System Role' : 'Custom Role'}
                      </span>
                    </div>

                    <h3 className="font-bold text-sm text-slate-900 mt-2">{role.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed line-clamp-2">
                      {role.description || 'Custom role permissions'}
                    </p>

                    <div className="mt-3 pt-3 border-t border-slate-100">
                      {(() => {
                        const rolePerms = Array.isArray(role.permissions) ? role.permissions : [];
                        return (
                          <>
                            <span className="text-[11px] font-semibold text-slate-600 block mb-1.5">
                              Permissions ({rolePerms.length}):
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {rolePerms.slice(0, 4).map(p => (
                                <span key={p} className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium">
                                  {String(p).replace('_', ' ')}
                                </span>
                              ))}
                              {rolePerms.length > 4 && (
                                <span className="text-[10px] text-slate-400 self-center">
                                  +{rolePerms.length - 4} more
                                </span>
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="font-medium text-slate-600">
                      {!canReadUsers
                        ? 'Staff Count Protected'
                        : totalStaffCount > activeStaffCount
                        ? `${activeStaffCount} Active Staff (${totalStaffCount} Total)`
                        : `${activeStaffCount} Active Staff`}
                    </span>

                    {/* PROMINENT EDIT & DELETE ROLE BUTTONS */}
                    {!isSystemRole && can('roles_manage') ? (
                      <div className="flex items-center gap-1.5">
                        <Button variant="edit"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenAddRole(role);
                          }}

                          title="Edit Role & Permissions"
                        >
                          <span><Icon name="edit" /></span> Edit
                        </Button>
                        <Button variant="danger"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRoleDeleteError('');
                            setRoleToDelete(role);
                          }}

                          title="Delete Role"
                        >
                          <span><Icon name="trash" /></span> Delete
                        </Button>
                      </div>
                    ) : isSystemRole ? (
                      <span className="text-[10px] text-slate-400 italic bg-slate-100 px-2 py-0.5 rounded">
                        System Protected
                      </span>
                    ) : null}
                  </div>
                </DirectoryCard>
              );
            })}
        </div><Pagination list={roleList} label="roles" pageSizes={[9, 18, 36]} /></ListPanel>
      )}

      {/* CONFIRM DELETE MODAL */}
      {userToDelete && (
        <ModalPortal onClose={() => { if (!isDeleting) setUserToDelete(null); }}><div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div ref={deleteUserModalRef} aria-busy={isDeleting} className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-lg shrink-0">{"\n                "}<Icon name="trash" />{"\n              "}</div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Staff Member?</h3>
                <p className="text-xs text-slate-500">Permanent credential & database removal</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Are you sure you want to permanently delete <strong>{userToDelete.name}</strong> (<span className="font-mono text-slate-700">{userToDelete.email}</span>)?
              <br /><br />
              This will completely remove their account from <strong>Firebase Firestore</strong>, erase their credentials from <strong>LocalStorage</strong>, and instantly terminate any active login sessions across all devices.
            </p>

            {actionError && <p role="alert" className="mb-3 text-xs text-rose-700">{actionError}</p>}
            {isDeleting && <p role="status" className="text-xs text-slate-500 mb-3">Deleting. Please wait...</p>}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <ModalCloseButton disabled={isDeleting} onClick={() => setUserToDelete(null)} className="absolute top-4 right-4" />
              <Button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                variant="destructive"
              >
                {isDeleting ? 'Deleting User...' : 'Yes, Delete User'}
              </Button>
            </div>
          </div>
        </div></ModalPortal>
      )}

      {/* CONFIRM DELETE ROLE MODAL */}
      {roleToDelete && (
        <ModalPortal onClose={() => { if (!(isDeleting)) (() => {
                  setRoleToDelete(null);
                  setRoleDeleteError('');
                })(); }}><div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div ref={deleteRoleModalRef} aria-busy={isDeleting} className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center text-lg shrink-0">{"\n                "}<Icon name="trash" />{"\n              "}</div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Custom Role?</h3>
                <p className="text-xs text-slate-500">Permanent role removal from database</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Are you sure you want to permanently delete the role <strong>"{roleToDelete.name}"</strong>?
              <br /><br />
              This will completely remove this role from <strong>Cloud Firebase</strong> and <strong>LocalStorage</strong>. It will no longer be available when assigning roles to staff.
            </p>

            {roleDeleteError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">{"\n                "}<Icon name="alert" />{" "}{roleDeleteError}
              </div>
            )}
            {isDeleting && <p role="status" className="mb-3 text-xs text-slate-500">Deleting role. Please wait...</p>}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <ModalCloseButton disabled={isDeleting} onClick={() => {
                  setRoleToDelete(null);
                  setRoleDeleteError('');
                }} className="absolute top-4 right-4" />
              <Button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  const res = await runDelete(() => deleteRole(roleToDelete.id));
                  if (!res) return;
                  if (res.success) {
                    setRoleToDelete(null);
                    setRoleDeleteError('');
                    setDeleteNotice(res.message || 'Role deleted.');
                    setTimeout(() => setDeleteNotice(''), 4500);
                  } else {
                    setRoleDeleteError(res.message);
                  }
                }}
                variant="destructive"
              >
                {isDeleting ? 'Deleting Role...' : 'Yes, Delete Role'}
              </Button>
            </div>
          </div>
        </div></ModalPortal>
      )}

      {/* ROLE DETAILS MODAL */}
      <RoleDetailsModal
        role={selectedRole}
        users={users}
        canViewStaffCount={canReadUsers}
        onClose={() => setSelectedRole(null)}
        onEdit={(role) => onOpenAddRole(role)}
        onDelete={(role) => {
          setRoleDeleteError('');
          setRoleToDelete(role);
        }}
        canEdit={can('roles_manage')}
        canDelete={can('roles_manage')}
      />

      {/* STAFF MEMBER DETAILS MODAL */}
      <UserDetailsModal
        user={selectedUser}
        role={selectedUser ? getRole(selectedUser.roleId) : null}
        isCurrentUser={Boolean(selectedUser && selectedUser.id === currentUser?.id)}
        onClose={() => setSelectedUser(null)}
      />

    </div>
  );
}
