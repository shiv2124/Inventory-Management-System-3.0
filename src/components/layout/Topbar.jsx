import { WorkspaceHeaderLeft, WorkspaceProfileTrigger } from './WorkspaceChrome';
import StockNotifications from './StockNotifications';
import {useData} from '../../context/DataContext';
import {pricingBreadcrumb} from '../../config/pricingNavigation';
import Icon from '../ui/Icon';
import ThemeToggle from '../ui/ThemeToggle';
// src/components/layout/Topbar.jsx
import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { SIDEBAR_NAV } from '../../config/pages';
import { useShop } from '../../hooks/useShop';

export default function Topbar({ onQuickAction, isSidebarCompact = false, onToggleSidebar }) {
  const { currentUser, isAdmin, logout, roles, can } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const { shop } = useShop();
  const {products}=useData();
  const navigate = useNavigate();
  const profileRef = useRef(null);
  const menuRef = useRef(null);
  const menuPanelRef = useRef(null);
  const location = useLocation();
  const nestedBreadcrumb=pricingBreadcrumb(location.pathname,location.search,products);
  // Resolve current Breadcrumb from SIDEBAR_NAV
  const breadcrumb = (() => {
    for (const item of SIDEBAR_NAV) {
      if (!item.children && item.path === location.pathname) {
        return { parent: null, current: item.label };
      }
      if (item.children) {
        const match = item.children.find(c => c.path === location.pathname);
        if (match) {
          return { parent: item.label, current: match.label };
        }
      }
    }
    return { parent: null, current: 'Home' };
  })();

  // Look up current user's actual role name (e.g. Senior Manager, Senior Cashier)
  const userRoleName = isAdmin 
    ? 'Store Admin'
    : roles?.find(r => r.id === currentUser?.roleId)?.name || 'Store Staff';

  useEffect(() => {
    if (!isMenuOpen) return;
    menuPanelRef.current?.querySelector('button')?.focus();
    const closeOnResize = () => setIsMenuOpen(false);
    window.addEventListener('resize', closeOnResize);
    return () => window.removeEventListener('resize', closeOnResize);
  }, [isMenuOpen]);

  // Close dropdown when pressing 'Escape'
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        if (menuPanelRef.current) menuRef.current?.querySelector('button')?.focus();
        setIsMenuOpen(false);
        setIsProfileOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isProfileOpen) return;
    function closeOutside(event) {
      if (!profileRef.current?.contains(event.target)) setIsProfileOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [isProfileOpen]);

  function handleActionClick(actionKey) {
    setIsMenuOpen(false);
    if (onQuickAction) {
      onQuickAction(actionKey);
    }
  }

  return (
    <header className="h-14 bg-white text-slate-900 flex items-center justify-between px-5 select-none shrink-0 border-b border-slate-200/90 relative z-30">
      
      <WorkspaceHeaderLeft compact={isSidebarCompact} onToggle={onToggleSidebar}>
        {/* Live Breadcrumb */}
        {nestedBreadcrumb?<nav aria-label="Product pricing breadcrumb" className="flex items-center gap-1.5 text-[11px] sm:text-xs overflow-x-auto whitespace-nowrap">
          {nestedBreadcrumb.map((item,index)=><span key={index} className="inline-flex items-center gap-1.5 shrink-0">{index>0&&<span aria-hidden="true" className="text-slate-300">›</span>}{item.to?<Link className="text-slate-500 font-medium hover:text-blue-600 focus-visible:outline-blue-500" to={item.to}>{item.label}</Link>:<span aria-current={index===nestedBreadcrumb.length-1?'page':undefined} className={index===nestedBreadcrumb.length-1?'font-semibold text-slate-800 max-w-56 truncate':'font-medium text-slate-400'} title={item.label}>{item.label}</span>}</span>)}
        </nav>:<div className="hidden sm:flex items-center gap-1.5 text-xs truncate">
          {breadcrumb.parent ? (
            <>
              <span className="text-slate-400 font-medium">{breadcrumb.parent}</span>
              <span className="text-slate-300">›</span>
              <span className="font-semibold text-slate-800">{breadcrumb.current}</span>
            </>
          ) : (
            <span className="font-semibold text-slate-800">{breadcrumb.current}</span>
          )}
        </div>}
      </WorkspaceHeaderLeft>

      {/* 2. Right: Quick Create (+) & Profile */}
      <div className="flex items-center gap-4">
        <StockNotifications onOpen={()=>{setIsMenuOpen(false);setIsProfileOpen(false);}}/>
        {(() => {
          const sections = [
            {
              key: 'general',
              icon: "building",
              title: 'General',
              items: [
                can('users_manage') && { action: 'add_user', label: 'Add User' },
                can('roles_manage') && { action: 'add_role', label: 'Add Role' },
              ].filter(Boolean),
            },
            {
              key: 'inventory',
              icon: "package",
              title: 'Inventory',
              items: [
                (can('products_create') || can('products_propose')) && {
                  action: 'add_product',
                  label: can('products_create') ? 'Item / Product' : 'Propose Product',
                },
                (can('categories_create') || can('categories_propose')) && {
                  action: 'add_department',
                  label: can('categories_create') ? 'Category' : 'Propose Category',
                },
                (can('subcategories_create') || can('subcategories_propose')) && {
                  action: 'add_subcategory',
                  label: can('subcategories_create') ? 'Sub-Category' : 'Propose Sub-Category',
                },
                (can('brands_create') || can('brands_propose')) && {
                  action: 'add_brand',
                  label: can('brands_create') ? 'Brand' : 'Propose Brand',
                },
                can('stock_adjust') && { action: 'stock_adjustment', label: 'Stock Adjustment' },
              ].filter(Boolean),
            },
            {
              key: 'sales',
              icon: "cart",
              title: 'Sales',
              items: [
                can('pos_billing') && { action: 'pos_sale', label: 'Retail POS Bill' },
              ].filter(Boolean),
            },
            {
              key: 'purchases',
              icon: "clipboard",
              title: 'Purchases',
              items: [
                can('pr_create') && { action: 'new_pr', label: 'Requisition (PR)' },
                can('po_create') && { action: 'new_po', label: 'Purchase Order (PO)' },
                can('grn_create') && { action: 'new_grn', label: 'Goods Inward (GRN)' },
                can('suppliers_manage') && { action: 'add_supplier', label: 'Vendor / Supplier' },
              ].filter(Boolean),
            },
          ].filter(sec => sec.items.length > 0);

          if (sections.length === 0) return null;

          const gridConfig = {
            1: 'w-60 grid-cols-1',
            2: 'w-[420px] grid-cols-1 sm:grid-cols-2',
            3: 'w-[560px] grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
            4: 'w-[680px] grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
          }[sections.length] || 'w-[680px] grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
          const toggleMenu = () => {
            if (isMenuOpen) { setIsMenuOpen(false); return; }
            const anchor = menuRef.current?.getBoundingClientRect();
            if (!anchor) return;
            const width = Math.min([0, 240, 420, 560, 680][sections.length] || 680, window.innerWidth - 32);
            setMenuPosition({
              width,
              left: Math.max(16, Math.min(anchor.right - width, window.innerWidth - width - 16)),
              top: anchor.bottom + 8,
            });
            setIsProfileOpen(false);
            setIsMenuOpen(true);
          };

          return (
            <>
              {/* ZOHO-STYLE QUICK CREATE (+) BUTTON */}
              <div className="relative" ref={menuRef}>
                <button
                  onClick={toggleMenu}
                  aria-expanded={isMenuOpen}
                  title="Quick Create"
                  className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-lg text-white transition-all cursor-pointer shadow-xs ${
                    isMenuOpen
                      ? 'bg-blue-700 ring-2 ring-white/30'
                      : 'bg-blue-600 hover:bg-blue-500'
                  }`}
                >
                  +
                </button>

                {/* DROPDOWN BACKDROP (closes menu when clicking outside) */}
                {isMenuOpen && menuPosition && createPortal(<>
                  <div
                    className="fixed inset-0 z-[80] bg-black/10 cursor-default"
                    onClick={() => setIsMenuOpen(false)}
                  />

                {/* DYNAMIC MULTI-COLUMN POPUP (Only renders sections with permitted actions) */}
                  <div ref={menuPanelRef} role="dialog" aria-label="Quick create"
                    onKeyDown={event => {
                      if (event.key !== 'Tab') return;
                      const buttons = [...event.currentTarget.querySelectorAll('button')];
                      if (event.shiftKey && document.activeElement === buttons[0]) {
                        event.preventDefault(); buttons.at(-1)?.focus();
                      } else if (!event.shiftKey && document.activeElement === buttons.at(-1)) {
                        event.preventDefault(); buttons[0]?.focus();
                      }
                    }}
                    style={{ position: 'fixed', ...menuPosition, maxHeight: 'calc(100dvh - 72px)' }}
                    className={`menu-panel z-[81] ${gridConfig} text-slate-800 p-6 grid gap-6`}>
                    {sections.map(sec => (
                      <div key={sec.key} className="space-y-3">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider pb-1 border-b border-slate-100">
                          <span>{<Icon name={sec.icon} />}</span>
                          <span>{sec.title}</span>
                        </div>
                        <div className="space-y-1">
                          {sec.items.map(item => (
                            <button
                              key={item.action}
                              onClick={() => handleActionClick(item.action)}
                              className="menu-item group"
                            >
                              <span className="text-slate-400 group-hover:text-white text-xs">⊕</span>
                              <span>{item.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </>, document.body)}
              </div>

              <div className="h-5 w-px bg-slate-200" />
            </>
          );
        })()}

        <ThemeToggle />
        {/* User Profile & Exit */}
        <div ref={profileRef} className="relative">
          <WorkspaceProfileTrigger name={currentUser?.name} role={userRoleName} open={isProfileOpen} controls="profile-details"
            onClick={() => { setIsMenuOpen(false); setIsProfileOpen(prev => !prev); }}>
            {currentUser?.name?.charAt(0).toUpperCase() || 'A'}
          </WorkspaceProfileTrigger>
          {isProfileOpen && (
            <div id="profile-details" className="menu-panel absolute right-0 top-full mt-3 w-72 max-w-[calc(100vw-2rem)] z-50 p-4 text-xs">
              <p className="font-semibold text-slate-900 break-words">{currentUser?.name || 'Account'}</p>
              <p className="text-slate-500 mt-1 break-all">{currentUser?.email}</p>
              <p className="text-blue-700 mt-2 font-medium">{userRoleName}</p>
              <p className="text-slate-500 mt-1 break-words">{shop.name}</p>
              <div className="border-t border-slate-100 mt-4 pt-2 space-y-1">
                {isAdmin && <button type="button" onClick={() => { setIsProfileOpen(false); navigate('/settings'); }} className="menu-item"><Icon name="settings" />{" Shop Settings"}</button>}
                <button type="button" onClick={() => { setIsProfileOpen(false); logout(); }} className="menu-item text-rose-600 hover:bg-rose-50"><Icon name="logout" /><span>Logout</span></button>
              </div>
            </div>
          )}
        </div>

      </div>
    </header>
  );
}
