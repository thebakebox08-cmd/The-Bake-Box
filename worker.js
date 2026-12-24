/**
 * Cloudflare Worker for The Bake Box.
 *
 * Serves the prerendered static site from the ASSETS binding and keeps the
 * Supabase Free project awake. Supabase pauses Free projects after a week of
 * low activity, so a daily cron runs one real table query to count as activity.
 */

import {
  CAKE_PICTURE_BUCKET,
  CAKE_PICTURE_PATH,
  CAKE_PICTURE_PREFIX,
  CAKE_PICTURE_SEND_PATH,
  downloadCakePictureByPath,
  getStoreWhatsAppNumber,
  handleCakePictureRequest,
  handleCakePictureSend,
  isValidUploadSession,
  normalizeWhatsAppNumber,
  purgeExpiredCakePictures,
} from './workerCakePicture.js';
import {
  isValidPushSubscription,
  notifyOrderStatusPush,
  ORDER_PUSH_STATUSES,
} from './workerPush.js';

const ORDER_STATUS_VALUES = ['Pending', 'Confirmed', 'Preparing', 'Ready', 'Completed'];

const KEEPALIVE_PATH = '/rest/v1/products?select=id&limit=1';
const WHATSAPP_ORDER_PATH = '/api/whatsapp-order';
const WHATSAPP_CHAT_PATH = '/api/whatsapp-chat';
const MAX_MESSAGE_LENGTH = 2000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 12;
const ORDER_RETENTION_MS = 72 * 60 * 60 * 1000;
const DELIVERED_PHOTO_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const ORDER_PURGE_CRON = '15 * * * *';
const MAX_ORDER_ITEMS = 20;
const MAX_ORDER_TOTAL = 1_000_000;
const ALLOWED_ADMIN_EMAIL = 'thebakebox08@gmail.com';

/**
 * Per-isolate throttle. Cloudflare Workers run on many short-lived isolates
 * per location, so this in-memory Map only rate-limits within a single
 * isolate. It is NOT a global rate limit. For global enforcement, enable
 * Cloudflare Rate Limiting rules at the zone level (requires a custom domain,
 * not workers.dev). This keeps the WhatsApp order endpoint resilient against
 * per-isolate abuse while documenting the architectural limit.
 */
const rateBuckets = new Map();

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'geolocation=(self)',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https: https://api.olamaps.io; media-src 'self' data: blob:; connect-src 'self' data: blob: https://*.supabase.co wss://*.supabase.co https://*.storage.supabase.com https://api.olamaps.io; worker-src 'self' blob:; child-src 'self' blob:; font-src 'self' data: https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self' https://wa.me https://api.whatsapp.com https://web.whatsapp.com; upgrade-insecure-requests",
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Return a JSON error response with security headers. */
function errorResponse(message, status) {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS },
  });
}

/** Return a JSON success response with security headers. */
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
    },
  });
}

function isRateLimited(request) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(ip);

  if (!bucket || now - bucket.start > RATE_LIMIT_WINDOW_MS) {
    rateBuckets.set(ip, { start: now, count: 1 });
    if (rateBuckets.size > 5000) {
      for (const [key, value] of rateBuckets) {
        if (now - value.start > RATE_LIMIT_WINDOW_MS) rateBuckets.delete(key);
      }
    }
    return false;
  }

  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX;
}


