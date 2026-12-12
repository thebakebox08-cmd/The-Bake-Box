import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type User } from '@supabase/supabase-js';
import { CraftAndFooter } from './components/CraftAndFooter';
import { CustomCakeStudio } from './components/CustomCakeStudio';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeroBento } from './components/HeroBento';
import { ItemCustomizationSheet } from './components/ItemCustomizationSheet';
import { Navbar } from './components/Navbar';
import { SmartMenuSection } from './components/SmartMenuSection';
import { ToastBanner, type ToastState } from './components/ToastBanner';
import {
  DEFAULT_CUSTOM_STUDIO_SETTINGS,
  DEFAULT_STORE_SETTINGS,
  SEED_PREVIEW_PRODUCTS,
} from './data/defaults';
import { supabase, handleSupabaseError, OperationType } from './supabase';
import type { CustomStudioSettings, Product, StoreSettings } from './types/bakery';

// Admin-only UI is code-split so storefront visitors never download it.
const AdminDashboardModal = lazy(() =>
  import('./components/AdminDashboardModal').then((module) => ({
    default: module.AdminDashboardModal,
  }))
);

function getMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts && typeof (ts as any).toISOString === 'function') {
    return new Date(ts as string | Date).getTime();
  }
  return Number(ts) || 0;
}

function StorefrontApp() {
  const [authReady, setAuthReady] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [firestoreProducts, setFirestoreProducts] = useState<Product[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [customStudioSettings, setCustomStudioSettings] = useState<CustomStudioSettings>(
    DEFAULT_CUSTOM_STUDIO_SETTINGS
  );

  const [selectedItem, setSelectedItem] = useState<Product | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [toast, setToast] = useState<ToastState>({
    visible: false,
    title: '',
    message: '',
  });
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (title: string, message: string, actionHref?: string, actionLabel?: string) => {
      setToast({ visible: true, title, message, actionHref, actionLabel });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => ({ ...prev, visible: false }));
      }, 5000);
    },
    []
  );

  // Canonical & OpenGraph URL stay pinned to the site root. The storefront is a
  // single page with hash anchors, so any other path is not a real page.
  useEffect(() => {
    const canonicalUrl = `${window.location.origin}/`;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;

    let ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrl);
    }
    ogUrl.content = canonicalUrl;
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    setAuthReady(true);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        setAuthUser(session?.user ?? null);
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Data fetch from Supabase (replaces Firestore onSnapshot quota-bound listeners)
  const loadSupabaseData = useCallback(async () => {
    const fetchProducts = async () => {
      try {
        const { data, error } = await supabase.from('products').select('*').limit(50);
        if (error) throw error;
        setFirestoreProducts((data as Product[]) || []);
      } catch (err: any) {
        handleSupabaseError(err, 'LIST', 'products');
        setFirestoreProducts([]);
      }
    };

    const fetchStoreSettings = async () => {
      try {
        // Exclude whatsappNumber from public query - it's sensitive and used server-side only
        const { data, error } = await supabase.from('settings_store').select('storeHours, storeLocation, currencySymbol, updatedAt').single();
        if (error) throw error;
        if (data) setStoreSettings(data as StoreSettings);
      } catch (err: any) {
        handleSupabaseError(err, 'GET', 'settings/store');
      }
    };

    const fetchCustomStudioSettings = async () => {
      try {
        const { data, error } = await supabase.from('settings_customstudio').select('*').single();
        if (error) throw error;
        if (data) setCustomStudioSettings(data as CustomStudioSettings);
      } catch (err: any) {
        handleSupabaseError(err, 'GET', 'settings/customStudio');
      }
    };

    await Promise.all([fetchProducts(), fetchStoreSettings(), fetchCustomStudioSettings()]);
  }, []);

  useEffect(() => {
    loadSupabaseData();
  }, [loadSupabaseData]);

  const activeProducts =
    firestoreProducts.length > 0 ? firestoreProducts : SEED_PREVIEW_PRODUCTS;

  const featuredProduct = useMemo(() => {
    const visible = activeProducts.filter((p) => p.isVisibleInMenu !== false);
    return (
      visible.find((p) => p.isFeatured && p.isAvailable !== false) ||
      visible.find((p) => p.isFeatured) ||
      visible[0] ||
      null
    );
  }, [activeProducts]);

  return (
    <div className="min-h-screen flex flex-col">
      <ToastBanner
        toast={toast}
        onDismiss={() => setToast((prev) => ({ ...prev, visible: false }))}
      />

      <Navbar
        onOpenAdmin={() => setAdminOpen(true)}
        onOrderFeatured={() => {
          if (featuredProduct) setSelectedItem(featuredProduct);
        }}
      />

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 flex-1">
        <HeroBento
          featuredProduct={featuredProduct}
          storeSettings={storeSettings}
          onSelectProduct={setSelectedItem}
        />

        <SmartMenuSection
          products={activeProducts}
          currencySymbol={storeSettings.currencySymbol}
          onSelectProduct={setSelectedItem}
        />

        <CustomCakeStudio
          config={customStudioSettings}
          onInquirySent={(waUrl) =>
            showToast(
              'WhatsApp Ready',
              'Send your custom cake inquiry directly to our kitchen.',
              waUrl,
              'Open WhatsApp'
            )
          }
          onValidationError={(msg) => showToast('Details Needed', msg)}
        />
      </main>

      <CraftAndFooter storeSettings={storeSettings} onOpenAdmin={() => setAdminOpen(true)} />

      <ItemCustomizationSheet
        item={selectedItem}
        currencySymbol={storeSettings.currencySymbol}
        onClose={() => setSelectedItem(null)}
        onOrderReady={(waUrl) =>
          showToast(
            'WhatsApp Ready',
            'Confirm your customized bake directly on WhatsApp.',
            waUrl,
            'Open WhatsApp'
          )
        }
        onValidationError={(msg) => showToast('Details Needed', msg)}
      />

      {adminOpen && (
        <Suspense fallback={null}>
          <AdminDashboardModal
            isOpen={adminOpen}
            authUser={authUser}
            products={firestoreProducts}
            hasFirestoreProducts={firestoreProducts.length > 0}
            storeSettings={storeSettings}
            customStudioSettings={customStudioSettings}
            onClose={() => {
              setAdminOpen(false);
              // Admin writes happen client-side; refetch so the storefront shows them.
              void loadSupabaseData();
            }}
            onToast={(title, msg) => showToast(title, msg)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StorefrontApp />
    </ErrorBoundary>
  );
}
