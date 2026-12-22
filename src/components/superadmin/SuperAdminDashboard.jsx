import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { matchesDetails } from '../../utils/detailSearch';
import { useLocation, useNavigate } from 'react-router-dom';
import { db } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import Icon from '../ui/Icon';
import { WorkspaceBrand, WorkspaceNavLabel, WorkspaceNavButton, WorkspaceHeaderLeft, WorkspaceProfileTrigger } from '../layout/WorkspaceChrome';
import { validateEmail, validatePassword } from '../../utils/validation';
import { COUNTRY_PHONE_CODES } from '../../data/countryPhoneCodes';
import { CountryCodePicker } from '../purchases/AddSupplierModal';
import Input from '../ui/Input';
import NumberInput from '../ui/NumberInput';
import SearchInput from '../ui/SearchInput';
import AccountStatusFilter from '../ui/AccountStatusFilter';
import Pagination, { SortSelect } from '../ui/Pagination';
import usePaginatedList from '../../hooks/usePaginatedList';
import ModalPortal from '../ui/ModalPortal';
import ThemeToggle from '../ui/ThemeToggle';
import PlatformUserDirectory from './PlatformUserDirectory';
import PlatformOverview from './PlatformOverview';
import ReadOnlyStaffTable from '../staff/ReadOnlyStaffTable';
import UserDetailsModal from '../staff/UserDetailsModal';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import PageHeader from '../patterns/PageHeader';
import ListPanel from '../patterns/ListPanel';
import ListToolbar from '../patterns/ListToolbar';
import Table, { TableScroll } from '../ui/Table';
import DetailsList from '../ui/DetailsList';
import ModalCloseButton from '../ui/ModalCloseButton';
import SuccessNotice from '../ui/SuccessNotice';
import AccountStatusBadge from '../ui/AccountStatusBadge';
import ActivationButton from '../ui/ActivationButton';
import StoreLifecycleDialog from './StoreLifecycleDialog';
import '../../styles/superadmin.css';

const ACCOUNT_SORTS = [
  { value: 'name-asc', label: 'Name A–Z', field: 'name' },
  { value: 'name-desc', label: 'Name Z–A', field: 'name', direction: 'desc' },
  { value: 'newest', label: 'Newest first', field: 'createdAt', type: 'date', direction: 'desc' },
  { value: 'oldest', label: 'Oldest first', field: 'createdAt', type: 'date' },
];