const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>Page not found — THE BAKE BOX</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #FAF3EB; color: #442116; font-family: system-ui, sans-serif; }
      main { text-align: center; padding: 2rem; }
      h1 { font-size: 2rem; margin: 0 0 0.5rem; }
      p { margin: 0 0 1.5rem; }
      a { color: #B83B3B; font-weight: 700; }
    </style>
  </head>
  <body>
    <main>
      <h1>Page not found</h1>
      <p>That page is not on today's menu.</p>
      <a href="/">Back to THE BAKE BOX</a>
    </main>
  </body>
</html>`;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Force HTTPS at the edge, independent of zone-level settings.
    if (url.protocol === 'http:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 308);
    }

    // Handle WhatsApp order endpoint (POST only: customer details stay out of URLs)
    if (url.pathname === WHATSAPP_ORDER_PATH) {
      return handleWhatsAppOrder(request, url, env);
    }

    if (url.pathname === WHATSAPP_CHAT_PATH) {
      return handleWhatsAppChat(request, env);
    }

    // Temporary Custom Cake reference picture upload/remove.
    if (url.pathname === CAKE_PICTURE_PATH) {
      return handleCakePictureRequest(request, env, {
        rateLimit: () => isRateLimited(request),
      });
    }

    // Save the order, link the upload session, and return the wa.me handoff URL.
    if (url.pathname === CAKE_PICTURE_SEND_PATH) {
      return handleCakePictureSend(request, env, {
        rateLimit: () => isRateLimited(request),
        saveOrder: async (rawOrder) => {
          const order = sanitizeOrder(rawOrder);
          if (order) await insertOrder(env, order);
        },
      });
    }

    // Handle POST /api/orders (create new order via flat JSON payload)
    if (url.pathname === '/api/orders' && request.method === 'POST') {
      return handleOrderCreate(request, env, undefined, ctx);
    }

    // Handle POST /api/orders/:id (update existing order)
    if (url.pathname.startsWith('/api/orders/')) {
      const pathSuffix = url.pathname.slice('/api/orders/'.length);
      if (!pathSuffix) {
        return errorResponse('Order ID required in URL', 400);
      }
      // Extract orderId without /whatsapp, /download, or /photo suffix
      const orderId = pathSuffix.replace(/\/(whatsapp|download|photo)$/, '');
      if (!orderId) {
        return errorResponse('Order ID required in URL', 400);
      }

      // Route /whatsapp BEFORE generic read
      if (request.method === 'GET' && pathSuffix === `${orderId}/whatsapp`) {
        return handleOrderWhatsApp(request, env, orderId);
      }

      // Route /download BEFORE generic read. Receipt backups are admin-only.
      if (request.method === 'GET' && pathSuffix === `${orderId}/download`) {
        const auth = await verifyAdminJwt(request, env);
        if (!auth.ok) return errorResponse(auth.message, auth.status);
        return handleOrderDownload(request, env, orderId);
      }

      // Route /photo BEFORE generic read
      if (request.method === 'GET' && pathSuffix === `${orderId}/photo`) {
        return handleOrderPhoto(request, env, orderId);
      }

      // Generic GET /api/orders/:id (read order)
      if (request.method === 'GET' && pathSuffix === orderId) {
        return handleOrderRead(request, env, orderId);
      }

      // Generic POST /api/orders/:id (update order)
      if (request.method === 'POST') {
        return handleOrderCreate(request, env, orderId, ctx);
      }

      return errorResponse('Unknown order route', 404);
    }

    if (url.pathname === '/api/geo' && request.method === 'GET') {
      const cf = request.cf || {};
      const lat = Number(cf.latitude);
      const lng = Number(cf.longitude);
      return jsonResponse({
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        city: typeof cf.city === 'string' ? cf.city : '',
      });
    }
    if (url.pathname === '/api/search' && request.method === 'GET') {
      return handleGeoSearch(url, env);
    }
    if (url.pathname === '/api/reverse' && request.method === 'GET') {
      return handleGeoReverse(url, env);
    }
    if (url.pathname === '/api/distance' && request.method === 'GET') {
      return handleDistance(url, env);
    }
    if (url.pathname === '/api/ola-style.json' && request.method === 'GET') {
      return handleOlaStyle(request, env);
    }
    if (url.pathname.startsWith('/api/ola-proxy/') && request.method === 'GET') {
      return handleOlaProxy(url, env);
    }
    if (url.pathname === '/api/resolve-map-url' && request.method === 'GET') {
      return handleResolveMapUrl(url);
    }

    if (url.pathname === '/api/push/vapid-public-key' && request.method === 'GET') {
      return handlePushVapidKey(env);
    }
    if (url.pathname === '/api/push/subscribe' && request.method === 'POST') {
      return handlePushSubscribe(request, env);
    }

    const adminStatusMatch = url.pathname.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
    if (adminStatusMatch && request.method === 'POST') {
      return handleAdminOrderStatus(request, env, adminStatusMatch[1], ctx);
    }

    if (url.pathname === '/api/admin/storage-usage' && request.method === 'GET') {
      return handleAdminStorageUsage(request, env);
    }
    if (url.pathname === '/api/admin/customer-data' && request.method === 'DELETE') {
      return handleAdminCustomerDataDelete(request, env);
    }
    if (url.pathname === '/api/admin/customer-data/restore' && request.method === 'POST') {
      return handleAdminCustomerDataRestore(request, env);
    }
    if (url.pathname === '/api/admin/customer-data/export' && request.method === 'GET') {
      return handleAdminCustomerDataExport(request, env);
    }

    // Serve bill page for /bill/:id
    // Serve short bill page for /b/:ref
    if (url.pathname.startsWith('/b/') && url.pathname.length > '/b/'.length) {
      const ref = url.pathname.slice('/b/'.length);
      return handleBillPageByRef(request, env, ref);
    }
    if (url.pathname.startsWith('/bill/') && url.pathname.length > '/bill/'.length) {
      const billId = url.pathname.slice('/bill/'.length);
      return handleBillPage(request, env, billId);
    }

    const response = await env.ASSETS.fetch(request);

    // Workers Assets serves the SPA shell for unknown paths. Allow the 4
    // client-side storefront routes (/, /menu, /custom, /info) and return 404
    // for actual unknown paths to keep crawlers and users honest.
    const normalizedPath = url.pathname.replace(/\/+$/, '') || '/';
    const isSpaRoute =
      normalizedPath === '/' ||
      normalizedPath === '/index.html' ||
      normalizedPath === '/menu' ||
      normalizedPath === '/custom' ||
      normalizedPath === '/info' ||
      normalizedPath === '/admin';
    const isFallback =
      response.status === 200 &&
      (response.headers.get('content-type') || '').startsWith('text/html');

    if (!isSpaRoute && isFallback) {
      return new Response(NOT_FOUND_HTML, {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS },
      });
    }

    return response;
  },

  async scheduled(controller, env, ctx) {
    // Hourly purge removes Completed order photos after 7 days, expires
    // 24-hour cake pictures, retries failed Storage deletes, and purges
    // soft-deleted customer data. Unfinished orders are never auto-deleted.
    if (controller && controller.cron === '*/10 * * * *') {
      ctx.waitUntil(purgeExpiredCustomerData(env));
      return;
    }
    if (controller && controller.cron === ORDER_PURGE_CRON) {
      ctx.waitUntil(
        Promise.allSettled([
          purgeDeliveredOrderPhotos(env),
          purgeExpiredCakePictures(env),
          purgeExpiredCustomerData(env),
        ])
      );
      return;
    }
    ctx.waitUntil(pingSupabase(env));
  },
};

function cleanOrderText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

/** Accepts the checkout payload and returns a bounded row, or null. */
function sanitizeOrder(input) {
  let raw = input;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const customerName = cleanOrderText(raw.customerName, 120);
  const rawCustomerPhone = cleanOrderText(raw.customerPhone, 30);
  const customerPhone = normalizeWhatsAppNumber(rawCustomerPhone);
  if (!customerName || !customerPhone) return null;

  if (!Array.isArray(raw.items) || raw.items.length === 0) return null;

  const items = raw.items.slice(0, MAX_ORDER_ITEMS).map((item) => {
    if (!item || typeof item !== 'object') return null;
    const name = cleanOrderText(item.name, 160);
    const quantity = Math.min(99, Math.max(1, Math.trunc(Number(item.quantity) || 1)));
    const unitPrice = Math.min(MAX_ORDER_TOTAL, Math.max(0, Number(item.unitPrice) || 0));
    if (!name) return null;
    const entry = { name, quantity, unitPrice };
    const details = item.customDetails;
    if (details && typeof details === 'object' && !Array.isArray(details)) {
      const safeDetails = {};
      for (const [key, value] of Object.entries(details).slice(0, 12)) {
        if (!/^[A-Za-z][A-Za-z0-9]{0,19}$/.test(key)) continue;
        if (typeof value === 'string') safeDetails[key] = value.slice(0, 200);
        else if (typeof value === 'boolean') safeDetails[key] = value;
        else if (Array.isArray(value)) {
          safeDetails[key] = value
            .filter((v) => typeof v === 'string')
            .slice(0, 10)
            .map((v) => v.slice(0, 120));
        }
      }
      if (Object.keys(safeDetails).length > 0) entry.customDetails = safeDetails;
    }
    return entry;
  }).filter(Boolean);

  if (items.length === 0) return null;

  const computedTotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  const rawRef = cleanOrderText(raw.ref, 32);
  const ref = /^[A-Za-z0-9-]{4,32}$/.test(rawRef)
    ? rawRef
    : `BB-${Date.now().toString(36).toUpperCase()}`;

  const fulfillment = raw.fulfillment === 'Home Delivery' ? 'Home Delivery' : 'Store Pickup';
  const address = cleanOrderText(raw.address, 500);
  if (fulfillment === 'Home Delivery' && !address) return null;

  const delivery_lat =
    fulfillment === 'Home Delivery' && typeof raw.delivery_lat === 'number' && Number.isFinite(raw.delivery_lat)
      ? raw.delivery_lat
      : null;
  const delivery_lng =
    fulfillment === 'Home Delivery' && typeof raw.delivery_lng === 'number' && Number.isFinite(raw.delivery_lng)
      ? raw.delivery_lng
      : null;
  const delivery_distance_km =
    fulfillment === 'Home Delivery' && typeof raw.delivery_distance_km === 'number' && Number.isFinite(raw.delivery_distance_km) && raw.delivery_distance_km >= 0
      ? Number(raw.delivery_distance_km.toFixed(2))
      : null;
  const delivery_fee =
    fulfillment === 'Home Delivery'
      ? Math.min(10000, Math.max(0, Math.round(Number(raw.delivery_fee) || 0)))
      : 0;
  const total = Math.min(MAX_ORDER_TOTAL, Math.max(0, computedTotal + delivery_fee));

  return {
    ref,
    type: cleanOrderText(raw.type, 40) || 'Storefront Order',
    customerName,
    customerPhone,
    fulfillment,
    address,
    requiredDate: cleanOrderText(raw.requiredDate, 32),
    notes: cleanOrderText(raw.notes, 1000),
    items,
    total,
    delivery_lat,
    delivery_lng,
    delivery_distance_km,
    delivery_fee,
  };
}

async function insertOrder(env, order) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Order capture skipped: SUPABASE_SERVICE_ROLE_KEY is not set');
    return false;
  }

  const expiresAt = new Date(Date.now() + ORDER_RETENTION_MS).toISOString();
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ ...order, expiresAt }),
  });

  if (!res.ok) {
    console.error(
      JSON.stringify({ event: 'orders.insert', ok: false, status: res.status })
    );
  }
  return res.ok;
}

/** Parse stored items, which may be a JSON string or an array. */
function parseOrderItems(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Return only the customer-safe fields for a receipt. */
function safeOrderRows(rows) {
  const list = Array.isArray(rows) ? rows : rows && typeof rows === 'object' ? [rows] : [];
  if (list.length === 0) return null;
  const r = list[0];
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const photoPath = typeof r.referencePhotoPath === 'string' ? r.referencePhotoPath.trim() : '';
  const customerName = typeof r.customerName === 'string' ? r.customerName.trim() : '';
  const address =
    r.fulfillment === 'Home Delivery' && typeof r.address === 'string' ? r.address.trim() : '';
  const status = typeof r.status === 'string' && r.status.trim() ? r.status.trim() : 'Pending';
  return {
    id: r.id,
    ref: r.ref,
    createdAt: r.createdAt,
    type: r.type,
    status,
    customerName: customerName || undefined,
    fulfillment: r.fulfillment,
    address: address || undefined,
    requiredDate: r.requiredDate ?? '',
    items: parseOrderItems(r.items),
    total: Number(r.total || 0),
    hasReferencePhoto: Boolean(r.hasReferencePhoto || photoPath),
    ...(photoPath && r.id ? { referencePhotoUrl: `/api/orders/${r.id}/photo` } : {}),
    delivery_lat: r.delivery_lat != null && Number.isFinite(Number(r.delivery_lat)) ? Number(r.delivery_lat) : null,
    delivery_lng: r.delivery_lng != null && Number.isFinite(Number(r.delivery_lng)) ? Number(r.delivery_lng) : null,
    delivery_distance_km: r.delivery_distance_km != null && Number.isFinite(Number(r.delivery_distance_km)) ? Number(r.delivery_distance_km) : null,
    delivery_fee: Number.isFinite(Number(r.delivery_fee)) && Number(r.delivery_fee) > 0 ? Number(r.delivery_fee) : 0,
  };
}

async function resolveUploadSessionPhotoPath(env, sessionId, orderRef) {
  if (!isValidUploadSession(sessionId)) return '';
  const normalized = sessionId.trim().toLowerCase();
  try {
    const res = await fetch(
      `${env.SUPABASE_URL}/rest/v1/cake_picture_sessions?session_id=eq.${normalized}&select=object_path`,
      {
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      }
    );
    if (!res.ok) return '';
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : rows;
    const objectPath = typeof row?.object_path === 'string' ? row.object_path.trim() : '';
    if (!objectPath) return '';

    await fetch(`${env.SUPABASE_URL}/rest/v1/cake_picture_sessions?session_id=eq.${normalized}`, {
      method: 'PATCH',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        order_ref: orderRef,
        order_linked_at: new Date().toISOString(),
      }),
    }).catch(() => {});

    return objectPath;
  } catch {
    return '';
  }
}

async function handleOrderCreate(request, env, maybeId, ctx) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    return errorResponse('Order capture skipped: SUPABASE_SERVICE_ROLE_KEY not set', 500);
  }
  let body;
  try {
    const ct = request.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      body = await request.json();
    } else {
      const fd = await request.formData();
      body = Object.fromEntries(fd.entries());
    }
  } catch {
    return errorResponse('Invalid request body', 400);
  }
  // Handle both flat payload and wrapped { order } payload
  let order = body.order || body;
  const sanitized = sanitizeOrder(order);
  if (!sanitized) return errorResponse('Invalid order data', 400);
  const uploadSessionId =
    order.uploadSessionId ?? body.uploadSessionId ?? request.headers.get('X-Upload-Session') ?? undefined;
  const resolvedPhotoPath = await resolveUploadSessionPhotoPath(env, uploadSessionId, sanitized.ref);
  const hasReferencePhoto = Boolean(
    resolvedPhotoPath || order.hasReferencePhoto || body.hasReferencePhoto
  );
  const expiresAt = new Date(Date.now() + ORDER_RETENTION_MS).toISOString();
  const insertBody = {
    ...sanitized,
    expiresAt,
    hasReferencePhoto,
    ...(resolvedPhotoPath ? { referencePhotoPath: resolvedPhotoPath } : {}),
  };
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify(insertBody),
  });
  if (!res.ok) {
    console.error(JSON.stringify({ event: 'orders.insert', ok: false, status: res.status }));
    return new Response('Order save failed', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS } });
  }
  const data = await res.json();
  // Prefer: return=representation returns an array of inserted rows.
  const inserted = Array.isArray(data) ? data[0] : data;
  const row =
    inserted && typeof inserted === 'object' && !Array.isArray(inserted) ? inserted : {};
  const responseItems = parseOrderItems(row.items);
  const photoPath =
    typeof row.referencePhotoPath === 'string' && row.referencePhotoPath.trim()
      ? row.referencePhotoPath.trim()
      : resolvedPhotoPath;
  const receipt = safeOrderRows({
    id: typeof row.id === 'string' && row.id ? row.id : undefined,
    ref: typeof row.ref === 'string' && row.ref ? row.ref : sanitized.ref,
    createdAt:
      typeof row.createdAt === 'string' && row.createdAt
        ? row.createdAt
        : new Date().toISOString(),
    type: typeof row.type === 'string' && row.type ? row.type : sanitized.type,
    customerName:
      typeof row.customerName === 'string' && row.customerName.trim()
        ? row.customerName.trim()
        : sanitized.customerName,
    status: typeof row.status === 'string' && row.status.trim() ? row.status.trim() : 'Pending',
    fulfillment:
      row.fulfillment === 'Home Delivery' || row.fulfillment === 'Store Pickup'
        ? row.fulfillment
        : sanitized.fulfillment,
    address:
      typeof row.address === 'string' && row.address.trim()
        ? row.address.trim()
        : sanitized.address,
    requiredDate:
      typeof row.requiredDate === 'string' ? row.requiredDate : sanitized.requiredDate,
    items: responseItems.length > 0 ? responseItems : sanitized.items,
    total: Number(row.total) > 0 ? Number(row.total) : sanitized.total,
    hasReferencePhoto:
      typeof row.hasReferencePhoto === 'boolean'
        ? row.hasReferencePhoto
        : hasReferencePhoto,
    referencePhotoPath: photoPath,
    delivery_lat: typeof row.delivery_lat === 'number' ? row.delivery_lat : sanitized.delivery_lat,
    delivery_lng: typeof row.delivery_lng === 'number' ? row.delivery_lng : sanitized.delivery_lng,
    delivery_distance_km:
      typeof row.delivery_distance_km === 'number'
        ? row.delivery_distance_km
        : sanitized.delivery_distance_km,
    delivery_fee:
      Number.isFinite(Number(row.delivery_fee)) && Number(row.delivery_fee) > 0
        ? Number(row.delivery_fee)
        : sanitized.delivery_fee,
  });
  if (!maybeId) {
    const telegramOrder = {
      id: receipt?.id ?? (typeof row.id === 'string' && row.id ? row.id : undefined),
      ref: receipt?.ref || sanitized.ref,
      customerName: receipt?.customerName || sanitized.customerName,
      customerPhone: sanitized.customerPhone,
      fulfillment: receipt?.fulfillment || sanitized.fulfillment,
      requiredDate: receipt?.requiredDate || sanitized.requiredDate,
      items: receipt?.items?.length ? receipt.items : sanitized.items,
      total: receipt?.total ?? sanitized.total,
      hasReferencePhoto: receipt?.hasReferencePhoto ?? hasReferencePhoto,
    };
    ctx?.waitUntil?.(sendTelegramOrderAlert(env, telegramOrder));
  }
  return jsonResponse(receipt, 201);
}

async function handleOrderRead(request, env, orderId) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId || '');
  const isRef = /^BB-[A-Z0-9-]+$/i.test(orderId || '');
  if (!isUuid && !isRef) {
    return errorResponse('Invalid order ID', 400);
  }
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    return errorResponse('Service key missing', 500);
  }
  const filter = isUuid
    ? `id=eq.${orderId}`
    : `ref=eq.${encodeURIComponent(orderId.toUpperCase())}`;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?${filter}&deleted_at=is.null&select=ref,type,status,customerName,fulfillment,address,requiredDate,items,total,hasReferencePhoto,referencePhotoPath,delivery_lat,delivery_lng,delivery_distance_km,delivery_fee,createdAt,id`, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });
  if (!res.ok) {
    console.error(JSON.stringify({ event: 'orders.read', ok: false, status: res.status }));
    return errorResponse('Order not found', 404);
  }
  const rows = await res.json();
  const order = safeOrderRows(rows);
  if (!order) return errorResponse('Order not found', 404);
  return jsonResponse(order);
}

