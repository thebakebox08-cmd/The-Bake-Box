# PROJECT_BRAIN.md — The Bake Box

Evidence-based architecture map of `D:\thebakebox` (generated from source files and `graphify-out/GRAPH_REPORT.md`).

---

## 1. End-to-End Flows

### (a) Menu → Cart → Checkout
1. `src/App.tsx` (`StorefrontApp`) loads `products`, `categories`, `storeSettings`, `studioSettings` in `refreshData()`.
2. `src/components/MenuPage.tsx` (and `HomePage.tsx`) renders products; clicking customize opens `src/components/ItemCustomizationSheet.tsx` (`z-50`).
3. `src/lib/bakeBoxLogic.ts` (`buildProductCartItem`, `cartKeyFor`, `calculateItemTotal`) builds a `CartItem`.
4. `StorefrontApp` (`handleAddToCart`) updates `cart` state and persists to `localStorage` under `CART_STORAGE_KEY`.
5. `src/components/CartDrawer.tsx` (`z-50`) handles quantity updates, customer details modal (`z-[70]`), and checkout (`handleCheckout`).
6. `src/lib/bakeBoxLogic.ts` (`buildOrderPayload`, `sendOrder`) posts to `POST /api/orders` (or `/api/cake-picture/send` when a custom cake reference photo session is attached) and opens WhatsApp handoff (`wa.me`).
7. On success, `OrderConfirmation.tsx` (`z-50`) or `ReceiptPrinterModal.tsx` (`z-50`) displays the order receipt.

### (b) Custom Cake → Photo Crop → Upload → Order → Bill/Receipt
1. `src/components/CustomCakePage.tsx` builds the custom cake configuration using `studioSettings`.
2. Selecting a reference photo opens `src/components/PhotoCropModal.tsx` (`z-50`), which outputs a cropped image blob.
3. `src/lib/cakePicture.ts` uploads/removes the temporary image via `POST`/`DELETE` `/api/cake-picture` (handled by `workerCakePicture.js`, private Supabase Storage bucket `cake-reference-images`, 24h TTL `CAKE_PICTURE_TTL_MS`, 5 MB cap `MAX_CAKE_PICTURE_BYTES`).
4. Submitting sends the order + `uploadSessionId` (also accepted via `X-Upload-Session` header) to `POST /api/cake-picture/send` → `worker.js` `sanitizeOrder()` + `insertOrder()`.
5. Bill/Receipt views:
   - Standalone customer bill: `/bill/:orderId` (`BillPage` in `src/App.tsx`) fetches `GET /api/orders/:id` and renders receipt via `ThermalPrinterFeed.tsx`.
   - Short bill link: `/b/:ref` (`worker.js` `handleBillPageByRef`).
   - Reference photo proxy: `GET /api/orders/:id/photo` (`handleOrderPhoto`).
   - Admin receipt download: `GET /api/orders/:id/download` (requires `verifyAdminJwt`).

### (c) Home Delivery → LocationPicker → Distance/Fee → Order Total
1. Customer chooses `Home Delivery` in `CartDrawer.tsx` (or `CustomCakePage.tsx`).
2. `src/components/LocationPicker.tsx` calls:
   - `GET /api/geo` (Cloudflare `request.cf` lat/lng/city seed)
   - `GET /api/search` (place autocomplete via `handleGeoSearch`)
   - `GET /api/reverse` (reverse geocode via `handleGeoReverse`)
   - `GET /api/ola-style.json` & `GET /api/ola-proxy/*` (map tiles/styles with `https://api.olamaps.io/` rewritten to `${origin}/api/ola-proxy/`)
   - `GET /api/resolve-map-url` (shared map link resolution)
3. `GET /api/distance` (`handleDistance`) calculates distance; `src/lib/delivery.ts` derives `deliveryFee`, `deliveryDistanceKm`, `deliveryEstimated`.
4. Confirmed location and fee are stored in `App.tsx` `customerDetails` (`localStorage` key `bakebox_customer_details`) and added to order total in `CartDrawer.tsx` / `buildOrderPayload()`.

### (d) Admin / Settings Hydration
1. Route `/admin` is detected by `currentRoute()` in `src/App.tsx`.
2. Auth check sets `adminAuthStatus` and `authUser`; `isAdmin = adminAuthStatus === 'authorized' && isAuthorizedAdminUser(authUser)`.
3. `refreshData()` fetches `products`, `storeSettings`, `studioSettings`, `categories` via Supabase; only when `isAdmin` is true does it call `loadOrders()`.
4. `AdminPanel.tsx` routes to `DashboardView.tsx`, `OrdersView.tsx`, `ProductsView.tsx`, `PricingView.tsx`, `SettingsView.tsx`, and `CustomerStorageCard.tsx`.
5. Storage/customer data admin actions call `/api/admin/storage-usage`, `/api/admin/customer-data`, `/api/admin/customer-data/restore`, `/api/admin/customer-data/export`.