function formatDate(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function initials(value = '') {
  return value.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'S';
}

export default function SuperAdminDashboard({ currentUser, onLogout }) {
  const { createStore } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [stores, setStores] = useState([]);
  const [accounts, setAccounts] = useState({});
  const [memberships, setMemberships] = useState([]);
  const [users, setUsers] = useState({});
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [roleDetails, setRoleDetails] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [queryText, setQueryText] = useState('');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [fieldErrors, setFieldErrors] = useState({});
  const [storeName, setStoreName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [phoneIso, setPhoneIso] = useState('IN');
  const [phoneCountry, setPhoneCountry] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [storeMargin, setStoreMargin] = useState('');
  const [notes, setNotes] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [sidebarCompact, setSidebarCompact] = useState(() => localStorage.getItem('ims_platform_sidebar_compact') === 'true');
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const stored = Number(localStorage.getItem('ims_platform_sidebar_width'));
    return Number.isFinite(stored) && stored >= 200 && stored <= 320 ? stored : 240;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [selectedStoreId, setSelectedStoreId] = useState(null);
  const [storeAction, setStoreAction] = useState(null);
  const [selectedStoreUser, setSelectedStoreUser] = useState(null);
  const storeDialogRef = useRef(null);
  const [storeMargins, setStoreMargins] = useState({});
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);
  const onboardingRefs = useRef({});
  const pointerOpenedStore = useRef(false);
  const noticeRef = useRef(null);
  const errorRef = useRef(null);
  const route = location.pathname === '/platform/users' ? 'users' : location.pathname === '/platform/accounts' ? 'accounts' : location.pathname === '/platform/onboarding' ? 'onboarding' : 'overview';
  const selectedCountry = COUNTRY_PHONE_CODES.find(country => country.iso === phoneIso && country.code === phoneCountry) || COUNTRY_PHONE_CODES[0];
  const selectedStore = stores.find(store => store.id === selectedStoreId);
  useModalFocusTrap(Boolean(selectedStore), () => setSelectedStoreId(null), storeDialogRef);
  const selectedStoreAccount = selectedStore ? accounts[selectedStore.id] || {} : {};
  const selectedShopProfile = selectedStoreAccount.shopProfile || {};
  const selectedMinimumMargin = selectedStore ? (storeMargins[selectedStore.id] ?? selectedStore.initialMinimumMargin) : null;

  useEffect(() => {
    if (route !== 'onboarding') return undefined;
    const frame = requestAnimationFrame(() => focusOnboardingField('storeName'));
    return () => cancelAnimationFrame(frame);
  }, [route]);

  useEffect(() => {
    if (!notice) return undefined;
    requestAnimationFrame(() => noticeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    const timeout = window.setTimeout(() => setNotice(''), 5000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    if (!error) return;
    requestAnimationFrame(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }, [error]);

  useEffect(() => {
    if (!location.pathname.startsWith('/platform')) navigate('/platform/overview', { replace: true });
  }, [location.pathname, navigate]);

  useEffect(() => {
    function resize(event) {
      if (!isResizing) return;
      const next = Math.max(200, Math.min(320, event.clientX));
      if (event.clientX < 96) {
        setSidebarCompact(true);
        localStorage.setItem('ims_platform_sidebar_compact', 'true');
      } else {
        setSidebarCompact(false);
        localStorage.setItem('ims_platform_sidebar_compact', 'false');
        setSidebarWidth(next);
        localStorage.setItem('ims_platform_sidebar_width', String(next));
      }
    }
    function stop() { setIsResizing(false); }
    if (isResizing) {
      window.addEventListener('mousemove', resize);
      window.addEventListener('mouseup', stop);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    }
    return () => {
      window.removeEventListener('mousemove', resize);
      window.removeEventListener('mouseup', stop);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing]);

  useEffect(() => {
    if (!profileOpen) return undefined;
    function closeOutside(event) {
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setProfileOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [profileOpen]);

  useEffect(() => {
    if (!selectedStoreId) return undefined;
    function closeOnEscape(event) { if (event.key === 'Escape') setSelectedStoreId(null); }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedStoreId]);

  useEffect(() => {
    let storesLoaded = false;
    let accountsLoaded = false;
    let membershipsLoaded = false;
    let usersLoaded = false;
    const reportError = failure => setError(`Platform data could not load: ${failure.message}`);
    const stops = [
      onSnapshot(collection(db, 'stores'), snapshot => {
        setStores(snapshot.docs.map(item => ({ id: item.id, ...item.data() })));
        storesLoaded = true;
        if (storesLoaded && accountsLoaded && membershipsLoaded && usersLoaded) setError('');
      }, reportError),
      onSnapshot(collection(db, 'store_accounts'), snapshot => {
        setAccounts(Object.fromEntries(snapshot.docs.map(item => [item.id, item.data()])));
        accountsLoaded = true;
        if (storesLoaded && accountsLoaded && membershipsLoaded && usersLoaded) setError('');
      }, reportError),
      onSnapshot(collection(db, 'store_memberships'), snapshot => {
        setMemberships(snapshot.docs.map(item => ({ ...item.data(), uid: item.id })));
        membershipsLoaded = true;
        if (storesLoaded && accountsLoaded && membershipsLoaded && usersLoaded) setError('');
      }, reportError),
      onSnapshot(collection(db, 'users'), snapshot => {
        setUsers(Object.fromEntries(snapshot.docs.map(item => [item.id, item.data()])));
        usersLoaded = true;
        setUsersLoaded(true);
        setUsersError('');
        if (storesLoaded && accountsLoaded && membershipsLoaded) setError('');
      }, failure => {
        setUsersLoaded(true);
        setUsersError(failure.code === 'permission-denied' ? 'User profiles could not be read. Publish the updated Firestore rules for this Firebase project and sign in as a Super Admin.' : 'User profiles could not be loaded: ' + failure.message);
      })
    ];
    return () => stops.forEach(stop => stop());
  }, []);

  useEffect(() => {
    const stops = stores.map(store => onSnapshot(doc(db, 'stores', store.id, 'margin_policies', 'store'), snapshot => {
      setStoreMargins(previous => ({ ...previous, [store.id]: snapshot.exists() ? snapshot.data().minimum : null }));
    }, () => {}));
    return () => stops.forEach(stop => stop());
  }, [stores]);

  const activeUsers = useMemo(() => memberships.filter(member => member.isActive === true && member.storeId && (users[member.uid]?.isActive ?? users[member.uid]?.['isActive '] ?? true) === true && (users[member.uid]?.status || 'ACTIVE') === 'ACTIVE'), [memberships, users]);
  const counts = useMemo(() => activeUsers.reduce((result, member) => {
    result[member.storeId] = (result[member.storeId] || 0) + 1;
    return result;
  }, {}), [activeUsers]);
  const activeStores = stores.filter(store => (store.status || 'ACTIVE') === 'ACTIVE').length;
  const pausedStores = stores.length - activeStores;

  const visibleRoleKeys = useMemo(() => [...new Set(memberships
    .filter(member => route === 'users' || member.storeId === selectedStoreId)
    .filter(member => member.roleId && member.roleId !== 'role_admin')
    .map(member => JSON.stringify([member.storeId, member.roleId])))].sort().join('|'), [memberships, route, selectedStoreId]);
  useEffect(() => {
    if (!visibleRoleKeys) return undefined;
    let cancelled = false;
    Promise.all(visibleRoleKeys.split('|').map(async key => {
      const [storeId, roleId] = JSON.parse(key);
      try {
        const snapshot = await getDoc(doc(db, 'stores', storeId, 'roles', roleId));
        return [key, snapshot.exists() ? snapshot.data() : null];
      } catch { return [key, null]; }
    })).then(entries => { if (!cancelled) setRoleDetails(previous => ({ ...previous, ...Object.fromEntries(entries) })); });
    return () => { cancelled = true; };
  }, [visibleRoleKeys]);
  function roleLabel(member) {
    const key = JSON.stringify([member.storeId, member.roleId]);
    return member.roleId === 'role_admin' ? 'Store Admin' : roleDetails[key]?.name || (member.roleId ? (key in roleDetails ? 'Role unavailable' : 'Loading role…') : 'Unassigned');
  }
  const storeNames = useMemo(() => Object.fromEntries(stores.map(store => [store.id, store.name || store.id])), [stores]);
  const directoryUsers = memberships.map(member => {
    const profile = users[member.uid] || {};
    const isActive = (profile.isActive ?? profile['isActive '] ?? member.isActive) === true;
    return { ...profile, id: member.uid, storeId: member.storeId, roleId: profile.roleId || member.roleId,
      roleName: roleLabel(member), roleDetails: roleDetails[JSON.stringify([member.storeId, member.roleId])], storeName: storeNames[member.storeId] || 'Store unavailable',
      isActive, status: profile.status || member.status, createdAt: profile.createdAt || profile['createdAt '] };
  });
  const selectedUsers = directoryUsers.filter(user => user.storeId === selectedStoreId);
  const filteredStores = useMemo(() => stores.filter(store => {
    const account = accounts[store.id] || {};
    const status = store.status || 'ACTIVE';
    return matchesDetails(queryText, store.name, store.status, store.createdAt, account.contactName, account.contactEmail,
      account.phone, account.contactPhone, account.businessType, account.notes, account.minimumMargin, account.shopProfile?.legalName,
      account.shopProfile?.address)
      && (storeFilter === 'ALL' || (storeFilter === 'ACTIVE' ? status === 'ACTIVE' : status !== 'ACTIVE'));
  }), [stores, accounts, queryText, storeFilter]);
  const accountList = usePaginatedList(filteredStores, { resetKey: JSON.stringify([queryText, storeFilter]), sortOptions: ACCOUNT_SORTS, defaultPageSize: 10 });

  function validateOnboardingField(field, value) {
    const text = String(value ?? '').trim();
    if (field === 'storeName') return !text ? 'Store name is required.' : text.length < 2 ? 'Enter at least 2 characters.' : text.length > 100 ? 'Maximum 100 characters allowed.' : '';
    if (field === 'businessType') return text.length > 60 ? 'Maximum 60 characters allowed.' : '';
    if (field === 'storeMargin') return !text ? 'Store minimum margin is required.' : !/^\d{1,2}(\.\d{1,2})?$/.test(text) || Number(text) <= 0 || Number(text) >= 100 ? 'Enter a margin greater than 0 and less than 100, with up to 2 decimal places.' : '';
    if (field === 'adminName') return !text ? 'Contact name is required.' : text.length < 2 ? 'Enter at least 2 characters.' : text.length > 60 ? 'Maximum 60 characters allowed.' : '';
    if (field === 'adminEmail') return validateEmail(text).message;
    if (field === 'adminPhone') return phoneDigits && (phoneDigits.length < selectedCountry.min || phoneDigits.length > selectedCountry.max) ? `Enter ${selectedCountry.min === selectedCountry.max ? selectedCountry.min : `${selectedCountry.min}–${selectedCountry.max}`} digits for ${selectedCountry.name}.` : '';
    if (field === 'temporaryPassword') {
      const result = validatePassword(value);
      return result.isValid ? '' : result.message;
    }
    if (field === 'confirmPassword') return !value ? 'Confirm the temporary password.' : value !== temporaryPassword ? 'Passwords do not match.' : '';
    if (field === 'notes') return text.length > 500 ? 'Maximum 500 characters allowed.' : '';
    return '';
  }

  function updateField(field, value, setter) {
    setter(value);
    setFieldErrors(previous => ({ ...previous, [field]: '' }));
    setError('');
  }

  function focusOnboardingField(field) {
    const element = onboardingRefs.current[field];
    if (!element) return;
    element.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    element.focus?.({ preventScroll: true });
  }

  function validateOnboardingForm() {
    const errors = {
      storeName: validateOnboardingField('storeName', storeName),
      businessType: validateOnboardingField('businessType', businessType),
      storeMargin: validateOnboardingField('storeMargin', storeMargin),
      adminName: validateOnboardingField('adminName', adminName),
      adminEmail: validateOnboardingField('adminEmail', adminEmail),
      adminPhone: validateOnboardingField('adminPhone', phoneDigits),
      temporaryPassword: validateOnboardingField('temporaryPassword', temporaryPassword),
      confirmPassword: validateOnboardingField('confirmPassword', confirmPassword),
      notes: validateOnboardingField('notes', notes),
    };
    setFieldErrors(errors);
    const firstInvalid = Object.keys(errors).find(field => errors[field]);
    if (firstInvalid) requestAnimationFrame(() => focusOnboardingField(firstInvalid));
    return !firstInvalid;
  }

  function handleOnboardingKeyDown(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    const field = event.target?.dataset?.onboardField;
    if (event.target?.tagName === 'TEXTAREA' && field !== 'notes') return;
    if (!field || field === 'submit') return;
    event.preventDefault();
    const order = ['storeName', 'businessType', 'storeMargin', 'notes', 'adminName', 'adminEmail', 'countryCode', 'adminPhone', 'temporaryPassword', 'confirmPassword', 'submit'];
    const next = order[order.indexOf(field) + 1];
    if (next) {
      focusOnboardingField(next);
      if (next === 'countryCode') requestAnimationFrame(() => onboardingRefs.current.countryCode?.click());
    }
  }

  async function handleCreateStore(event) {
    event.preventDefault();
    setError('');
    if (!validateOnboardingForm()) return;
    setSaving(true);
    setError('');
    setNotice('');
    const internationalPhone = phoneDigits ? `${phoneCountry} ${phoneDigits}` : '';
    let result;
    try {
      result = await createStore({ storeName, adminName, adminEmail, adminPhone: internationalPhone, businessType, notes, temporaryPassword, storeMargin });
    } catch {
      setError('Could not create the store. Please try again.');
      return;
    } finally {
      setSaving(false);
    }
    if (!result.success) {
      if (result.field === 'adminEmail') {
        setFieldErrors(previous => ({ ...previous, adminEmail: result.message }));
        requestAnimationFrame(() => focusOnboardingField('adminEmail'));
        return;
      }
      setError(result.message);
      return;
    }
    setQueryText('');
    setStoreFilter('ALL');
    accountList.setSort('newest');
    setNotice(result.message);
    navigate('/platform/accounts');
    setStoreName('');
    setAdminName('');
    setAdminEmail('');
    setPhoneIso('IN');
    setPhoneCountry('+91');
    setPhoneDigits('');
    setBusinessType('');
    setStoreMargin('');
    setNotes('');
    setTemporaryPassword('');
    setConfirmPassword('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setFieldErrors({});
  }

  return (
    <div className="app-shell sa-shell flex h-screen overflow-hidden font-sans text-slate-900">
      <aside style={{ width: sidebarCompact ? 76 : sidebarWidth }} className="relative bg-white border-r border-slate-200/90 flex flex-col h-full select-none shrink-0 transition-[width] duration-150 ease-out">
        <WorkspaceBrand compact={sidebarCompact} to="/platform/overview" />
        <WorkspaceNavLabel compact={sidebarCompact} />
        <nav className="workspace-sidebar-scroll flex-1 py-1.5 px-2.5 space-y-1 overflow-y-auto overflow-x-hidden" aria-label="Platform navigation">
          {[
            ['overview', 'Overview', 'grid', '/platform/overview'],
            ['accounts', 'Store accounts', 'building', '/platform/accounts'],
            ['users', 'User directory', 'users', '/platform/users'],
            ['onboarding', 'Add a store', 'user-plus', '/platform/onboarding'],
          ].map(([id, label, icon, path]) => <WorkspaceNavButton key={id} compact={sidebarCompact} active={route === id}
            icon={<Icon name={icon} />} label={label} badge={id === 'accounts' ? stores.length : null} onClick={() => navigate(path)} />)}
        </nav>
        {!sidebarCompact && <div className="sa-sidebar-footer"><span className="sa-secure-icon"><Icon name="shield" /></span><div><strong>Tenant data is isolated</strong><small>Platform view contains account metadata only.</small></div></div>}
        <button type="button" className="sidebar-resize-handle" data-resizing={isResizing || undefined} aria-label="Drag to resize sidebar" title="Drag to resize sidebar" onMouseDown={() => setIsResizing(true)} />
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white text-slate-900 flex items-center justify-between px-5 select-none shrink-0 border-b border-slate-200/90 relative z-30">
          <WorkspaceHeaderLeft compact={sidebarCompact} onToggle={() => {
            const next = !sidebarCompact;
            setSidebarCompact(next);
            localStorage.setItem('ims_platform_sidebar_compact', String(next));
            if (!next) { setSidebarWidth(240); localStorage.setItem('ims_platform_sidebar_width', '240'); }
          }}>
            <div className="hidden sm:flex items-center gap-1.5 text-xs truncate">
              {route !== 'overview' && <><span className="text-slate-400 font-medium">Platform</span><span className="text-slate-300">›</span></>}
              <span className="font-semibold text-slate-800">{route === 'users' ? 'User directory' : route === 'accounts' ? 'Store accounts' : route === 'onboarding' ? 'Add a store' : 'Overview'}</span>
            </div>
          </WorkspaceHeaderLeft>
          <div className="flex items-center gap-4">
            <ThemeToggle />
            <div className="relative" ref={profileRef}>
              <WorkspaceProfileTrigger name={currentUser?.name || currentUser?.email} role="Super Admin" open={profileOpen} controls="sa-profile-menu"
                onClick={() => setProfileOpen(value => !value)}>{initials(currentUser?.name || currentUser?.email || 'Admin')}</WorkspaceProfileTrigger>
              {profileOpen && <div className="menu-panel absolute right-0 top-full mt-3 w-72 max-w-[calc(100vw-2rem)] z-50 p-4 text-xs" id="sa-profile-menu" role="menu">
                <p className="font-semibold text-slate-900 break-words">{currentUser?.name || 'Platform administrator'}</p>
                <p className="text-slate-500 mt-1 break-all">{currentUser?.email}</p>
                <p className="text-blue-700 mt-2 font-medium">Super Admin</p>
                <div className="border-t border-slate-100 mt-4 pt-2 space-y-1">
                <button type="button" role="menuitem" className="menu-item text-rose-600 hover:bg-rose-50" onClick={() => { setProfileOpen(false); onLogout?.(); }}><Icon name="logout" />Logout</button></div>
              </div>}
            </div>
          </div>
        </header>

        <main className="page-viewport"><div className={`page-viewport-inner sa-page-${route}`}>
          <PageHeader title={route === 'users' ? 'User directory' : route === 'accounts' ? 'Store accounts' : route === 'onboarding' ? 'Add a store' : 'Overview'}
            subtitle={route === 'users' ? 'Review staff accounts across store accounts.' : route === 'accounts' ? 'Review customer accounts and contacts.' : route === 'onboarding' ? 'Set up a customer account and its first Store Admin login.' : 'Monitor platform activity and manage customer accounts.'}
            actions={['accounts', 'overview'].includes(route) && <button type="button" className="button-primary" onClick={() => navigate('/platform/onboarding')}><Icon name="plus" /> Add store</button>} />

          {error && <div ref={errorRef} className="sa-alert sa-alert-error" role="alert"><Icon name="alert" />{error}</div>}
          {route === 'accounts' && notice && <SuccessNotice ref={noticeRef} className="mb-4" onDismiss={() => setNotice('')}>{notice}</SuccessNotice>}

          {route === 'overview' && <PlatformOverview stores={stores} counts={counts} activeStores={activeStores} pausedStores={pausedStores}
            activeUserCount={activeUsers.length} formatDate={formatDate} initials={initials}
            onStores={() => { setStoreFilter('ALL'); navigate('/platform/accounts'); }}
            onActiveStores={() => { setStoreFilter('ACTIVE'); navigate('/platform/accounts'); }}
            onUsers={() => navigate('/platform/users')}
            onOpen={(id, pointer) => { pointerOpenedStore.current = pointer; setSelectedStoreId(id); }} />}
          {route === 'users' && <PlatformUserDirectory users={directoryUsers} stores={stores} loading={!usersLoaded} error={usersError} />}
          {route === 'accounts' && <ListPanel className="sa-accounts-panel">
              {route === 'accounts' && <ListToolbar search={<SearchInput label="Search store accounts" placeholder="Search stores or contacts..." value={queryText} onChange={event => setQueryText(event.target.value)} onClear={() => setQueryText('')} />}><div className="toolbar-controls"><AccountStatusFilter label="Filter accounts by status" value={storeFilter} onChange={setStoreFilter} /><SortSelect list={accountList} /></div></ListToolbar>}
              {accountList.total === 0 ? <div className="sa-empty"><span><Icon name="building" /></span><strong>{stores.length ? 'No matching accounts' : 'No store accounts yet'}</strong><p>{stores.length ? 'Try changing your search or status filter.' : 'Add your first customer account to start tracking store activity.'}</p>{!stores.length && <button type="button" onClick={() => navigate('/platform/onboarding')} className="sa-primary-button"><Icon name="plus" /> Add first store</button>}</div> : (
                <TableScroll><Table><thead><tr><th>STORE / CONTACT</th><th>STATUS</th><th>ACTIVE USERS</th><th>CREATED</th><th className="text-right">Actions</th></tr></thead><tbody>{accountList.items.map(store => {
                  const account = accounts[store.id] || {};
                  const status = store.status || 'ACTIVE';
                  return <tr key={store.id} className="sa-clickable-row interactive-row" onClick={event => {
                    pointerOpenedStore.current = event.detail > 0;
                    const button = event.currentTarget.querySelector('.sa-store-open');
                    if (pointerOpenedStore.current && button) button.setAttribute('data-pointer-focus', '');
                    button?.focus({ preventScroll: true });
                    setSelectedStoreId(store.id);
                  }}>
                    <td><button type="button" className="sa-store-open" onBlur={event => event.currentTarget.removeAttribute('data-pointer-focus')} onKeyDown={event => event.currentTarget.removeAttribute('data-pointer-focus')} aria-label={`Open details for ${store.name || store.id}`}><span className="sa-store-cell"><span className="sa-store-avatar">{initials(store.name)}</span><span><strong>{store.name || store.id}</strong><small>{account.contactName || 'Contact not added'}{account.businessType ? ` · ${account.businessType}` : ''}</small><small className="sa-contact-email">{account.shopProfile?.email ?? account.contactEmail ?? 'Email not configured'}{(account.shopProfile?.phone ?? account.contactPhone) ? ` · ${account.shopProfile?.phone ?? account.contactPhone}` : ''}</small></span></span></button></td>
                    <td><AccountStatusBadge status={status === 'ACTIVE' ? 'ACTIVE' : 'DEACTIVATED'} /></td>
                    <td><span className="sa-users-number">{counts[store.id] || 0}</span><small className="sa-cell-caption">seat{counts[store.id] === 1 ? '' : 's'}</small></td>

                    <td className="sa-date-cell">{formatDate(store.createdAt)}</td>
                    <td><div className="store-row-actions" onClick={event => event.stopPropagation()}>
                      {status !== 'DELETING' && <ActivationButton isActive={['ACTIVE', 'PAUSING'].includes(status)}
                        onClick={() => setStoreAction({ store, action: ['ACTIVE', 'PAUSING'].includes(status) ? 'deactivate' : 'activate' })} />}
                      {['ACTIVE', 'PAUSED', 'DELETING'].includes(status) && <button type="button" className="store-delete-action"
                        onClick={() => setStoreAction({ store, action: 'delete' })}><Icon name="trash" /> {status === 'DELETING' ? 'Retry delete' : 'Delete'}</button>}
                    </div></td>
                  </tr>;
                })}</tbody></Table></TableScroll>
              )}
              {route === 'accounts' && <><Pagination list={accountList} label="stores" /><div className="sa-panel-footnote"><Icon name="lock" />Contact details and internal notes are visible only to platform administration.</div></>}
          </ListPanel>}

          {route === 'onboarding' && <section className="sa-panel sa-onboard-panel">
              <div className="sa-panel-heading"><div><div className="sa-heading-line"><span className="sa-form-icon"><Icon name="user-plus" /></span><h2>Add a store</h2></div><p>Create a customer account and its first Store Admin login.</p></div></div>
              <form onSubmit={handleCreateStore} onKeyDown={handleOnboardingKeyDown} noValidate className="sa-form">
                <div className="sa-form-section"><span>01</span><div><strong>Business details</strong><small>Customer account information</small></div></div>
                <label><span>Store or business name <span className="sa-required">*</span></span><Input ref={node => { onboardingRefs.current.storeName = node; }} data-onboard-field="storeName" name="storeName" maxLength={100} value={storeName} onChange={event => updateField('storeName', event.target.value, setStoreName)} placeholder="e.g. Greenfield Market" aria-invalid={!!fieldErrors.storeName} />{fieldErrors.storeName && <small className="sa-field-error" role="alert">{fieldErrors.storeName}</small>}</label>
                <label>Business type<Input ref={node => { onboardingRefs.current.businessType = node; }} data-onboard-field="businessType" name="businessType" maxLength={60} value={businessType} onChange={event => updateField('businessType', event.target.value, setBusinessType)} placeholder="Grocery, pharmacy, retail…" aria-invalid={!!fieldErrors.businessType} />{fieldErrors.businessType && <small className="sa-field-error" role="alert">{fieldErrors.businessType}</small>}</label>
                <label><span>Store minimum margin (%) <span className="sa-required">*</span></span><NumberInput ref={node => { onboardingRefs.current.storeMargin = node; }} data-onboard-field="storeMargin" name="storeMargin" min="0.01" max="99.99" step="0.01" precision={2} value={storeMargin} onChange={event => updateField('storeMargin', event.target.value, setStoreMargin)} placeholder="e.g. 10" error={fieldErrors.storeMargin} hideErrorMessage aria-invalid={!!fieldErrors.storeMargin} />{fieldErrors.storeMargin && <small className="sa-field-error" role="alert">{fieldErrors.storeMargin}</small>}</label>
                <label className="sa-notes-field">Internal note<Input ref={node => { onboardingRefs.current.notes = node; }} data-onboard-field="notes" as="textarea" name="notes" maxLength={500} rows={3} value={notes} onChange={event => updateField('notes', event.target.value, setNotes)} placeholder="Setup context for your platform team" aria-invalid={!!fieldErrors.notes} />{fieldErrors.notes && <small className="sa-field-error" role="alert">{fieldErrors.notes}</small>}</label>
                <div className="sa-form-section sa-section-spaced"><span>02</span><div><strong>Primary contact</strong><small>First Store Admin and account contact</small></div></div>
                <label><span>Contact name <span className="sa-required">*</span></span><Input ref={node => { onboardingRefs.current.adminName = node; }} data-onboard-field="adminName" name="adminName" maxLength={60} value={adminName} onChange={event => updateField('adminName', event.target.value, setAdminName)} placeholder="Full name" aria-invalid={!!fieldErrors.adminName} />{fieldErrors.adminName && <small className="sa-field-error" role="alert">{fieldErrors.adminName}</small>}</label>
                <label><span>Email address <span className="sa-required">*</span></span><Input ref={node => { onboardingRefs.current.adminEmail = node; }} data-onboard-field="adminEmail" name="adminEmail" type="email" inputMode="email" autoComplete="email" maxLength={150} value={adminEmail} onChange={event => updateField('adminEmail', event.target.value, setAdminEmail)} placeholder="name@business.com" aria-invalid={!!fieldErrors.adminEmail} />{fieldErrors.adminEmail && <small className="sa-field-error" role="alert">{fieldErrors.adminEmail}</small>}</label>
                <label>Phone number<span className="sa-phone-field"><CountryCodePicker inputRef={node => { onboardingRefs.current.countryCode = node; }} selectedCountry={selectedCountry} onSelect={country => { setPhoneIso(country.iso); setPhoneCountry(country.code); setPhoneDigits(previous => previous.slice(0, country.max)); setFieldErrors(previous => ({ ...previous, adminPhone: '' })); requestAnimationFrame(() => focusOnboardingField('adminPhone')); }} /><input ref={node => { onboardingRefs.current.adminPhone = node; }} data-onboard-field="adminPhone" type="tel" inputMode="numeric" maxLength={selectedCountry.max} value={phoneDigits} onChange={event => { setPhoneDigits(event.target.value.replace(/\D/g, '').slice(0, selectedCountry.max)); setFieldErrors(previous => ({ ...previous, adminPhone: '' })); }} placeholder={'9'.padEnd(selectedCountry.max, '0')} aria-label="Phone number" aria-invalid={!!fieldErrors.adminPhone} /></span>{fieldErrors.adminPhone && <small className="sa-field-error" role="alert">{fieldErrors.adminPhone}</small>}</label>
                <div className="sa-form-section sa-section-spaced"><span>03</span><div><strong>Password</strong><small>Set the Store Admin password</small></div></div>
                <label className="sa-password-field"><span>Temporary password <span className="sa-required">*</span></span><Input ref={node => { onboardingRefs.current.temporaryPassword = node; }} data-onboard-field="temporaryPassword" name="temporaryPassword" type="password" aria-label="Temporary password" aria-describedby="temporary-password-format" autoComplete="new-password" maxLength={64} value={temporaryPassword} onChange={event => updateField('temporaryPassword', event.target.value, setTemporaryPassword)} placeholder="Enter temporary password" aria-invalid={!!fieldErrors.temporaryPassword} /><small id="temporary-password-format" className="sa-password-example">At least 8 characters, including A–Z, a–z, 0–9 and a symbol.</small>{fieldErrors.temporaryPassword && <small className="sa-field-error" role="alert">{fieldErrors.temporaryPassword}</small>}</label>
                <label><span>Confirm temporary password <span className="sa-required">*</span></span><Input ref={node => { onboardingRefs.current.confirmPassword = node; }} data-onboard-field="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" maxLength={64} value={confirmPassword} onChange={event => updateField('confirmPassword', event.target.value, setConfirmPassword)} placeholder="Re-enter temporary password" aria-invalid={!!fieldErrors.confirmPassword} />{fieldErrors.confirmPassword && <small className="sa-field-error" role="alert">{fieldErrors.confirmPassword}</small>}</label>

                <button ref={node => { onboardingRefs.current.submit = node; }} data-onboard-field="submit" className="sa-submit" disabled={saving}><Icon name={saving ? 'clock' : 'plus'} />{saving ? 'Creating account…' : 'Create store account'}<span>→</span></button>
                <div className="sa-privacy-note"><Icon name="shield" /><span>Business contact details and notes are stored separately from store inventory, sales and staff data.</span></div>
              </form>
          </section>}
        </div></main>
      </div>
      {storeAction && <StoreLifecycleDialog key={`${storeAction.store.id}:${storeAction.action}`} {...storeAction}
        onClose={() => setStoreAction(null)} onSuccess={message => { setStoreAction(null); setNotice(message); }} />}
      {selectedStore && <ModalPortal suppressRestoreFocusRing={pointerOpenedStore.current} onClose={() => setSelectedStoreId(null)}>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <section ref={storeDialogRef} className="sa-store-detail-modal" role="dialog" aria-modal="true" aria-labelledby="sa-store-detail-title" onClick={event => event.stopPropagation()}>
            <header><div><p className="sa-eyebrow">STORE ACCOUNT</p><h2 id="sa-store-detail-title">{selectedStore.name || selectedStore.id}</h2><p>{selectedShopProfile.legalName || selectedStoreAccount.businessType || 'Business profile'}</p></div><ModalCloseButton onClick={() => setSelectedStoreId(null)} aria-label="Close store details" /></header>
            <div className="sa-detail-content">
              <div className="sa-detail-section"><h3>Store overview</h3><DetailsList rows={[[ 'Status', <AccountStatusBadge status={selectedStore.status === 'ACTIVE' ? 'ACTIVE' : 'DEACTIVATED'} /> ], ['Created', formatDate(selectedStore.createdAt)], ['Store minimum margin', selectedMinimumMargin != null ? `${selectedMinimumMargin}%` : 'Not configured'], ...(selectedStoreAccount.businessType ? [['Business type', selectedStoreAccount.businessType]] : [])]} /></div>
              <div className="sa-detail-section"><h3>Primary contact</h3><DetailsList rows={[[ 'Contact name', selectedStoreAccount.contactName || '—' ], ['Email', selectedShopProfile.email || selectedStoreAccount.contactEmail || '—'], ...(selectedShopProfile.phone || selectedStoreAccount.contactPhone ? [['Phone number', selectedShopProfile.phone || selectedStoreAccount.contactPhone]] : [])]} /></div>
              {(selectedShopProfile.legalName || selectedShopProfile.address) && <div className="sa-detail-section"><h3>Shop profile</h3><DetailsList rows={[...(selectedShopProfile.legalName ? [['Legal company name', selectedShopProfile.legalName]] : []), ...(selectedShopProfile.address ? [['Shop address', selectedShopProfile.address]] : [])]} /></div>}
              <div className="sa-detail-section"><h3>Store users ({selectedUsers.length})</h3>
                {usersError ? <p role="alert">{usersError}</p> : !usersLoaded ? <p>Loading users…</p> : selectedUsers.length ? <ReadOnlyStaffTable users={selectedUsers} showStore={false} onSelect={setSelectedStoreUser} /> : <p>No users found.</p>}
              </div>
              {selectedStoreAccount.notes && <div className="sa-detail-section"><h3>Internal note</h3><p className="sa-detail-notes">{selectedStoreAccount.notes}</p></div>}
              <p className="sa-detail-live"><Icon name="check-circle" /> Profile fields update here when the store administrator saves Shop Settings.</p>
            </div>
          </section>
        </div>
        {selectedStoreUser && <UserDetailsModal user={selectedStoreUser} role={{ ...selectedStoreUser.roleDetails, name: selectedStoreUser.roleName }} platformView onClose={() => setSelectedStoreUser(null)} />}
      </ModalPortal>}
    </div>
  );
}