async function handleOrderPhoto(request, env, orderId) {
  if (!orderId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    return errorResponse('Invalid order ID', 400);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return errorResponse('Service key missing', 500);
  }
  const res = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?id=eq.${orderId}&deleted_at=is.null&select=referencePhotoPath`,
    {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    }
  );
  if (!res.ok) {
    return errorResponse('Photo not found', 404);
  }
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : rows;
  const photoPath = typeof row?.referencePhotoPath === 'string' ? row.referencePhotoPath.trim() : '';
  if (!photoPath) {
    return errorResponse('Photo not found', 404);
  }
  const object = await downloadCakePictureByPath(env, photoPath, fetch).catch(() => null);
  const bodyBytes =
    object?.bytes ??
    (typeof object?.arrayBuffer === 'function' ? await object.arrayBuffer().catch(() => null) : null);
  if (!object || !bodyBytes) {
    return errorResponse('Photo not found', 404);
  }
  return new Response(bodyBytes, {
    status: 200,
    headers: {
      'Content-Type': object.contentType || 'image/jpeg',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function handleOrderWhatsApp(request, env, orderId) {
  if (!orderId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    return errorResponse('Invalid order ID', 400);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return new Response('Configuration error', { status: 503, headers: SECURITY_HEADERS });
  }
  let waNumber;
  try {
    waNumber = normalizeWhatsAppNumber(await getStoreWhatsAppNumber(env, fetch));
  } catch {
    return new Response('Configuration error', { status: 500, headers: SECURITY_HEADERS });
  }
  if (!waNumber) {
    return new Response('WhatsApp not configured', { status: 503, headers: SECURITY_HEADERS });
  }
  // Read the order to build a minimal 4-line WhatsApp receipt message
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?id=eq.${orderId}&deleted_at=is.null&select=ref,customerName,items,total,id`, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });
  if (!res.ok) {
    return new Response('Order not found', { status: 404, headers: SECURITY_HEADERS });
  }
  const rows = await res.json();
  if (!rows || rows.length === 0) {
    return new Response('Order not found', { status: 404, headers: SECURITY_HEADERS });
  }
  const r = rows[0];
  const items = Array.isArray(r.items) ? r.items : JSON.parse(r.items || '[]');
  const productNames = items.map((it) => (it && it.name ? String(it.name).trim() : 'Item')).filter(Boolean).join(', ') || 'Order';
  const totalFormatted = `₹${Number(r.total || 0).toLocaleString('en-IN')}`;
  const baseUrl = env.SITE_URL || new URL(request.url).origin;
  const shortCode = r.ref || String(r.id || '').replace(/-/g, '').slice(0, 12);
  const billUrl = shortCode ? `${baseUrl}/b/${shortCode}` : `${baseUrl}/bill/${r.id}`;
  const whatsappText = [
    `Customer: ${r.customerName || 'Guest'}`,
    `Items: ${productNames}`,
    `Total: ${totalFormatted}`,
    `Track order & receipt: ${billUrl}`,
  ].join('\n');
  return Response.redirect(`https://wa.me/${waNumber}?text=${encodeURIComponent(whatsappText)}`, 302);
}

/**
 * Serve the SPA shell for /bill/:id — only valid UUIDs get the React bill view;
 * invalid ids and missing shells get a real 404.
 */
async function handleBillPage(request, env, billId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(billId)) {
    return new Response(NOT_FOUND_HTML, {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS },
    });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD', ...SECURITY_HEADERS },
    });
  }

  const shellUrl = new URL('/', request.url);
  let assetResponse;
  try {
    assetResponse = await env.ASSETS.fetch(
      new Request(shellUrl.toString(), {
        method: 'GET',
        headers: { Accept: 'text/html' },
      })
    );
  } catch (err) {
    console.error('Bill shell fetch failed:', err);
    return errorResponse('Configuration error', 500);
  }

  const contentType = assetResponse.headers.get('content-type') || '';
  if (!assetResponse.ok || !contentType.startsWith('text/html')) {
    return new Response(NOT_FOUND_HTML, {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS },
    });
  }

  const headers = new Headers(assetResponse.headers);
  headers.set('Cache-Control', 'no-store, must-revalidate');
  headers.set('X-Robots-Tag', 'noindex');
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value);
  }

  return new Response(request.method === 'HEAD' ? null : assetResponse.body, {
    status: 200,
    headers,
  });
}

async function handleBillPageByRef(request, env, ref) {
  if (!ref || !/^BB-[A-Z0-9-]{3,32}$/i.test(ref)) {
    return new Response(NOT_FOUND_HTML, {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS },
    });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD', ...SECURITY_HEADERS },
    });
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return new Response('Configuration error', { status: 503, headers: SECURITY_HEADERS });
  }
  // Look up order by ref to get the UUID
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?ref=eq.${ref}&deleted_at=is.null&select=id&limit=1`, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });
  if (!res.ok) {
    return new Response(NOT_FOUND_HTML, {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS },
    });
  }
  const rows = await res.json();
  if (!rows || rows.length === 0) {
    return new Response(NOT_FOUND_HTML, {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS },
    });
  }
  const orderId = rows[0].id;
  // Redirect to /bill/:uuid (302)
  const origin = env.SITE_URL || new URL(request.url).origin;
  return Response.redirect(`${origin}/bill/${orderId}`, 302);
}

async function handleOrderDownload(request, env, orderId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS } });
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return new Response('Configuration error', { status: 500, headers: SECURITY_HEADERS });
  }
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?id=eq.${orderId}&deleted_at=is.null&select=ref,type,fulfillment,requiredDate,items,total,hasReferencePhoto,createdAt,id`, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });
  if (!res.ok) {
    return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS } });
  }
  const rows = await res.json();
  if (!rows || rows.length === 0) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS } });
  const r = rows[0];
  const items = Array.isArray(r.items) ? r.items : JSON.parse(r.items || '[]');
  const priceMap = {};
  const itemLines = items.map((it) => {
    const name = it.name ? it.name.slice(0, 40) : 'Item';
    const price = Number(it.unitPrice || 0);
    priceMap[name] = price;
    const subtotal = Number(it.quantity || 1) * price;
    return { name, quantity: it.quantity || 1, unitPrice: price, subtotal };
  });
  // Simple text-based "PNG" using modern-screenshot would be client-side;
  // server just returns the receipt text as a downloadable plain text for now.
  const text = [
    `THE BAKE BOX — Order ${r.ref}`,
    `Date: ${new Date(r.createdAt).toLocaleDateString('en-IN')}`,
    '',
    'Itemized:' ,
    ...items.map((it, i) => `${i + 1}. ${it.name} × ${it.quantity} — ₹${it.subtotal.toLocaleString('en-IN')}`),
    `Total: ₹${Number(r.total || 0).toLocaleString('en-IN')}`,
    '',
    '— End of Bill —',
  ].join('\n');
  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="bill-${r.ref}.txt"`,
      ...SECURITY_HEADERS,
    },
  });
}

export async function purgeExpiredOrders(env) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Order purge skipped: SUPABASE_SERVICE_ROLE_KEY is not set');
    return;
  }

  const cutoff = encodeURIComponent(new Date().toISOString());
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?expiresAt=lt.${cutoff}&status=neq.Completed`, {
    method: 'DELETE',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      Prefer: 'return=minimal',
    },
  });

  console.log(
    JSON.stringify({
      event: 'orders.purge',
      ok: res.ok,
      status: res.status,
      at: new Date().toISOString(),
    })
  );
}

