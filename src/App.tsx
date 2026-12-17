import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Download,
  Facebook,
  Instagram,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  Printer,
  ShoppingBag,
  X,
  Menu as MenuIcon,
} from 'lucide-react';
import { domToPng } from 'modern-screenshot';
import { supabase } from './supabase';
import { AboutContactPage } from './components/AboutContactPage';
import { BakeryEmblem, BrandLogo } from './components/Brand';
import { CartDrawer } from './components/CartDrawer';
import { CraftAndFooter } from './components/CraftAndFooter';
import { CustomCakePage } from './components/CustomCakePage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomePage } from './components/HomePage';
import { ItemCustomizationSheet } from './components/ItemCustomizationSheet';
import { MenuPage } from './components/MenuPage';
import { OrderConfirmation } from './components/OrderConfirmation';
import { ReceiptPrinterModal } from './components/ReceiptPrinterModal';
import { ThermalReceipt } from './components/ThermalReceipt';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CUSTOM_STUDIO_SETTINGS,
  DEFAULT_STORE_SETTINGS,
  SEED_PREVIEW_PRODUCTS,
} from './data/defaults';
import {
  addCartItem,
  buildCartOrderMessage,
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
  Product,
  StoreSettings,
} from './types/bakery';
import {
  loadCategories,
  loadOrders,
  loadStoreSettings,
  loadStudioSettings,
} from './lib/adminApi';

const CART_STORAGE_KEY = 'tbb_cart_v2';

// The admin panel never ships to anonymous visitors: its chunk is fetched only
// after the visitor navigates to #admin.
const AdminPanel = lazy(() =>
  import('./components/admin/AdminPanel').then((module) => ({ default: module.AdminPanel }))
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
  return window.location.hash.replace(/^#/, '').split('?')[0];
}

interface ReceiptOrderData {
  id?: string;
  ref: string;
  items: { name: string; quantity: number; unitPrice: number }[];
  total: number;
  createdAt: string;
  fulfillment: string;
  requiredDate: string;
  hasReferencePhoto?: boolean;
}

const BILL_PATH_PATTERN =
  /^\/bill\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function currentBillRoute(): string | null {
  const match = window.location.pathname.match(BILL_PATH_PATTERN);
  return match ? match[1] : null;
}

function normalizeReceiptItems(rawItems: unknown): ReceiptOrderData['items'] {
  let parsed = rawItems;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      throw new Error('Invalid bill items');
    }
  }
  if (!Array.isArray(parsed)) throw new Error('Invalid bill items');

  const items = parsed
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      name: String(item.name || 'Item'),
      quantity: Math.max(1, Math.trunc(Number(item.quantity) || 1)),
      unitPrice: Math.max(0, Number(item.unitPrice) || 0),
    }));
  if (items.length === 0) throw new Error('Invalid bill items');
  return items;
}

type BillStatus = 'loading' | 'ready' | 'not-found' | 'error';

