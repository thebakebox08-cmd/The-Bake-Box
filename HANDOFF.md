# Handoff
- Live URL: https://the-bake-box.thebakebox08.workers.dev
- Hosting: Cloudflare Worker + Workers Assets (`the-bake-box`).
- Data: Supabase Postgres and private Storage (`pkoroigwgsinhudghews`).
- Release: commit `4ff12ef`; Worker version `70f2f2c2-5fea-4972-8cfa-e23739ecdf2a`; rollback tag `stable-2026-12-17`.
- Build: `npm run build`.
- Deploy: `npx wrangler deploy` (only after approval).
- Verify: `npm run lint`; `npx tsx --test`; `node --test workerCakePicture.test.mjs`.

## Completed This Session
- Rebuilt Custom Cake builder UI with dynamic settings; preserved order payload, WhatsApp, and API wiring.
- Rebuilt thermal receipt and printer modal: stepped feed, serrated edge, replay, PNG export, reduced-motion support.
- Added standalone `/bill/:id` React view; Worker serves SPA shell for valid UUIDs with real 404/405 handling.
- Passed mobile `390×844`, desktop, production build, deploy, and live verification checks.

## Known Non-Blocking Issues
- Confirm remote migration `0007_order_receipt_flag.sql` is applied: `alter table public.orders add column if not exists "hasReferencePhoto" boolean not null default false;`
- `.gitignore` does not cover general `.env.*` variants or `*.log`; extend later if needed.
- Orders and cake pictures keep existing 72-hour and 24-hour cleanup windows.