export async function purgeDeliveredOrderPhotos(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Delivered order photo purge skipped: Supabase service config is not set');
    return;
  }

  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  };
  const cutoff = encodeURIComponent(new Date(Date.now() - DELIVERED_PHOTO_RETENTION_MS).toISOString());
  const res = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?status=eq.Completed&referencePhotoPath=not.is.null&createdAt=lte.${cutoff}&select=id,referencePhotoPath`,
    { headers }
  );
  if (!res.ok) {
    console.error(JSON.stringify({ event: 'orders.photos.purge.read', ok: false, status: res.status }));
    return;
  }

  const data = await res.json();
  const rows = Array.isArray(data) ? data : [];
  const targets = rows
    .map((row) => ({
      id: typeof row?.id === 'string' ? row.id.trim() : '',
      path: typeof row?.referencePhotoPath === 'string' ? row.referencePhotoPath.trim() : '',
    }))
    .filter((row) => row.id && row.path);
  if (targets.length === 0) return;

  const paths = targets.map((row) => row.path);
  const deleteRes = await fetch(
    `${env.SUPABASE_URL}/storage/v1/object/${CAKE_PICTURE_BUCKET}`,
    {
      method: 'DELETE',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: paths }),
    }
  );
  if (!deleteRes.ok && deleteRes.status !== 404) {
    console.error(JSON.stringify({ event: 'orders.photos.purge.delete', ok: false, status: deleteRes.status }));
  }

  const ids = targets.map((row) => row.id);
  const patchRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?id=in.(${ids.join(',')})`,
    {
      method: 'PATCH',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ referencePhotoPath: null, hasReferencePhoto: false }),
    }
  );

  console.log(
    JSON.stringify({
      event: 'orders.photos.purge',
      ok: patchRes.ok,
      status: patchRes.status,
      rows: targets.length,
      at: new Date().toISOString(),
    })
  );
}

export async function sendTelegramOrderAlert(env, order) {
  if (!env?.TELEGRAM_BOT_TOKEN || !env?.TELEGRAM_CHAT_ID) return;
  try {
    const rawItems = order?.items;
    let items = rawItems;
    if (typeof items === 'string') {
      try {
        items = JSON.parse(items);
      } catch {
        items = [];
      }
    }
    const itemSummary = Array.isArray(items)
      ? items
          .map((item) => {
            const name = String(item?.name || 'Item').trim();
            const quantity = Number(item?.quantity) || 1;
            return `${quantity}x ${name}`;
          })
          .join(', ')
      : '';
    const total = Number(order?.total || 0).toLocaleString('en-IN');
    const customerName = String(order?.customerName || 'Guest').trim() || 'Guest';
    const rawCustomerPhone = String(order?.customerPhone || '').trim();
    const customerPhone = rawCustomerPhone.replace(/^91(\d{10})$/, '$1');
    const customerLine = customerPhone ? `${customerName} · ${customerPhone}` : customerName;
    const fulfillment = String(order?.fulfillment || '').trim() || 'N/A';
    const requiredDate = String(order?.requiredDate || '').trim() || 'N/A';
    const receiptId = String(order?.id || order?.ref || '').trim();
    const siteBaseUrl = 'https://the-bake-box.thebakebox08.workers.dev';
    const receiptUrl = receiptId
      ? `${siteBaseUrl}/bill/${encodeURIComponent(receiptId)}`
      : `${siteBaseUrl}/bill/`;
    const lines = [
      'New order received',
      `Customer: ${customerLine}`,
      `Fulfillment: ${fulfillment}`,
      `Required: ${requiredDate}`,
      `Items: ${itemSummary || 'N/A'}`,
      `Total: ₹${total}`,
      `Reference Photo: ${order?.hasReferencePhoto ? 'Yes' : 'No'}`,
      `Track order & receipt: ${receiptUrl}`,
    ];
    const text = lines.join('\n');
    const photoPath =
      typeof order?.referencePhotoPath === 'string' ? order.referencePhotoPath.trim() : '';
    if (photoPath && receiptId) {
      try {
        const photoRes = await fetch(
          `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: env.TELEGRAM_CHAT_ID,
              photo: `${siteBaseUrl}/api/orders/${encodeURIComponent(receiptId)}/photo`,
              caption: text.slice(0, 1024),
            }),
          }
        );
        if (photoRes.ok) return;
        console.error(
          JSON.stringify({ event: 'telegram.order_alert.photo_failed', ok: false, status: photoRes.status })
        );
      } catch (photoErr) {
        console.error(
          JSON.stringify({
            event: 'telegram.order_alert.photo_failed',
            ok: false,
            error: String(photoErr?.message || photoErr),
          })
        );
      }
    }
    const res = await fetch(
      `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text,
          disable_web_page_preview: true,
        }),
      }
    );
    if (!res.ok) {
      console.error(JSON.stringify({ event: 'telegram.order_alert', ok: false, status: res.status }));
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'telegram.order_alert', ok: false, error: String(err?.message || err) }));
  }
}

async function pingSupabase(env) {
  const url = `${env.SUPABASE_URL}${KEEPALIVE_PATH}`;
  const headers = {
    apikey: env.SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`,
  };

  const res = await fetch(url, { headers });
  const ok = res.ok;
  console.log(
    JSON.stringify({
      event: 'supabase.keepalive',
      ok,
      status: res.status,
      at: new Date().toISOString(),
    })
  );

  // Non-2xx is worth seeing in Workers Logs, but must not fail the cron run.
  if (!ok) {
    console.error(`Supabase keepalive returned ${res.status}`);
  }
}

async function handleWhatsAppChat(request, env) {
  if (request.method !== 'GET') {
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'GET', ...SECURITY_HEADERS },
    });
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('WhatsApp contact redirect skipped: Supabase service config is not set');
    return new Response('Configuration error', { status: 500, headers: SECURITY_HEADERS });
  }

  try {
    const waNumber = await getStoreWhatsAppNumber(env, fetch);
    if (!waNumber) {
      console.error('whatsappNumber not configured');
      return new Response('WhatsApp not configured', { status: 503, headers: SECURITY_HEADERS });
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: `https://wa.me/${waNumber}`,
        'Cache-Control': 'no-store, must-revalidate',
        ...SECURITY_HEADERS,
      },
    });
  } catch (err) {
    console.error('WhatsApp contact redirect error:', err);
    return new Response('Internal server error', { status: 500, headers: SECURITY_HEADERS });
  }
}

async function handleWhatsAppOrder(request, url, env) {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'POST', ...SECURITY_HEADERS },
    });
  }

  if (isRateLimited(request)) {
    return new Response('Too many requests', {
      status: 429,
      headers: { 'Retry-After': '60', ...SECURITY_HEADERS },
    });
  }

  let messageText = '';
  let rawOrder = null;
  try {
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await request.json();
      messageText = typeof body?.text === 'string' ? body.text : '';
      rawOrder = body?.order ?? null;
    } else {
      const form = await request.formData();
      const value = form.get('text');
      messageText = typeof value === 'string' ? value : '';
      rawOrder = form.get('order');
    }
  } catch {
    return new Response('Invalid request body', { status: 400, headers: SECURITY_HEADERS });
  }

  messageText = messageText.trim();

  if (!messageText) {
    return new Response('Missing required field: text', { status: 400, headers: SECURITY_HEADERS });
  }

  if (messageText.length > MAX_MESSAGE_LENGTH) {
    return new Response('Message too long', { status: 413, headers: SECURITY_HEADERS });
  }

  // Persist the structured order before redirecting. A storage failure must
  // never block the WhatsApp handoff, so errors are logged and ignored.
  const order = sanitizeOrder(rawOrder);
  if (order) {
    try {
      await insertOrder(env, order);
    } catch (err) {
      console.error('Order capture error:', err);
    }
  }

  try {
    // Read whatsappNumber server-side on every request so admin changes apply
    // immediately without exposing or hardcoding the recipient in the browser.
    let waNumber;
    try {
      waNumber = await getStoreWhatsAppNumber(env, fetch);
    } catch (err) {
      console.error('Failed to fetch whatsappNumber:', err);
      return new Response('Configuration error', { status: 500, headers: SECURITY_HEADERS });
    }

    if (!waNumber) {
      console.error('whatsappNumber not configured');
      return new Response('WhatsApp not configured', { status: 503, headers: SECURITY_HEADERS });
    }

    const encodedText = encodeURIComponent(messageText);
    // Detect mobile UA for direct wa.me redirect; desktop gets a handoff page
    const ua = request.headers.get('user-agent') || '';
    const isMobile = /Mobi|Android|iPhone|iPad/.test(ua) || url.searchParams.get('target') === 'app';
    // Strip internal params (target) from the outward-facing URLs
    const cleanWaUrl = `https://wa.me/${waNumber}?text=${encodedText}`;
    const cleanWebUrl = `https://web.whatsapp.com/send?phone=${waNumber}&text=${encodedText}`;

    if (isMobile) {
      // Return 302 redirect to WhatsApp (works natively on mobile)
      return Response.redirect(cleanWaUrl, 302);
    }

    // Desktop: return 200 HTML handoff page with app and web fallback buttons
    const html = `
  <!doctype html>
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="robots" content="noindex" />
      <title>WhatsApp Inquiry — THE BAKE BOX</title>
      <style>
        body{margin:0;min-height:100vh;display:grid;place-items:center;background:#FAF3EB;color:#442116;font-family:system-ui,sans-serif}
        .card{max-width:420px;padding:2rem;background:white;border-radius:12px;text-align:center;border:1px solid #e0e0e0}
        h1{margin:0 0 1rem;font-size:1.5rem;color:#B83B3B}
        .msg{margin:1.5rem 0;padding:1rem;background:#fff7e8;border-radius:8px;border:1px solid #ffe0b2;font-size:.9rem;line-height:1.4;white-space:pre-wrap}
        .btn{display:inline-block;margin:0.5rem 0.25rem;padding:0.75rem 1.5rem;font-size:1rem;font-weight:600;border-radius:6px;text-decoration:none;color:white;transition:opacity .2s}
        .btn-app{background:#25d366}
        .btn-web{background:#25d366;opacity:.9}
        .btn:hover{opacity:1}
        .copy{margin-top:1rem;font-size:.8rem;color:#666}
      </style>
    </head>
    <body>
      <div class="card">
        <h1>Your inquiry is ready</h1>
        <div class="msg" id="msg">Your message is ready. Open WhatsApp to send it to our kitchen.</div>
        <div>
          <a href="${cleanWaUrl}" class="btn btn-app" target="_blank" rel="noopener noreferrer">Open on WhatsApp</a>
          <a href="${cleanWebUrl}" class="btn btn-web" target="_blank" rel="noopener noreferrer">Continue on WhatsApp Web</a>
        </div>
        <div class="copy">Message: <code>${escapeHtml(messageText.slice(0, 80))}${messageText.length > 80 ? '...' : ''}</code></div>
      </div>
    </body>
  </html>
  `;
    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, must-revalidate',
        ...SECURITY_HEADERS,
      },
    });
  } catch (err) {
    console.error('WhatsApp order error:', err);
    return new Response('Internal server error', { status: 500, headers: SECURITY_HEADERS });
  }
}

