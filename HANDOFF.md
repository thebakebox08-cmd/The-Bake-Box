# Handoff
- Live URL: https://the-bake-box.thebakebox08.workers.dev
- Stack: Cloudflare Worker + Workers Assets (`the-bake-box`); Supabase Postgres and private Storage (`pkoroigwgsinhudghews`); manual WhatsApp handoff through `wa.me`. Meta Cloud API direct delivery is active when `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` are set, with `wa.me` fallback otherwise.
- Stack: Cloudflare Worker + Workers Assets (`the-bake-box`); Supabase Postgres and private Storage (`pkoroigwgsinhudghews`); manual WhatsApp handoff through `wa.me`.
- Deployment: commit `7ceb249`; Worker version `7f51d65f-78b2-4e24-b799-4af3efd29397`. Latest local changes are not committed or deployed.
- Database: migration `cake_picture_storage` is applied; bucket `cake-reference-images` is private, 5 MB max, JPEG/PNG/WebP; session/cleanup tables are service-role only.
- Database change: migration `0006_cake_picture_order_link` applied on 2026-12-16. `cake_picture_sessions` now has `order_ref`, `order_linked_at`, and a partial index on `order_ref`; RLS and service-role-only grants are unchanged.
- This change: picture orders save the order, link the upload session to the order ref, and return a `wa.me` URL with a capped caption and an attach-photo note. Meta Cloud API delivery and its two secrets are no longer used.
- UI: the handoff card prompts customers to attach the photo in WhatsApp, with an "Open WhatsApp & attach photo" link and a "Start a new order" reset.
- Open issue: none for picture handoff. The image stays in private Storage until the 24-hour expiry or hourly cron cleanup.
## Technical Constraints
- Keep upload limit exactly `5_000_000` bytes and validate JPEG/PNG/WebP magic bytes.
- Keep bucket private; service-role key stays server-side; never hardcode the WhatsApp recipient.
- Keep the `wa.me` text limit at `1500` percent-encoded characters and preserve the attach-photo note at the end.
- Image and no-image orders read the current `settings_store.whatsappNumber` on every request; keep existing no-picture `onSendOrder(order)` flow.
- Automatic cleanup scans only `cake-pictures/`; legacy `references/` objects remain untouched.
## Verification
- `node --test workerCakePicture.test.mjs` (33 tests)
- `npx tsx --test src/bakeBoxLogic.test.ts src/lib/cakePicture.test.ts` (19 tests)
- `npm run lint`
- `npm run build`
- `node --check worker.js` and `node --check workerCakePicture.js`
## Build And Deploy
- Build: `npm run build`; deploy only when approved: `npx wrangler deploy`
- Migration `0006_cake_picture_order_link` is applied; live orders link sessions without `cake_picture.handoff.link_failed`.
- Required Worker secret: `SUPABASE_SERVICE_ROLE_KEY`. No `WHATSAPP_PHONE_NUMBER_ID` or `WHATSAPP_ACCESS_TOKEN` secrets are required.
