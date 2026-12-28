const TONES = { neutral: 'badge-neutral', info: 'badge-info', success: 'badge-success', warning: 'badge-warning', danger: 'badge-danger', accent: 'badge-accent' };

export default function Badge({ tone = 'neutral', className = '', children, ...props }) {
  return <span className={`badge ${TONES[tone] || TONES.neutral} ${className}`.trim()} {...props}>{children}</span>;
}

const STATUS_TONES = { ACTIVE: 'success', APPROVED: 'success', VERIFIED: 'success', COMPLETED: 'success', IN_STOCK: 'success', PENDING: 'warning', PENDING_APPROVAL: 'warning', LOW_STOCK: 'warning', ORDERED: 'info', PO_CREATED: 'info', PARTIALLY_RECEIVED: 'info', CHANGES_REQUESTED: 'danger', REJECTED: 'danger', OUT_OF_STOCK: 'danger' };

export function AccountStatusBadge({ status = 'ACTIVE', children, ...props }) {
  const active = status === 'ACTIVE';
  const pending = status === 'PENDING_APPROVAL';
  return <Badge tone={active ? 'success' : pending ? 'warning' : 'neutral'} {...props}>
    {(active || pending) && <span className={`staff-status-dot ${active ? 'active' : 'pending'}`} />}
    {children ?? (active ? 'Active' : pending ? 'Pending approval' : 'Deactivated')}
  </Badge>;
}

export function StatusBadge({ value = 'ACTIVE', children, ...props }) {
  if (['ACTIVE', 'INACTIVE', 'DEACTIVATED', 'PENDING_APPROVAL'].includes(value))
    return <AccountStatusBadge status={value} {...props}>{children}</AccountStatusBadge>;
  const label=String(value).toLowerCase().replaceAll('_',' ');
  return <Badge tone={STATUS_TONES[value] || 'neutral'} {...props}>{children ?? label.charAt(0).toUpperCase()+label.slice(1)}</Badge>;
}