---

## 2. API & Header Contracts (`worker.js` & `workerCakePicture.js`)

| Method | Path | Handler | Auth / Notes |
| --- | --- | --- | --- |
| POST | `/api/whatsapp-order` | `WHATSAPP_ORDER_PATH` | Rate-limited (`isRateLimited`) |
| POST | `/api/whatsapp-chat` | `handleWhatsAppChat` | Public chat handoff |
| * | `/api/cake-picture` | `handleCakePictureRequest` | Upload/remove temp photo; 5 MB max; `cake-reference-images` bucket |
| POST | `/api/cake-picture/send` | `handleCakePictureSend` | Saves order (`sanitizeOrder` + `insertOrder`), links session, returns `wa.me` URL |
| POST | `/api/orders` | `handleOrderCreate` | Create order (flat JSON payload). Accepts `uploadSessionId` or `X-Upload-Session` header |
| GET | `/api/orders/:id` | `handleOrderRead` | Read order JSON (used by `BillPage`) |
| POST | `/api/orders/:id` | `handleOrderCreate` | Update existing order |
| GET | `/api/orders/:id/whatsapp` | `handleOrderWhatsApp` | Routed **before** generic `/:id` read |
| GET | `/api/orders/:id/download` | `handleOrderDownload` | **Admin JWT required** (`verifyAdminJwt`) |
| GET | `/api/orders/:id/photo` | `handleOrderPhoto` | Serves order reference photo |
| GET | `/api/geo` | inline | Returns `{ lat, lng, city }` from `request.cf` |
| GET | `/api/search` | `handleGeoSearch` | Ola Maps search proxy |
| GET | `/api/reverse` | `handleGeoReverse` | Ola Maps reverse geocode proxy |
| GET | `/api/distance` | `handleDistance` | Delivery distance calculation |
| GET | `/api/ola-style.json` | `handleOlaStyle` | Rewrites `https://api.olamaps.io/` → `${origin}/api/ola-proxy/` |
| GET | `/api/ola-proxy/*` | `handleOlaProxy` | Proxies Ola Maps assets/tiles |
| GET | `/api/resolve-map-url` | `handleResolveMapUrl` | Resolves map URLs |
| GET | `/api/admin/storage-usage` | `handleAdminStorageUsage` | Admin storage stats |
| DELETE | `/api/admin/customer-data` | `handleAdminCustomerDataDelete` | Admin customer data deletion |
| POST | `/api/admin/customer-data/restore` | `handleAdminCustomerDataRestore` | Admin customer data restore |
| GET | `/api/admin/customer-data/export` | `handleAdminCustomerDataExport` | Admin customer data export |
| GET | `/b/:ref` | `handleBillPageByRef` | Short bill HTML page |
| GET | `/bill/:id` | bill handler / `BillPage` | Standalone customer bill |

**Key headers:**
- `X-Upload-Session`: UUID v4 session ID linking a `/api/cake-picture` upload to an order (fallback to `order.uploadSessionId` / `body.uploadSessionId` at `worker.js:541`).

### Order Alerts, Retention & Photo Purge (`worker.js`)
- **Telegram new-order alert:** New order creation on `POST /api/orders` calls `sendTelegramOrderAlert(env, receipt)` via `ctx.waitUntil` after the insert; order updates (`POST /api/orders/:id`) do not send an alert. Requires Worker secrets `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. If either secret is missing, the alert skips silently with no fetch or error log. Network errors and non-2xx Telegram responses are logged as `telegram.order_alert` failures and never fail the order response.
- **Completed photo-only purge after 7 days:** The hourly `ORDER_PURGE_CRON` (`15 * * * *`) runs `purgeDeliveredOrderPhotos(env)`, `purgeExpiredCakePictures(env)`, and `purgeExpiredCustomerData(env)`. `purgeDeliveredOrderPhotos` targets `status=eq.Completed` orders with a non-null `referencePhotoPath` older than 7 days (`DELIVERED_PHOTO_RETENTION_MS`), deletes the storage object(s) from `cake-reference-images`, then `PATCH`es `{ referencePhotoPath: null, hasReferencePhoto: false }` without deleting the order row.
- **Unfinished orders never auto-expire:** `purgeExpiredOrders(env)` is not scheduled on `ORDER_PURGE_CRON`. Pending, Confirmed, Preparing, and Ready orders are never deleted after 72 hours; only explicit admin customer-data deletion removes orders.

---

## 3. Fragile Cross-Cutting Rules

### CSP Drift Risk (`worker.js` vs `public/_headers`)
Both files define the exact same `Content-Security-Policy` directive:
- `default-src 'none'; script-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https: https://api.olamaps.io; media-src 'self' data: blob:; connect-src 'self' data: blob: https://*.supabase.co wss://*.supabase.co https://*.storage.supabase.com https://api.olamaps.io; worker-src 'self' blob:; child-src 'self' blob:; font-src 'self' data: https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self' https://wa.me https://api.whatsapp.com https://web.whatsapp.com; upgrade-insecure-requests`
- **Locations:** `worker.js:51-52`, `public/_headers:15` (and stricter API-only CSP in `workerCakePicture.js:37-38`).
- **What breaks if they drift:** Maps (`api.olamaps.io`), Supabase API/Storage/Realtime (`*.supabase.co`, `*.storage.supabase.com`), Google Fonts, cropped image blobs (`blob:`/`data:`), or WhatsApp form actions break depending on whether a route is served by static assets (`_headers`) or Worker (`worker.js`). Always update both together.
- Note minor difference: `worker.js` sends `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`, while `public/_headers` sends `SAMEORIGIN` and `strict-origin-when-cross-origin`.

