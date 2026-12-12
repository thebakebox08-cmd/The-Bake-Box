/**
 * Prerender script for The Bake Box
 * 
 * 1. Builds the app with VITE_PRERENDER=true (skips Firebase)
 * 2. Starts a local HTTP server to serve dist/
 * 3. Uses Playwright to render the page (waits for React to hydrate)
 * 4. Saves the rendered HTML back to dist/index.html
 * 
 * Run: node prerender.js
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
const PORT = 34567;
const BASE_URL = `http://localhost:${PORT}`;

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
  console.log('🏗️  Building with VITE_PRERENDER=true...');
  
  // Step 1: Build with prerender flag
  execSync('npm run build', {
    cwd: __dirname,
    stdio: 'inherit',
    env: { ...process.env, VITE_PRERENDER: 'true' },
  });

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
    
    // Step 3: Fix canonical/og:url to production domain, then save
    const productionDomain = 'https://www.thebakebox.com/';
    const fixedHtml = renderedHtml
      .replace(/http:\/\/localhost:34567\//g, productionDomain);
    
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