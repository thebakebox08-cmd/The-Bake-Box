# THE BAKE BOX — Security Audit Report

**Scope:** storefront, Cloudflare Worker, Supabase schema and RLS, admin panel, WhatsApp inquiry flow, headers, dependencies, public repository.
**Reference:** OWASP Top 10:2025.
**Method:** source review, configuration review, live header and endpoint checks, non-destructive authorization probes, `npm audit`.
**Date:** 2026-12-12
**Worker version:** 780b1d56-56d6-458a-8ef2-e48837825f0c

## Summary

| Severity | Found | Fixed in code | Requires owner action |
|---|---|---|---|
| Critical | 1 | Partial | Yes (key rotation) |
| High | 1 | Yes | No |
| Medium | 5 | 4 | 1 (MFA/expiry in dashboard) |
| Low | 6 | 4 | 2 (dashboard / decision) |

## Critical

### C1. Supabase service_role key in a public repository
**Status: mitigated in repo, rotation still required.**
- The key was committed in `cf6b984` inside `wrangler.jsonc` and the repository is public.
- Removed from `wrangler.jsonc`; the worker now reads it from a Cloudflare secret binding (`wrangler secret put SUPABASE_SERVICE_ROLE_KEY`).
- **The exposed key is still valid until rotated.** Rotate it in Supabase → Settings → API, then update the worker secret:
  `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY`
- Purge it from git history with `git filter-repo` after rotation.
- Treat the previously used Supabase personal access token and Cloudflare API token as compromised; revoke both.

## High

### H1. Reflected XSS in the WhatsApp handoff page
**Status: fixed and verified.**
- `worker.js` interpolated `messageText` into HTML unescaped and served the page with no CSP.
- Now every interpolated value passes `escapeHtml()`.
- The endpoint response carries `Content-Security-Policy: default-src 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`.
- Verified: `<script>alert(1)</script>` renders as text; CSP header present; no raw marker in the response.

## Medium

| ID | Finding | Status |
|---|---|---|
| M1 | Admin gate mismatch: UI used `app_metadata.role`, RLS used email | **Fixed.** Policies now require `app_metadata.role = 'admin'`; the only user account is confirmed with role `admin`. |
| M2 | Customer name/phone/notes sent in GET query strings | **Fixed.** The endpoint accepts POST only; the client submits a hidden form. Old GET links return 405. |
| M3 | No rate limiting on the inquiry endpoint | **Fixed (partial).** Per-isolate limit of 12 requests/minute per IP plus a 2000-character cap; verified 429 after the 12th. Zone-level Cloudflare rate limiting is still recommended. |
| M4 | CSP allowed `unsafe-inline` scripts; no COOP/CORP | **Fixed.** `script-src 'self'`; added COOP, CORP, `form-action`, `upgrade-insecure-requests`. No CSP violations in the browser console. |
| M5 | Admin sessions in localStorage, no MFA, default expiry | **Owner action.** Enable MFA and shorter JWT expiry in Supabase Auth. |

## Low

| ID | Finding | Status |
|---|---|---|
| L1 | `whatsappNumber` readable by anon REST | **Fixed.** Column-level grant removed; anon now returns 401 `42501`. Public settings still load (200). |
| L2 | Plain HTTP served 200 | **Fixed.** Worker returns 308 to HTTPS; verified. |
| L3 | Worker pages clickjackable | **Fixed.** `X-Frame-Options: DENY` and `frame-ancestors 'none'`. |
| L4 | `window.open` without `noopener` | **Fixed.** Replaced by form POST; worker page uses COOP `same-origin`. |
| L5 | No monitoring/backup documentation | **Open.** Enable Workers Logs; document restore; consider a plan with PITR. |
| L6 | Placeholder phone number on handoff page | **Fixed.** Removed. |

## Database hardening applied

- `revoke all on settings_store from anon`; anon keeps column-level `select` on display settings only.
- `revoke insert, update, delete on products/settings_* from anon`.
- `revoke truncate, references, trigger` from `anon` and `authenticated`.
- Admin write policies now require `app_metadata.role = 'admin'`.
- Migration recorded at `supabase/migrations/0003_security_hardening.sql`.

## Verification results

| Check | Result |
|---|---|
| SQL injection | Passed — PostgREST parameterized, no dynamic SQL |
| IDOR | Passed — no customer records or per-user endpoints |
| React XSS | Passed — no `dangerouslySetInnerHTML`/`innerHTML`/`eval` |
| Reflected XSS | Fixed — escaped, CSP enforced |
| Image upload | Passed — canvas re-encode to JPEG, 900 KB cap |
| Secrets in client bundle | Passed — 0 matches |
| `.env` in git | Passed — only `.env.example` tracked |
| Dependencies (`npm audit`) | Passed — 0 vulnerabilities, 402 packages |
| HTTPS / HSTS | Passed; HTTP now redirects 308 |
| CSP / headers | Passed on site and worker pages |
| Anon write attempts | Blocked by grants + RLS |
| Anon read of WhatsApp number | Blocked (401) |
| Service-role key | **Failed until rotated** |
| MFA / session expiry | Not tested — dashboard setting |
| Cloudflare WAF / bot rules | Not tested — dashboard setting |
| Backups / PITR / restore | Not tested — no procedure exists |
| Authenticated privilege tests | Not tested — no test accounts; single admin verified via Auth admin API |

## Remaining owner actions

1. Rotate the Supabase service_role key and update the worker secret.
2. Revoke the leaked Supabase PAT and Cloudflare API token.
3. Enable MFA and a shorter JWT expiry in Supabase Auth.
4. Turn on Cloudflare Always Use HTTPS and a zone rate-limit rule for `/api/*`.
5. Enable Workers Logs and write a restore procedure.
6. Decide whether history rewriting is required after rotation.

The site is materially safer, but it is **not** fully secure until item 1 is done. The exposed service_role key still grants full database access to anyone who read the repository.
