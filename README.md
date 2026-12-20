# THE BAKE BOX

Storefront and baker admin portal for **THE BAKE BOX**, an artisanal bakery in Dibrugarh, Assam. Customers browse the menu, build custom cakes, pick a delivery pin on an Ola Maps + MapLibre map, and send orders to WhatsApp. Orders are captured in Supabase, with printable thermal receipts and an admin portal for day-to-day operations.

**Live site:** https://the-bake-box.thebakebox08.workers.dev

## Key Features

- **Storefront**: Home (`/`), Menu (`/menu`), Custom Cake Studio (`/custom`), and About/Contact (`/info`).
- **Menu & cart**: Category filters, search, eggless filter, product customization (size, flavour, eggless, toppings), live pricing, and stock states.
- **Custom Cake Studio**: Size, flavour, toppings, eggless option, cake message, reference photo upload (JPEG/PNG/WebP up to 5 MB), and live total.
- **Delivery map**: Ola Maps vector tiles styled and proxied through the Worker, rendered with MapLibre GL JS. Includes address search, Google Maps/Plus Code/lat-lng paste, GPS accuracy chip, reverse geocoding, and driving-distance/fee lookup.
- **WhatsApp order handoff**: Server-side order capture at `/api/whatsapp-order`, then handoff to `wa.me` with the current store WhatsApp number.
- **Thermal receipts**: On-screen thermal receipt with printer feed animation, PNG export/copy, `/bill/:orderId` and `/b/:orderRef` standalone bill pages, copyable delivery address/coordinates, and optional reference photo.
- **Admin portal (`/admin`)**: Supabase Auth with `app_metadata.role = "admin"`. Dashboard, product CRUD with image upload, cake pricing, order management (status, soft delete, customer data export/delete), and store settings.
- **Retention & cleanup**: Cron triggers keep Supabase awake, purge orders and customer data after 72 hours, and expire cake pictures after 24 hours.
- **SEO & accessibility**: JSON-LD (`Bakery`/`Organization`), OpenGraph/Twitter meta, sitemap, robots, `llms.txt`, prerendered HTML, focus states, ARIA labels, and reduced-motion support.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, Motion |
| Maps | Ola Maps (vector tiles, places, reverse geocode, directions) via MapLibre GL JS |
| Edge / hosting | Cloudflare Workers + Workers Assets (`wrangler.jsonc`, `worker.js`) |
| Database & auth | Supabase Postgres, PostgREST, Supabase Auth, Row Level Security |
| Storage | Supabase Storage (`product-images`, private `cake-reference-images`) |
| PDF/image & export | `modern-screenshot`, browser Clipboard API |
| Tests | `tsx` + `node:test` (`src/*.test.ts`, `src/lib/*.test.ts`, `worker*.test.mjs`) |
| Deploy | Wrangler |

### Architecture

- `worker.js` serves the built SPA from the `ASSETS` binding, enforces security headers and HTTPS, and exposes Worker API routes under `/api/*` (orders, WhatsApp handoff, cake-picture upload/send, Ola Maps style/proxy, geocoding, routing/distance, map URL resolution, admin storage/customer-data tools).
- Static assets are built with `npm run build` (Vite + `prerender.js`) and deployed with `npx wrangler deploy`.
- Ola Maps requests are proxied through the Worker so `OLA_MAPS_API_KEY` never reaches the browser.
- Admin routes verify the Supabase JWT and require the `admin` role claim.

## Environment Variables

### Client (`.env`, copy from `.env.example`)

| Variable | Purpose |
| --- | --- |
| `VITE_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `VITE_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable/anon key |
| `VITE_PRERENDER` | Optional; set to `true` only for the prerender step |

### Worker bindings & secrets

Configured in `wrangler.jsonc` or via `npx wrangler secret put`:

- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` — Worker vars in `wrangler.jsonc`
- `SUPABASE_SERVICE_ROLE_KEY` — secret; server-side Supabase operations
- `OLA_MAPS_API_KEY` — secret; Ola Maps style, tiles proxy, search, reverse geocode, directions
- `SITE_URL` — optional canonical site origin

## Local Development

Requires Node.js 22+.

```bash
npm install
cp .env.example .env
npm run dev        # Express dev server on http://localhost:3000
```

Other scripts:

```bash
npm run lint       # tsc --noEmit
npm test           # tsx --test src/*.test.ts src/lib/*.test.ts
node --test workerCakePicture.test.mjs workerOrders.test.mjs
npm run build      # vite build + prerender static HTML
npx wrangler deploy
```

## Project Structure

```text
worker.js                     # Cloudflare Worker: API routes, Ola proxy, orders, crons, SPA routing
workerCakePicture.js          # Cake picture upload/handoff/cleanup helpers
workerCakePicture.test.mjs    # Worker cake-picture tests
workerOrders.test.mjs         # Worker order tests
wrangler.jsonc                # Workers config, assets, vars, cron triggers
prerender.js                  # Static HTML snapshot for SEO
src/
  App.tsx                     # App shell, routes, cart, auth, storefront
  index.css                   # Tailwind theme, map control styling, receipt animations
  supabase.ts                 # Supabase client
  bakeBoxLogic.ts             # Cart, order payload, WhatsApp message, admin helpers
  components/
    HomePage.tsx, MenuPage.tsx, CustomCakePage.tsx, AboutContactPage.tsx
    LocationPicker.tsx        # MapLibre + Ola Maps picker (search, paste, GPS, pins)
    CartDrawer.tsx, OrderConfirmation.tsx, ItemCustomizationSheet.tsx
    ThermalReceipt.tsx, ThermalPrinterFeed.tsx, ReceiptPrinterModal.tsx
    RequestWhatsAppButton.tsx, ProductCard.tsx, CategoryShelf.tsx
    admin/                    # /admin views: dashboard, products, pricing, orders, settings
  lib/                        # delivery, orders, receipt, cake picture, admin API, zip export, printer sound
  data/defaults.ts            # Default store settings and seed data
  types/bakery.ts             # Shared TypeScript types
supabase/migrations/          # SQL migrations 0001–0012 (schema, RLS, storage, delivery rates)
public/                       # robots.txt, sitemap.xml, llms.txt, manifest, icons
docs/superpowers/plans/       # Historical implementation plan
```

## Security

- Row Level Security protects all Supabase tables; admin writes require `auth.jwt() -> app_metadata ->> role = 'admin'`.
- Service role and Ola Maps API keys stay server-side in Cloudflare Worker secrets.
- Order endpoints validate and bound inputs; totals are recomputed from trusted product data.
- Worker responses include CSP, `X-Frame-Options`, `X-Content-Type-Options`, and referrer/permissions policies.
- Orders/customer data are purged after 72 hours; cake pictures expire after 24 hours.
