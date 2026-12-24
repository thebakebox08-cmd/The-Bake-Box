import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowLeft,
  CakeSlice,
  Check,
  Clock,
  Facebook,
  Home,
  Info,
  Instagram,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  Phone,
  Search,
  ShieldAlert,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { supabase } from './supabase';
import { AboutContactPage } from './components/AboutContactPage';
import { BakeryEmblem, BrandLogo } from './components/Brand';
import { CartDrawer } from './components/CartDrawer';
import { CustomCakePage } from './components/CustomCakePage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomePage } from './components/HomePage';
import { ItemCustomizationSheet } from './components/ItemCustomizationSheet';
import { MenuPage } from './components/MenuPage';
import { OrderConfirmation } from './components/OrderConfirmation';
import { ReceiptPrinterModal } from './components/ReceiptPrinterModal';
import { ThermalPrinterFeed } from './components/ThermalPrinterFeed';
import { ToastBanner, type ToastMessage, type ToastTone } from './components/ToastBanner';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CUSTOM_STUDIO_SETTINGS,
  DEFAULT_STORE_SETTINGS,
  SEED_PREVIEW_PRODUCTS,
} from './data/defaults';
import {
  addCartItem,
  buildCartOrderMessage,
  type SharedCustomerDetails,
  buildOrderPayload,
  cartCount,
  cartKeyFor,
  formatCurrency,
  isAuthorizedAdminUser,
  openWhatsAppCartOrder,
} from './bakeBoxLogic';
import type {
  CartItem,
  Category,
  CheckoutDetails,
  CustomStudioSettings,
  Order,
  OrderPayload,
  OrderStatus,
  Product,
  StoreSettings,
} from './types/bakery';
import { ORDER_STATUSES } from './types/bakery';
import {
  loadCategories,
  loadOrders,
  loadStoreSettings,
  loadStudioSettings,
} from './lib/adminApi';
import { receiptOrderFromResponse, type ReceiptOrder } from './lib/orders';
import { primePrinterAudio } from './lib/printerSound';
import { uploadCakeReferencePicture } from './lib/cakePicture';

const CART_STORAGE_KEY = 'tbb_cart_v2';

// The admin panel never ships to anonymous visitors: its chunk is fetched only
// after the visitor navigates to #admin.
const AdminPanel = lazy(() =>
  import('./components/admin/AdminPanel').then((module) => ({ default: module.AdminPanel }))
);

const AdminLogin = lazy(() =>
  import('./components/admin/AdminLogin').then((module) => ({ default: module.AdminLogin }))
);

function readStoredCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is CartItem => Boolean(entry) && typeof entry === 'object')
      .map((entry) => ({
        ...entry,
        key: entry.key || cartKeyFor(entry.productId || 'item'),
        quantity: Math.max(1, Math.min(99, Math.trunc(Number(entry.quantity) || 1))),
        unitPrice: Math.max(0, Number(entry.unitPrice) || 0),
      }))
      .slice(0, 40);
  } catch {
    return [];
  }
}

