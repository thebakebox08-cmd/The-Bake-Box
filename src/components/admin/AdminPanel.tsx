import { useState } from 'react';
import {
  ClipboardList,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldAlert,
  Sliders,
  X,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import type {
  Category,
  CustomStudioSettings,
  Order,
  Product,
  StoreSettings,
} from '../../types/bakery';
import { isAuthorizedAdminUser } from '../../bakeBoxLogic';
import { supabase } from '../../supabase';
import { BrandLogo } from '../Brand';
import { AdminLogin } from './AdminLogin';
import { DashboardView } from './DashboardView';
import { ProductsView } from './ProductsView';
import { PricingView } from './PricingView';
import { OrdersView } from './OrdersView';
import { SettingsView } from './SettingsView';
import type { ToastTone } from '../ToastBanner';

type AdminTab = 'dashboard' | 'products' | 'pricing' | 'orders' | 'settings';

interface AdminPanelProps {
  authUser: User | null;
  products: Product[];
  categories: Category[];
  orders: Order[];
  storeSettings: StoreSettings;
  studioSettings: CustomStudioSettings;
  onRefresh: () => Promise<void>;
  onExitToStore: () => void;
  showToast: (message: string, tone?: ToastTone) => void;
}

export function AdminPanel({
  authUser,
  products,
  categories,
  orders,
  storeSettings,
  studioSettings,
  onRefresh,
  onExitToStore,
  showToast,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isAdmin = isAuthorizedAdminUser(authUser);
  const pendingCount = orders.filter((order) => order.status === 'Pending').length;

  if (!authUser) {
    return (
      <AdminLogin
        bakeryName={storeSettings.bakeryName}
        onBackToStore={onExitToStore}
      />
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#EFE8DE] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#F9F6F1] border border-[#E2D7C8] p-8 shadow-lg text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-amber-700 mx-auto" aria-hidden="true" />
          <h1 className="font-heading text-lg font-extrabold text-[#3D1F16]">Admin Access Required</h1>
          <p className="text-sm text-[#6B5E55] leading-relaxed">
            {authUser.email} is signed in but is not the authorised admin Google account. Only the
            bakery owner&apos;s account with the <code className="text-xs">admin</code> role can
            access this panel.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={async () => {
                await supabase.auth.signOut({ scope: 'global' });
                showToast('Signed out');
              }}
              className="flex-1 py-2.5 rounded-full bg-[#6E4A3A] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider"
            >
              Sign Out
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="flex-1 py-2.5 rounded-full border border-[#6E4A3A] text-[#4A251B] text-xs font-bold uppercase tracking-wider"
            >
              Back to Store
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: typeof Package }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'products', label: 'Products & Menu', icon: Package },
    { id: 'pricing', label: 'Cake Pricing', icon: Sliders },
    { id: 'orders', label: 'Orders', icon: ClipboardList },
    { id: 'settings', label: 'Website Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#EFE8DE] flex flex-col lg:flex-row">
      <div className="lg:hidden bg-[#F9F6F1] border-b border-[#E2D7C8] px-4 py-3 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-lg bg-[#EFE8DE] text-[#4A251B]"
            aria-label="Open admin menu"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
          <BrandLogo className="h-9 w-auto" />
        </div>
        <button
          type="button"
          onClick={onExitToStore}
          className="text-xs font-bold uppercase tracking-wider text-[#6E4A3A]"
        >
          Live Store →
        </button>
      </div>

      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-[#2B1D16]/45 lg:hidden"
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#F9F6F1] border-r border-[#E2D7C8] flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <BrandLogo className="h-10 w-auto" />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-full hover:bg-[#EFE8DE] text-[#4A251B]"
              aria-label="Close admin menu"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <nav className="space-y-1" aria-label="Admin sections">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setSidebarOpen(false);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                    active ? 'bg-[#6E4A3A] text-[#F9F6F1]' : 'text-[#5C4A3E] hover:bg-[#EFE8DE]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'orders' && pendingCount > 0 && (
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        active ? 'bg-[#F9F6F1] text-[#3D1F16]' : 'bg-amber-200 text-amber-900'
                      }`}
                    >
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-5 border-t border-[#E2D7C8] space-y-2">
          <p className="text-[11px] text-[#8C6D58] px-1 truncate" title={authUser.email ?? ''}>
            {authUser.email}
          </p>
          <button
            type="button"
            onClick={onExitToStore}
            className="w-full py-2.5 px-4 rounded-full border border-[#6E4A3A] text-[#4A251B] hover:bg-[#EFE8DE] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>View Live Store</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await supabase.auth.signOut({ scope: 'global' });
              onExitToStore();
            }}
            className="w-full py-2 px-4 rounded-full text-[#6B5E55] hover:text-red-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto">
        {tab === 'dashboard' && (
          <DashboardView
            products={products}
            orders={orders}
            currencySymbol={storeSettings.currencySymbol}
            onOpenOrders={() => setTab('orders')}
            onOpenProducts={() => setTab('products')}
            onOrdersChanged={onRefresh}
          />
        )}

        {tab === 'products' && (
          <ProductsView
            products={products}
            categories={categories}
            currencySymbol={storeSettings.currencySymbol}
            onRefresh={onRefresh}
            showToast={showToast}
          />
        )}

        {tab === 'pricing' && (
          <PricingView
            customizations={studioSettings}
            currencySymbol={storeSettings.currencySymbol}
            onRefresh={onRefresh}
            showToast={showToast}
          />
        )}

        {tab === 'orders' && (
          <OrdersView
            orders={orders}
            settings={storeSettings}
            onRefresh={onRefresh}
            showToast={showToast}
          />
        )}

        {tab === 'settings' && (
          <SettingsView settings={storeSettings} onRefresh={onRefresh} showToast={showToast} />
        )}
      </main>
    </div>
  );
}
