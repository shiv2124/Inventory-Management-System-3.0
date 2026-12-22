import BrandLogo from '../ui/BrandLogo';
import { Link } from 'react-router-dom';

export function WorkspaceBrand({ compact, to = '/' }) {
  return <Link to={to} aria-label="PulseStore home" className={`h-14 bg-white flex items-center shrink-0 rounded-lg hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600 transition-colors ${compact ? 'justify-center px-2' : 'px-4 gap-2.5'}`}>
    <BrandLogo compact={compact} />
  </Link>;
}

export function WorkspaceNavLabel({ compact }) {
  return !compact && <div className="px-4 pt-3 pb-1 text-[11px] font-medium text-slate-400 tracking-wide">navigation</div>;
}

export function WorkspaceNavButton({ compact, active, icon, label, badge, badgeAlert = false, onClick, showCompactLabel = false }) {
  return <button type="button" onClick={onClick} title={compact ? label : undefined} aria-current={active ? 'page' : undefined}
    className={`sidebar-item ${compact ? 'sidebar-item-compact' : 'sidebar-item-expanded'} ${active ? 'sidebar-item-active' : 'sidebar-item-inactive'}`}>
    <span className={`flex items-center ${compact ? 'flex-col gap-1' : 'gap-2.5 min-w-0'}`}>
      <span className={`${compact ? 'text-lg' : 'text-sm'} leading-none shrink-0`}>{icon}</span>
      {(!compact || showCompactLabel) && <span className="truncate">{label}</span>}
    </span>
    {badge != null && <span className={`sidebar-action-count text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${compact ? 'absolute top-1.5 right-1.5' : ''} ${active ? 'sidebar-action-count-active' : badgeAlert ? 'sidebar-action-count-alert' : 'bg-slate-100 text-slate-600'}`}>{badge}</span>}
  </button>;
}

export function WorkspaceSidebarToggle({ compact, onToggle }) {
  return <div className="relative group shrink-0">
    <button type="button" onClick={onToggle} aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
      className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600">
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path strokeLinecap="round" strokeLinejoin="round" d={compact ? 'M9 4v16M13 10l2 2-2 2' : 'M9 4v16M15 10l-2 2 2 2'} />
      </svg>
    </button>
    <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-1/2 -translate-x-1/2 top-full mt-2 px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-lg border border-slate-700 z-50">{compact ? 'Expand' : 'Collapse'}</span>
  </div>;
}

export function WorkspaceHeaderLeft({ compact, onToggle, title = 'Inventory Management System', children }) {
  return <div className="flex items-center gap-3.5 min-w-0">
    <WorkspaceSidebarToggle compact={compact} onToggle={onToggle} />
    <div className="h-4 w-px bg-slate-200 hidden sm:block" />
    <div className="min-w-0 overflow-hidden">
      <p className="text-[10px] font-semibold tracking-wide text-slate-500 truncate">
        <span className="hidden sm:inline">{title}</span><span className="sm:hidden">PulseStore IMS</span>
      </p>
      {children}
    </div>
  </div>;
}

export function WorkspaceProfileTrigger({ name, role, open, onClick, children, controls }) {
  return <button type="button" aria-expanded={open} aria-controls={open ? controls : undefined} aria-label="Open account details" onClick={onClick}
    className={`flex shrink-0 items-center gap-2.5 rounded-lg px-2 py-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 transition-colors ${open ? 'bg-slate-50' : 'hover:bg-slate-50'}`}>
    <span className="w-7 h-7 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-bold flex items-center justify-center text-xs shrink-0">{children}</span>
    <span className="text-left text-xs leading-tight hidden sm:block min-w-0 max-w-32">
      <span className="block font-semibold text-slate-900 truncate">{name}</span>
      <span className="block text-[10px] text-slate-500 font-medium">{role}</span>
    </span>
    <svg className={`w-3 h-3 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </button>;
}