### Complete `z-index` Map
| Layer | `z-index` | File |
| --- | --- | --- |
| Cart wheel track background | `-z-10` | `src/components/CartDrawer.tsx:498` |
| Page hero / step / map pin / lightbox close / printer viewport | `z-10` | `HomePage.tsx:48`, `CustomCakePage.tsx:475`, `LocationPicker.tsx:595`, `PhotoLightboxModal.tsx:114`, `ThermalPrinterFeed.tsx:271` |
| Map badges / GPS button / printer fade & card | `z-20` | `LocationPicker.tsx:587,638`, `ThermalPrinterFeed.tsx:277,317` |
| CustomCake mobile sticky bar / LocationPicker autocomplete / printer actions | `z-30` | `CustomCakePage.tsx:909`, `LocationPicker.tsx:553`, `ThermalPrinterFeed.tsx:395,409` |
| Sticky header & mobile bottom nav | `z-40` | `src/App.tsx:825,966` |
| Primary drawers & modals (CartDrawer, ItemCustomizationSheet, OrderConfirmation, PhotoCropModal, ReceiptPrinterModal) | `z-50` | `CartDrawer.tsx:302`, `ItemCustomizationSheet.tsx:71`, `OrderConfirmation.tsx:15`, `PhotoCropModal.tsx:238`, `ReceiptPrinterModal.tsx:72,79` |
| ToastBanner | `z-[60]` | `src/components/ToastBanner.tsx:18` |
| CartDrawer checkout details modal | `z-[70]` | `src/components/CartDrawer.tsx:654` |
| PhotoLightboxModal | `z-[9999]` | `src/components/PhotoLightboxModal.tsx:103` |

### Shared State Ownership (`src/App.tsx`)
- `StorefrontApp` owns: `products`, `categories`, `storeSettings`, `studioSettings`, `cart` (`CART_STORAGE_KEY`), `customerDetails` (`bakebox_customer_details`), `orders` (admin-only), `adminAuthStatus`, `authUser`, `route`.
- Child pages (`MenuPage`, `CustomCakePage`, `CartDrawer`, `AdminPanel`) receive state/callbacks as props; avoid duplicating persistent state in child components.
- Reset/refresh triggers: `isAdmin` change triggers `refreshData()`; `route === 'admin'` scrolls to top; `cart` changes sync to `localStorage`.

---

## 4. High-Risk Files (Blast Radius)

From `graphify-out/GRAPH_REPORT.md` (642 nodes, 1522 edges, 34 communities):
| God Node / Hub | Edges | Blast Radius |
| --- | --- | --- |
| `fetch()` / `worker.js` | 32 | All `/api/*` routes, bill pages, Ola Maps proxy, CSP headers |
| `StorefrontApp()` (`src/App.tsx`) | 32 | Routing, cart, customerDetails, auth, settings hydration, header/nav |
| `Product` / `StoreSettings` / `CartItem` (`src/types/bakery.ts`) | 23 / 20 / 17 | Shared contracts across Storefront, Cart, CustomCake, and Admin views |
| `workerCakePicture.js` | 58 nodes (community) | Reference photo upload/replace/delete/cleanup queue and order linking |
| `LocationPicker()` (`src/components/LocationPicker.tsx`) | 17 | Map search, reverse geocode, distance/fee calculation |
| `errorResponse()` (`worker.js`) | 17 | Error format and security headers for all Worker API routes |
| `CartDrawer()` (`src/components/CartDrawer.tsx`) | 16 | Cart totals, checkout details modal (`z-[70]`), WhatsApp handoff |
| `src/lib/bakeBoxLogic.ts` | 24 nodes (community) | Cart key generation, item totals, order payload & WhatsApp message formatting |
| `src/lib/delivery.ts` | 41 nodes (community) | Delivery fee/distance helpers shared by `CartDrawer` and `LocationPicker` |