const CUSTOMER_STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024; // 1 GB
const SOFT_DELETE_WINDOW_MS = 30 * 60 * 1000;
const STORAGE_LIST_PAGE_SIZE = 1000;
const MAX_STORAGE_LIST_PAGES = 20;

async function verifyAdminJwt(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !env.SUPABASE_URL) {
    return { ok: false, status: 401, message: 'Unauthorized' };
  }
  const apiKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!apiKey) {
    return { ok: false, status: 500, message: 'Server configuration error' };
  }

  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    return { ok: false, status: 401, message: 'Unauthorized' };
  }
  const user = await res.json().catch(() => null);
  if (!user || !user.id) {
    return { ok: false, status: 401, message: 'Unauthorized' };
  }
  const isVerified = Boolean(user.email_confirmed_at);
  const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  const isAdmin =
    !user.is_anonymous &&
    isVerified &&
    email === ALLOWED_ADMIN_EMAIL &&
    user.app_metadata?.role === 'admin';
  if (!isAdmin) {
    return { ok: false, status: 403, message: 'Forbidden: admin access required' };
  }
  return { ok: true, user };
}

function handlePushVapidKey(env) {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    return jsonResponse({ enabled: true, publicKey: env.VAPID_PUBLIC_KEY });
  }
  return jsonResponse({ enabled: false });
}

async function handlePushSubscribe(request, env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return errorResponse('Configuration error', 503);
  }
  if (isRateLimited(request)) {
    return errorResponse('Too many requests', 429);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid request body', 400);
  }
  const orderRef = typeof body?.order_ref === 'string' ? body.order_ref.trim() : '';
  if (!/^[A-Za-z0-9-]{4,32}$/.test(orderRef)) {
    return errorResponse('Invalid order reference', 400);
  }
  const subscription = body?.subscription || body;
  if (!isValidPushSubscription(subscription)) {
    return errorResponse('Invalid push subscription', 400);
  }

  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  };
  const orderRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?ref=eq.${encodeURIComponent(orderRef)}&deleted_at=is.null&select=id&limit=1`,
    { headers }
  );
  if (!orderRes.ok) {
    console.error(JSON.stringify({ event: 'push.subscribe.order_lookup_failed', ok: false, status: orderRes.status }));
    return errorResponse('Unable to verify order', 500);
  }
  const orders = await orderRes.json().catch(() => []);
  if (!Array.isArray(orders) || orders.length === 0) {
    return errorResponse('Order not found', 404);
  }

  const saveRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/order_push_subscriptions?on_conflict=order_ref,endpoint`,
    {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        order_ref: orderRef,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
        created_at: new Date().toISOString(),
      }),
    }
  );
  if (!saveRes.ok) {
    console.error(JSON.stringify({ event: 'push.subscribe.save_failed', ok: false, status: saveRes.status }));
    return errorResponse('Unable to save subscription', 500);
  }
  return jsonResponse({ ok: true });
}

async function handleAdminOrderStatus(request, env, orderId, ctx) {
  const auth = await verifyAdminJwt(request, env);
  if (!auth.ok) return errorResponse(auth.message, auth.status);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return errorResponse('Configuration error', 503);
  }
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId || '');
  if (!isUuid) return errorResponse('Invalid order ID', 400);

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid request body', 400);
  }
  const status = typeof body?.status === 'string' ? body.status.trim() : '';
  if (!ORDER_STATUS_VALUES.includes(status)) {
    return errorResponse('Invalid order status', 400);
  }

  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  };
  const updateRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&deleted_at=is.null`,
    {
      method: 'PATCH',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({ status, updatedAt: new Date().toISOString() }),
    }
  );
  if (!updateRes.ok) {
    console.error(JSON.stringify({ event: 'orders.status.update_failed', ok: false, status: updateRes.status }));
    return errorResponse('Order update failed', 500);
  }
  const rows = await updateRes.json().catch(() => []);
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row || typeof row !== 'object') {
    return errorResponse('Order not found', 404);
  }
  const orderRef = typeof row.ref === 'string' ? row.ref : '';
  if (orderRef && ORDER_PUSH_STATUSES.includes(status)) {
    ctx?.waitUntil?.(
      notifyOrderStatusPush(env, orderRef, status).catch((error) => {
        console.error(JSON.stringify({ event: 'push.notify.failed', ok: false, error: String(error) }));
      })
    );
  }
  return jsonResponse({ ok: true, status, ref: orderRef || undefined });
}

function isMissingDeletedAtError(status, text) {
  return status === 400 && /deleted_at|42703/i.test(text || '');
}

async function purgeExpiredCustomerData(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  const cutoffIso = new Date(Date.now() - SOFT_DELETE_WINDOW_MS).toISOString();
  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  };

  const listRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?deleted_at=not.is.null&deleted_at=lte.${encodeURIComponent(cutoffIso)}&select=id,referencePhotoPath`,
    { headers }
  );
  if (!listRes.ok) {
    const errText = await listRes.text().catch(() => '');
    console.error(JSON.stringify({ event: 'customer_data.purge.list_failed', status: listRes.status, errText }));
    return;
  }
  const expired = await listRes.json().catch(() => []);
  if (!Array.isArray(expired) || expired.length === 0) return;

  const photoPaths = expired
    .map((row) => row.referencePhotoPath)
    .filter((p) => typeof p === 'string' && p.length > 0);

  if (photoPaths.length > 0) {
    const delPhotoRes = await fetch(`${env.SUPABASE_URL}/storage/v1/object/${CAKE_PICTURE_BUCKET}`, {
      method: 'DELETE',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: photoPaths }),
    });
    if (!delPhotoRes.ok) {
      const errText = await delPhotoRes.text().catch(() => '');
      console.error(JSON.stringify({ event: 'customer_data.purge.storage_failed', status: delPhotoRes.status, errText }));
      return;
    }
  }

  const delOrderRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?deleted_at=not.is.null&deleted_at=lte.${encodeURIComponent(cutoffIso)}`,
    {
      method: 'DELETE',
      headers,
    }
  );
  if (!delOrderRes.ok) {
    const errText = await delOrderRes.text().catch(() => '');
    console.error(JSON.stringify({ event: 'customer_data.purge.orders_failed', status: delOrderRes.status, errText }));
  }
}

async function handleAdminStorageUsage(request, env) {
  const auth = await verifyAdminJwt(request, env);
  if (!auth.ok) return errorResponse(auth.message, auth.status);

  await purgeExpiredCustomerData(env);

  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  };

  const activeRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?deleted_at=is.null&select=id,referencePhotoPath`,
    { headers }
  );
  if (!activeRes.ok) {
    const errText = await activeRes.text().catch(() => '');
    if (isMissingDeletedAtError(activeRes.status, errText)) {
      return errorResponse('Database migration 0009_orders_soft_delete.sql is required', 503);
    }
    return errorResponse('Failed to query active orders', 503);
  }
  const activeOrders = await activeRes.json().catch(() => []);
  const orderCount = Array.isArray(activeOrders) ? activeOrders.length : 0;

  let photoBytes = 0;
  let photoCount = 0;
  let offset = 0;
  for (let page = 0; page < MAX_STORAGE_LIST_PAGES; page += 1) {
    const storageRes = await fetch(`${env.SUPABASE_URL}/storage/v1/object/list/${CAKE_PICTURE_BUCKET}`, {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prefix: CAKE_PICTURE_PREFIX,
        limit: STORAGE_LIST_PAGE_SIZE,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      }),
    });
    if (!storageRes.ok) {
      return errorResponse('Failed to query customer photo storage', 503);
    }
    const files = await storageRes.json().catch(() => []);
    if (!Array.isArray(files) || files.length === 0) break;
    for (const f of files) {
      const size = Number(f?.metadata?.size || 0);
      if (size > 0) {
        photoBytes += size;
        photoCount += 1;
      }
    }
    if (files.length < STORAGE_LIST_PAGE_SIZE) break;
    offset += files.length;
  }

  const rowBytesEstimate = orderCount * 2048;
  const usedBytes = photoBytes + rowBytesEstimate;

  const deletedRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?deleted_at=not.is.null&select=id,deleted_at&order=deleted_at.asc&limit=1000`,
    { headers }
  );
  if (!deletedRes.ok) {
    const errText = await deletedRes.text().catch(() => '');
    if (isMissingDeletedAtError(deletedRes.status, errText)) {
      return errorResponse('Database migration 0009_orders_soft_delete.sql is required', 503);
    }
    return errorResponse('Failed to query soft-deleted orders', 503);
  }
  const deletedRows = await deletedRes.json().catch(() => []);
  let pendingDelete = null;
  if (Array.isArray(deletedRows) && deletedRows.length > 0) {
    const earliestDeletedAt = new Date(deletedRows[0].deleted_at).getTime();
    const expiresAt = new Date(earliestDeletedAt + SOFT_DELETE_WINDOW_MS).toISOString();
    pendingDelete = { count: deletedRows.length, expiresAt };
  }

  return jsonResponse({
    usedBytes,
    limitBytes: CUSTOMER_STORAGE_LIMIT_BYTES,
    orderCount,
    photoCount,
    pendingDelete,
  });
}

async function handleAdminCustomerDataDelete(request, env) {
  const auth = await verifyAdminJwt(request, env);
  if (!auth.ok) return errorResponse(auth.message, auth.status);

  const now = Date.now();
  const deletedAtIso = new Date(now).toISOString();
  const expiresAt = new Date(now + SOFT_DELETE_WINDOW_MS).toISOString();

  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?deleted_at=is.null`, {
    method: 'PATCH',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({ deleted_at: deletedAtIso }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (isMissingDeletedAtError(res.status, errText)) {
      return errorResponse('Database migration 0009_orders_soft_delete.sql is required', 503);
    }
    return errorResponse('Failed to soft-delete customer orders', 500);
  }
  const updated = await res.json().catch(() => []);
  return jsonResponse({
    deletedCount: Array.isArray(updated) ? updated.length : 0,
    expiresAt,
  });
}