/** Standalone customer bill page served at /bill/:orderId. */
function BillPage({ billId }: { billId: string }) {
  const [status, setStatus] = useState<BillStatus>('loading');
  const [order, setOrder] = useState<ReceiptOrderData | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const receiptRef = useRef<HTMLDivElement>(null);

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
    setDownloadError('');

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
        if (!data || typeof data.ref !== 'string' || !data.ref) {
          throw new Error('Invalid bill data');
        }
        const items = normalizeReceiptItems(data.items);
        setOrder({
          id: typeof data.id === 'string' ? data.id : undefined,
          ref: data.ref,
          items,
          total: Number(data.total) || 0,
          createdAt: data.createdAt || new Date().toISOString(),
          fulfillment: data.fulfillment || 'Store Pickup',
          requiredDate: data.requiredDate || '',
          hasReferencePhoto: data.hasReferencePhoto ?? false,
        });
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      });

    return () => controller.abort();
  }, [billId, attempt]);

  const handleDownload = async () => {
    if (!order || !receiptRef.current || downloading) return;
    setDownloadError('');
    setDownloading(true);

    try {
      await document.fonts.ready;
      const dataUrl = await domToPng(receiptRef.current, {
        scale: 2,
        backgroundColor: '#EFE8DE',
      });

      const safeRef = (order.ref || 'order').replace(/[^a-z0-9_-]+/gi, '-');
      const link = document.createElement('a');
      link.download = `bill-${safeRef}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error('Receipt download failed:', error);
      setDownloadError('Could not prepare the bill image. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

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
              <div className="space-y-5">
                <div className="rounded-2xl border border-[#E2D7C8] bg-[#E7DDD0] p-4 shadow-xl sm:p-6">
                  <div className="mx-auto max-w-[400px]">
                    <div className="relative z-20 rounded-xl border border-[#4A2A1E] bg-[#2B150E] px-3.5 pb-3 pt-3 shadow-[0_12px_28px_rgba(43,21,14,0.4)]">
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.2em] text-[#E9C98F]/85">
                          <Printer className="h-3 w-3" aria-hidden="true" />
                          Thermal Receipt
                        </span>
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-[#F9C855] shadow-[0_0_10px_rgba(249,200,85,0.9)]"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="relative mt-2 h-3.5 overflow-hidden rounded-full border border-[#160A06] bg-[#120805] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]">
                        <div
                          className="receipt-slit-glow absolute inset-x-2 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-[#F9C855]"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <div className="relative z-10 -mt-2 px-1 pb-1 sm:px-3">
                      <div ref={receiptRef} className="mx-auto w-full max-w-[326px]">
                        <ThermalReceipt
                          ref={order.ref}
                          items={order.items}
                          total={order.total}
                          createdAt={order.createdAt}
                          fulfillment={order.fulfillment}
                          requiredDate={order.requiredDate}
                          hasReferencePhoto={order.hasReferencePhoto}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#E2D7C8] bg-[#F9F6F1] p-4 shadow-sm sm:p-5">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <a
                      href={`/api/orders/${billId}/whatsapp`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-xs font-bold uppercase tracking-[0.08em] text-[#3D1F16] shadow-sm transition-colors hover:bg-[#1FB858] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1]"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Send to WhatsApp</span>
                    </a>

                    <button
                      type="button"
                      onClick={handleDownload}
                      disabled={downloading}
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#6E4A3A] px-4 py-3 text-xs font-bold uppercase tracking-[0.08em] text-[#F9F6F1] shadow-sm transition-colors hover:bg-[#4A251B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {downloading ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                      ) : (
                        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{downloading ? 'Preparing…' : 'Download Bill'}</span>
                    </button>
                  </div>

                  {downloadError && (
                    <p
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-[#E63946]/30 bg-[#E63946]/5 p-3 text-xs font-medium leading-relaxed text-[#A63A2B]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{downloadError}</span>
                    </p>
                  )}

                  <p className="mt-4 text-center text-[11px] leading-relaxed text-[#8C6D58]">
                    Order {order.ref} · Total {formatCurrency(order.total)}
                  </p>
                </div>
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

  const [route, setRoute] = useState<string>(currentRoute);
  const [receiptModal, setReceiptModal] = useState<{
    open: boolean;
    order: ReceiptOrderData | null;
  } | null>(null);
  const [selectedItem, setSelectedItem] = useState<Product | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [cart, setCart] = useState<CartItem[]>(readStoredCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<{ message: string } | null>(null);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? null : current)), 3600);
  }, []);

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
      setMobileNavOpen(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Admin-only UI is never served to anonymous visitors: the chunk is imported
  // lazily only after Supabase confirms a session with the admin role.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setAuthUser(data.session?.user ?? null);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const isAdmin = isAuthorizedAdminUser(authUser);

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
    }).catch(() => showToast('Could not open WhatsApp. Please try again.'));

    setConfirmation({ message });
  };

  const handleCheckout = (details: CheckoutDetails) => {
    if (cart.length === 0) return;
    sendOrder(buildOrderPayload({ cart, details }));
    setCart([]);
    setCartOpen(false);
  };

  const handleCustomCakeOrder = useCallback(
    async (order: OrderPayload) => {
      const resp = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(order),
      });
      if (!resp.ok) {
        const txt = await resp.text();
        console.error('Order save failed:', txt);
        return;
      }
      const data = await resp.json();
      const orderReceipt = {
        id: typeof data.id === 'string' ? data.id : undefined,
        ref: data.ref,
        items: data.items.map((it: any) => ({
          name: it.name || 'Item',
          quantity: it.quantity ?? 1,
          unitPrice: Number(it.unitPrice) || 0,
        })),
        total: Number(data.total) || 0,
        createdAt: data.createdAt || new Date().toISOString(),
        fulfillment: data.fulfillment || 'Store Pickup',
        requiredDate: data.requiredDate || '',
        hasReferencePhoto: data.hasReferencePhoto ?? false,
      };
      openReceiptModal(orderReceipt);
    },
    []
  );

  const goToAdmin = () => {
    window.location.hash = '#admin';
    setRoute('admin');
  };

  const exitAdmin = () => {
    window.location.hash = '#home';
    setRoute('home');
  };

  // Open the receipt printer modal with order data from the server
  const openReceiptModal = useCallback(
    (order: ReceiptOrderData) => {
      setReceiptModal({ open: true, order });
    },
    []
  );

  // Close the receipt printer modal
  const closeReceiptModal = useCallback(() => {
    setReceiptModal(null);
  }, []);

  if (route === 'admin') {
    return (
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
              href="#contact"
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
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <a href="#home" className="flex items-center focus:outline-none group" aria-label="THE BAKE BOX home">
            <BrandLogo className="h-11 sm:h-12 w-auto transition-transform group-hover:scale-[1.02]" />
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-xs font-semibold tracking-[0.12em] uppercase text-[#5C4A3E]"
          >
            {[
              { href: '#home', label: 'Home' },
              { href: '#menu', label: 'Cake Menu' },
              { href: '#custom', label: 'Custom Cake' },
              { href: '#craft', label: 'Our Craft' },
              { href: '#contact', label: 'About & Visit' },
            ].map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => {
                  if (link.href === '#menu') setSelectedCategory('All');
                }}
                className={`py-1 transition-colors border-b-2 ${
                  route === link.href.slice(1)
                    ? 'text-[#3D1F16] border-[#6E4A3A]'
                    : 'border-transparent hover:text-[#3D1F16]'
                }`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative p-2.5 rounded-full bg-[#F9F6F1] border border-[#E2D7C8] text-[#4A251B] hover:border-[#6E4A3A] transition-colors"
              aria-label={`Open cart, ${cartBadge} item${cartBadge === 1 ? '' : 's'}`}
            >
              <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              {cartBadge > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#6E4A3A] text-[#F9F6F1] text-[11px] font-bold flex items-center justify-center tabular-nums">
                  {cartBadge}
                </span>
              )}
            </button>

            <a
              href="#menu"
              className="hidden sm:inline-flex items-center justify-center px-6 py-2.5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold tracking-[0.1em] uppercase transition-colors shadow-sm"
            >
              Order Now
            </a>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className="md:hidden p-2.5 rounded-full bg-[#F9F6F1] border border-[#E2D7C8] text-[#4A251B]"
              aria-label="Toggle menu"
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <MenuIcon className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="md:hidden bg-[#F9F6F1] border-t border-[#E2D7C8] px-4 py-4 space-y-1.5 shadow-lg">
            {[
              { href: '#home', label: 'Home' },
              { href: '#menu', label: 'Cake Menu' },
              { href: '#custom', label: 'Custom Cake Builder' },
              { href: '#craft', label: 'Our Craft' },
              { href: '#faq', label: 'FAQ' },
              { href: '#contact', label: 'About & Visit Us' },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => {
                  setMobileNavOpen(false);
                  if (item.href === '#menu') setSelectedCategory('All');
                }}
                className="block w-full text-left px-4 py-3 rounded-xl text-sm font-semibold text-[#6B5E55] hover:bg-[#EFE8DE]/60"
              >
                {item.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                goToAdmin();
              }}
              className="w-full text-left px-4 py-3 rounded-xl text-sm font-semibold text-[#6B5E55] hover:bg-[#EFE8DE]/60"
            >
              Baker Admin Panel
            </button>
          </div>
        )}
      </header>

      <main>
        <HomePage
          settings={storeSettings}
          categories={categories}
          products={menuProducts}
          cart={cart}
          isPaused={cartOpen || Boolean(selectedItem)}
          onSelectProduct={setSelectedItem}
        />

        <MenuPage
          products={menuProducts}
          categories={categories}
          currencySymbol={storeSettings.currencySymbol}
          cart={cart}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          onSelectProduct={setSelectedItem}
          isPaused={cartOpen || Boolean(selectedItem)}
        />

        <CustomCakePage
          customizations={studioSettings}
          settings={storeSettings}
          onAddToCart={handleAddToCart}
          onSendOrder={handleCustomCakeOrder}
        />

        <CraftAndFooter storeSettings={storeSettings} onOpenAdmin={goToAdmin} />

        <AboutContactPage settings={storeSettings} />
      </main>

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        settings={storeSettings}
        onUpdateQty={handleUpdateQty}
        onRemove={handleRemove}
        onSubmit={handleCheckout}
      />

      <ItemCustomizationSheet
        item={selectedItem}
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

      {toast && (
        <div className="fixed bottom-5 right-5 z-[60]" role="status" aria-live="polite">
          <div className="flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#3D1F16] text-[#F9F6F1] text-sm font-medium shadow-xl border border-[#6E4A3A]">
            <span>{toast}</span>
          </div>
        </div>
      )}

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
