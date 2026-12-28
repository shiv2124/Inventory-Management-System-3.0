import ActionNotice, { publishAction } from './hooks/actionFeedback';
import { PRICING_PATH } from './config/pricingNavigation';
import { PricingProvider } from './context/PricingContext';
import { PageDataScope, usePageDataScope } from './context/PageDataScope';
import Icon from './components/ui/Icon';
// src/App.jsx
import useTabBoundary from './hooks/useTabBoundary';
import usePreventBareAltMenu from './hooks/usePreventBareAltMenu';
import { lazy, Suspense, useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SalesProvider } from './context/SalesContext';
import { DataProvider } from './context/DataContext';
import { ShopProvider } from './context/ShopContext';
import { ALL_PAGES, isItemVisible } from './config/pages';
import Sidebar from './components/layout/Sidebar';
import Topbar from './components/layout/Topbar';
import Login from './components/auth/Login';
import AddUserModal from './components/staff/AddUserModal';
import AddRoleModal from './components/staff/AddRoleModal';
import AddProductModal from './components/products/AddProductModal';
import AddCategoryModal from './components/products/AddCategoryModal';
import AddBrandModal from './components/products/AddBrandModal';
import AddSupplierModal from './components/purchases/AddSupplierModal';
import AdjustStockModal from './components/products/AdjustStockModal';
import CreatePRModal from './components/purchases/CreatePRModal';
import CreatePOModal from './components/purchases/CreatePOModal';
import PreparePRModal from './components/purchases/PreparePRModal';
import ErrorBoundary from './components/common/ErrorBoundary';
import SuperAdminDashboard from './components/superadmin/SuperAdminDashboard';

// Download each workspace screen when it is first opened.
const RoleDashboard = lazy(() => import('./components/dashboard/RoleDashboard'));
const ProductsCatalog = lazy(() => import('./components/products/ProductsCatalog'));
const PriceManagement = lazy(() => import('./components/products/PriceManagement'));
const InventoryPages = lazy(() => import('./components/products/InventoryPages'));
const StockOverview = lazy(() => import('./components/products/StockOverview'));
const PurchasesDashboard = lazy(() => import('./components/purchases/PurchasesDashboard'));
const POSRegister = lazy(() => import('./components/sales/POSRegister'));
const SalesHistory = lazy(() => import('./components/sales/SalesHistory'));
const RegisterSessions = lazy(() => import('./components/sales/RegisterSessions'));
const SalesReports = lazy(() => import('./components/sales/SalesReports'));
const ApprovalsQueue = lazy(() => import('./components/approvals/ApprovalsQueue'));
const StaffRoles = lazy(() => import('./components/staff/StaffRoles'));
const ShopSettings = lazy(() => import('./components/settings/ShopSettings'));

function LegacyPricingRedirect(){const location=useLocation();return <Navigate replace to={{pathname:PRICING_PATH,search:location.search}}/>;}

function ProtectedPage({ pageId, children }) {
  const { can, isAdmin } = useAuth();
  const navigate = useNavigate();
  const pageConfig = ALL_PAGES.find(p => p.id === pageId);
  const allowed = (!pageConfig?.adminOnly || isAdmin) && (!pageConfig || isItemVisible(pageConfig, can));

  if (!allowed) {
    return (
      <div className="bg-white p-12 rounded-2xl border border-rose-200 shadow-xs text-center space-y-3 mt-4">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center text-2xl mx-auto">{"\n          "}<Icon name="lock" />{"\n        "}</div>
        <h3 className="text-base font-bold text-slate-900">Access Denied</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          Your current role does not have permission to access this module. Please contact the Store Owner if you need access.
        </p>
        <button
          onClick={() => navigate('/')}
          className="mt-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2 rounded-lg transition-colors cursor-pointer"
        >
          ← Return to Home
        </button>
      </div>
    );
  }

  return children;
}