async function handleAdminCustomerDataRestore(request, env) {
  const auth = await verifyAdminJwt(request, env);
  if (!auth.ok) return errorResponse(auth.message, auth.status);

  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?deleted_at=not.is.null`, {
    method: 'PATCH',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({ deleted_at: null }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (isMissingDeletedAtError(res.status, errText)) {
      return errorResponse('Database migration 0009_orders_soft_delete.sql is required', 503);
    }
    return errorResponse('Failed to restore customer orders', 500);
  }
  const restored = await res.json().catch(() => []);
  return jsonResponse({
    restoredCount: Array.isArray(restored) ? restored.length : 0,
  });
}

async function handleAdminCustomerDataExport(request, env) {
  const auth = await verifyAdminJwt(request, env);
  if (!auth.ok) return errorResponse(auth.message, auth.status);

  const res = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?deleted_at=is.null&select=id,ref,type,customerName,fulfillment,address,requiredDate,items,total,hasReferencePhoto,referencePhotoPath,createdAt&order=createdAt.desc`,
    {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (isMissingDeletedAtError(res.status, errText)) {
      return errorResponse('Database migration 0009_orders_soft_delete.sql is required', 503);
    }
    return errorResponse('Failed to export customer orders', 500);
  }
  const orders = await res.json().catch(() => []);
  return jsonResponse({ orders: Array.isArray(orders) ? orders : [] });
}

async function handleGeoSearch(url, env) {
  const q = (url.searchParams.get('q') || '').trim();
  if (q.length < 2) return jsonResponse({ type: 'FeatureCollection', features: [] });
  if (!env?.OLA_MAPS_API_KEY) {
    return errorResponse('Ola Maps not configured', 503);
  }
  const latParam = url.searchParams.get('lat');
  const lonParam = url.searchParams.get('lon');
  const parsedLat = latParam !== null && latParam.trim() !== '' ? Number(latParam) : NaN;
  const parsedLon = lonParam !== null && lonParam.trim() !== '' ? Number(lonParam) : NaN;
  const anchorLat = Number.isFinite(parsedLat) ? parsedLat : 27.4728;
  const anchorLon = Number.isFinite(parsedLon) ? parsedLon : 94.912;

  const distSq = (f) => {
    const c = f?.geometry?.coordinates;
    if (!Array.isArray(c) || c.length < 2) return Infinity;
    const dLon = (c[0] - anchorLon) * Math.cos((anchorLat * Math.PI) / 180);
    const dLat = c[1] - anchorLat;
    return dLat * dLat + dLon * dLon;
  };

  const fetchOlaAutocomplete = async (strict) => {
    const params = new URLSearchParams({
      input: q,
      location: `${anchorLat},${anchorLon}`,
      radius: strict ? '25000' : '50000',
      api_key: env.OLA_MAPS_API_KEY,
    });
    if (strict) params.set('strictbounds', 'true');
    const olaRes = await fetch(`https://api.olamaps.io/places/v1/autocomplete?${params.toString()}`, {
      headers: { Accept: 'application/json', 'X-Request-Id': crypto.randomUUID() },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!olaRes.ok) return [];
    const olaData = await olaRes.json().catch(() => null);
    const preds = Array.isArray(olaData?.predictions) ? olaData.predictions : [];
    return preds
      .map((p) => {
        const loc = p?.geometry?.location;
        const pLat = Number(loc?.lat);
        const pLng = Number(loc?.lng);
        if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) return null;
        const mainText = p?.structured_formatting?.main_text || p?.description?.split(',')[0] || '';
        const secondaryText = p?.structured_formatting?.secondary_text || '';
        return {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [pLng, pLat] },
          properties: {
            countrycode: 'IN',
            name: mainText,
            street: secondaryText,
            locality: '',
            district: '',
            city: '',
            state: '',
            ...(Number.isFinite(Number(p?.distance_meters)) ? { distance_meters: Number(p.distance_meters) } : {}),
          },
        };
      })
      .filter(Boolean);
  };

  try {
    let features = await fetchOlaAutocomplete(true);
    if (features.length === 0) {
      features = await fetchOlaAutocomplete(false);
    }
    features.sort((a, b) => distSq(a) - distSq(b));
    return new Response(JSON.stringify({ type: 'FeatureCollection', features: features.slice(0, 8) }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        ...SECURITY_HEADERS,
      },
    });
  } catch {
    return errorResponse('Search unavailable', 502);
  }
}

async function handleGeoReverse(url, env) {
  const lat = Number(url.searchParams.get('lat'));
  const lonParam = url.searchParams.get('lon') ?? url.searchParams.get('lng');
  const lon = lonParam !== null && lonParam.trim() !== '' ? Number(lonParam) : NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return errorResponse('Invalid coordinates', 400);
  }

  // Primary: Ola Maps Reverse Geocode
  if (env?.OLA_MAPS_API_KEY) {
    try {
      const olaUrl = `https://api.olamaps.io/places/v1/reverse-geocode?latlng=${encodeURIComponent(
        `${lat},${lon}`
      )}&api_key=${encodeURIComponent(env.OLA_MAPS_API_KEY)}`;
      const olaRes = await fetch(olaUrl, {
        headers: { Accept: 'application/json', 'X-Request-Id': crypto.randomUUID() },
        cf: { cacheTtl: 300, cacheEverything: true },
      });
      if (olaRes.ok) {
        const olaData = await olaRes.json().catch(() => null);
        const first = Array.isArray(olaData?.results) ? olaData.results[0] : null;
        if (first) {
          const comps = Array.isArray(first.address_components) ? first.address_components : [];
          const pick = (...types) =>
            comps.find((c) => Array.isArray(c.types) && types.some((t) => c.types.includes(t)))?.long_name || '';
          const road = pick('route', 'street_address');
          const suburb = pick('sublocality_level_1', 'sublocality', 'neighborhood');
          const city = pick('locality', 'administrative_area_level_2');
          const state = pick('administrative_area_level_1');
          const areaParts = Array.from(new Set([road, suburb, city, state].filter(Boolean)));
          const areaDisplay = areaParts.join(', ');
          const distanceMeters = Number(first.distance_meters);
          const isExactPlace =
            Number.isFinite(distanceMeters) &&
            distanceMeters <= 15 &&
            first?.geometry?.location_type === 'rooftop' &&
            typeof first.name === 'string' &&
            first.name.trim().length > 0;
          const cleanFormatted = typeof first.formatted_address === 'string'
            ? first.formatted_address.replace(/,?\s*\b\d{6}\b/g, '').replace(/\s{2,}/g, ' ').replace(/,\s*$/, '').trim()
            : '';
          const cleanDisplay = isExactPlace
            ? cleanFormatted || [first.name.trim(), areaDisplay].filter(Boolean).join(', ')
            : areaDisplay || cleanFormatted || 'Selected Location';
          return new Response(
            JSON.stringify({
              source: 'ola',
              address: { road, suburb, city, state, postcode: '' },
              display_name: cleanDisplay,
            }),
            {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'public, max-age=300',
                ...SECURITY_HEADERS,
              },
            }
          );
        }
      }
    } catch {
      // Fall through to Nominatim/Photon
    }
  }
  return errorResponse('Reverse geocode unavailable', 502);
}

async function handleResolveMapUrl(url) {
  const target = (url.searchParams.get('url') || '').trim();
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    return errorResponse('Invalid URL', 400);
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== 'https:' || (host !== 'maps.app.goo.gl' && host !== 'goo.gl')) {
    return errorResponse('Unsupported map URL host', 400);
  }
  try {
    const res = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'TheBakeBox/1.0' },
    });
    const finalUrl = res.url || '';
    const patterns = [
      /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
      /[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
      /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    ];
    for (const re of patterns) {
      const m = finalUrl.match(re);
      if (m) {
        const lat = Number(m[1]);
        const lng = Number(m[2]);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          return jsonResponse({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
        }
      }
    }
    return errorResponse('Could not extract coordinates from map link', 422);
  } catch {
    return errorResponse('Could not resolve map link', 502);
  }
}

