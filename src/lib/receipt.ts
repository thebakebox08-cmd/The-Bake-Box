/**
 * Receipt formatting helpers for the thermal receipt modal and PNG export.
 * All strings use the design-system tokens from `bake-box-design-system`.
 */

/** Format a date/time for the receipt footer. */
export function formatDateTime(dateIso: string): string {
  const d = new Date(dateIso);
  return `${d.toLocaleDateString('en-IN', { weekday: 'short' })} ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Build the "Ref. Photo:" line when a photo was previewed. */
export function referencePhotoLine(hasPhoto: boolean): string | null {
  return hasPhoto ? 'Ref. Photo: Attach in WhatsApp' : null;
}

/** Build a dashed divider line using CSS (kept here for server-side generation if needed). */
export function dashedDivider(): string {
  return '────────────────────────────────────────';
}