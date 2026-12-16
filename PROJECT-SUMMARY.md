# THE BAKE BOX — Project Summary

_Report date: 2026-12-16_

## Overview

THE BAKE BOX is a full-stack bakery storefront and admin portal for an artisanal bakery in Dibrugarh, Assam. Customers can browse products, customize cakes, place orders, and hand off WhatsApp messages. Admins can manage products, pricing, orders, and site settings.

- **Live URL:** https://the-bake-box.thebakebox08.workers.dev
- **Repository:** https://github.com/thebakebox08-cmd/The-Bake-Box
- **Current stable commit:** `7ceb24992aa9c2ff6ea6167d9ab02d6e3659c09c`
- **Rollback tag:** `stable-2026-12-16`
- **Deployed Worker version:** `7f51d65f-78b2-4e24-b799-4af3efd29397`

## Architecture

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4 |
| Hosting / edge | Cloudflare Worker `the-bake-box` + Workers Assets |
| Database / auth | Supabase Postgres, PostgREST, Supabase Auth, RLS |
| Image storage | Supabase Storage: public `product-images`, private `cake-reference-images` |
| Messaging | Manual WhatsApp handoff (`wa.me`) with server-side order capture |
| Local tooling | Node.js, `tsx`, `node:test`, Wrangler |

### Request flow

1. Browser loads the prerendered React app from Workers Assets.
2. Storefront reads public Supabase data through RLS-restricted anon access.
3. Admin actions use Supabase Auth with `app_metadata.role = "admin"`.
4. Orders post to the Worker, which sanitizes data and stores it in Supabase.
5. WhatsApp orders redirect to `wa.me` or WhatsApp Web using the current admin number.
6. Custom cake pictures upload to private Supabase Storage through the Worker.
7. Picture orders save the order, link the upload session to the order ref, and return a `wa.me` URL. The customer attaches the photo in WhatsApp.

## Core Features

- Homepage, menu, product search, category filters, eggless filter.
- Product customization with size, flavour, eggless option, toppings, and live pricing.
- Custom Cake Studio with live total calculation.
- Cart, pickup/delivery checkout, preferred date, and notes.
- WhatsApp order handoff with server-side order capture.
- Admin portal: dashboard, products, pricing, orders, and website settings.
- Product image uploads to Supabase Storage.
- SEO metadata, JSON-LD, sitemap, robots, and prerendered HTML.
- Mobile-friendly UI, keyboard focus states, ARIA labels, reduced-motion support.

## Custom Cake Picture Flow

- Upload limit: exactly `5_000_000` bytes.
- Accepted formats: JPEG, PNG, WebP after magic-byte validation.
- Storage: private Supabase bucket `cake-reference-images`, path prefix `cake-pictures/`.
- Metadata: `cake_picture_sessions` stores one active image per upload session and links the saved `order_ref` after handoff is prepared.
- Expiry: 24 hours from upload; the image stays in private Storage after handoff until expiry or cron cleanup.
- Handoff: `/api/cake-picture/send` returns a `wa.me` URL with the order caption plus an attach-photo note. The encoded text is capped at `1500` characters, with the note preserved at the end.
- UI: the handoff card prompts the customer to attach the photo in WhatsApp. "Start a new order" resets the form, picture state, and upload session.
- Failure: failed deletions enter `cake_picture_cleanup_queue` and are retried hourly.
- Cleanup: orphan cleanup scans only `cake-pictures/`; legacy `references/` objects are untouched.
- Recipient: read dynamically from `settings_store.whatsappNumber` on every handoff.
- Security: service-role key stays server-side; no public or signed Storage URL reaches the browser.

## Deployment Status

- Migration `cake_picture_storage` is applied.
- Migration `0006_cake_picture_order_link` is applied (version `20261216094050`).
- Local Worker and frontend changes are not committed or deployed.
- Bucket `cake-reference-images` is private, 5 MB max, JPEG/PNG/WebP.
- `cake_picture_sessions` and `cake_picture_cleanup_queue` have RLS enabled and service-role access only.
- No public Storage policy exists for `cake-reference-images`.
- R2 and Meta WhatsApp Cloud API code have been removed from the Worker and Wrangler config.
- Hourly cron at `15 * * * *` purges expired orders, pictures, and orphaned uploads.
- Daily keepalive cron at `0 6 * * *`.

## Important Constraints

- Keep the upload limit at `5_000_000` bytes and validate JPEG/PNG/WebP magic bytes.
- Keep the cake-reference bucket private. Never add public Storage policies.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser or logs.
- Never hardcode the bakery WhatsApp recipient in frontend or Worker code.
- Keep both image and no-image order flows reading `settings_store.whatsappNumber`.
- Keep the `wa.me` text cap at `1500` percent-encoded characters and preserve the attach-photo note.
- Keep automatic cleanup restricted to `cake-pictures/`; do not touch legacy `references/` objects without approval.
- Preserve the existing no-picture `onSendOrder(order)` flow.
- Order data is retained for 72 hours.

## Verification

```bash
node --test workerCakePicture.test.mjs
npx tsx --test src/bakeBoxLogic.test.ts src/lib/cakePicture.test.ts
npm run lint
npm run build
node --check worker.js
node --check workerCakePicture.js
```

Current results:

- Worker tests: **33 passed**
- Frontend logic tests: **19 passed**
- TypeScript lint: passed
- Production build and prerender: passed
- Worker syntax checks: passed

## Build And Deploy

```bash
npm install
npm run build
npx wrangler deploy
```

Required Worker secret:

- `SUPABASE_SERVICE_ROLE_KEY` (already configured)

No Meta WhatsApp secrets are required. Migration `0006_cake_picture_order_link` is already applied; no database step remains before deploy.

## Known Non-Blocking Issues

- Local changes are not committed or deployed.
- Product image and cake-reference buckets are separate; only cake-reference pictures expire automatically.
- The legacy `references/.emptyFolderPlaceholder` remains in the private bucket and is intentionally ignored.

## Repository Notes

- `README.md` contains full setup and feature documentation.
- `HANDOFF.md` contains the short operational handoff.
- `supabase/migrations/` contains the database schema history.
- `worker.js` owns routes, WhatsApp order handoff, orders, and cron.
- `workerCakePicture.js` owns private picture storage, delivery, and cleanup.
- `.env` is local and ignored; never commit environment files or secrets.
- `seo_after.png` is an ignored local audit artifact and should remain untouched.