async function handleDistance(url, env) {
  const originLat = Number(url.searchParams.get('originLat'));
  const originLng = Number(url.searchParams.get('originLng'));
  const destLat = Number(url.searchParams.get('destLat'));
  const destLng = Number(url.searchParams.get('destLng'));
  if (
    !Number.isFinite(originLat) ||
    !Number.isFinite(originLng) ||
    !Number.isFinite(destLat) ||
    !Number.isFinite(destLng)
  ) {
    return errorResponse('Invalid coordinates', 400);
  }

  if (originLat === destLat && originLng === destLng) {
    return new Response(
      JSON.stringify({ distanceKm: 0, estimated: false, source: 'same-point' }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          ...SECURITY_HEADERS,
        },
      }
    );
  }

  if (env?.OLA_MAPS_API_KEY) {
    try {
      const olaUrl = `https://api.olamaps.io/routing/v1/directions/basic?origin=${encodeURIComponent(
        `${originLat},${originLng}`
      )}&destination=${encodeURIComponent(`${destLat},${destLng}`)}&alternatives=true&api_key=${encodeURIComponent(
        env.OLA_MAPS_API_KEY
      )}`;
      const res = await fetch(olaUrl, {
        method: 'POST',
        headers: { Accept: 'application/json', 'X-Request-Id': crypto.randomUUID() },
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const routes = Array.isArray(data?.routes) ? data.routes : [];
        const routeStats = routes
          .map((r) => {
            const legs = Array.isArray(r?.legs) ? r.legs : [];
            const dist = legs.reduce((acc, l) => acc + (Number(l?.distance) || 0), 0);
            const dur = legs.reduce((acc, l) => acc + (Number(l?.duration) || 0), 0);
            return dist > 0 ? { dist, dur } : null;
          })
          .filter((s) => s !== null && Number.isFinite(s.dist));
        if (routeStats.length > 0) {
          const shortest = routeStats.reduce((a, b) => (b.dist < a.dist ? b : a));
          return new Response(
            JSON.stringify({
              distanceKm: Number((shortest.dist / 1000).toFixed(2)),
              ...(shortest.dur > 0 ? { durationMin: Math.round(shortest.dur / 60) } : {}),
              estimated: false,
              source: 'ola',
            }),
            {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'public, max-age=300',
                ...SECURITY_HEADERS,
              },
            }
          );
        }
      }
    } catch {
      // Fall through
    }
  }

  return errorResponse('Ola routing unavailable', 502);
}

function rewriteOlaUrls(text, origin) {
  return text.replace(/https:\/\/api\.olamaps\.io\//g, `${origin}/api/ola-proxy/`);
}

function tuneOlaStyle(style) {
  if (!style || !Array.isArray(style.layers)) return style;

  const popSortKey = ['-', ['coalesce', ['get', 'pop'], 0]];
  const roadWidths = {
    motorway: {
      fill: ['interpolate', ['linear'], ['zoom'], 10, 1, 13, 2.8, 15, 8, 16, 10, 18, 27, 20, 74, 22, 200],
      casing: ['interpolate', ['linear'], ['zoom'], 10, 1.6, 13, 4.6, 15, 10.5, 16, 12.8, 18, 33, 20, 84, 22, 210],
    },
    primary: {
      fill: ['interpolate', ['linear'], ['zoom'], 10, 0.8, 13, 2.4, 15, 7.4, 16, 9.2, 18, 25, 20, 70, 22, 200],
      casing: ['interpolate', ['linear'], ['zoom'], 10, 1.4, 13, 4.2, 15, 9.8, 16, 12, 18, 31, 20, 80, 22, 210],
    },
    primaryLink: {
      fill: ['interpolate', ['linear'], ['zoom'], 12, 0.5, 15, 5.2, 16, 6.6, 18, 16, 20, 48, 22, 140],
      casing: ['interpolate', ['linear'], ['zoom'], 12, 1.1, 15, 7.4, 16, 9, 18, 19.5, 20, 55, 22, 150],
    },
    secondary: {
      fill: ['interpolate', ['linear'], ['zoom'], 10, 0.7, 13, 2.1, 15, 5, 16, 6.4, 18, 18, 20, 54, 22, 160],
      casing: ['interpolate', ['linear'], ['zoom'], 10, 1.6, 13, 3.8, 15, 7.3, 16, 8.8, 18, 21.5, 20, 60, 22, 170],
    },
    minor: {
      fill: ['interpolate', ['linear'], ['zoom'], 12, 0.2, 14, 1.6, 15, 3.6, 16, 5, 18, 9.5, 20, 38, 22, 110],
      casing: ['interpolate', ['linear'], ['zoom'], 12, 0.8, 14, 3, 15, 5.6, 16, 7.2, 18, 12.5, 20, 44, 22, 120],
    },
    service: {
      fill: ['interpolate', ['linear'], ['zoom'], 13, 0.3, 15, 2.4, 16, 3.4, 18, 6.8, 20, 28, 22, 90],
      casing: ['interpolate', ['linear'], ['zoom'], 13, 0.8, 15, 4, 16, 5.2, 18, 9, 20, 32, 22, 96],
    },
    link: {
      fill: ['interpolate', ['linear'], ['zoom'], 12, 0.4, 15, 3.6, 16, 5, 18, 14, 20, 44, 22, 130],
      casing: ['interpolate', ['linear'], ['zoom'], 12, 1, 15, 5.8, 16, 7.2, 18, 17.5, 20, 50, 22, 140],
    },
  };
  const roadColors = {
    motorway: { fill: '#F6CE74', casing: '#CCA154' },
    primary: { fill: '#F8D98C', casing: '#D3B067' },
    primaryLink: { fill: '#F8D98C', casing: '#D3B067' },
    secondary: { fill: '#FFF7E6', casing: '#D2C2AE' },
    minor: { fill: '#FFFFFF', casing: '#D7CAB9' },
    service: { fill: '#FBF8F2', casing: '#DDD2C4' },
    link: { fill: '#FFFFFF', casing: '#D7CAB9' },
  };
  const poiTextColor = [
    'match', ['get', 'class'],
    ['bank', 'toll_booth', 'fire_station', 'general', 'police', 'shop', 'atm', 'jewellery_shop', 'office', 'it'], '#5B6F86',
    ['education', 'universities', 'religion'], '#8F5D3C',
    ['petrol_pump'], '#3F62C9',
    ['food', 'bar', 'cafe', 'ice_cream', 'bakery', 'coffee'], '#D9641A',
    ['mall', 'grocery', 'salon', 'supermarket'], '#A87812',
    ['nature', 'sport', 'stadium'], '#14804A',
    ['medical', 'hospitals', 'pharmacy'], '#C93F3F',
    ['hotel'], '#B83BAA',
    ['tourism', 'museum', 'film', 'historic', 'theatre', 'attraction'], '#7A45C2',
    ['parking'], '#3F6FB5',
    ['beach', 'water_activity', 'aquarium'], '#0E87A3',
    ['ola_factory'], '#3D2E24',
    '#4B4036',
  ];

  style.layers = style.layers.filter((layer) => {
    if (!layer || typeof layer !== 'object') return false;
    if (layer.id === '3d_model_data') return false;
    if (layer.source === 'vectordata' && layer['source-layer'] === '3d_model') return false;
    return true;
  });

  for (const layer of style.layers) {
    const id = layer.id;
    if (!id || !layer.type) continue;

    if (layer.source === 'openmaptiles' && layer['source-layer'] === 'transportation' && layer.type === 'line') {
      const isCasing = id.endsWith('_casing') || id.endsWith('-casing');
      const baseId = id.replace(/^(bridge_|tunnel_)/, '').replace(/(_casing|-casing)$/, '');
      if (baseId.includes('rail')) {
        layer.paint = { ...(layer.paint || {}), 'line-color': '#B3A89B', 'line-opacity': 1 };
        continue;
      }
      if (baseId === 'path_pedestrian') {
        layer.paint = {
          ...(layer.paint || {}),
          'line-color': '#D9C9B3',
          'line-dasharray': [1.6, 1.3],
          'line-opacity': 1,
        };
        continue;
      }
      if (baseId.includes('under_construction')) {
        layer.paint = {
          ...(layer.paint || {}),
          'line-color': isCasing ? '#D2C2AE' : '#EADCC8',
          'line-opacity': 0.95,
        };
        continue;
      }
      let kind;
      if (baseId.includes('motorway_link')) kind = 'primaryLink';
      else if (baseId.includes('motorway')) kind = 'motorway';
      else if (baseId.includes('trunk_primary') || baseId.includes('primary')) kind = 'primary';
      else if (baseId.includes('secondary') || baseId.includes('tertiary')) kind = 'secondary';
      else if (baseId.includes('service') || baseId.includes('track')) kind = 'service';
      else if (baseId.includes('link')) kind = 'link';
      else if (baseId.includes('minor') || baseId.includes('street')) kind = 'minor';
      if (!kind) continue;
      const colors = roadColors[kind];
      const widths = roadWidths[kind];
      layer.paint = {
        ...(layer.paint || {}),
        'line-color': isCasing ? colors.casing : colors.fill,
        'line-width': isCasing ? widths.casing : widths.fill,
        'line-opacity': 1,
      };
      continue;
    }

    switch (id) {
      case 'background':
        layer.paint = { 'background-color': '#F3EFE8' };
        break;
      case 'landcover_wood':
      case 'landcover_grass':
      case 'park':
        layer.paint = {
          ...(layer.paint || {}),
          'fill-color': '#D9E8CF',
          'fill-opacity': 1,
          'fill-outline-color': 'rgba(160, 189, 146, 0.7)',
        };
        break;
      case 'landuse_pitch':
        layer.paint = {
          ...(layer.paint || {}),
          'fill-color': '#CBE1C0',
          'fill-opacity': 1,
          'fill-outline-color': 'rgba(150, 184, 138, 0.85)',
        };
        break;
      case 'landuse_stadium':
        layer.paint = {
          ...(layer.paint || {}),
          'fill-color': '#D3E6C9',
          'fill-opacity': 1,
          'fill-outline-color': 'rgba(160, 189, 146, 0.8)',
        };
        break;
      case 'landuse_education':
        layer.paint = {
          ...(layer.paint || {}),
          'fill-color': '#EFE3D0',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0.4, 12, 1],
          'fill-outline-color': 'rgba(208, 189, 160, 0.6)',
        };
        break;
      case 'landuse_commercial':
        layer.paint = {
          ...(layer.paint || {}),
          'fill-color': '#F7E7D8',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0.35, 12, 1],
          'fill-outline-color': 'rgba(255, 255, 255, 0)',
        };
        break;
      case 'landuse_apartments':
        layer.paint = {
          ...(layer.paint || {}),
          'fill-color': '#ECE4D9',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.35, 15, 1],
          'fill-outline-color': 'rgba(200, 188, 173, 0.5)',
        };
        break;
      case 'landuse_quarry':
        layer.paint = { ...(layer.paint || {}), 'fill-color': '#E8DED2', 'fill-opacity': 1 };
        break;
      case 'water':
        layer.paint = {
          ...(layer.paint || {}),
          'fill-color': '#BFDDF0',
          'fill-outline-color': '#9CC7E0',
          'fill-antialias': true,
        };
        break;
      case 'waterway_river':
      case 'waterway_other':
      case 'waterway_tunnel':
        layer.paint = { ...(layer.paint || {}), 'line-color': '#B7D9EE', 'line-opacity': 1 };
        break;
      case 'building':
        layer.minzoom = 12;
        layer.paint = {
          ...(layer.paint || {}),
          'fill-color': '#E3DACD',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0.35, 14, 0.7, 15, 0.95, 16, 1],
          'fill-outline-color': 'rgba(181, 168, 151, 0.95)',
          'fill-antialias': true,
        };
        break;
      case 'building-3d':
        layer.layout = { ...(layer.layout || {}), visibility: 'visible' };
        break;
      case 'building_name':
        layer.minzoom = 13;
        layer.layout = {
          ...(layer.layout || {}),
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.5, 16, 11.5, 18, 12.5],
          'text-max-width': 8,
          'text-letter-spacing': 0.01,
          'text-offset': [0.5, 0.6],
        };
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': '#7A6A5B',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 1.6,
          'text-halo-blur': 0.2,
        };
        break;
      case 'water_name_line':
        layer.layout = {
          ...(layer.layout || {}),
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 16, 12.5, 18, 14],
          'text-letter-spacing': 0.02,
        };
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': '#3F7FA6',
          'text-halo-color': '#EAF6FD',
          'text-halo-width': 1.6,
          'text-halo-blur': 0.2,
        };
        break;
      case 'water_name_point':
        layer.layout = {
          ...(layer.layout || {}),
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 17, 12.5],
        };
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': '#3F7FA6',
          'text-halo-color': '#EAF6FD',
          'text-halo-width': 1.6,
          'text-halo-blur': 0.2,
        };
        break;
      case 'poi':
      case 'poi_tbt':
        layer.layout = {
          ...(layer.layout || {}),
          'text-field': ['coalesce', ['get', 'name'], ['get', 'shortName']],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.5, 14, 11.5, 15, 12, 16, 12.5, 18, 14],
          'text-max-width': 8.5,
          'text-offset': [0.75, 0.85],
          'text-padding': 3,
          'text-optional': true,
          'icon-optional': true,
          'symbol-sort-key': popSortKey,
        };
        if (id === 'poi') {
          layer.paint = {
            ...(layer.paint || {}),
            'text-color': poiTextColor,
            'text-halo-color': '#FFFFFF',
            'text-halo-width': 1.8,
            'text-halo-blur': 0.2,
          };
        }
        break;
      case 'ola-pois':
        layer.layout = { ...(layer.layout || {}), 'text-field': ['get', 'name'] };
        layer.paint = {
          ...(layer.paint || {}),
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 1.6,
          'text-halo-blur': 0.2,
        };
        break;
      case 'road_label_motorway':
      case 'road_label_trunk':
      case 'road_label_primary':
        layer.minzoom = 11.5;
        layer.layout = {
          ...(layer.layout || {}),
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 14, 12, 16, 13.5, 18, 15],
          'text-letter-spacing': 0.02,
          'text-transform': 'none',
          'text-offset': [0, 0],
          'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 12, 260, 15, 200, 18, 260, 20, 400],
        };
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': '#3B2C20',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 2,
          'text-halo-blur': 0.15,
          'text-opacity': 1,
        };
        break;
      case 'road_label_secondary':
      case 'road_label_tertiary':
      case 'road_label_minor':
      case 'road_label_link':
        layer.minzoom = id === 'road_label_secondary' ? 11.5 : id === 'road_label_tertiary' ? 12 : id === 'road_label_minor' ? 12.5 : 13;
        if (id === 'road_label_link') layer.filter = ['in', 'class', 'pedestrian', 'path', 'track', 'service'];
        layer.layout = {
          ...(layer.layout || {}),
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10.5, 15, 11.8, 17, 13.2, 19, 15],
          'text-transform': 'none',
          'text-letter-spacing': 0.01,
          'text-offset': [0, 0.1],
          'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 13, 220, 16, 200, 18, 300, 20, 500],
        };
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': id === 'road_label_link' ? '#6A5B4D' : '#514338',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 1.9,
          'text-halo-blur': 0.15,
          'text-opacity': 1,
        };
        break;
      case 'road_shield':
        layer.layout = {
          ...(layer.layout || {}),
          'text-size': ['interpolate', ['linear'], ['zoom'], 10, 9.5, 14, 10.5, 18, 12],
        };
        layer.paint = { ...(layer.paint || {}), 'text-color': '#4B3417' };
        break;
      case 'place_town':
        layer.minzoom = 9;
        layer.maxzoom = 24;
        layer.filter = ['all', ['==', 'class', 'city'], ['>', 'population', 10000]];
        layer.layout = {
          ...(layer.layout || {}),
          'text-field': ['get', 'name'],
          'text-font': ['Gentona Semi Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 12, 14, 15, 16.5, 17, 18],
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.08,
          'text-max-width': 8,
          'text-anchor': 'right',
          'text-offset': [-0.45, 0],
          'text-padding': 6,
        };
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': '#3D2E24',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 2.2,
          'text-halo-blur': 0.3,
          'text-opacity': 1,
        };
        break;
      case 'place_locality':
        layer.minzoom = 11;
        layer.maxzoom = 24;
        layer.filter = ['in', 'class', 'locality', 'suburb'];
        layer.layout = {
          ...(layer.layout || {}),
          'text-field': ['get', 'name'],
          'text-font': ['Gentona Semi Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 14, 13, 16, 14.5, 18, 16],
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.06,
          'text-max-width': 9,
          'text-padding': 6,
          'text-line-height': 1.15,
        };
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': '#5F5045',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 2,
          'text-halo-blur': 0.3,
          'text-opacity': 1,
        };
        break;
      case 'place_neighbourhood_quarter-copy':
        layer.minzoom = 13.5;
        layer.maxzoom = 24;
        layer.filter = ['in', 'class', 'neighbourhood', 'quarter', 'suburb'];
        layer.layout = {
          ...(layer.layout || {}),
          'text-field': ['get', 'name'],
          'text-font': ['Gentona Medium'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13.5, 11.5, 16, 13, 18, 14.5],
          'text-letter-spacing': 0.08,
          'text-max-width': 9,
          'text-padding': 5,
        };
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': '#65584D',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 2,
          'text-halo-blur': 0.25,
          'text-opacity': 1,
        };
        break;
      case 'place_village':
        layer.maxzoom = 24;
        layer.filter = ['in', 'class', 'village', 'hamlet'];
        layer.layout = {
          ...(layer.layout || {}),
          'text-field': ['get', 'name'],
          'text-font': ['Gentona Medium'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10.5, 15, 13, 17, 14.5],
        };
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': '#5F5045',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 1.9,
          'text-halo-blur': 0.25,
        };
        break;
      case 'place_island_islet':
        layer.filter = ['in', 'class', 'island', 'islet'];
        layer.paint = {
          ...(layer.paint || {}),
          'text-color': '#5F5045',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 1.8,
        };
        break;
      case 'place_city_major_4':
        layer.filter = ['all', ['==', 'class', 'city'], ['>=', 'population', 300000], ['<', 'population', 1000000]];
        break;
      case 'place_city_major_3':
        layer.filter = ['all', ['==', 'class', 'city'], ['>=', 'population', 1000000], ['<', 'population', 1300000]];
        break;
      default:
        break;
    }
  }

  return style;
}

