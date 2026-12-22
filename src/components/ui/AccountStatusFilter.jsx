import FilterSelect from './FilterSelect';

export default function AccountStatusFilter({ value, onChange, label = 'Filter by status', includePending = false }) {
  return <FilterSelect label={label} value={value} onChange={onChange} options={[
    { value: 'ALL', label: 'All statuses' },
    { value: 'ACTIVE', label: 'Active' },
    { value: 'DEACTIVATED', label: 'Deactivated' },
    ...(includePending ? [{ value: 'PENDING_APPROVAL', label: 'Pending approval' }] : [])
  ]} />;
}
