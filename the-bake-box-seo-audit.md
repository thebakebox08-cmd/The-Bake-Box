# THE BAKE BOX — SEO Audit (post-fix)

**URL:** https://the-bake-box.thebakebox08.workers.dev/
**Service area:** Borborua, near Dristi Opticals, Dibrugarh, Assam 786007
**Google Business Profile:** exists (claimed)
**Audit date:** 2026-12-12
**Worker version:** 5b376e43-b7f2-428d-a316-b4e9a94abeaf

## Health score: 78 / 100 (was 52)

The site now serves real HTML content, a valid local business entity, real 404s and
a crawler-readable summary. The remaining gap is mostly off-site (Google Business
Profile, reviews) and analytics, not markup.

## Verified in production

| Check | Result |
|---|---|
| Static HTML body | 763 words, 1 H1, 5 H2 baked in at build time |
| Title | Custom Cakes & Birthday Cakes in Dibrugarh \| THE BAKE BOX (56 chars) |
| Meta description | 154 chars, city included |
| Canonical | https://the-bake-box.thebakebox08.workers.dev/ |
| lang | `en-IN` |
| Bakery schema | address, geo, telephone, openingHours, areaServed, hasMap, logo, 5 offers |
| Organization schema | present with contactPoint |
| FAQPage schema | 5 questions, matching visible FAQ |
| Visible FAQ | 5 items under `#faq` |
| Visible NAP | address + hours + WhatsApp under `#contact` and footer |
| Privacy / Terms | present in footer |
| Unknown URLs | 404 (`/menu`, random paths) |
| llms.txt | 200, real text/plain |
| sitemap.xml | 1 URL + 5 image entries, lastmod 2026-12-12 |
| robots.txt | allows all, sitemap declared |
| Image dimensions | 7/7 `<img>` have width/height |
| og:image | 81 KB WebP (was 710 KB JPG) |
| Manifest + apple-touch-icon | present |
| Mobile WhatsApp handoff | 302 to `wa.me` (iPhone and `?target=app`) |
| Horizontal overflow | 0 at 390 px |

## Still failing

### High

1. **Google Search Console not verified.** No verification meta tag or file. Without
   it you cannot submit the sitemap, request indexing, or see queries.
2. **GA4 not installed.** No gtag, no dataLayer. Zero conversion tracking for
   WhatsApp clicks.
3. **GBP not linked to the site.** No `sameAs` profile URL, no Maps embed, no
   review widget. The entity exists but the site and profile are not connected.
4. **No reviews on site.** Bakery local rankings lean on review count and recency.

### Medium

5. **Single indexable URL.** Menu, Custom Studio, Craft, FAQ, Contact are hash
   anchors. They share one title and one description. If you want to rank for
   separate clusters ("custom cakes", "eggless cakes", "cake delivery"), they need
   real routes.
6. **Core Web Vitals unmeasured.** PSI quota blocked the field run. Bundle is
   501 KB raw / 142 KB gzip. Mobile FCP was ~2.5 s before prerender; re-measure now.
7. **Icon-only tap targets.** 18 controls are under 44 px, mostly header icon
   buttons and small chips. Text links and FAQ rows were raised to 44 px.
8. **No `sameAs` social profiles.** Add Instagram/Facebook URLs once confirmed.

## What changed in code

- `index.html`: city-qualified title/description/OG/Twitter, `en-IN`, address, geo,
  telephone, areaServed, hasMap, Organization and FAQPage JSON-LD, manifest and
  apple-touch-icon links.
- `src/components/HeroBento.tsx`: city in eyebrow and hero paragraph.
- `src/components/CraftAndFooter.tsx`: FAQ section, contact section with NAP,
  privacy and terms, footer NAP, 44 px nav targets.
- `src/components/ProductImage.tsx`: intrinsic `width`/`height` on every image.
- `src/components/SmartMenuSection.tsx`, `src/components/Navbar.tsx`: larger chips,
  12 px minimum label text.
- `public/llms.txt`, `public/site.webmanifest`, `public/apple-touch-icon.png`: new.
- `public/sitemap.xml`: image entries, refreshed lastmod.
- `wrangler.jsonc`: `run_worker_first: true` so the worker's 404 logic actually runs.
- `prerender.js`: `PRERENDER_PORT` override so the build no longer collides with
  port 34567.

## Next actions, in order

1. Add the GSC verification token and submit `sitemap.xml`.
2. Create a GA4 property and add the tag (or a lightweight alternative).
3. In GBP: set the website to the live URL, add the Dibrugarh address and hours,
   upload the 5 product photos, start collecting reviews.
4. Add Instagram/Facebook URLs to `sameAs` once known.
5. Re-run PageSpeed after a day of traffic to capture LCP/INP/CLS.
6. Decide whether to split Menu, Custom Studio and FAQ into real routes.
