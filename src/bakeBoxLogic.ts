export interface PriceOption {
  label: string;
  price: number;
}

export interface ProductItem {
  id: string;
  name: string;
  category: 'cakes' | 'boxes' | 'pastries';
  basePrice: number;
  egglessEnabled?: boolean;
  egglessPrice?: number;
  sizes?: PriceOption[];
  flavours?: PriceOption[];
  addons?: PriceOption[];
}

export interface FirebaseWebConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

export function isFirebaseConfigured(config: FirebaseWebConfig | null | undefined): boolean {
  return Boolean(
    config &&
      config.apiKey &&
      !config.apiKey.startsWith('YOUR_') &&
      config.projectId &&
      !config.projectId.startsWith('YOUR_')
  );
}

export function isAuthorizedAdminUid(
  user: { uid: string; isAnonymous?: boolean } | null | undefined,
  configuredAdminUid: string
): boolean {
  if (!user || user.isAnonymous) return false;
  if (configuredAdminUid && !configuredAdminUid.startsWith('YOUR_')) {
    return user.uid === configuredAdminUid;
  }
  return true;
}

export function isAuthorizedAdminUser(
  user: {
    uid?: string;
    id?: string;
    email?: string | null;
    emailVerified?: boolean;
    email_confirmed_at?: string | null;
    isAnonymous?: boolean;
    app_metadata?: Record<string, unknown>;
    user_metadata?: Record<string, unknown>;
  } | null | undefined
): boolean {
  if (!user || user.isAnonymous || !user.email) return false;
  // Firebase exposed `emailVerified`; Supabase exposes `email_confirmed_at`.
  const verified = user.emailVerified ?? Boolean(user.email_confirmed_at);
  if (!verified) return false;
  // Supabase JWT check: app_metadata.role === 'admin'
  const appMeta = user.app_metadata ?? user.user_metadata ?? {};
  return appMeta.role === 'admin';
}

export function getStartingPrice(item: Pick<ProductItem, 'basePrice' | 'sizes'>): number {
  if (Array.isArray(item.sizes) && item.sizes.length > 0) {
    const prices = item.sizes.map((s) => Number(s.price) || 0);
    return Math.min(...prices);
  }
  return Number(item.basePrice) || 0;
}

export function formatCurrency(amount: number, currencySymbol = '₹'): string {
  const sym = currencySymbol || '₹';
  return `${sym}${Number(amount || 0).toLocaleString('en-IN')}`;
}

export function calculateItemTotal(
  item: ProductItem,
  selectedSizeIdx: number,
  selectedFlavourIdx: number,
  isEgglessSelected: boolean,
  selectedAddonIndices: Iterable<number>
): number {
  let total = Number(item.basePrice) || 0;
  if (Array.isArray(item.sizes) && item.sizes[selectedSizeIdx]) {
    total = Number(item.sizes[selectedSizeIdx].price) || 0;
  }
  if (Array.isArray(item.flavours) && item.flavours[selectedFlavourIdx]) {
    total += Number(item.flavours[selectedFlavourIdx].price) || 0;
  }
  if (item.egglessEnabled && isEgglessSelected) {
    total += Number(item.egglessPrice) || 0;
  }
  if (Array.isArray(item.addons)) {
    for (const idx of selectedAddonIndices) {
      if (item.addons[idx]) {
        total += Number(item.addons[idx].price) || 0;
      }
    }
  }
  return total;
}

/**
 * Posts the inquiry to the worker so customer details never enter a URL.
 * A hidden form keeps the new-tab behaviour and the mobile WhatsApp redirect.
 */
function submitInquiry(message: string): { ok: boolean; url: string } {
  const endpoint = '/api/whatsapp-order';
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = endpoint;
  form.target = '_blank';
  form.style.display = 'none';

  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = 'text';
  input.value = message;
  form.appendChild(input);

  document.body.appendChild(form);
  form.submit();
  form.remove();

  return { ok: true, url: endpoint };
}

/**
 * Opens the WhatsApp order redirect endpoint.
 * The server reads the whatsappNumber securely using the service role key
 * and redirects to https://wa.me/<number>?text=... (mobile) or shows a
 * handoff page with app/web buttons (desktop).
 * Returns { ok, url } so callers can attach fallback UI.
 */
