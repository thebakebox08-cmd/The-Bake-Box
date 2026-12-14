/**
 * Normalises Instagram and Facebook inputs for the storefront.
 * Accepts:
   - A complete URL (https://instagram.com/â€¦ or https://facebook.com/â€¦)
   - A bare username / page name (alphanumeric, dots, underscores)
   - Empty / invalid â†’ returns null
 * Returns a normalised absolute URL or null.
 */

export function normalizeInstagram(input: string): string | null {
  const v = input?.trim();
  if (!v) return null;
  if (/^https?:\/\/(www\.)?instagram\.com/i.test(v)) return v;
  if (/^[A-Za-z0-9._]+$/.test(v)) return `https://instagram.com/${v}`;
  return null;
}

export function normalizeFacebook(input: string): string | null {
  const v = input?.trim();
  if (!v) return null;
  if (/^https?:\/\/(www\.)?facebook\.com/i.test(v)) return v;
  if (/^[A-Za-z0-9.]+$/.test(v)) return `https://facebook.com/${v}`;
  return null;
}

export function formatSocialLink(
  normalized: string | null,
  platform: 'instagram' | 'facebook'
): string | null {
  if (!normalized) return null;
  return normalized; // already an absolute URL
}
