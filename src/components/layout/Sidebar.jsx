import {isProductPricingPath} from '../../config/pricingNavigation';
import {canViewPricing} from '../../services/pricingView';
import BrandLogo from '../ui/BrandLogo';
import Icon from '../ui/Icon';
// src/components/layout/Sidebar.jsx
import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { SIDEBAR_NAV, isItemVisible } from '../../config/pages';

export default function Sidebar({ onQuickAction, isCompact = false, setIsCompact, resetWidthKey = 0 }) {
  const { can, isAdmin } = useAuth();
  const {
    pricingBadgeCount,
    pendingApprovalsCount,
    pendingPRCount,
    pendingPOCount
  } = useData();

  const location = useLocation();
  const navigate = useNavigate();

  // Width limits
  const MIN_WIDTH = 76;
  const MAX_WIDTH = 320;
  const DEFAULT_WIDTH = 240;

  const [expandedWidth, setExpandedWidth] = useState(() => {
    const saved = localStorage.getItem('ims_sidebar_width');
    const parsed = saved ? Number(saved) : DEFAULT_WIDTH;
    return parsed > 96 ? Math.max(97, Math.min(MAX_WIDTH, parsed)) : DEFAULT_WIDTH;
  });

  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef(null);
  const width = isCompact ? MIN_WIDTH : expandedWidth;

  // Reset to fixed DEFAULT_WIDTH (240px) whenever expanded via Collapse/Expand button
  useEffect(() => {
    if (resetWidthKey > 0) {
      setExpandedWidth(DEFAULT_WIDTH);
    }
  }, [resetWidthKey]);

  // Track the single currently expanded dropdown group (accordion behavior)
  const [openGroupId, setOpenGroupId] = useState(() => {
    const match = SIDEBAR_NAV.find(item =>
      item.children?.some(c => c.path === window.location.pathname || c.id==='products'&&isProductPricingPath(window.location.pathname))
    );
    return match ? match.id : null;
  });

  // Automatically expand the parent group containing the active route (and close others)
  useEffect(() => {
    const match = SIDEBAR_NAV.find(item =>
      item.children?.some(c => c.path === location.pathname || c.id==='products'&&isProductPricingPath(location.pathname))
    );
    if (match) {
      setOpenGroupId(match.id);
    }
  }, [location.pathname]);

  // Mouse Drag Resize Handlers
  useEffect(() => {
    function handleMouseMove(e) {
      if (!isResizing) return;
      if (e.clientX <= 96) {
        if (setIsCompact) setIsCompact(true);
      } else {
        if (setIsCompact) setIsCompact(false);
        const newWidth = Math.max(97, Math.min(MAX_WIDTH, e.clientX));
        setExpandedWidth(newWidth);
      }
    }

    function handleMouseUp() {
      if (isResizing) {
        setIsResizing(false);
        localStorage.setItem('ims_sidebar_width', expandedWidth);
      }
    }

    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    } else {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing, expandedWidth, setIsCompact]);

  function toggleGroup(groupId) {
    // A collapsed sidebar may retain a manually narrowed expanded width. Restore
    // both states before showing children so their labels have room to render.
    if (isCompact || expandedWidth < DEFAULT_WIDTH) {
      setExpandedWidth(DEFAULT_WIDTH);
      localStorage.setItem('ims_sidebar_width', String(DEFAULT_WIDTH));
      if (setIsCompact) setIsCompact(false);
      setOpenGroupId(groupId);
      return;
    }
    setOpenGroupId(prev => (prev === groupId ? null : groupId));
  }

  function getBadgeCount(id) {
    if(id==='products'&&canViewPricing(can))return pricingBadgeCount||null;
    if (id === 'approvals' && pendingApprovalsCount > 0) return pendingApprovalsCount;
    if (id === 'requisitions' && pendingPRCount > 0 && can('pr_approve')) return pendingPRCount;
    if (id === 'purchase_orders' && pendingPOCount > 0 && can('po_approve')) return pendingPOCount;
    return null;
  }

  return (
    <aside
      ref={sidebarRef}
      style={{ width: `${width}px` }}
      className="relative bg-white border-r border-slate-200/90 flex flex-col h-full select-none shrink-0 transition-[width] duration-150 ease-out"
    >
      {/* Brand Header inside Sidebar (Clean White, No Bottom Border) */}
      <div
        className={`h-14 bg-white flex items-center shrink-0 ${
          isCompact ? 'justify-center px-2' : 'px-4 gap-2.5'
        }`}
      >
        <BrandLogo compact={isCompact} />
      </div>

      {/* Navigation Section Label */}
      {!isCompact && (
        <div className="px-4 pt-3 pb-1 text-[11px] font-medium text-slate-400 tracking-wide">
          navigation
        </div>
      )}

      {/* Navigation Menu */}
      <nav className="flex-1 py-1.5 px-2.5 space-y-1 overflow-y-auto overflow-x-hidden">
        {SIDEBAR_NAV.map(item => {
          if (item.adminOnly && !isAdmin) return null;
          // 1. Standalone Item (e.g. Home, Approvals) — NO dropdown arrow, opens directly
          if (!item.children) {
            if (!isItemVisible(item, can)) return null;
            const isActive = location.pathname === item.path;
            const badge = getBadgeCount(item.id);

            return (
              <button
                key={item.id}
                onClick={() => navigate(item.path)}
                title={isCompact ? item.label : ''}
                className={`sidebar-item ${
                  isCompact ? 'sidebar-item-compact' : 'sidebar-item-expanded'
                } ${
                  isActive ? 'sidebar-item-active' : 'sidebar-item-inactive'
                }`}
              >
                <div className={`flex items-center ${isCompact ? 'flex-col gap-1' : 'gap-2.5 min-w-0'}`}>
                  <span className={`${isCompact ? 'text-lg' : 'text-sm'} leading-none shrink-0`}>
                    {<Icon name={item.icon} />}
                  </span>
                  <span className="truncate">{item.label}</span>
                </div>

                {badge && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                      isCompact
                        ? 'absolute top-1.5 right-1.5 bg-rose-500 text-white text-[9px] px-1'
                        : isActive
                        ? 'bg-white/25 text-white'
                        : 'bg-rose-500 text-white'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          }

          // 2. Parent Dropdown Group (e.g. Items, Inventory, Purchases, Sales, Staff & Roles)
          const visibleChildren = item.children.filter(child => isItemVisible(child, can));
          if (visibleChildren.length === 0) return null;

          const isOpen = openGroupId === item.id && !isCompact;
          const hasActiveChild = visibleChildren.some(child => child.path === location.pathname || child.id==='products'&&isProductPricingPath(location.pathname));

          return (
            <div key={item.id} className="space-y-1">
              {/* Parent Toggle Button — NEVER navigates, ONLY expands/collapses dropdown */}
              <button
                type="button"
                onClick={() => toggleGroup(item.id)}
                aria-expanded={isOpen}
                title={isCompact ? item.label : ''}
                className={`sidebar-item ${
                  isCompact ? 'sidebar-item-compact' : 'sidebar-item-expanded'
                } ${
                  hasActiveChild || isOpen ? 'sidebar-group-active' : 'sidebar-item-inactive'
                }`}
              >
                <div className={`flex items-center ${isCompact ? 'flex-col gap-1' : 'gap-2.5 min-w-0'}`}>
                  {!isCompact && (
                    <svg
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${
                        isOpen ? 'rotate-90 text-slate-700' : ''
                      }`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.5}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  )}
                  <span className={`${isCompact ? 'text-lg' : 'text-sm'} leading-none shrink-0`}>
                    {<Icon name={item.icon} />}
                  </span>
                  <span className="truncate">{item.label}</span>
                </div>
              </button>

              {/* Sub-Items Tree List */}
              {isOpen && (
                <div className="ml-4 pl-2.5 border-l-2 border-slate-100 space-y-0.5 py-0.5 animate-in fade-in duration-150">
                  {visibleChildren.map(child => {
                    const isChildActive = location.pathname === child.path || child.id==='products'&&isProductPricingPath(location.pathname);
                    const canQuickAdd =
                      child.quickAction &&
                      (!child.quickPerms || child.quickPerms.some(p => can(p)));
                    const childBadge = getBadgeCount(child.id);

                    return (
                      <div
                        key={child.id}
                        onClick={() => navigate(child.path)}
                        className={`group sidebar-subitem ${
                          isChildActive ? 'sidebar-subitem-active' : 'sidebar-subitem-inactive'
                        }`}
                      >
                        <span className="truncate pr-1.5">{child.label}</span>

                        <div className="flex items-center gap-1 shrink-0">
                          {childBadge && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                                isChildActive
                                  ? 'bg-white/25 text-white'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {childBadge}
                            </span>
                          )}

                          {/* Hover Quick-Add (+) Button: Hidden by default, appears on row hover, always visible in matching color when active */}
                          {canQuickAdd && (
                            <button
                              type="button"
                              title={child.quickTooltip || `New ${child.label}`}
                              onClick={e => {
                                e.stopPropagation();
                                if (onQuickAction) onQuickAction(child.quickAction);
                              }}
                              className={`w-5 h-5 rounded-md flex items-center justify-center text-sm font-bold leading-none transition-all cursor-pointer ${
                                isChildActive
                                  ? 'opacity-100 text-white hover:bg-blue-500'
                                  : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto text-slate-500 hover:bg-blue-600 hover:text-white'
                              }`}
                            >
                              +
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Interactive Drag Handle */}
      <div
        onMouseDown={() => setIsResizing(true)}
        title="Drag to resize sidebar"
        className={`absolute top-0 right-0 w-1 h-full cursor-col-resize transition-colors z-10 ${
          isResizing ? 'bg-blue-500' : 'hover:bg-blue-400/50'
        }`}
      />
    </aside>
  );
}
