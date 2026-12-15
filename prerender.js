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
const PORT = Number(process.env.PRERENDER_PORT) || 34567;
const BASE_URL = `http://localhost:${PORT}`;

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
    server.listen(PORT, () => resolve(server));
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
    
    // Navigate to the local server
    await page.goto(BASE_URL, { waitUntil: 'load', timeout: 60000 });
    
    // Wait for React to render - wait for #root to have children (content)
    await page.waitForFunction(
      () => {
        const root = document.getElementById('root');
        return root && root.children.length > 0;
      },
      { timeout: 30000 }
    ).catch(() => {
      console.warn('⚠️  Timeout waiting for React to render, proceeding anyway...');
    });
    
    // Wait only for eager images. Offscreen lazy images may never start loading
    // during prerender, and waiting on them can hang indefinitely. Keep a
    // bounded cap so a stalled external image cannot block the build.
    await page.evaluate(async () => {
      const pending = [...document.images].filter(
        (img) => !img.complete && img.loading !== 'lazy'
      );
      await Promise.race([
        Promise.all(
          pending.map(
            (img) =>
              new Promise((resolve) => {
                img.addEventListener('load', resolve, { once: true });
                img.addEventListener('error', resolve, { once: true });
              })
          )
        ),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    });
    
    // Give a bit more time for any async rendering
    await page.waitForTimeout(1000);
    
    const renderedHtml = await page.content();
    await browser.close();
    
    // Step 3: Fix canonical/og:url to the live deployed URL, then save
    const liveDomain = 'https://the-bake-box.thebakebox08.workers.dev/';
    const fixedHtml = renderedHtml
      .replace(new RegExp(`http://localhost:${PORT}/`, 'g'), liveDomain);
    
    fs.writeFileSync(INDEX_HTML, fixedHtml);
    console.log('✅ Prerendered HTML saved to dist/index.html');
    
    // Verify the result
    const result = fs.readFileSync(INDEX_HTML, 'utf-8');
    const hasH1 = /<h1[^>]*>/.test(result);
    const wordCount = (result.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(w => w.length > 0).length;
    console.log(`📊 Verification: H1 present: ${hasH1}, Visible words: ~${wordCount}`);
    
  } finally {
    server.close();
  }
}

main().catch(err => {
  console.error('❌ Prerender failed:', err);
  process.exit(1);
});