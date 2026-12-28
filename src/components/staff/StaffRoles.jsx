import Icon from '../ui/Icon';
import DeleteDialog from '../ui/DeleteDialog';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination, { SortSelect } from '../ui/Pagination';
import FilterSelect from '../ui/FilterSelect';
import AccountStatusFilter from '../ui/AccountStatusFilter';
import { STAFF_SORTS, ROLE_SORTS } from '../../data/listSortOptions';
import Badge from '../ui/Badge';
import { StaffIdentity, StaffAccountStatus } from './ReadOnlyStaffTable';
import ActivationButton from '../ui/ActivationButton';
import DirectoryCard from '../patterns/DirectoryCard';
import Table from '../ui/Table';
import { TableScroll } from '../ui/Table';
import ListToolbar from '../patterns/ListToolbar';
import ListPanel from '../patterns/ListPanel';
import EmptyListState from '../patterns/EmptyListState';
import SearchInput from '../ui/SearchInput';
import PageHeader from '../patterns/PageHeader';
import Button from '../ui/Button';
// src/pages/staff/StaffRoles.jsx
import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { publishAction } from '../../hooks/actionFeedback';
import { useAuth } from '../../context/AuthContext';
import { matchesDetails } from '../../utils/detailSearch';
import { SYSTEM_PERMISSIONS, expandPermissions } from '../../data/permissions';
import { useData } from '../../context/DataContext';
import { useDeleteAction } from '../../hooks/useDeleteAction';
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
  const [staffStatusFilter, setStaffStatusFilter] = useState('ALL');
  const focusId = new URLSearchParams(useLocation().search).get('focus');
  /* eslint-disable react-hooks/set-state-in-effect -- Reset filters when navigating to a newly focused record. */
  useEffect(() => { if (focusId) { setSearchQuery(''); setStaffStatusFilter('ALL'); } }, [focusId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Holds the user selected for permanent deletion
  const [userToDelete, setUserToDelete] = useState(null);
  const [actionError, setActionError] = useState('');
  const { isDeleting, runDelete } = useDeleteAction();

  // Holds the role selected for permanent deletion
  const [roleToDelete, setRoleToDelete] = useState(null);
  const [roleDeleteError, setRoleDeleteError] = useState('');

  // Holds the role or staff member selected for viewing full details
  const [selectedRole, setSelectedRole] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);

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
    const status = u.status === 'PENDING_APPROVAL' ? 'PENDING_APPROVAL' : u.isActive ? 'ACTIVE' : 'DEACTIVATED';
    const role = getRole(u.roleId);
    const permissions = can('roles_manage') ? SYSTEM_PERMISSIONS.filter(p => expandPermissions(role?.permissions || []).includes(p.id)).map(p => [p.label, p.description]) : [];
    return (staffStatusFilter === 'ALL' || status === staffStatusFilter) &&
      matchesDetails(q, name, email, roleName, role?.description, status, formatJoinedDate(u.createdAt || u['createdAt ']), u.storeName, permissions);
  });

  const staffList = usePaginatedList(filteredUsers, { resetKey: JSON.stringify([currentTab, searchQuery, staffStatusFilter]), sortOptions: STAFF_SORTS });

  const [roleFilter, setRoleFilter] = useState('ALL');
  /* eslint-disable react-hooks/set-state-in-effect -- Reset filters when navigating to a newly focused record. */
  useEffect(() => { if (focusId) setRoleFilter('ALL'); }, [focusId]);
  /* eslint-enable react-hooks/set-state-in-effect */
  const roleList = usePaginatedList(roles.filter(role => {
    if (role.id === 'role_admin' && !isAdmin) return false;
    const system = role.isSystem || role.id === 'role_admin';
    const assigned = users.some(u => u.roleId === role.id);
    const granted = role.id === 'role_admin' ? SYSTEM_PERMISSIONS : SYSTEM_PERMISSIONS.filter(p => expandPermissions(role.permissions || []).includes(p.id));
    return matchesDetails(searchQuery, role.name, role.description, system ? 'System Role' : 'Custom Role',
      granted.map(p => [p.label, p.description]), canReadUsers ? users.filter(u => u.roleId === role.id).map(u => [u.name, u.email]) : []) && (roleFilter === 'ALL' || roleFilter === 'SYSTEM' && system || roleFilter === 'CUSTOM' && !system || roleFilter === 'ASSIGNED' && assigned || roleFilter === 'UNASSIGNED' && !assigned);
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
    publishAction(`Staff account "${user.name}" approved and activated!`);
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
      publishAction(res.message || 'Staff account deleted.');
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

      {/* TAB 1: STAFF DIRECTORY */}
      {currentTab === 'directory' && (
        <ListPanel>

          {/* Search Bar */}
          <ListToolbar>
            <SearchInput placeholder="Search by name, email, or role..."
value={searchQuery}
onChange={e => setSearchQuery(e.target.value)}  />
            <div className="toolbar-controls">
              <AccountStatusFilter value={staffStatusFilter} onChange={setStaffStatusFilter} label="Filter staff by status" includePending />
              <SortSelect list={staffList} />
            </div>
          </ListToolbar>

          {/* Table */}
          {!staffList.total ? <EmptyListState icon="users" title="No Staff Members Found" description="No staff members match this directory." /> : <TableScroll>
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
                      data-record-focused={focusId === user.id || undefined}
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
                              {user.status !== 'DELETION_PENDING' && <ActivationButton confirm isActive={user.isActive}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  setActionError('');
                                  const res = await toggleUserStatus(user.id);
                                  if (res?.success) publishAction(`${user.name} ${user.isActive ? 'deactivated' : 'activated'} successfully.`);
                                  if (res && res.success === false) {
                                    setActionError(res.message || 'Unable to update staff status.');
                                  }
                                }}
                              />}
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
          </TableScroll>}
        <Pagination list={staffList} label="staff members" />
          </ListPanel>
      )}

            {/* TAB 2: ROLES & PERMISSIONS CARDS */}
      {currentTab === 'roles' && (
        <ListPanel><ListToolbar><SearchInput label="Search roles" placeholder="Search roles and descriptions..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onClear={() => setSearchQuery('')} /><div className="toolbar-controls"><FilterSelect label="Role type" value={roleFilter} onChange={setRoleFilter} options={[{value:'ALL',label:'All roles'},{value:'SYSTEM',label:'System roles'},{value:'CUSTOM',label:'Custom roles'},...(canReadUsers ? [{value:'ASSIGNED',label:'Assigned'},{value:'UNASSIGNED',label:'Unassigned'}] : [])]} /><SortSelect list={roleList} /></div></ListToolbar>
        {!roleList.total && <EmptyListState icon="shield" title="No Roles Found" description="No roles match your active search or filter selection." />}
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
                      data-record-focused={focusId === role.id || undefined}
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

      {userToDelete && <DeleteDialog title="Delete Staff Member?" subtitle="Permanent credential & database removal"
        onClose={() => setUserToDelete(null)} onConfirm={handleConfirmDelete} busy={isDeleting} error={actionError}
        confirmLabel="Yes, Delete User" busyLabel="Deleting User…">
        <p>Are you sure you want to permanently delete <strong>{userToDelete.name}</strong> ({userToDelete.email})?</p>
        <p>This permanently deletes their Firebase Authentication account and staff profile. Their store access is disabled first. Existing transaction records are retained.</p>
      </DeleteDialog>}

      {roleToDelete && <DeleteDialog title="Delete Custom Role?" subtitle="Permanent role removal from database"
        onClose={() => { setRoleToDelete(null); setRoleDeleteError(''); }} busy={isDeleting} error={roleDeleteError}
        confirmLabel="Yes, Delete Role" busyLabel="Deleting Role…" onConfirm={async () => {
          const res = await runDelete(() => deleteRole(roleToDelete.id));
          if (!res) return;
          if (res.success) {
            setRoleToDelete(null);
            setRoleDeleteError('');
            publishAction(res.message || 'Role deleted.');
          } else setRoleDeleteError(res.message);
        }}>
        <p>Are you sure you want to permanently delete the role <strong>"{roleToDelete.name}"</strong>?</p>
        <p>It will no longer be available when assigning roles to staff.</p>
      </DeleteDialog>}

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