function StoreShell() {
  const { setOpenActions } = usePageDataScope();
  const { currentUser, authLoading, isSuperAdmin, logout } = useAuth();
  const navigate = useNavigate();

  const [isSidebarCompact, setIsSidebarCompact] = useState(() => {
    return localStorage.getItem('ims_sidebar_compact') === 'true';
  });
  useEffect(()=>{const query=window.matchMedia('(max-width: 700px)');const resize=()=>setIsSidebarCompact(query.matches||localStorage.getItem('ims_sidebar_compact')==='true');resize();query.addEventListener('change',resize);return()=>query.removeEventListener('change',resize);},[]);
  const [sidebarWidthResetKey, setSidebarWidthResetKey] = useState(0);

  function toggleSidebar() {
    setIsSidebarCompact(prev => {
      const next = !prev;
      localStorage.setItem('ims_sidebar_compact', String(next));
      if (!next) {
        localStorage.setItem('ims_sidebar_width', '240');
        setSidebarWidthResetKey(k => k + 1);
      }
      return next;
    });
  }

  // Global Quick-Create Modals (triggered from Sidebar `+` or Topbar `+`)
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [isAddRoleOpen, setIsAddRoleOpen] = useState(false);
  const [roleToEdit, setRoleToEdit] = useState(null);
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [isAddDeptOpen, setIsAddDeptOpen] = useState(false);
  const [isAddSubCatOpen, setIsAddSubCatOpen] = useState(false);
  const [isAddBrandOpen, setIsAddBrandOpen] = useState(false);
  const [isAddSupplierOpen, setIsAddSupplierOpen] = useState(false);
  const [isAdjustStockOpen, setIsAdjustStockOpen] = useState(false);
  const [isCreatePROpen, setIsCreatePROpen] = useState(false);
  const [isCreatePOOpen, setIsCreatePOOpen] = useState(false);
  const [preparingPRId, setPreparingPRId] = useState(null);
  useEffect(() => {
    setOpenActions([
      isAddUserOpen && 'addUser', isAddRoleOpen && 'addRole',
      isAddProductOpen && 'addProduct', (isAddDeptOpen || isAddSubCatOpen) && 'addCategory',
      isAddBrandOpen && 'addBrand', isAddSupplierOpen && 'addSupplier',
      isAdjustStockOpen && 'adjustStock', isCreatePROpen && 'createPR', isCreatePOOpen && 'createPO'
    ].filter(Boolean).join(','));
    return () => setOpenActions('');
  }, [setOpenActions, isAddUserOpen, isAddRoleOpen, isAddProductOpen, isAddDeptOpen, isAddSubCatOpen, isAddBrandOpen, isAddSupplierOpen, isAdjustStockOpen, isCreatePROpen, isCreatePOOpen]);

  if (authLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[#F8FAFC]">
        <div className="w-9 h-9 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mb-3" />
        <h2 className="text-xs font-bold text-slate-700 tracking-wide">Checking secure session...</h2>
        <p className="text-[11px] text-slate-400 mt-0.5">Connecting to PulseStore Authentication</p>
      </div>
    );
  }

  if (!currentUser) {
    return <Login />;
  }

  if (isSuperAdmin) {
    return <SuperAdminDashboard currentUser={currentUser} onLogout={logout} />;
  }

  const quickSaved = path => ({ message, item }) => publishAction(message, { path, id: item?.id });
  function handleQuickAction(action) {
    if (action === 'add_user') setIsAddUserOpen(true);
    else if (action === 'add_role') {
      setRoleToEdit(null);
      setIsAddRoleOpen(true);
    }
    else if (action === 'add_product') setIsAddProductOpen(true);
    else if (action === 'add_department' || action === 'add_category') setIsAddDeptOpen(true);
    else if (action === 'add_subcategory') setIsAddSubCatOpen(true);
    else if (action === 'add_brand') setIsAddBrandOpen(true);
    else if (action === 'add_supplier') setIsAddSupplierOpen(true);
    else if (action === 'new_pr') setIsCreatePROpen(true);
    else if (action === 'new_po') setIsCreatePOOpen(true);
    else if (action === 'new_grn') navigate('/purchases/inward?record=1');
    else if (action === 'stock_adjustment') setIsAdjustStockOpen(true);
    else if (action === 'pos_sale') navigate('/sales/pos');
  }

  return (
    <div className="app-shell flex h-screen overflow-hidden font-sans text-slate-900">
      {/* Full-Height Left Sidebar */}
      <Sidebar
        onQuickAction={handleQuickAction}
        isCompact={isSidebarCompact}
        resetWidthKey={sidebarWidthResetKey}
        setIsCompact={(val) => {
          setIsSidebarCompact(val);
          localStorage.setItem('ims_sidebar_compact', String(val));
        }}
      />

      {/* Right Column: Topbar + Main Viewport */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0 min-h-0">
        <Topbar
          onQuickAction={handleQuickAction}
          isSidebarCompact={isSidebarCompact}
          onToggleSidebar={toggleSidebar}
        />

        <main className="page-viewport">
          <div className="page-viewport-inner">
            <ActionNotice />
            <Suspense fallback={<div role="status" className="p-4">Loading page…</div>}>
            <Routes>
              {/* Home */}
              <Route path="/" element={<RoleDashboard />} />

              {/* Items */}
              <Route path={PRICING_PATH} element={<ProtectedPage pageId="price_management"><PriceManagement /></ProtectedPage>} />
              <Route path="/items/pricing" element={<LegacyPricingRedirect/>} />
              <Route
                path="/items/products"
                element={
                  <ProtectedPage pageId="products">
                    <ProductsCatalog key="PRODUCTS" viewMode="PRODUCTS" />
                  </ProtectedPage>
                }
              />
              <Route
                path="/items/categories"
                element={
                  <ProtectedPage pageId="departments">
                    <ProductsCatalog key="DEPARTMENTS" viewMode="DEPARTMENTS" />
                  </ProtectedPage>
                }
              />
              <Route
                path="/items/departments"
                element={
                  <ProtectedPage pageId="departments">
                    <ProductsCatalog key="DEPARTMENTS" viewMode="DEPARTMENTS" />
                  </ProtectedPage>
                }
              />
              <Route
                path="/items/subcategories"
                element={
                  <ProtectedPage pageId="subcategories">
                    <ProductsCatalog key="SUBCATEGORIES" viewMode="SUBCATEGORIES" />
                  </ProtectedPage>
                }
              />
              <Route
                path="/items/brands"
                element={
                  <ProtectedPage pageId="brands">
                    <ProductsCatalog key="BRANDS" viewMode="BRANDS" />
                  </ProtectedPage>
                }
              />

              {/* Inventory Routes */}
              <Route
                path="/inventory/stock"
                element={
                  <ProtectedPage pageId="stock_overview">
                    <StockOverview />
                  </ProtectedPage>
                }
              />
              <Route
                path="/inventory/ledger"
                element={
                  <ProtectedPage pageId="stock_ledger">
                    <InventoryPages />
                  </ProtectedPage>
                }
              />
              <Route
                path="/inventory/adjustments"
                element={
                  <Navigate to="/inventory/stock" replace />
                }
              />

              {/* Purchases */}
              <Route
                path="/purchases/suppliers"
                element={
                  <ProtectedPage pageId="suppliers">
                    <ErrorBoundary onReset={() => navigate('/')}>
                      <PurchasesDashboard viewMode="SUPPLIERS" />
                    </ErrorBoundary>
                  </ProtectedPage>
                }
              />
              <Route
                path="/purchases/requisitions"
                element={
                  <ProtectedPage pageId="requisitions">
                    <ErrorBoundary onReset={() => navigate('/')}>
                      <PurchasesDashboard viewMode="REQUISITIONS" />
                    </ErrorBoundary>
                  </ProtectedPage>
                }
              />
              <Route
                path="/purchases/orders"
                element={
                  <ProtectedPage pageId="purchase_orders">
                    <ErrorBoundary onReset={() => navigate('/')}>
                      <PurchasesDashboard viewMode="ORDERS" />
                    </ErrorBoundary>
                  </ProtectedPage>
                }
              />
              <Route
                path="/purchases/inward"
                element={
                  <ProtectedPage pageId="goods_inward">
                    <ErrorBoundary onReset={() => navigate('/')}>
                      <PurchasesDashboard viewMode="INWARD" />
                    </ErrorBoundary>
                  </ProtectedPage>
                }
              />

              {/* Sales */}
              <Route path="/sales/pos" element={<ProtectedPage pageId="pos"><POSRegister /></ProtectedPage>} />
              <Route path="/sales/history" element={<ProtectedPage pageId="sales_history"><SalesHistory /></ProtectedPage>} />
              <Route path="/sales/registers" element={<ProtectedPage pageId="register_sessions"><RegisterSessions /></ProtectedPage>} />
              <Route path="/sales/reports" element={<ProtectedPage pageId="sales_reports"><SalesReports /></ProtectedPage>} />

              {/* Approvals */}
              <Route
                path="/approvals"
                element={
                  <ProtectedPage pageId="approvals">
                    <ApprovalsQueue />
                  </ProtectedPage>
                }
              />

              {/* Staff & Roles (Separated) */}
              <Route
                path="/staff/users"
                element={
                  <ProtectedPage pageId="staff_users">
                    <ErrorBoundary onReset={() => navigate('/')}>
                      <StaffRoles key="USERS"
                        viewMode="USERS"
                        onOpenAddUser={() => setIsAddUserOpen(true)}
                        onOpenAddRole={(role = null) => {
                          setRoleToEdit(role);
                          setIsAddRoleOpen(true);
                        }}
                      />
                    </ErrorBoundary>
                  </ProtectedPage>
                }
              />
              <Route
                path="/staff/roles"
                element={
                  <ProtectedPage pageId="staff_roles">
                    <ErrorBoundary onReset={() => navigate('/')}>
                      <StaffRoles key="ROLES"
                        viewMode="ROLES"
                        onOpenAddUser={() => setIsAddUserOpen(true)}
                        onOpenAddRole={(role = null) => {
                          setRoleToEdit(role);
                          setIsAddRoleOpen(true);
                        }}
                      />
                    </ErrorBoundary>
                  </ProtectedPage>
                }
              />

              <Route path="/settings" element={<ProtectedPage pageId="settings"><ShopSettings /></ProtectedPage>} />
              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </Suspense>
          </div>
        </main>
      </div>

      {/* Global Quick-Create Modals */}
      <AddUserModal
        onSaved={quickSaved('/staff/users')}
        isOpen={isAddUserOpen}
        onClose={() => setIsAddUserOpen(false)}
        onOpenAddRole={() => {
          setRoleToEdit(null);
          setIsAddRoleOpen(true);
        }}
      />
      <AddRoleModal
        onSaved={quickSaved('/staff/roles')}
        isOpen={isAddRoleOpen}
        roleToEdit={roleToEdit}
        onClose={() => {
          setIsAddRoleOpen(false);
          setRoleToEdit(null);
        }}
      />
      <AddProductModal onSaved={quickSaved('/items/products')} isOpen={isAddProductOpen} onClose={() => setIsAddProductOpen(false)} />
      <AddCategoryModal onSaved={quickSaved('/items/categories')} isOpen={isAddDeptOpen} onClose={() => setIsAddDeptOpen(false)} forceSubCategory={false} />
      <AddCategoryModal onSaved={quickSaved('/items/subcategories')} isOpen={isAddSubCatOpen} onClose={() => setIsAddSubCatOpen(false)} forceSubCategory={true} />
      <AddBrandModal onSaved={quickSaved('/items/brands')} isOpen={isAddBrandOpen} onClose={() => setIsAddBrandOpen(false)} />
      <AddSupplierModal onSaved={quickSaved('/purchases/suppliers')} isOpen={isAddSupplierOpen} onClose={() => setIsAddSupplierOpen(false)} />
      <AdjustStockModal onSaved={quickSaved('/inventory/stock')} isOpen={isAdjustStockOpen} onClose={() => setIsAdjustStockOpen(false)} product={null} />
      <CreatePRModal onSaved={quickSaved('/purchases/requisitions')} isOpen={isCreatePROpen} onClose={() => setIsCreatePROpen(false)} />
      <CreatePOModal onSaved={quickSaved('/purchases/orders')} isOpen={isCreatePOOpen} onClose={() => setIsCreatePOOpen(false)} onPreparePR={pr => { setIsCreatePOOpen(false); setPreparingPRId(pr.id); }} />
      {preparingPRId && <PreparePRModal prId={preparingPRId} onClose={() => setPreparingPRId(null)} />}
    </div>
  );
}

export default function App() {
  useTabBoundary();
  usePreventBareAltMenu();
  return (
    <ErrorBoundary onReset={() => window.location.reload()}>
      <BrowserRouter>
        <PageDataScope><AuthProvider>
          <PricingProvider><ShopProvider>
          <DataProvider>
            <SalesProvider><StoreShell /></SalesProvider>
          </DataProvider>
          </ShopProvider></PricingProvider>
        </AuthProvider></PageDataScope>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
