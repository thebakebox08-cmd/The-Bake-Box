# THE BAKE BOX — Artisanal Bakery Storefront & Baker Admin

Full-stack storefront and admin portal for **THE BAKE BOX**, an artisanal bakery in Dibrugarh, Assam. Built with React, TypeScript, Vite, Tailwind CSS, Supabase, and Cloudflare Workers.

## Features

- **Homepage**: Hero section with hero cake, "Why Choose Us" category carousel, weekend offer strip, popular bakes, and craft section.
- **Menu Page**: Category-filtered product grid (Signature Cakes, Dessert Boxes, Fresh Pastries), search, eggless filter, and "No matching bakes found" empty state.
- **Product Cards**: Add-to-cart with size, flavour, eggless, and add-on selection; live price calculation; out-of-stock states.
- **Custom Cake Studio**: Bespoke cake builder with size, flavour, toppings, eggless option, cake message, and live total calculation.
- **Order Checkout**: Store pickup / local delivery, customer details, preferred date, notes, and WhatsApp order handoff.
- **WhatsApp Ordering**: Server-side order capture via Cloudflare Worker; order stored in Supabase `orders` table (72-hour expiry, auto-purged by cron).
- **Baker Admin Portal**: Role-based admin access (`app_metadata.role = "admin"`) with tabs: Dashboard, Products & Menu, Cake Pricing, Orders, Website Settings.
- **Admin CRUD**: Create, edit, delete products and categories; toggle stock/visibility; upload product images to Supabase Storage; edit custom cake pricing (flavours, sizes, toppings, eggless); edit store settings including WhatsApp number, Instagram, Facebook.
- **SEO**: Schema.org Bakery + Organization JSON-LD, OpenGraph/Twitter cards, canonical URL, sitemap.xml, robots.txt, Prerender SPA snapshot.
- **Accessibility**: Focus-visible focus rings, 36×36 tap targets, ARIA labels, semantic HTML, reduced-motion support.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, Motion
- **Backend**: Cloudflare Workers (`worker.js`) — WhatsApp order endpoint, Supabase keepalive cron, order purge cron
- **Database & Auth**: Supabase (PostgREST + Auth), Row Level Security on all tables
- **Image Storage**: Supabase Storage (`product-images` bucket)
- **Testing**: `tsx`, `node:test` via `bakeBoxLogic.test.ts`
- **Deployment**: Cloudflare Workers via Wrangler

## Prerequisites

- Node.js 22+
- A Supabase project with the `products`, `categories`, `orders`, `settings_store`, and `settings_customstudio` tables (see `supabase/migrations/`)
- A Supabase service role key (for the Worker's server-side operations)
- A Cloudflare account for Wrangler deployment

## Environment Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your environment variables in `.env`:
   - `VITE_PUBLIC_SUPABASE_URL`: Your Supabase project URL
   - `VITE_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: Your Supabase anon/public key
3. Set the Supabase service role key as a Cloudflare Worker secret:
   ```bash
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   ```

## Database Migration

Run `supabase/migrations/0004_site_content_and_orders.sql` in the Supabase SQL Editor to create the `categories` and `orders` tables, add columns to `settings_store` and `settings_customstudio`, rename legacy product categories, and configure Row Level Security policies.

## Local Development

Install dependencies and start the development server on port `3000`:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Testing & Verification

Run unit tests and TypeScript checks:

```bash
npx tsx --test src/bakeBoxLogic.test.ts
npx tsc --noEmit
```

## Production Build & Deploy

Build the frontend (including prerendered static HTML snapshot) and deploy to Cloudflare Workers:

```bash
npm run build
npx wrangler deploy
```

## Security

- All database access is protected by Row Level Security policies keyed on `auth.metadata.role = 'admin'`.
- The Supabase service role key is stored as a Cloudflare Worker secret (never in the repo).
- The WhatsApp order endpoint validates and sanitizes all input server-side; prices are recomputed from trusted product data, never trusted from the client.
- Anonymous users can only read public display settings; write access is admin-only.
- Order data is retained for 72 hours and purged automatically by a Worker cron.

## Project Structure

```
src/
  App.tsx                  # App shell, routing, cart state, auth state
  supabase.ts              # Supabase client configuration
  bakeBoxLogic.ts          # Business logic: cart, order payload, WhatsApp messages, admin auth
  types/bakery.ts          # TypeScript type definitions
  lib/adminApi.ts          # Supabase CRUD operations (admin-gated)
  lib/resizeImage.ts       # Image compression and upload to Supabase Storage
  lib/socialLinks.ts       # Instagram/Facebook URL normalization
  components/              # React components
    HomePage.tsx           # Hero, Why Choose Us, offer strip, popular bakes
    MenuPage.tsx           # Category-filtered product grid, search
    ProductCard.tsx        # Product card with add-to-cart
    ItemCustomizationSheet.tsx # Per-item customization sheet
    CustomCakePage.tsx     # Custom cake builder
    CartDrawer.tsx         # Cart drawer with checkout form
    OrderConfirmation.tsx  # Order confirmation dialog
    RequestWhatsAppButton.tsx # WhatsApp inquiry button
    AboutContactPage.tsx   # About, contact, hours, location
    CraftAndFooter.tsx     # Craft section, FAQ, footer
    admin/                 # Admin panel (auth-gated)
      AdminPanel.tsx       # Admin shell with tab routing
      AdminLogin.tsx       # Admin login (Supabase Auth)
      DashboardView.tsx    # Dashboard KPIs and recent orders
      ProductsView.tsx     # Product CRUD
      PricingView.tsx      # Custom cake pricing editor
      OrdersView.tsx       # Order management
      SettingsView.tsx     # Website settings editor
  data/defaults.ts         # Default store settings and seed data
```

## License

MIT