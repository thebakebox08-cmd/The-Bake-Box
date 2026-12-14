/**
 * Live deployment contract check for The Bake Box.
 * Fails (exit 1) unless production serves the built app and none of the
 * repository files are publicly reachable.
 *
 * Run: node scripts/verify-live.mjs
 * Override base URL: BASE_URL=https://... node scripts/verify-live.mjs
 */
const BASE = process.env.BASE_URL || 'https://the-bake-box.thebakebox08.workers.dev';

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function get(path) {
  const res = await fetch(BASE + path, { redirect: 'manual' });
  const body = await res.text();
  return { status: res.status, headers: res.headers, body };
}

async function main() {
  // 1. The page itself must be the built app, with real server-rendered content.
  let home;
  try {
    home = await get('/');
  } catch (err) {
    record('GET / reachable', false, err.message);
    return finish();
  }

  record('GET / returns 200', home.status === 200, `status ${home.status}`);
  record('GET / contains <h1', /<h1[^>]*>/i.test(home.body), `${home.body.length} bytes`);
  record('GET / contains "Home Delivery"', home.body.includes('Home Delivery'));
  record('GET / contains no "Local Delivery"', !home.body.includes('Local Delivery'));
  record('GET / references /assets/index-', /\/assets\/index-/.test(home.body));

  const assetMatch = home.body.match(/src="(\/assets\/index-[^"]+\.js)"/);
  if (assetMatch) {
    const asset = await get(assetMatch[1]);
    record(`GET ${assetMatch[1]} returns 200`, asset.status === 200, `status ${asset.status}`);
  } else {
    record('GET /assets/index-*.js referenced', false, 'no module script found');
  }

  // 2. Security headers must be present.
  record('X-Frame-Options present', Boolean(home.headers.get('x-frame-options')));
  record('Content-Security-Policy present', Boolean(home.headers.get('content-security-policy')));
  record('Strict-Transport-Security present', Boolean(home.headers.get('strict-transport-security')));
  record('X-Content-Type-Options present', Boolean(home.headers.get('x-content-type-options')));

  // 3. Public assets that crawlers and browsers need.
  for (const path of ['/sitemap.xml', '/llms.txt', '/robots.txt', '/favicon.svg']) {
    const res = await get(path);
    record(`GET ${path} returns 200`, res.status === 200, `status ${res.status}`);
  }

  // 4. Repository files must never be reachable.
  const leaks = [
    '/.git/HEAD',
    '/.git/config',
    '/worker.js',
    '/package.json',
    '/wrangler.jsonc',
    '/.env.example',
    '/prerender.js',
    '/server.ts',
    '/src/main.tsx',
  ];
  for (const path of leaks) {
    const res = await get(path);
    record(`GET ${path} returns 404`, res.status === 404, `status ${res.status}`);
  }

  // 5. Unknown paths must 404, not serve the SPA shell (avoid indexing empty pages).
  const missing = await get('/this-path-does-not-exist-12345');
  record('Unknown path returns 404', missing.status === 404, `status ${missing.status}`);

  // 6. API must reject the wrong method.
  const api = await fetch(BASE + '/api/whatsapp-order');
  record('GET /api/whatsapp-order returns 405', api.status === 405, `status ${api.status}`);

  finish();
}

function finish() {
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) {
    console.log(`\n${failed.length} failing check(s):`);
    for (const f of failed) console.log(`  - ${f.name}`);
    process.exitCode = 1;
  }
}

main().catch(err => {
  console.error('verify-live failed:', err);
  process.exit(1);
});
