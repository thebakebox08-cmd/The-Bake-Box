/**
 * Prerender script for The Bake Box
 * 
 * 1. (Optional) Builds the app with VITE_PRERENDER=true (skips Firebase)
 * 2. Starts a local HTTP server to serve dist/
 * 3. Uses Playwright to render the page (waits for React to hydrate)
 * 4. Saves the rendered HTML back to dist/index.html
 * 
 * Run: node prerender.js [--skip-build]
 *   Without --skip-build: runs npm run build then renders
 *   With --skip-build: assumes dist/ already built; skips step 1
 * 
 * CI/build integration: "vite build && node prerender.js --skip-build"
 */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';
import serveHandler from 'serve-handler';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, 'dist');
const INDEX_HTML = path.resolve(DIST_DIR, 'index.html');
// Use port 0 for ephemeral OS-assigned port (avoids EADDRINUSE / conflicts)
const PORT = Number(process.env.PRERENDER_PORT) || 0;
let SERVER_PORT; // filled in after server.listen()

// Step 0: parse --skip-build flag
const SKIP_BUILD = process.argv.includes('--skip-build');

async function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      serveHandler(req, res, { public: DIST_DIR, cleanUrls: true }).catch(err => {
        console.error('Server error:', err);
        res.statusCode = 500;
        res.end('Internal Server Error');
      });
    });
    server.listen(PORT, () => {
      SERVER_PORT = server.address().port;
      resolve(server);
    });
    server.on('error', reject);
  });
}

async function main() {
  console.log(SKIP_BUILD
    ? '⏭️  Skipping build (--skip-build flag set)'
    : '🏗️  Building with VITE_PRERENDER=true...');

  // Step 1: Build with prerender flag (skip if --skip-build)
  if (!SKIP_BUILD) {
    execSync('npm run build', {
      cwd: __dirname,
      stdio: 'inherit',
      env: { ...process.env, VITE_PRERENDER: 'true' },
    });
  }

  console.log('🚀 Starting local HTTP server...');
  const server = await startServer();
  const BASE_URL = `http://localhost:${SERVER_PORT}`;
  console.log(`🌐 Server running at ${BASE_URL}`);
  
  try {
    console.log('🌐 Launching headless browser to render page...');
    
    // Step 2: Use Playwright to render the page
    const { chromium } = await import('playwright');
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    
    // Capture console messages
    page.on('console', msg => console.log(`[Browser Console] ${msg.type()}: ${msg.text()}`));
    page.on('pageerror', err => console.log(`[Browser Error] ${err.message}`));

    // Diagnostics: log every bad response and failed request so a blank render is never silent
    const badResponses = [];
    const failedRequests = [];
    page.on('response', res => {
      if (res.status() >= 400) {
        badResponses.push(`${res.status()} ${res.url()}`);
        console.error(`[HTTP ${res.status()}] ${res.url()}`);
      }
    });
    page.on('requestfailed', req => {
      const reason = req.failure()?.errorText || 'unknown';
      failedRequests.push(`${reason} ${req.url()}`);
      console.error(`[REQUEST FAILED] ${reason} ${req.url()}`);
    });

    // Navigate to the local server
    await page.goto(BASE_URL, { waitUntil: 'load', timeout: 60000 });
    
    // Wait for React to render - wait for #root to have children (content)
    await page.waitForFunction(
      () => {
        const root = document.getElementById('root');
        return root && root.children.length > 0;
      },
      { timeout: 30000 }
    );
    
    // Also wait for all images to load
    await page.evaluate(async () => {
      await Promise.all([...document.images].map(img => 
        img.complete ? Promise.resolve() : new Promise(r => { img.onload = img.onerror = r; })
      ));
    });
    
    // Give a bit more time for any async rendering
    await page.waitForTimeout(1000);
    
    const renderedHtml = await page.content();
    await browser.close();
    
    // Step 3: Fix canonical/og:url to the live deployed URL, then save atomically
    const liveDomain = 'https://the-bake-box.thebakebox08.workers.dev/';
    const fixedHtml = renderedHtml
      .replace(new RegExp(`http://localhost:${SERVER_PORT}/`, 'g'), liveDomain);

    const tmpHtml = `${INDEX_HTML}.tmp`;
    fs.writeFileSync(tmpHtml, fixedHtml);
    fs.renameSync(tmpHtml, INDEX_HTML);
    console.log('✅ Prerendered HTML saved to dist/index.html');

    // Step 4: Assert the artifact is usable. Fail loudly; never ship a blank page.
    const result = fs.readFileSync(INDEX_HTML, 'utf-8');
    const bodyText = (result.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .trim();
    const wordCount = bodyText.split(/\s+/).filter(w => w.length > 0).length;
    const checks = {
      'has <h1>': /<h1[^>]*>/.test(result),
      'visible words > 300': wordCount > 300,
      'contains "Home Delivery"': result.includes('Home Delivery'),
      'references /assets/index-': /\/assets\/index-/.test(result),
      'no localhost:': !result.includes('localhost:'),
      'no bad HTTP responses': badResponses.length === 0,
      'no failed requests': failedRequests.length === 0,
    };

    let failed = false;
    for (const [name, ok] of Object.entries(checks)) {
      console.log(`  ${ok ? '✅' : '❌'} ${name}`);
      if (!ok) failed = true;
    }
    console.log(`📊 Visible words: ${wordCount}, bytes: ${Buffer.byteLength(result)}`);

    if (failed) {
      const firstFailure = Object.entries(checks).find(([, ok]) => !ok)?.[0] || 'unknown';
      throw new Error(`Prerender output failed check: ${firstFailure}`);
    }

  } finally {
    server.close();
  }
}

main().catch(err => {
  console.error('❌ Prerender failed:', err);
  process.exit(1);
});