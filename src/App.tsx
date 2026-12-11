import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  type Timestamp,
} from 'firebase/firestore';
import { AdminDashboardModal } from './components/AdminDashboardModal';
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
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type { CustomStudioSettings, Product, StoreSettings } from './types/bakery';

function getMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Number(ts) || 0;
}

function StorefrontApp() {
  const [authReady, setAuthReady] = useState(!auth);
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

  // Dynamic Canonical & OpenGraph URL sync for SEO
  useEffect(() => {
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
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
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Real-time Firestore Listeners (Quota-bounded with limit(50) & explicit error handling)
  useEffect(() => {
    if (!authReady || !db) return;

    const productsQuery = query(collection(db, 'products'), limit(50));
    const unsubProducts = onSnapshot(
      productsQuery,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
          .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
        setFirestoreProducts(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'products');
        } catch (logged) {
          console.error(logged);
        }
      }
    );

    const unsubStore = onSnapshot(
      doc(db, 'settings', 'store'),
      (snap) => {
        if (snap.exists()) {
          setStoreSettings((prev) => ({ ...prev, ...(snap.data() as Partial<StoreSettings>) }));
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, 'settings/store');
        } catch (logged) {
          console.error(logged);
        }
      }
    );

    const unsubStudio = onSnapshot(
      doc(db, 'settings', 'customStudio'),
      (snap) => {
        if (snap.exists()) {
          setCustomStudioSettings((prev) => ({
            ...prev,
            ...(snap.data() as Partial<CustomStudioSettings>),
          }));
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, 'settings/customStudio');
        } catch (logged) {
          console.error(logged);
        }
      }
    );

    return () => {
      unsubProducts();
      unsubStore();
      unsubStudio();
    };
  }, [authReady]);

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
          whatsappNumber={storeSettings.whatsappNumber}
          onInquirySent={(waUrl) =>
            showToast(
              'WhatsApp Ready',
              'Send your custom cake inquiry directly to our kitchen.',
              waUrl,
              'Open WhatsApp'
            )
          }
        />
      </main>

      <CraftAndFooter storeSettings={storeSettings} onOpenAdmin={() => setAdminOpen(true)} />

      <ItemCustomizationSheet
        item={selectedItem}
        currencySymbol={storeSettings.currencySymbol}
        whatsappNumber={storeSettings.whatsappNumber}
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

      <AdminDashboardModal
        isOpen={adminOpen}
        authUser={authUser}
        products={firestoreProducts}
        hasFirestoreProducts={firestoreProducts.length > 0}
        storeSettings={storeSettings}
        customStudioSettings={customStudioSettings}
        onClose={() => setAdminOpen(false)}
        onToast={(title, msg) => showToast(title, msg)}
      />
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