export async function openWhatsAppProductOrder(params: {
  currencySymbol: string;
  item: ProductItem;
  sizeLabel: string;
  flavourLabel: string;
  isEggless: boolean;
  addons: string[];
  messageNote?: string;
  totalPrice: number;
  customerName: string;
  customerPhone: string;
}): Promise<{ ok: boolean; url: string }> {
  const sym = params.currencySymbol || '₹';
  const formattedTotal = `${sym}${Number(params.totalPrice || 0).toLocaleString('en-IN')}`;
  const lines = [
    `Hello THE BAKE BOX! I'd like to place an order:`,
    `• Item: ${params.item.name}`,
    `• Size/Portion: ${params.sizeLabel}`,
    `• Flavour: ${params.flavourLabel}`,
    `• Eggless: ${params.isEggless ? 'Yes (100% Eggless)' : 'Regular'}`,
    params.addons.length ? `• Add-ons: ${params.addons.join(', ')}` : null,
    params.messageNote ? `• Cake Message: ${params.messageNote}` : null,
    `• Total Price: ${formattedTotal}`,
    `• Customer: ${params.customerName} (${params.customerPhone})`,
  ].filter(Boolean);

  return submitInquiry(lines.join('\n'));
}

/**
 * Opens the WhatsApp custom cake inquiry redirect endpoint.
 * The server reads the whatsappNumber securely using the service role key
 * and redirects to https://wa.me/<number>?text=... (mobile) or shows a
 * handoff page with app/web buttons (desktop).
 * Returns { ok, url } so callers can attach fallback UI.
 */
export async function openWhatsAppCustomCakeInquiry(params: {
  occasion: string;
  flavor: string;
  size: string;
  date: string;
  name: string;
  phone: string;
  notes?: string;
}): Promise<{ ok: boolean; url: string }> {
  const lines = [
    `Hello THE BAKE BOX! Custom Cake Inquiry:`,
    `• Occasion: ${params.occasion}`,
    `• Flavor: ${params.flavor}`,
    `• Size: ${params.size}`,
    `• Date Needed: ${params.date}`,
    `• Name: ${params.name}`,
    `• Phone: ${params.phone}`,
    params.notes ? `• Design Notes: ${params.notes}` : null,
  ].filter(Boolean);

  return submitInquiry(lines.join('\n'));
}

// Legacy aliases for backward compatibility (deprecated - use async versions above)
export function buildWhatsAppProductUrl(params: {
  whatsappNumber: string;
  currencySymbol: string;
  item: ProductItem;
  sizeLabel: string;
  flavourLabel: string;
  isEggless: boolean;
  addons: string[];
  messageNote?: string;
  totalPrice: number;
  customerName: string;
  customerPhone: string;
}): string {
  const sym = params.currencySymbol || '₹';
  const formattedTotal = `${sym}${Number(params.totalPrice || 0).toLocaleString('en-IN')}`;
  const lines = [
    `Hello THE BAKE BOX! I'd like to place an order:`,
    `• Item: ${params.item.name}`,
    `• Size/Portion: ${params.sizeLabel}`,
    `• Flavour: ${params.flavourLabel}`,
    `• Eggless: ${params.isEggless ? 'Yes (100% Eggless)' : 'Regular'}`,
    params.addons.length ? `• Add-ons: ${params.addons.join(', ')}` : null,
    params.messageNote ? `• Cake Message: ${params.messageNote}` : null,
    `• Total Price: ${formattedTotal}`,
    `• Customer: ${params.customerName} (${params.customerPhone})`,
  ].filter(Boolean);
  return `/api/whatsapp-order?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildWhatsAppCustomCakeUrl(params: {
  whatsappNumber: string;
  occasion: string;
  flavor: string;
  size: string;
  date: string;
  name: string;
  phone: string;
  notes?: string;
}): string {
  const lines = [
    `Hello THE BAKE BOX! Custom Cake Inquiry:`,
    `• Occasion: ${params.occasion}`,
    `• Flavor: ${params.flavor}`,
    `• Size: ${params.size}`,
    `• Date Needed: ${params.date}`,
    `• Name: ${params.name}`,
    `• Phone: ${params.phone}`,
    params.notes ? `• Design Notes: ${params.notes}` : null,
  ].filter(Boolean);
  return `/api/whatsapp-order?text=${encodeURIComponent(lines.join('\n'))}`;
}
