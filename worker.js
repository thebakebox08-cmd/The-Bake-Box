/**
 * Cloudflare Worker for The Bake Box.
 *
 * Serves the prerendered static site from the ASSETS binding and keeps the
 * Supabase Free project awake. Supabase pauses Free projects after a week of
 * low activity, so a daily cron runs one real table query to count as activity.
 */

const KEEPALIVE_PATH = '/rest/v1/products?select=id&limit=1';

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
    const response = await env.ASSETS.fetch(request);

    // Workers Assets serves the SPA shell for unknown paths. The app has no
    // client-side routes, so a fallback hit for anything except the root is a
    // soft 404. Convert it to a real 404 to keep crawlers and users honest.
    const url = new URL(request.url);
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