async function handleOlaStyle(request, env) {
  if (!env?.OLA_MAPS_API_KEY) {
    return errorResponse('Ola Maps not configured', 503);
  }
  const origin = new URL(request.url).origin;
  try {
    const styleUrl = `https://api.olamaps.io/tiles/vector/v1/styles/default-light-standard/style.json?api_key=${encodeURIComponent(
      env.OLA_MAPS_API_KEY
    )}`;
    const res = await fetch(styleUrl, {
      headers: { Accept: 'application/json', 'X-Request-Id': crypto.randomUUID() },
      cf: { cacheTtl: 3600, cacheEverything: true },
    });
    if (!res.ok) return errorResponse('Ola style unavailable', 502);
    const rawText = await res.text();
    let rewritten;
    try {
      rewritten = rewriteOlaUrls(JSON.stringify(tuneOlaStyle(JSON.parse(rawText))), origin);
    } catch {
      rewritten = rewriteOlaUrls(rawText, origin);
    }
    return new Response(rewritten, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        ...SECURITY_HEADERS,
      },
    });
  } catch {
    return errorResponse('Ola style unavailable', 502);
  }
}

async function handleOlaProxy(url, env) {
  if (!env?.OLA_MAPS_API_KEY) {
    return errorResponse('Ola Maps not configured', 503);
  }
  const upstreamPath = url.pathname.slice('/api/ola-proxy/'.length);
  if (!upstreamPath || upstreamPath.includes('..')) {
    return errorResponse('Invalid proxy path', 400);
  }
  const upstream = new URL(`https://api.olamaps.io/${upstreamPath}`);
  url.searchParams.forEach((v, k) => {
    if (k.toLowerCase() !== 'api_key') upstream.searchParams.set(k, v);
  });
  upstream.searchParams.set('api_key', env.OLA_MAPS_API_KEY);

  try {
    const res = await fetch(upstream.toString(), {
      headers: { 'X-Request-Id': crypto.randomUUID() },
      cf: { cacheTtl: 3600, cacheEverything: true },
    });
    const contentType = res.headers.get('Content-Type') || 'application/octet-stream';
    if (contentType.includes('application/json')) {
      const bodyText = rewriteOlaUrls(await res.text(), url.origin);
      return new Response(bodyText, {
        status: res.status,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=3600',
          ...SECURITY_HEADERS,
        },
      });
    }
    return new Response(res.body, {
      status: res.status,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
        ...SECURITY_HEADERS,
      },
    });
  } catch {
    return errorResponse('Ola proxy unavailable', 502);
  }
}
