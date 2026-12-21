import { useMemo, useState } from 'react';
import { STAFF_SORTS } from '../../data/listSortOptions';
import usePaginatedList from '../../hooks/usePaginatedList';
import ListPanel from '../patterns/ListPanel';
import ListToolbar from '../patterns/ListToolbar';
import SearchInput from '../ui/SearchInput';
import FilterSelect from '../ui/FilterSelect';
import Pagination, { SortSelect } from '../ui/Pagination';
import ReadOnlyStaffTable from '../staff/ReadOnlyStaffTable';
import UserDetailsModal from '../staff/UserDetailsModal';

export default function PlatformUserDirectory({ users, stores, loading, error, initialStore = 'ALL' }) {
  const [search, setSearch] = useState('');
  const [store, setStore] = useState(initialStore);
  const [selectedUser, setSelectedUser] = useState(null);
  const currentSelection = selectedUser && users.find(user => user.id === selectedUser.id && user.storeId === selectedUser.storeId);
  const filtered = useMemo(() => users.filter(user => {
    const term = search.trim().toLowerCase();
    return (store === 'ALL' || user.storeId === store) &&
      [user.name, user.email, user.roleName, user.storeName].some(value => String(value || '').toLowerCase().includes(term));
  }), [users, search, store]);
  const list = usePaginatedList(filtered, { resetKey: JSON.stringify([search, store]), sortOptions: STAFF_SORTS });
  const options = [{ value: 'ALL', label: 'All stores' }, ...stores.map(item => ({ value: item.id, label: item.name || item.id })).sort((a, b) => a.label.localeCompare(b.label))];
  return <ListPanel>
    <ListToolbar search={<SearchInput placeholder="Search by name, email, or role..." value={search} onChange={event => setSearch(event.target.value)} onClear={() => setSearch('')} />}>
      <div className="toolbar-controls">
        <FilterSelect label="Filter by store" value={store} onChange={setStore} options={options} />
        <SortSelect list={list} />
      </div>
    </ListToolbar>
    {error ? <p className="directory-message" role="alert">{error}</p> : loading ? <p className="directory-message" role="status">Loading store users…</p> :
      !list.total ? <p className="directory-message">No matching users found.</p> : <ReadOnlyStaffTable users={list.items} onSelect={setSelectedUser} />}
    {!loading && !error && <Pagination list={list} label="users" />}
    {currentSelection && <UserDetailsModal user={currentSelection} role={{ ...currentSelection.roleDetails, name: currentSelection.roleName }} platformView onClose={() => setSelectedUser(null)} />}
  </ListPanel>;
}
