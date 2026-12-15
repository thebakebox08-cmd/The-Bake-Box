/**
 * Cloudflare Worker for The Bake Box.
 *
 * Serves the prerendered static site from the ASSETS binding and keeps the
 * Supabase Free project awake. Supabase pauses Free projects after a week of
 * low activity, so a daily cron runs one real table query to count as activity.
 */

import {
  CAKE_PICTURE_PATH,
  handleCakePictureUpload,
  purgeExpiredCakePictures,
} from './workerCakePicture.js';

const KEEPALIVE_PATH = '/rest/v1/products?select=id&limit=1';
const WHATSAPP_ORDER_PATH = '/api/whatsapp-order';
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
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
    if (url.protocol === 'http:') {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 308);
    }

    // Handle WhatsApp order endpoint (POST only: customer details stay out of URLs)
    if (url.pathname === WHATSAPP_ORDER_PATH) {
      return handleWhatsAppOrder(request, url, env);
    }

    // Upload one temporary Custom Cake reference picture (24-hour signed link)
    if (url.pathname === CAKE_PICTURE_PATH) {
      return handleCakePictureUpload(request, env, {
        rateLimit: () => isRateLimited(request),
      });
    }

    // Send reference picture + order caption to WhatsApp via Cloud API
    if (url.pathname === '/api/send-whatsapp-image') {
      return handleSendWhatsAppImage(request, env);
    }

    const response = await env.ASSETS.fetch(request);

    // Workers Assets serves the SPA shell for unknown paths. The app has no
    // client-side routes, so a fallback hit for anything except the root is a
    // soft 404. Convert it to a real 404 to keep crawlers and users honest.
    const isRoot = url.pathname === '/' || url.pathname === '/index.html';
    const isFallback =
      response.status === 200 &&
      (response.headers.get('content-type') || '').startsWith('text/html');

    if (!isRoot && isFallback) {
      return new Response(NOT_FOUND_HTML, {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS },
      });
    }

    return response;
  },

  async scheduled(controller, env, ctx) {
    // Hourly purge keeps customer PII inside the 72-hour retention window and
    // removes temporary Custom Cake reference pictures after 24 hours.
    if (controller && controller.cron === ORDER_PURGE_CRON) {
      ctx.waitUntil(
        Promise.all([purgeExpiredOrders(env), purgeExpiredCakePictures(env)])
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
  const customerPhone = cleanOrderText(raw.customerPhone, 30);
  if (!customerName || customerPhone.replace(/\D/g, '').length < 7) return null;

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
  const total = Math.min(MAX_ORDER_TOTAL, Math.max(0, computedTotal));

  const rawRef = cleanOrderText(raw.ref, 32);
  const ref = /^[A-Za-z0-9-]{4,32}$/.test(rawRef)
    ? rawRef
    : `BB-${Date.now().toString(36).toUpperCase()}`;

  const fulfillment = raw.fulfillment === 'Home Delivery' ? 'Home Delivery' : 'Store Pickup';
  const address = cleanOrderText(raw.address, 500);
  if (fulfillment === 'Home Delivery' && !address) return null;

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
    // Fetch whatsappNumber from Supabase using service role key (server-side only)
    const settingsUrl = `${env.SUPABASE_URL}/rest/v1/settings_store?select=whatsappNumber&limit=1`;
    const settingsRes = await fetch(settingsUrl, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    });

    if (!settingsRes.ok) {
      console.error(`Failed to fetch whatsappNumber: ${settingsRes.status}`);
      return new Response('Configuration error', { status: 500, headers: SECURITY_HEADERS });
    }

    const settings = await settingsRes.json();
    if (!settings?.length || !settings[0].whatsappNumber) {
      console.error('whatsappNumber not configured');
      return new Response('WhatsApp not configured', { status: 503, headers: SECURITY_HEADERS });
    }

    const waNumber = settings[0].whatsappNumber.replace(/\D/g, '');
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

/** Send reference picture + order caption to WhatsApp via Cloud API. */
async function handleSendWhatsAppImage(request, env) {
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

  const WHATSAPP_PHONE_NUMBER_ID = env.WHATSAPP_PHONE_NUMBER_ID;
  const WHATSAPP_ACCESS_TOKEN = env.WHATSAPP_ACCESS_TOKEN;

  if (!WHATSAPP_PHONE_NUMBER_ID || !WHATSAPP_ACCESS_TOKEN) {
    console.error('WhatsApp Cloud API credentials not configured');
    return new Response('WhatsApp image sending not configured', {
      status: 503,
      headers: SECURITY_HEADERS,
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response('Invalid request body', { status: 400, headers: SECURITY_HEADERS });
  }

  const { phoneNumber, caption, imageUrl } = body;
  if (!phoneNumber || !imageUrl) {
    return new Response('Missing required fields: phoneNumber, imageUrl', {
      status: 400,
      headers: SECURITY_HEADERS,
    });
  }

  // Normalize phone number to E.164 with plus sign
  const normalizedPhone = phoneNumber.replace(/^\+/, '');
  if (!/^\d{7,15}$/.test(normalizedPhone)) {
    return new Response('Invalid phone number', { status: 400, headers: SECURITY_HEADERS });
  }

  const captionText = caption ? String(caption).slice(0, 1024) : '';

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalizedPhone,
    type: 'image',
    image: {
      link: imageUrl,
      ...(captionText ? { caption: captionText } : {}),
    },
  };

  try {
    const waRes = await fetch(
      `https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    const waBody = await waRes.text();
    console.log(
      JSON.stringify({
        event: 'whatsapp.image.send',
        status: waRes.status,
        body: waBody,
      })
    );

    if (!waRes.ok) {
      return new Response('WhatsApp image send failed', {
        status: 502,
        headers: SECURITY_HEADERS,
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...SECURITY_HEADERS },
    });
  } catch (err) {
    console.error('WhatsApp image send error:', err);
    return new Response('Internal server error', { status: 500, headers: SECURITY_HEADERS });
  }
}
