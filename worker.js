/**
 * Cloudflare Worker for The Bake Box.
 *
 * Serves the prerendered static site from the ASSETS binding and keeps the
 * Supabase Free project awake. Supabase pauses Free projects after a week of
 * low activity, so a daily cron runs one real table query to count as activity.
 */

const KEEPALIVE_PATH = '/rest/v1/products?select=id&limit=1';
const WHATSAPP_ORDER_PATH = '/api/whatsapp-order';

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

    // Handle WhatsApp order redirect endpoint
    if (url.pathname === WHATSAPP_ORDER_PATH) {
      return handleWhatsAppOrder(request, url, env);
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
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    return response;
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(pingSupabase(env));
  },
};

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
  // Only allow GET requests
  if (url.searchParams.get('text') === null) {
    return new Response('Missing required parameter: text', { status: 400 });
  }

  const messageText = url.searchParams.get('text') || '';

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
      return new Response('Configuration error', { status: 500 });
    }

    const settings = await settingsRes.json();
    if (!settings?.length || !settings[0].whatsappNumber) {
      console.error('whatsappNumber not configured');
      return new Response('WhatsApp not configured', { status: 503 });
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
        <div class="msg" id="msg">${'Hello THE BAKE BOX! I\'d like to place an order:'}\n• Item: <strong>Custom Cake</strong>\n• Name: <strong id="name">Guest</strong>\n• Phone: <strong id="phone">+91 98765 43210</strong></div>
        <div>
          <a href="${cleanWaUrl}" class="btn btn-app" target="_blank" rel="noopener noreferrer">Open on WhatsApp</a>
          <a href="${cleanWebUrl}" class="btn btn-web" target="_blank" rel="noopener noreferrer">Continue on WhatsApp Web</a>
        </div>
        <div class="copy">Message: <code>${messageText.slice(0, 80)}${messageText.length > 80 ? '...' : ''}</code></div>
      </div>
      <script>
        // Try to open WhatsApp app focus after page load, but keep the page as fallback
        setTimeout(() => { window.focus(); }, 100);
      </script>
    </body>
  </html>
  `;
    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, must-revalidate',
      },
    });
  } catch (err) {
    console.error('WhatsApp order error:', err);
    return new Response('Internal server error', { status: 500 });
  }
}
