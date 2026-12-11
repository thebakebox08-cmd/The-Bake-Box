/**
 * Minimal History-API router for the storefront.
 *
 * The site is a single Express-served document with two public route shapes:
 *   /                      -> home (hero + menu + studio + craft + faq)
 *   /products/<slug>       -> product detail (menu + studio + craft + faq below)
 *
 * Navigation happens through plain <a href="/..."> links; App.tsx installs one
 * delegated click listener that upgrades those links to SPA transitions, so the
 * markup stays fully crawlable without a router dependency.
 */

export type Route = { name: 'home' } | { name: 'product'; slug: string };

/** Convert a product name into a stable, readable URL slug. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Public URL path for a product (used for links, canonicals and sitemap). */
export function productPath(product: { name: string }): string {
  return `/products/${slugify(product.name)}`;
}

/** Parse a location pathname into a Route. Unknown paths resolve to home. */
export function parsePath(pathname: string): Route {
  const clean = decodeURIComponent(pathname || '/').split('?')[0].replace(/\/+$/, '');
  const match = /^\/products\/([a-z0-9-]+)$/i.exec(clean);
  if (match) return { name: 'product', slug: match[1].toLowerCase() };
  return { name: 'home' };
}
