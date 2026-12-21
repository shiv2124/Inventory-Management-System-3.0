// Shared brand lockup, adapted as a crisp vector from the supplied PulseStore artwork.
export default function BrandLogo({ compact = false, stacked = false }) {
  return <div role="img" aria-label="PulseStore Inventory Management System" className={stacked ? 'flex flex-col items-center gap-2' : 'flex items-center gap-2.5 min-w-0'}>
    <img src="/ims-icon.svg" alt="" aria-hidden="true" className={stacked ? 'w-20 h-20 shrink-0' : 'w-9 h-9 shrink-0'} />
    {!compact && <div className={stacked ? 'text-center' : 'min-w-0'}><div className={stacked ? 'text-3xl font-bold tracking-tight' : 'text-lg font-bold tracking-tight leading-tight truncate'}><span className="text-[#FF4B24]">Pulse</span><span className="text-[var(--text-color)]">Store</span></div><p className={stacked ? 'text-[10px] uppercase tracking-widest text-slate-500 mt-1' : 'text-[10px] text-slate-500 leading-tight'}>Inventory Management System</p></div>}
  </div>;
}
