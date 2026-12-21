import Icon from '../ui/Icon';

export default function PlatformOverview({ stores, counts, activeStores, pausedStores, activeUserCount, formatDate, initials, onStores, onActiveStores, onUsers, onOpen }) {
  return <>
    <section className="sa-overview-welcome"><div><h2>Platform activity</h2><p>Store accounts and active users at a glance.</p></div></section>
    <section className="sa-metrics" aria-label="Platform metrics">
      <button type="button" className="sa-metric-card" onClick={onActiveStores}>
        <div className="sa-metric-icon indigo"><Icon name="building" /></div>
        <div><span>Active stores</span><strong>{activeStores}</strong><small>{pausedStores ? `${pausedStores} paused` : 'Active store accounts'}</small></div>
      </button>
      <button type="button" className="sa-metric-card" onClick={onUsers}>
        <div className="sa-metric-icon teal"><Icon name="users" /></div>
        <div><span>Active user seats</span><strong>{activeUserCount}</strong><small>Across all store accounts</small></div>
      </button>
    </section>
    <section className="sa-overview-directory sa-panel" aria-labelledby="sa-overview-accounts-title">
      <header className="sa-overview-directory-heading">
        <div><h2 id="sa-overview-accounts-title">Store accounts</h2><p>Recently added customer accounts</p></div>
        <button type="button" className="button-secondary" onClick={onStores}>View all accounts <span aria-hidden="true">→</span></button>
      </header>
      {stores.length ? <div className="sa-overview-store-list">
        {[...stores].sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0)).slice(0, 5).map(store =>
          <button type="button" key={store.id} className="sa-overview-store" onClick={event => onOpen(store.id, event.detail > 0)}>
            <span className="sa-store-avatar">{initials(store.name)}</span>
            <span className="sa-overview-store-name"><strong>{store.name || store.id}</strong><small>{formatDate(store.createdAt)}</small></span>
            <span className="sa-overview-seats">{counts[store.id] || 0} active users</span>
            <span className={`sa-status ${store.status === 'PAUSED' ? 'paused' : 'active'}`}><i />{store.status === 'PAUSED' ? 'Paused' : 'Active'}</span>
          </button>
        )}
      </div> : <div className="sa-overview-empty">No store accounts yet. Use Add store to create your first account.</div>}
    </section>
  </>;
}
