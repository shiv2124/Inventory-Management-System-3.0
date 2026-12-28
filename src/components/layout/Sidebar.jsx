import {isProductPricingPath} from '../../config/pricingNavigation';
import {canViewPricing} from '../../services/pricingView';
import { WorkspaceBrand, WorkspaceNavLabel, WorkspaceNavButton } from './WorkspaceChrome';
import Icon from '../ui/Icon';
// src/components/layout/Sidebar.jsx
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  const flyoutRef = useRef(null);
  const groupButtons = useRef({});
  const closeTimer = useRef(null);
  const [flyoutId, setFlyoutId] = useState(null);
  const [flyoutPosition, setFlyoutPosition] = useState({ left: 0, top: 0 });
  const width = isCompact ? MIN_WIDTH : expandedWidth;

  function cancelFlyoutClose() {
    window.clearTimeout(closeTimer.current);
  }

  function showFlyout(id) {
    cancelFlyoutClose();
    const button = groupButtons.current[id];
    const sidebar = sidebarRef.current;
    if (!button || !sidebar) return;
    const rect = button.getBoundingClientRect();
    setFlyoutPosition({ left: sidebar.getBoundingClientRect().right + 4, top: rect.top });
    setFlyoutId(id);
  }

  function scheduleFlyoutClose() {
    cancelFlyoutClose();
    closeTimer.current = window.setTimeout(() => {
      if (!flyoutRef.current?.contains(document.activeElement) &&
          !groupButtons.current[flyoutId]?.matches(':focus-visible')) setFlyoutId(null);
    }, 180);
  }

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  useEffect(() => {
    if (isCompact) return;
    const frame = window.requestAnimationFrame(() => setFlyoutId(null));
    return () => window.cancelAnimationFrame(frame);
  }, [isCompact]);

  useLayoutEffect(() => {
    if (!flyoutId || !isCompact) return;
    function positionFlyout() {
      const button = groupButtons.current[flyoutId];
      const sidebar = sidebarRef.current;
      if (!button || !sidebar) return;
      const rect = button.getBoundingClientRect();
      const height = flyoutRef.current?.offsetHeight || 0;
      setFlyoutPosition({
        left: sidebar.getBoundingClientRect().right + 4,
        top: Math.max(8, Math.min(rect.top, window.innerHeight - height - 8))
      });
    }
    positionFlyout();
    window.addEventListener('resize', positionFlyout);
    window.addEventListener('scroll', positionFlyout, true);
    return () => {
      window.removeEventListener('resize', positionFlyout);
      window.removeEventListener('scroll', positionFlyout, true);
    };
  }, [flyoutId, isCompact]);

  useEffect(() => {
    if (!flyoutId) return;
    function handleOutside(event) {
      if (!flyoutRef.current?.contains(event.target) &&
          !groupButtons.current[flyoutId]?.contains(event.target)) setFlyoutId(null);
    }
    function handleEscape(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        const button = groupButtons.current[flyoutId];
        setFlyoutId(null);
        if (flyoutRef.current?.contains(document.activeElement)) button?.focus();
      }
    }
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [flyoutId]);

  // Reset to fixed DEFAULT_WIDTH (240px) whenever expanded via Collapse/Expand button
  /* eslint-disable react-hooks/set-state-in-effect -- Synchronize the sidebar with external route and resize commands. */
  useEffect(() => {
    if (resetWidthKey > 0) {
      setExpandedWidth(DEFAULT_WIDTH);
    }
  }, [resetWidthKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Track the single currently expanded dropdown group (accordion behavior)
  const [openGroupId, setOpenGroupId] = useState(() => {
    const match = SIDEBAR_NAV.find(item =>
      item.children?.some(c => c.path === window.location.pathname || c.id==='products'&&isProductPricingPath(window.location.pathname))
    );
    return match ? match.id : null;
  });

  // Automatically expand the parent group containing the active route (and close others)
  /* eslint-disable react-hooks/set-state-in-effect -- Synchronize the sidebar with external route and resize commands. */
  useEffect(() => {
    const match = SIDEBAR_NAV.find(item =>
      item.children?.some(c => c.path === location.pathname || c.id==='products'&&isProductPricingPath(location.pathname))
    );
    if (match) {
      setOpenGroupId(match.id);
    }
  }, [location.pathname]);
  /* eslint-enable react-hooks/set-state-in-effect */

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
    if (isCompact) {
      cancelFlyoutClose();
      if (flyoutId === groupId) setFlyoutId(null);
      else showFlyout(groupId);
      return;
    }
    if (expandedWidth < DEFAULT_WIDTH) {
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
      <WorkspaceBrand compact={isCompact} />
      <WorkspaceNavLabel compact={isCompact} />

      {/* Navigation Menu */}
      <nav className="workspace-sidebar-scroll flex-1 py-1.5 px-2.5 space-y-1 overflow-y-auto overflow-x-hidden">
        {SIDEBAR_NAV.map(item => {
          if (item.adminOnly && !isAdmin) return null;
          // 1. Standalone Item (e.g. Home, Approvals) — NO dropdown arrow, opens directly
          if (!item.children) {
            if (!isItemVisible(item, can)) return null;
            const isActive = location.pathname === item.path;
            const badge = getBadgeCount(item.id);

            return (
              <WorkspaceNavButton
                key={item.id}
                onClick={() => { setFlyoutId(null); navigate(item.path); }}
                compact={isCompact} active={isActive} label={item.label}
                showCompactLabel
                icon={<Icon name={item.icon} />} badge={badge || null} badgeAlert
              />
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
                ref={node => { groupButtons.current[item.id] = node; }}
                type="button"
                onClick={event => {
                  const openingWithKeyboard = isCompact && event.detail === 0 && flyoutId !== item.id;
                  toggleGroup(item.id);
                  if (openingWithKeyboard) requestAnimationFrame(() => flyoutRef.current?.querySelector('button')?.focus());
                }}
                onPointerEnter={event => { if (isCompact && event.pointerType === 'mouse') showFlyout(item.id); }}
                onPointerLeave={() => { if (isCompact) scheduleFlyoutClose(); }}
                onKeyDown={event => {
                  if (isCompact && event.key === 'ArrowDown') {
                    event.preventDefault();
                    showFlyout(item.id);
                    requestAnimationFrame(() => flyoutRef.current?.querySelector('button')?.focus());
                  }
                }}
                aria-expanded={isCompact ? flyoutId === item.id : isOpen}
                aria-controls={isCompact && flyoutId === item.id ? 'store-sidebar-flyout' : undefined}
                className={`sidebar-item ${
                  isCompact ? 'sidebar-item-compact' : 'sidebar-item-expanded'
                } ${
                  hasActiveChild || isOpen ? 'sidebar-group-active' : 'sidebar-item-inactive'
                }`}
              >
                <div className={`flex items-center ${isCompact ? 'flex-col gap-1' : 'gap-2.5 min-w-0'}`}>
                  <span className={`${isCompact ? 'text-lg' : 'text-sm'} leading-none shrink-0`}>
                    {<Icon name={item.icon} />}
                  </span>
                  <span className="truncate">{item.label}</span>
                </div>
                {isCompact ? <span className="sidebar-corner-marker" aria-hidden="true" /> :
                  <svg className={`sidebar-group-chevron ${isOpen ? 'is-open' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
                  </svg>}
              </button>

              {/* Sub-Items Tree List */}
              {isOpen && (
                <div className="space-y-0.5 py-0.5 animate-in fade-in duration-150">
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
                              className={`sidebar-action-count text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                                isChildActive
                                  ? 'sidebar-action-count-active'
                                  : 'sidebar-action-count-alert'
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

      {isCompact && flyoutId && (() => {
        const group = SIDEBAR_NAV.find(item => item.id === flyoutId);
        const children = group?.children?.filter(child => isItemVisible(child, can)) || [];
        if (!group || !children.length) return null;
        return createPortal(
          <div ref={flyoutRef} id="store-sidebar-flyout" className="store-sidebar-flyout"
            style={flyoutPosition} onPointerEnter={cancelFlyoutClose} onPointerLeave={scheduleFlyoutClose}
            onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== groupButtons.current[flyoutId]) setFlyoutId(null);
            }}>
            <div className="store-sidebar-flyout-title">{group.label}</div>
            {children.map(child => {
              const active = location.pathname === child.path || child.id === 'products' && isProductPricingPath(location.pathname);
              const quick = child.quickAction && (!child.quickPerms || child.quickPerms.some(p => can(p)));
              return <div key={child.id} className={`store-sidebar-flyout-row ${active ? 'is-active' : ''}`}>
                <button type="button" aria-current={active ? 'page' : undefined} onClick={() => {
                  setFlyoutId(null);
                  navigate(child.path);
                }}>{child.label}</button>
                {quick && <button type="button" className="store-sidebar-flyout-add" title={child.quickTooltip || `New ${child.label}`}
                  aria-label={child.quickTooltip || `New ${child.label}`} onClick={() => {
                    setFlyoutId(null);
                    onQuickAction?.(child.quickAction);
                  }}>+</button>}
              </div>;
            })}
          </div>, document.body
        );
      })()}

      {/* Interactive Drag Handle */}
      <div
        onMouseDown={() => setIsResizing(true)}
        title="Drag to resize sidebar"
        className="sidebar-resize-handle"
        data-resizing={isResizing || undefined}
      />
    </aside>
  );
}