function currentRoute(): string {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/admin') return 'admin';
  return window.location.hash.replace(/^#/, '').split('?')[0];
}

const BILL_PATH_PATTERN =
  /^\/bill\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function currentBillRoute(): string | null {
  const match = window.location.pathname.match(BILL_PATH_PATTERN);
  return match ? match[1] : null;
}

type BillStatus = 'loading' | 'ready' | 'not-found' | 'error';

/** Read-only, customer-facing order progress tracker shown above the bill. */
function BillOrderStatus({ status }: { status: OrderStatus }) {
  const currentIndex = Math.max(0, ORDER_STATUSES.indexOf(status));
  const currentStatus = ORDER_STATUSES[currentIndex];

  return (
    <section
      aria-label="Order status"
      className="border border-[#E5DACB] bg-[#F9F6F1] px-4 py-4 sm:px-5"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8C6D58]">
          Order Status
        </p>
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#6E4A3A]">
          {currentStatus}
        </p>
      </div>
      <ol className="mt-4 grid grid-cols-5" aria-label="Order progress">
        {ORDER_STATUSES.map((step, index) => {
          const isCompleted = index < currentIndex;
          const isCurrent = index === currentIndex;
          const isReached = index <= currentIndex;

          return (
            <li
              key={step}
              className="relative flex flex-col items-center text-center"
              aria-current={isCurrent ? 'step' : undefined}
            >
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute right-1/2 top-3.5 h-[2px] w-full -translate-y-1/2 ${
                    isReached ? 'bg-[#6E4A3A]' : 'bg-[#DFD3C3]'
                  }`}
                />
              )}
              <span
                aria-hidden="true"
                className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors ${
                  isCompleted
                    ? 'border-[#6E4A3A] bg-[#6E4A3A] text-[#F9F6F1]'
                    : isCurrent
                      ? 'border-[#6E4A3A] bg-[#F9F6F1] text-[#6E4A3A]'
                      : 'border-[#DFD3C3] bg-[#F9F6F1] text-[#9A8575]'
                }`}
              >
                {isCompleted ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                ) : (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isCurrent ? 'bg-[#6E4A3A]' : 'bg-[#DFD3C3]'
                    }`}
                  />
                )}
              </span>
              <span
                className={`mt-2 text-[9px] font-bold uppercase leading-tight tracking-[0.04em] sm:text-[10px] sm:tracking-[0.08em] ${
                  isCurrent
                    ? 'text-[#3D1F16]'
                    : isCompleted
                      ? 'text-[#6E4A3A]'
                      : 'text-[#9A8575]'
                }`}
              >
                {step}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Standalone customer bill page served at /bill/:orderId. */
function BillPage({ billId }: { billId: string }) {
  const [status, setStatus] = useState<BillStatus>('loading');
  const [order, setOrder] = useState<ReceiptOrder | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Your Bill — THE BAKE BOX';
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const previousRobots = robots?.content;
    if (robots) robots.content = 'noindex, nofollow';
    return () => {
      document.title = previousTitle;
      if (robots && previousRobots !== undefined) robots.content = previousRobots;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setOrder(null);

    fetch(`/api/orders/${billId}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        if (response.status === 404) {
          setStatus('not-found');
          return;
        }
        if (!response.ok) throw new Error(`Bill request failed: ${response.status}`);
        const data = await response.json();
        const receipt = receiptOrderFromResponse(data);
        setOrder(receipt);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      });

    return () => controller.abort();
  }, [billId, attempt]);

  return (
    <div className="min-h-screen bg-[#EFE8DE] text-[#3D1F16] selection:bg-[#6E4A3A] selection:text-[#F9F6F1]">
      <header className="border-b border-[#E2D7C8] bg-[#EFE8DE]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a
            href="/"
            className="flex items-center focus:outline-none"
            aria-label="THE BAKE BOX home"
          >
            <BrandLogo className="h-11 w-auto sm:h-12" />
          </a>
          <a
            href="/"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-[#E2D7C8] bg-[#F9F6F1] px-4 py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#4A251B] transition-colors hover:border-[#6E4A3A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#EFE8DE]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Bakery</span>
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto max-w-2xl">
          <div className="text-center">
            <BakeryEmblem />
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8C6D58]">
              Order Bill
            </p>
            <h1 className="mt-2 font-heading text-3xl font-extrabold tracking-tight text-[#3D1F16] sm:text-4xl">
              Your Bake Box Bill
            </h1>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#6B5E55]">
              A copy of your order, ready to save or send on WhatsApp.
            </p>
          </div>

          <div className="mt-8">
            {status === 'loading' && (
              <div
                className="rounded-2xl border border-[#E2D7C8] bg-[#F9F6F1] p-8 text-center shadow-sm"
                role="status"
                aria-live="polite"
              >
                <Loader2
                  className="mx-auto h-6 w-6 animate-spin text-[#6E4A3A]"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-semibold text-[#6B5E55]">Loading your bill…</p>
              </div>
            )}

            {status === 'not-found' && (
              <div
                className="rounded-2xl border border-[#E2D7C8] bg-[#F9F6F1] p-8 text-center shadow-sm"
                role="alert"
              >
                <AlertCircle className="mx-auto h-6 w-6 text-[#A63A2B]" aria-hidden="true" />
                <h2 className="mt-3 font-heading text-xl font-extrabold text-[#3D1F16]">
                  Bill not found
                </h2>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[#6B5E55]">
                  We couldn&apos;t find that bill. It may have expired, or the link may be
                  incomplete.
                </p>
                <a
                  href="/"
                  className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-[#6E4A3A] px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-[#F9F6F1] transition-colors hover:bg-[#4A251B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1]"
                >
                  Back to Bakery
                </a>
              </div>
            )}

            {status === 'error' && (
              <div
                className="rounded-2xl border border-[#E2D7C8] bg-[#F9F6F1] p-8 text-center shadow-sm"
                role="alert"
              >
                <AlertCircle className="mx-auto h-6 w-6 text-[#A63A2B]" aria-hidden="true" />
                <h2 className="mt-3 font-heading text-xl font-extrabold text-[#3D1F16]">
                  We couldn&apos;t load this bill
                </h2>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[#6B5E55]">
                  Check your connection and try again.
                </p>
                <button
                  type="button"
                  onClick={() => setAttempt((value) => value + 1)}
                  className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-[#6E4A3A] px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-[#F9F6F1] transition-colors hover:bg-[#4A251B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1]"
                >
                  Try Again
                </button>
              </div>
            )}

            {status === 'ready' && order && (
              <div className="space-y-4">
                <BillOrderStatus status={order.status} />
                <p className="px-1 text-center text-[11px] leading-snug text-[#8C6D58]">
                  Save this link to check your live order status anytime.
                </p>
                <div className="overflow-hidden border border-[#2E221D] bg-[#120D0B] bg-[radial-gradient(circle_at_50%_42%,rgba(42,29,23,0.55)_0%,rgba(18,13,11,0.98)_78%)] p-4 shadow-2xl sm:p-6">
                  <ThermalPrinterFeed
                    order={order}
                    whatsappHref={`/api/orders/${billId}/whatsapp`}
                    variant="page"
                    autoPlay={false}
                  />
                </div>
                <p className="text-center font-mono text-[11px] uppercase tracking-[0.12em] text-[#8C6D58]">
                  Order {order.ref} · Total {formatCurrency(order.total)}
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function StorefrontApp() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [studioSettings, setStudioSettings] = useState<CustomStudioSettings>(
    DEFAULT_CUSTOM_STUDIO_SETTINGS
  );
  const [orders, setOrders] = useState<Order[]>([]);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<
    'checking' | 'anonymous' | 'denied' | 'authorized'
  >('checking');

  const [route, setRoute] = useState<string>(currentRoute);
  type StorePath = '/' | '/menu' | '/custom' | '/info';
  const getStorePath = (): StorePath => {
    const p = window.location.pathname.replace(/\/+$/, '') || '/';
    if (p === '/menu' || p === '/custom' || p === '/info') return p;
    const h = window.location.hash.replace(/^#/, '');
    if (h === 'menu') return '/menu';
    if (h === 'custom') return '/custom';
    if (h === 'contact') return '/info';
    return '/';
  };
  const [activePath, setActivePath] = useState<StorePath>(getStorePath);
  const navigateStore = useCallback((path: StorePath) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setActivePath(path);
    window.scrollTo(0, 0);
  }, []);
  const [receiptModal, setReceiptModal] = useState<{
    open: boolean;
    order: ReceiptOrder | null;
  } | null>(null);
  const [selectedItem, setSelectedItem] = useState<Product | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [menuSearchQuery, setMenuSearchQuery] = useState('');

  const [cart, setCart] = useState<CartItem[]>(readStoredCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<{ message: string } | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({ id: Date.now(), message, tone });
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(
      () => setToast(null),
      tone === 'error' ? 6000 : 3600
    );
  }, []);

  const withToast = (node: ReactNode) => (
    <>
      {node}
      <ToastBanner toast={toast} />
    </>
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

  useEffect(() => {
    const onHashChange = () => {
      setRoute(currentRoute());
    };
    const onPopState = () => {
      setActivePath(getStorePath());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  // Admin-only UI is never served to anonymous visitors: the chunk is imported
  // lazily only after Supabase verifies the live session and admin identity.
  useEffect(() => {
    let cancelled = false;
    const verifyAdminSession = async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (cancelled) return;
        const user = !error && data?.user ? data.user : null;
        setAuthUser(user);
        if (!user) {
          setAdminAuthStatus('anonymous');
        } else {
          setAdminAuthStatus(isAuthorizedAdminUser(user) ? 'authorized' : 'denied');
        }
      } catch {
        if (cancelled) return;
        setAuthUser(null);
        setAdminAuthStatus('anonymous');
      }
    };

    void verifyAdminSession();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      // Defer so the Supabase auth lock is released before calling getUser().
      window.setTimeout(() => {
        if (!cancelled) void verifyAdminSession();
      }, 0);
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  const isAdmin = adminAuthStatus === 'authorized' && isAuthorizedAdminUser(authUser);

  const refreshData = useCallback(async () => {
    const [productsResult, storeResult, studioResult, categoriesResult] = await Promise.allSettled([
      supabase
        .from('products')
        .select('*')
        .order('createdAt', { ascending: true })
        .limit(200),
      loadStoreSettings(),
      loadStudioSettings(),
      loadCategories(),
    ]);

    if (productsResult.status === 'fulfilled' && !productsResult.value.error) {
      setProducts((productsResult.value.data as Product[]) ?? []);
    }

    if (storeResult.status === 'fulfilled' && storeResult.value) {
      setStoreSettings({ ...DEFAULT_STORE_SETTINGS, ...storeResult.value });
    }

    if (studioResult.status === 'fulfilled' && studioResult.value) {
      setStudioSettings({ ...DEFAULT_CUSTOM_STUDIO_SETTINGS, ...studioResult.value });
    }

    if (categoriesResult.status === 'fulfilled' && categoriesResult.value) {
      const loaded = categoriesResult.value.filter((category) => category.isActive !== false);
      if (loaded.length > 0) {
        setCategories(loaded);
      } else {
        const names = new Set(
          (productsResult.status === 'fulfilled'
            ? ((productsResult.value.data as Product[]) ?? [])
            : []
          ).map((product) => product.category)
        );
        setCategories(
          DEFAULT_CATEGORIES.filter((category) => names.size === 0 || names.has(category.name))
        );
      }
    }

    if (isAdmin) {
      try {
        setOrders(await loadOrders());
      } catch {
        setOrders([]);
      }
    }
  }, [isAdmin]);

  useEffect(() => {
    void refreshData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Storage may be full or blocked; the in-memory cart still works.
    }
  }, [cart]);

  useEffect(() => {
    if (route !== 'admin') return;
    window.scrollTo({ top: 0 });
  }, [route]);

  const [customerDetails, setCustomerDetails] = useState<SharedCustomerDetails>(() => {
    const defaults: SharedCustomerDetails = {
      customerName: '',
      customerPhone: '',
      fulfillment: 'Store Pickup',
      address: '',
      requiredDate: '',
      notes: '',
      deliveryLat: null,
      deliveryLng: null,
      deliveryDistanceKm: null,
      deliveryEstimated: false,
      deliveryFee: 0,
      locationConfirmed: false,
      confirmedAddress: '',
      confirmedLandmark: '',
    };
    if (typeof window === 'undefined') return defaults;
    try {
      const raw = window.localStorage.getItem('bakebox_customer_details');
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<SharedCustomerDetails>;
      return {
        ...defaults,
        customerName: typeof parsed.customerName === 'string' ? parsed.customerName : '',
        customerPhone: typeof parsed.customerPhone === 'string' ? parsed.customerPhone : '',
        fulfillment: parsed.fulfillment === 'Home Delivery' ? 'Home Delivery' : 'Store Pickup',
        address: typeof parsed.address === 'string' ? parsed.address : '',
        deliveryLat: typeof parsed.deliveryLat === 'number' ? parsed.deliveryLat : null,
        deliveryLng: typeof parsed.deliveryLng === 'number' ? parsed.deliveryLng : null,
        deliveryDistanceKm: typeof parsed.deliveryDistanceKm === 'number' ? parsed.deliveryDistanceKm : null,
        deliveryEstimated: Boolean(parsed.deliveryEstimated),
        deliveryFee: typeof parsed.deliveryFee === 'number' ? parsed.deliveryFee : 0,
        locationConfirmed: Boolean(parsed.locationConfirmed),
        confirmedAddress: typeof parsed.confirmedAddress === 'string' ? parsed.confirmedAddress : '',
        confirmedLandmark: typeof parsed.confirmedLandmark === 'string' ? parsed.confirmedLandmark : '',
        savedAddresses: Array.isArray(parsed.savedAddresses) ? parsed.savedAddresses.slice(0, 5) : [],
        selectedAddressId: typeof parsed.selectedAddressId === 'string' ? parsed.selectedAddressId : '',
      };
    } catch {
      return defaults;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const { requiredDate: _d, notes: _n, ...reusable } = customerDetails;
      window.localStorage.setItem('bakebox_customer_details', JSON.stringify(reusable));
    } catch {
      // Storage may be full or blocked.
    }
  }, [customerDetails]);

  const [pendingReferencePhoto, setPendingReferencePhoto] = useState<File | null>(null);
  const activeProducts = products.length > 0 ? products : SEED_PREVIEW_PRODUCTS;
  const menuProducts = useMemo(
    () => activeProducts.filter((product) => product.isVisibleInMenu !== false),
    [activeProducts]
  );
  const cartBadge = cartCount(cart);

  const handleAddToCart = (item: CartItem) => {
    setCart((prev) => addCartItem(prev, item));
    showToast(`Added "${item.name}" to your box`);
  };

  const handleUpdateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, quantity: Math.max(1, item.quantity + delta) } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemove = (key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const sendOrder = (order: OrderPayload) => {
    const message = buildCartOrderMessage(order, {
      bakeryName: storeSettings.bakeryName,
      currencySymbol: storeSettings.currencySymbol,
    });

    void openWhatsAppCartOrder({
      order,
      bakeryName: storeSettings.bakeryName,
      currencySymbol: storeSettings.currencySymbol,
    }).catch(() => showToast('Could not open WhatsApp. Please try again.', 'error'));

    setConfirmation({ message });
  };

  const handleCheckout = async (details: CheckoutDetails) => {
    if (cart.length === 0) return;
    primePrinterAudio();
    let hasReferencePhoto = false;
    let uploadSessionId: string | undefined;
    if (pendingReferencePhoto) {
      try {
        uploadSessionId = crypto.randomUUID();
        await uploadCakeReferencePicture(pendingReferencePhoto, uploadSessionId);
        hasReferencePhoto = true;
      } catch {
        uploadSessionId = undefined;
      }
    }
    const order = buildOrderPayload({ cart, details, hasReferencePhoto });
    try {
      await handleCustomCakeOrder(order, uploadSessionId);
    } catch (error) {
      showToast(
        error instanceof Error && error.message
          ? error.message
          : 'We could not save your order. Please try again.',
        'error'
      );
      return;
    }
    setCart([]);
    setPendingReferencePhoto(null);
    setCartOpen(false);
  };

  // Open the receipt printer modal with order data from the server
  const openReceiptModal = useCallback(
    (order: ReceiptOrder) => {
      setReceiptModal({ open: true, order });
    },
    []
  );

  // Close the receipt printer modal
  const closeReceiptModal = useCallback(() => {
    setReceiptModal(null);
  }, []);

  const handleCustomCakeOrder = useCallback(
    async (order: OrderPayload, uploadSessionId?: string) => {
      let resp: Response;
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (uploadSessionId) headers['X-Upload-Session'] = uploadSessionId;
        resp = await fetch('/api/orders', {
          method: 'POST',
          headers,
          body: JSON.stringify(uploadSessionId ? { ...order, uploadSessionId } : order),
        });
      } catch (error) {
        console.error('Order save failed:', error);
        throw new Error(
          'Could not reach the bakery to save your order. Please check your connection and try again.'
        );
      }
      if (!resp.ok) {
        const txt = await resp.text().catch(() => '');
        console.error('Order save failed:', txt);
        throw new Error('We could not save your order. Please try again.');
      }
      let data: unknown;
      try {
        data = await resp.json();
      } catch (error) {
        console.error('Invalid order response:', error);
        throw new Error('Could not prepare your bill. Please try again.');
      }
      let receipt: ReceiptOrder;
      try {
        receipt = receiptOrderFromResponse(data);
      } catch (error) {
        console.error('Invalid order response:', error);
        throw new Error('Could not prepare your bill. Please try again.');
      }
      openReceiptModal(receipt);
    },
    [openReceiptModal]
  );

  const goToAdmin = () => {
    window.location.hash = '#admin';
    setRoute('admin');
  };

  const exitAdmin = () => {
    window.location.hash = '#home';
    setRoute('home');
  };

  if (route === 'admin') {
    if (adminAuthStatus === 'checking') {
      return withToast(
        <div className="min-h-screen bg-[#EFE8DE] flex items-center justify-center">
          <p className="text-sm font-semibold text-[#6B5E55]">Verifying admin session…</p>
        </div>
      );
    }

    if (adminAuthStatus === 'denied') {
      return withToast(
        <div className="min-h-screen bg-[#EFE8DE] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#F9F6F1] border border-[#E2D7C8] p-8 shadow-lg text-center space-y-4">
            <ShieldAlert className="w-10 h-10 text-[#A63A2B] mx-auto" aria-hidden="true" />
            <h1 className="font-heading text-lg font-extrabold text-[#3D1F16]">
              Admin Access Required
            </h1>
            <p className="text-sm text-[#6B5E55] leading-relaxed">
              {authUser?.email} is signed in but is not the authorised admin Google account.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={async () => {
                  await supabase.auth.signOut({ scope: 'global' });
                  setAuthUser(null);
                  setAdminAuthStatus('anonymous');
                  showToast('Signed out');
                }}
                className="flex-1 py-2.5 rounded-full bg-[#6E4A3A] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
              <button
                type="button"
                onClick={exitAdmin}
                className="flex-1 py-2.5 rounded-full border border-[#6E4A3A] text-[#4A251B] text-xs font-bold uppercase tracking-wider"
              >
                Back to Store
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (adminAuthStatus !== 'authorized' || !isAdmin) {
      return withToast(
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#EFE8DE] flex items-center justify-center">
              <p className="text-sm font-semibold text-[#6B5E55]">Loading admin sign-in…</p>
            </div>
          }
        >
          <AdminLogin bakeryName={storeSettings.bakeryName} onBackToStore={exitAdmin} />
        </Suspense>
      );
    }

    return withToast(
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#EFE8DE] flex items-center justify-center">
            <p className="text-sm font-semibold text-[#6B5E55]">Loading admin panel…</p>
          </div>
        }
      >
        <AdminPanel
          authUser={authUser}
          products={products}
          categories={categories}
          orders={orders}
          storeSettings={storeSettings}
          studioSettings={studioSettings}
          onRefresh={refreshData}
          onExitToStore={exitAdmin}
          showToast={showToast}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#EFE8DE] text-[#3D1F16] selection:bg-[#6E4A3A] selection:text-[#F9F6F1]">
      {/* TOP UTILITY BAR */}
      <div className="bg-[#E7DDD0] border-b border-[#DDD0BF] text-[#5C4A3E] text-[11px] sm:text-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#6E4A3A]" aria-hidden="true" />
              <span>{storeSettings.storeHours}</span>
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#6E4A3A]" aria-hidden="true" />
              <span>{storeSettings.phoneDisplay}</span>
            </span>
          </div>
          <div className="flex items-center gap-3.5">
            <a
              href={storeSettings.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram"
              className="hover:text-[#3D1F16] transition-colors p-2"
            >
              <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <a
              href={storeSettings.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook"
              className="hover:text-[#3D1F16] transition-colors p-2"
            >
              <Facebook className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <a
              href="/info"
              onClick={(e) => {
                e.preventDefault();
                navigateStore('/info');
              }}
              aria-label="WhatsApp and contact details"
              className="hover:text-[#3D1F16] transition-colors p-2"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <span className="text-[#C8B9A6]">|</span>
            <button
              type="button"
              onClick={goToAdmin}
              className="flex items-center justify-center w-9 h-9 rounded-full bg-[#F9F6F1] border border-[#E2D7C8] text-[#4A251B]"
            >
              <Lock className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* MAIN STICKY NAVBAR */}
      <header className="sticky top-0 z-40 bg-[#EFE8DE]/95 backdrop-blur-md border-b border-[#E2D7C8]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateStore('/');
            }}
            className="flex shrink-0 items-center focus:outline-none group"
            aria-label="THE BAKE BOX home"
          >
            <BrandLogo className="h-10 w-auto sm:h-11 transition-transform group-hover:scale-[1.02]" />
          </a>

          {activePath === '/menu' && (
            <div className="relative flex-1 min-w-0 max-w-xs sm:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C7B6E]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={menuSearchQuery}
                onChange={(e) => setMenuSearchQuery(e.target.value)}
                placeholder="Search bakes..."
                aria-label="Search the menu"
                className="w-full rounded-full border border-[#DFD3C3] bg-[#EFE8DE]/75 py-1.5 pl-8 pr-7 text-base md:text-sm text-[#3D1F16] placeholder-[#8C7B6E] focus:border-[#6E4A3A] focus:outline-none"
              />
              {menuSearchQuery && (
                <button
                  type="button"
                  onClick={() => setMenuSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[#8C7B6E] hover:text-[#120D0B]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-xs font-semibold tracking-[0.12em] uppercase text-[#5C4A3E]"
          >
            {(
              [
                { path: '/', label: 'Home' },
                { path: '/menu', label: 'Menu' },
                { path: '/custom', label: 'Custom' },
                { path: '/info', label: 'Info' },
              ] as const
            ).map((link) => (
              <a
                key={link.path}
                href={link.path}
                onClick={(e) => {
                  e.preventDefault();
                  if (link.path === '/menu') setSelectedCategory('All');
                  navigateStore(link.path);
                }}
                className={`py-1 transition-colors border-b-2 ${
                  activePath === link.path
                    ? 'text-[#120D0B] border-[#120D0B]'
                    : 'border-transparent hover:text-[#120D0B]'
                }`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative p-2.5 bg-[#F9F6F1] border border-[#E2D7C8] text-[#120D0B] hover:border-[#120D0B] transition-colors"
              aria-label={`Open cart, ${cartBadge} item${cartBadge === 1 ? '' : 's'}`}
            >
              <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              {cartBadge > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 bg-[#120D0B] text-[#F9F6F1] text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
                  {cartBadge}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="pb-20 md:pb-10">
        {activePath === '/' && (
          <HomePage
            settings={storeSettings}
            categories={categories}
            products={menuProducts}
            cart={cart}
            isPaused={cartOpen || Boolean(selectedItem)}
            onSelectProduct={setSelectedItem}
            onNavigate={navigateStore}
          />
        )}

        {activePath === '/menu' && (
          <MenuPage
            products={menuProducts}
            categories={categories}
            currencySymbol={storeSettings.currencySymbol}
            cart={cart}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            searchQuery={menuSearchQuery}
            onSearchChange={setMenuSearchQuery}
            onSelectProduct={setSelectedItem}
            onNavigate={navigateStore}
            isPaused={cartOpen || Boolean(selectedItem)}
          />
        )}

        {activePath === '/custom' && (
          <CustomCakePage
            customizations={studioSettings}
            settings={storeSettings}
            customerDetails={customerDetails}
            onCustomerDetailsChange={setCustomerDetails}
            onReferencePhotoChange={setPendingReferencePhoto}
            onAddToCart={(item) => {
              handleAddToCart(item);
              setCartOpen(true);
            }}
            onSendOrder={handleCustomCakeOrder}
          />
        )}

        {activePath === '/info' && <AboutContactPage settings={storeSettings} />}
      </main>

      {/* Mobile Fixed Bottom Navigation (hidden when any modal is open or on /custom) */}
      {!(receiptModal?.open || Boolean(selectedItem) || cartOpen || activePath === '/custom') && (
        <nav
          aria-label="Mobile navigation"
          className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-4 border-t border-[#E2D7C8] bg-[#F9F6F1]/95 backdrop-blur-md md:hidden"
        >
          {(
            [
              { path: '/', label: 'Home', Icon: Home },
              { path: '/menu', label: 'Menu', Icon: UtensilsCrossed },
              { path: '/custom', label: 'Custom', Icon: CakeSlice },
              { path: '/info', label: 'Info', Icon: Info },
            ] as const
          ).map(({ path, label, Icon }) => {
            const isActive = activePath === path;
            return (
              <button
                key={path}
                type="button"
                onClick={() => {
                  if (path === '/menu') setSelectedCategory('All');
                  navigateStore(path);
                }}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[10px] font-mono font-bold uppercase tracking-[0.08em] transition-colors border-t-2 ${
                  isActive
                    ? 'border-[#120D0B] text-[#120D0B]'
                    : 'border-transparent text-[#8C6D58]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        settings={storeSettings}
        customerDetails={customerDetails}
        onCustomerDetailsChange={setCustomerDetails}
        onUpdateQty={handleUpdateQty}
        onRemove={handleRemove}
        onSubmit={handleCheckout}
      />

      <ItemCustomizationSheet
        item={
          selectedItem
            ? {
                ...selectedItem,
                egglessEnabled: selectedItem.egglessEnabled && studioSettings.egglessEnabled,
                egglessPrice: studioSettings.egglessPrice,
              }
            : null
        }
        currencySymbol={storeSettings.currencySymbol}
        onClose={() => setSelectedItem(null)}
        onAdd={handleAddToCart}
      />

      {confirmation && (
        <OrderConfirmation
          message={confirmation.message}
          onClose={() => setConfirmation(null)}
        />
      )}

      {toast && <ToastBanner toast={toast} />}

      {/* Receipt printer modal - only renders when open and has order data */}
      {receiptModal?.open && receiptModal.order && (
        <ReceiptPrinterModal
          order={receiptModal.order}
          onClose={closeReceiptModal}
          onPrintComplete={() => console.log('print complete')}
          whatsappNumber={storeSettings.whatsappNumber ?? ''}
        />
      )}

      {/* Order confirmation - removed duplicate */}
    </div>
  );
}

export default function App() {
  const billRoute = currentBillRoute();
  return (
    <ErrorBoundary>
      {billRoute ? <BillPage billId={billRoute} /> : <StorefrontApp />}
    </ErrorBoundary>
  );
}
