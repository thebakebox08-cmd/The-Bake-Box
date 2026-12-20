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

const KEEPALIVE_PATH = '/rest/v1/products?select=id&limit=1';
const WHATSAPP_ORDER_PATH = '/api/whatsapp-order';
const WHATSAPP_CHAT_PATH = '/api/whatsapp-chat';
const MAX_MESSAGE_LENGTH = 2000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 12;
const ORDER_RETENTION_MS = 72 * 60 * 60 * 1000;
const ORDER_PURGE_CRON = '15 * * * *';
const MAX_ORDER_ITEMS = 20;
const MAX_ORDER_TOTAL = 1_000_000;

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
    "default-src 'none'; script-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https: https://api.olamaps.io https://tiles.openfreemap.org https://tile.openstreetmap.org; connect-src 'self' blob: https://*.supabase.co wss://*.supabase.co https://*.storage.supabase.com https://api.olamaps.io https://tiles.openfreemap.org https://tile.openstreetmap.org https://router.project-osrm.org https://nominatim.openstreetmap.org https://photon.komoot.io; worker-src 'self' blob:; child-src 'self' blob:; font-src 'self' data: https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self' https://wa.me https://api.whatsapp.com https://web.whatsapp.com; upgrade-insecure-requests",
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
  async fetch(request, env) {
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
      return handleOrderCreate(request, env);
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

      // Route /download BEFORE generic read
      if (request.method === 'GET' && pathSuffix === `${orderId}/download`) {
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
        return handleOrderCreate(request, env, orderId);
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
      return handleOlaStyle(env);
    }
    if (url.pathname.startsWith('/api/ola-proxy/') && request.method === 'GET') {
      return handleOlaProxy(url, env);
    }
    if (url.pathname === '/api/resolve-map-url' && request.method === 'GET') {
      return handleResolveMapUrl(url);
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
    // Hourly purge keeps customer PII inside the 72-hour retention window.
    // The same cron expires 24-hour cake pictures, retries failed Storage
    // deletes, and removes orphaned reference images older than 24 hours.
    if (controller && controller.cron === '*/10 * * * *') {
      ctx.waitUntil(purgeExpiredCustomerData(env));
      return;
    }
    if (controller && controller.cron === ORDER_PURGE_CRON) {
      ctx.waitUntil(
        Promise.allSettled([
          purgeExpiredOrders(env),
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
    requiredDate: cleanOrderText(raw.requiredDate, 20),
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
  return {
    id: r.id,
    ref: r.ref,
    createdAt: r.createdAt,
    type: r.type,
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

async function handleOrderCreate(request, env, maybeId) {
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
  const uploadSessionId = order.uploadSessionId ?? body.uploadSessionId;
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
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?${filter}&deleted_at=is.null&select=ref,type,customerName,fulfillment,address,requiredDate,items,total,hasReferencePhoto,referencePhotoPath,delivery_lat,delivery_lng,delivery_distance_km,delivery_fee,createdAt,id`, {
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
  // Read the order to build a concise summary
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?id=eq.${orderId}&deleted_at=is.null&select=ref,type,fulfillment,address,delivery_fee,delivery_distance_km,requiredDate,items,total,hasReferencePhoto,createdAt,id`, {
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
  const itemLines = items.slice(0, 3).map((it, i) => {
    const name = it.name ? it.name.slice(0, 20) : 'Item';
    const qty = Math.max(1, Number(it.quantity) || 1);
    const lineTotal = Number(it.unitPrice || 0) * qty;
    return `${i + 1}. ${name} × ${qty} — ₹${lineTotal.toLocaleString('en-IN')}`;
  });
  const deliveryFee = Number(r.delivery_fee || 0);
  const feeLine =
    r.fulfillment === 'Home Delivery' && deliveryFee > 0
      ? `Delivery Fee${typeof r.delivery_distance_km === 'number' ? ` (${r.delivery_distance_km.toFixed(1)} km)` : ''}: ₹${Math.round(deliveryFee).toLocaleString('en-IN')}`
      : '';
  let summary = '';
  if (r.fulfillment === 'Home Delivery' && r.address) {
    summary = `Order ${r.ref} • ${items.length} item(s)${feeLine ? ` • ${feeLine}` : ''} • Total ₹${Number(r.total || 0).toLocaleString('en-IN')} • Delivery • ${r.address.slice(0, 40)}`;
  } else {
    summary = `Order ${r.ref} • ${items.length} item(s) • Total ₹${Number(r.total || 0).toLocaleString('en-IN')} • ${r.fulfillment}`;
  }
  const baseUrl = env.SITE_URL || new URL(request.url).origin;
  const billUrl = r.ref ? `${baseUrl}/b/${r.ref}` : `${baseUrl}/bill/${r.id}`;
  const whatsappText = [...itemLines, summary, billUrl].filter(Boolean).join('\n');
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

async function purgeExpiredOrders(env) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Order purge skipped: SUPABASE_SERVICE_ROLE_KEY is not set');
    return;
  }

  const cutoff = encodeURIComponent(new Date().toISOString());
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?expiresAt=lt.${cutoff}`, {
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
  const isAdmin = !user.is_anonymous && isVerified && user.app_metadata?.role === 'admin';
  if (!isAdmin) {
    return { ok: false, status: 403, message: 'Forbidden: admin access required' };
  }
  return { ok: true, user };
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
  const latParam = url.searchParams.get('lat');
  const lonParam = url.searchParams.get('lon');
  const parsedLat = latParam !== null && latParam.trim() !== '' ? Number(latParam) : NaN;
  const parsedLon = lonParam !== null && lonParam.trim() !== '' ? Number(lonParam) : NaN;

  // Primary: Ola Maps Places Autocomplete (server-side API key)
  if (env?.OLA_MAPS_API_KEY && q.length >= 2) {
    try {
      const anchorLat = Number.isFinite(parsedLat) ? parsedLat : 27.4728;
      const anchorLon = Number.isFinite(parsedLon) ? parsedLon : 94.912;
      const olaUrl = `https://api.olamaps.io/places/v1/autocomplete?input=${encodeURIComponent(
        q
      )}&location=${encodeURIComponent(`${anchorLat},${anchorLon}`)}&radius=50000&api_key=${encodeURIComponent(
        env.OLA_MAPS_API_KEY
      )}`;
      const olaRes = await fetch(olaUrl, {
        headers: { Accept: 'application/json', 'X-Request-Id': crypto.randomUUID() },
        cf: { cacheTtl: 300, cacheEverything: true },
      });
      if (olaRes.ok) {
        const olaData = await olaRes.json().catch(() => null);
        const preds = Array.isArray(olaData?.predictions) ? olaData.predictions : [];
        const features = preds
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
              },
            };
          })
          .filter(Boolean);
        if (features.length > 0) {
          return new Response(JSON.stringify({ type: 'FeatureCollection', features: features.slice(0, 6) }), {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'public, max-age=300',
              ...SECURITY_HEADERS,
            },
          });
        }
      }
    } catch {
      // Fall through to Photon/Nominatim
    }
  }
  const lat = Number.isFinite(parsedLat) ? parsedLat : 27.4728;
  const lon = Number.isFinite(parsedLon) ? parsedLon : 94.912;
  if (q.length < 2) return jsonResponse({ features: [] });

  const headers = { Accept: 'application/json', 'User-Agent': 'TheBakeBox/1.0' };
  const isIndia = (f) => {
    const cc = f?.properties?.countrycode;
    return !cc || String(cc).toUpperCase() === 'IN';
  };
  const isStrictIndia = (f) => String(f?.properties?.countrycode || '').toUpperCase() === 'IN';
  const pushUnique = (target, feature) => {
    const id = feature?.properties?.osm_id;
    const coords = feature?.geometry?.coordinates;
    if (id != null && target.some((m) => m?.properties?.osm_id === id)) return;
    if (Array.isArray(coords) && coords.length >= 2) {
      const [lng, lt] = coords;
      if (
        target.some((m) => {
          const mc = m?.geometry?.coordinates;
          return Array.isArray(mc) && Math.abs(mc[0] - lng) < 0.0005 && Math.abs(mc[1] - lt) < 0.0005;
        })
      ) {
        return;
      }
    }
    target.push(feature);
  };

  try {
    // Tier 1: local ~60 km bbox around user's search anchor via Photon
    const minLon = (lon - 0.6).toFixed(4);
    const minLat = (lat - 0.55).toFixed(4);
    const maxLon = (lon + 0.6).toFixed(4);
    const maxLat = (lat + 0.55).toFixed(4);
    const tier1Url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      q
    )}&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(
      lon
    )}&bbox=${minLon},${minLat},${maxLon},${maxLat}&zoom=14&location_bias_scale=0.05&limit=8&lang=en`;

    const tier1Res = await fetch(tier1Url, {
      headers,
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    const tier1Data = tier1Res.ok ? await tier1Res.json().catch(() => ({})) : {};
    const merged = [];
    for (const f of Array.isArray(tier1Data.features) ? tier1Data.features.filter(isIndia) : []) {
      pushUnique(merged, f);
    }

    // Tier 2: local Nominatim fallback inside the same viewbox if Tier 1 returns < 2 results
    if (merged.length < 2) {
      const viewbox = `${minLon},${maxLat},${maxLon},${minLat}`;
      const tier2Url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&q=${encodeURIComponent(
        q
      )}&countrycodes=in&viewbox=${viewbox}&bounded=1&limit=6`;
      const tier2Res = await fetch(tier2Url, {
        headers,
        cf: { cacheTtl: 300, cacheEverything: true },
      });
      const tier2Data = tier2Res.ok ? await tier2Res.json().catch(() => []) : [];
      if (Array.isArray(tier2Data)) {
        for (const item of tier2Data) {
          const itemLat = Number(item?.lat);
          const itemLon = Number(item?.lon);
          if (!Number.isFinite(itemLat) || !Number.isFinite(itemLon)) continue;
          const addr = item?.address || {};
          pushUnique(merged, {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [itemLon, itemLat] },
            properties: {
              osm_id: item?.osm_id,
              countrycode: 'IN',
              name: item?.name || (item?.display_name || '').split(',')[0] || '',
              street: addr.road || addr.street || '',
              locality: addr.suburb || addr.neighbourhood || addr.quarter || '',
              district: addr.state_district || addr.county || '',
              city: addr.city || addr.town || addr.village || '',
              state: addr.state || '',
            },
          });
        }
      }
    }

    // Sort closest-first relative to (lat, lon)
    const distSq = (f) => {
      const c = f?.geometry?.coordinates;
      if (!Array.isArray(c) || c.length < 2) return Infinity;
      const dLon = (c[0] - lon) * Math.cos((lat * Math.PI) / 180);
      const dLat = c[1] - lat;
      return dLat * dLat + dLon * dLon;
    };
    merged.sort((a, b) => distSq(a) - distSq(b));

    return new Response(JSON.stringify({ type: 'FeatureCollection', features: merged.slice(0, 6) }), {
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
  const lon = Number(url.searchParams.get('lon'));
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
          const road = pick('route', 'street_address', 'premise');
          const suburb = pick('sublocality_level_1', 'sublocality', 'neighborhood');
          const city = pick('locality', 'administrative_area_level_2');
          const state = pick('administrative_area_level_1');
          const cleanDisplay = typeof first.formatted_address === 'string'
            ? first.formatted_address.replace(/,?\s*\b\d{6}\b/g, '').replace(/\s{2,}/g, ' ').replace(/,\s*$/, '').trim()
            : [road, suburb, city, state].filter(Boolean).join(', ');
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

  const headers = { Accept: 'application/json', 'User-Agent': 'TheBakeBox/1.0' };
  const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
    lat
  )}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1&accept-language=en`;

  try {
    const nomRes = await fetch(nominatimUrl, {
      headers,
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (nomRes.ok) {
      const nomData = await nomRes.json().catch(() => null);
      if (nomData && (nomData.address || nomData.display_name)) {
        const cleanAddress = nomData.address && typeof nomData.address === 'object'
          ? { ...nomData.address, postcode: '' }
          : nomData.address;
        const cleanDisplay = typeof nomData.display_name === 'string'
          ? nomData.display_name.replace(/,?\s*\b\d{6}\b/g, '').replace(/\s{2,}/g, ' ').replace(/,\s*$/, '').trim()
          : nomData.display_name;
        return new Response(JSON.stringify({ source: 'nominatim', ...nomData, address: cleanAddress, display_name: cleanDisplay }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            ...SECURITY_HEADERS,
          },
        });
      }
    }
  } catch {
    // fall through to Photon fallback
  }

  const photonUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(
    lon
  )}&lang=en`;

  try {
    const res = await fetch(photonUrl, {
      headers,
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!res.ok) return errorResponse('Reverse geocode unavailable', 502);
    const data = await res.json().catch(() => null);
    const p = data?.features?.[0]?.properties || {};
    const address = {
      road: p.street || '',
      suburb: p.locality || '',
      city_district: p.district || '',
      city: p.city || '',
      state: p.state || '',
    };
    const display_name = [p.street, p.locality, p.district, p.city, p.state]
      .filter(Boolean)
      .join(', ') || p.name || '';
    return new Response(JSON.stringify({ source: 'photon', address, display_name }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        ...SECURITY_HEADERS,
      },
    });
  } catch {
    return errorResponse('Reverse geocode unavailable', 502);
  }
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
        const distancesMeters = routes
          .map((r) => {
            const legs = Array.isArray(r?.legs) ? r.legs : [];
            const sum = legs.reduce((acc, l) => acc + (Number(l?.distance) || 0), 0);
            return sum > 0 ? sum : null;
          })
          .filter((m) => typeof m === 'number' && Number.isFinite(m));
        if (distancesMeters.length > 0) {
          const shortestMeters = Math.min(...distancesMeters);
          return new Response(
            JSON.stringify({
              distanceKm: Number((shortestMeters / 1000).toFixed(2)),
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

function rewriteOlaUrls(text) {
  return text.replace(/https:\/\/api\.olamaps\.io\//g, '/api/ola-proxy/');
}

async function handleOlaStyle(env) {
  if (!env?.OLA_MAPS_API_KEY) {
    return errorResponse('Ola Maps not configured', 503);
  }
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
    const rewritten = rewriteOlaUrls(rawText);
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
      const bodyText = rewriteOlaUrls(await res.text());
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
