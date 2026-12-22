import Badge from '../ui/Badge';
import AccountStatusBadge from '../ui/AccountStatusBadge';
import Table, { TableScroll } from '../ui/Table';

export function StaffIdentity({ user, isCurrent = false }) {
  return <div className="staff-identity">
    <span className="staff-identity-avatar">{(user.name || user.email || '?').charAt(0).toUpperCase()}</span>
    <span className="min-w-0"><span className="staff-identity-name">{user.name || 'Name unavailable'}{isCurrent && <small className="staff-identity-current"> (You)</small>}</span><span className="staff-identity-email">{user.email || 'Email unavailable'}</span></span>
  </div>;
}

export function StaffAccountStatus({ user }) {
  return <AccountStatusBadge status={user.status === 'PENDING_APPROVAL' ? 'PENDING_APPROVAL' : user.isActive ? 'ACTIVE' : 'DEACTIVATED'} />;
}

function joinedDate(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const date = value?.toDate?.() || (typeof value?.seconds === 'number' ? new Date(value.seconds * 1000) : value instanceof Date ? value : null);
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : 'Not recorded';
}

export default function ReadOnlyStaffTable({ users, showStore = true, onSelect }) {
  return <TableScroll><Table>
    <thead><tr><th>Staff member</th><th>Assigned role</th><th>Account status</th><th>Joined date</th>{showStore && <th>Store</th>}</tr></thead>
    <tbody className="divide-y divide-slate-100 font-medium">{users.map(user => <tr key={`${user.storeId || ''}:${user.id}`} className={onSelect ? 'interactive-row' : undefined} onClick={onSelect ? event => {
      const button = event.currentTarget.querySelector('button');
      if (event.detail > 0 && button) button.setAttribute('data-pointer-focus', '');
      button?.focus({ preventScroll: true });
      onSelect(user);
    } : undefined}>
      <td>{onSelect ? <button type="button" className="staff-identity-button" onBlur={event => event.currentTarget.removeAttribute('data-pointer-focus')} onKeyDown={event => event.currentTarget.removeAttribute('data-pointer-focus')} aria-label={`View details for ${user.name || user.email || 'staff member'}`}><StaffIdentity user={user} /></button> : <StaffIdentity user={user} />}</td>
      <td><Badge tone={user.roleId === 'role_admin' ? 'accent' : 'info'}>{user.roleName}</Badge></td>
      <td><StaffAccountStatus user={user} /></td>
      <td className="text-slate-500">{joinedDate(user.createdAt || user['createdAt '])}</td>
      {showStore && <td className="text-slate-700">{user.storeName}</td>}
    </tr>)}</tbody>
  </Table></TableScroll>;
}
