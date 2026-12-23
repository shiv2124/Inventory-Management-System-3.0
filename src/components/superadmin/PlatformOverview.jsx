import MetricButton from '../dashboard/MetricButton';
import AccountStatusBadge from '../ui/AccountStatusBadge';

export default function PlatformOverview({ stores, counts, activeStores, pausedStores, activeUserCount, inactiveUserCount, formatDate, initials, onStores, onUsers, onOpen }) {
  return <>
    <section className="dashboard-metrics" aria-label="Platform metrics">
      <MetricButton label="Active stores" value={activeStores} detail="Active store accounts" icon="building" tone="blue" onClick={() => onStores('ACTIVE')} />
      <MetricButton label="Inactive stores" value={pausedStores} detail="Deactivated store accounts" icon="building" tone="amber" onClick={() => onStores('DEACTIVATED')} />
      <MetricButton label="Active users" value={activeUserCount} detail="Across all stores" icon="users" tone="green" onClick={() => onUsers('ACTIVE')} />
      <MetricButton label="Inactive users" value={inactiveUserCount} detail="Deactivated staff accounts" icon="users" tone="violet" onClick={() => onUsers('DEACTIVATED')} />
    </section>
    <section className="sa-overview-directory sa-panel" aria-labelledby="sa-overview-accounts-title">
      <header className="sa-overview-directory-heading">
        <div><h2 id="sa-overview-accounts-title">Store accounts</h2><p>Recently added customer accounts</p></div>
        <button type="button" className="button-secondary" onClick={() => onStores('ALL')}>View all accounts <span aria-hidden="true">→</span></button>
      </header>
      {stores.length ? <div className="sa-overview-store-list">
        {[...stores].sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0)).slice(0, 5).map(store =>
          <button type="button" key={store.id} className="sa-overview-store" onClick={event => onOpen(store.id, event.detail > 0)}>
            <span className="sa-store-avatar">{initials(store.name)}</span>
            <span className="sa-overview-store-name"><strong>{store.name || store.id}</strong><small>{formatDate(store.createdAt)}</small></span>
            <span className="sa-overview-seats">{counts[store.id] || 0} active {counts[store.id] === 1 ? 'user' : 'users'}</span>
            <AccountStatusBadge status={!store.status || store.status === 'ACTIVE' ? 'ACTIVE' : 'DEACTIVATED'} />
          </button>
        )}
      </div> : <div className="sa-overview-empty">No store accounts yet. Use Add store to create your first account.</div>}
    </section>
  </>;
}
