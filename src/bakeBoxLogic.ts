import type {
  CartItem,
  CartItemDetails,
  CheckoutDetails,
  OrderPayload,
  Product,
} from './types/bakery';
import { BLUEPRINT_LIMITS } from './types/bakery';

export interface PriceOption {
  label: string;
  price: number;
}

export interface ProductItem {
  id: string;
  name: string;
  category: string;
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
  const appMeta = user.app_metadata ?? {};
  return appMeta.role === 'admin';
}

export function getStartingPrice(item: Pick<ProductItem, 'basePrice' | 'sizes'>): number {
  if (Array.isArray(item.sizes) && item.sizes.length > 0) {
    const prices = item.sizes.map((s) => Number(s.price) || 0);
    return Math.min(...prices);
  }
  return Number(item.basePrice) || 0;
}

export function getWeightLabel(item: Pick<ProductItem, 'sizes'>): string {
  const first = Array.isArray(item.sizes) ? item.sizes[0] : undefined;
  return first?.label ? String(first.label) : '';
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

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

export interface CartSelection {
  sizeIdx?: number;
  flavourIdx?: number;
  isEggless?: boolean;
  addonIndices?: number[];
  cakeMessage?: string;
}

/** Two lines of the same product with different options must not merge. */
export function cartKeyFor(productId: string, selection: CartSelection = {}): string {
  const addons = [...(selection.addonIndices ?? [])].sort((a, b) => a - b).join('.');
  return [
    productId,
    selection.sizeIdx ?? 0,
    selection.flavourIdx ?? 0,
    selection.isEggless ? 'e' : 'r',
    addons,
    (selection.cakeMessage ?? '').trim().slice(0, 60),
  ].join('|');
}

export function buildProductCartItem(
  product: Product,
  selection: CartSelection = {}
): CartItem {
  const sizeIdx = selection.sizeIdx ?? 0;
  const flavourIdx = selection.flavourIdx ?? 0;
  const isEggless = Boolean(selection.isEggless);
  const addonIndices = selection.addonIndices ?? [];

  const size = product.sizes?.[sizeIdx];
  const flavour = product.flavours?.[flavourIdx];
  const addons = addonIndices
    .map((idx) => product.addons?.[idx]?.label)
    .filter((label): label is string => Boolean(label));

  const customDetails: CartItemDetails = {
    size: size?.label,
    weight: size?.label,
    flavour: flavour?.label,
    eggless: product.egglessEnabled ? isEggless : false,
    toppings: addons.length > 0 ? addons : undefined,
    cakeMessage: selection.cakeMessage?.trim() || undefined,
  };

  const unitPrice = calculateItemTotal(
    product,
    sizeIdx,
    flavourIdx,
    isEggless,
    addonIndices
  );

  return {
    key: cartKeyFor(product.id, selection),
    productId: product.id,
    name: size?.label ? `${product.name} (${size.label})` : product.name,
    image: product.image,
    unitPrice,
    quantity: 1,
    customDetails,
  };
}

export function cartTotal(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
}

export function cartCount(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}

export function addCartItem(cart: CartItem[], item: CartItem): CartItem[] {
  const existing = cart.find((entry) => entry.key === item.key);
  if (!existing) return [...cart, item];
  return cart.map((entry) =>
    entry.key === item.key ? { ...entry, quantity: entry.quantity + item.quantity } : entry
  );
}

// ---------------------------------------------------------------------------
// Checkout validation and order payloads
// ---------------------------------------------------------------------------

export function todayIso(): string {
  return new Date().toISOString().split('T')[0];
}

export function minimumOrderDate(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + Math.max(0, offsetDays));
  return date.toISOString().split('T')[0];
}

export function isPhoneValid(phone: string): boolean {
  const trimmed = phone.trim();
  if (!/^[0-9+\s()-]+$/.test(trimmed)) return false;
  return trimmed.replace(/\D/g, '').length >= 7;
}

export function validateCheckout(
  details: CheckoutDetails,
  options: { minDate?: string; hasItems?: boolean } = {}
): string | null {
  const name = details.customerName.trim();
  if (name.length < 2) return 'Please enter your name (at least 2 characters).';
  if (name.length > BLUEPRINT_LIMITS.maxCustomerName) return 'Your name is too long.';
  if (!details.customerPhone.trim() || !isPhoneValid(details.customerPhone)) {
    return 'Please enter a valid phone number with at least 7 digits.';
  }
  if (details.customerPhone.trim().length > BLUEPRINT_LIMITS.maxCustomerPhone) {
    return 'That phone number is too long.';
  }
  if (options.hasItems === false) return 'Your box is empty. Add a bake first.';
  if (details.fulfillment === 'Local Delivery' && details.address.trim().length < 5) {
    return 'Please enter your local delivery address.';
  }
  if (details.address.trim().length > BLUEPRINT_LIMITS.maxAddress) {
    return 'That delivery address is too long.';
  }
  const minDate = options.minDate ?? todayIso();
  if (!details.requiredDate) return 'Please choose your preferred date.';
  if (details.requiredDate < minDate) {
    return 'Please choose a date on or after the earliest available date.';
  }
  if (details.notes.trim().length > BLUEPRINT_LIMITS.maxOrderNotes) {
    return 'Order notes are too long.';
  }
  return null;
}

export function generateOrderRef(): string {
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `BB-${Date.now().toString(36).toUpperCase()}${suffix}`;
}

export function buildOrderPayload(params: {
  cart: CartItem[];
  details: CheckoutDetails;
  type?: string;
  ref?: string;
}): OrderPayload {
  const items = params.cart.slice(0, BLUEPRINT_LIMITS.maxOrderItems).map((item) => ({
    name: item.name.slice(0, 160),
    quantity: Math.max(1, Math.min(99, Math.trunc(item.quantity))),
    unitPrice: Math.max(0, Number(item.unitPrice) || 0),
    customDetails: item.customDetails,
  }));

  const total = Math.min(
    BLUEPRINT_LIMITS.maxOrderTotal,
    items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  );

  const hasCustom = items.some((item) => Boolean(item.customDetails));

  return {
    ref: params.ref ?? generateOrderRef(),
    type:
      params.type ??
      (hasCustom ? 'Custom & Storefront' : 'Storefront Order'),
    customerName: params.details.customerName.trim().slice(0, BLUEPRINT_LIMITS.maxCustomerName),
    customerPhone: params.details.customerPhone.trim().slice(0, BLUEPRINT_LIMITS.maxCustomerPhone),
    fulfillment:
      params.details.fulfillment === 'Local Delivery' ? 'Local Delivery' : 'Store Pickup',
    address: params.details.address.trim().slice(0, BLUEPRINT_LIMITS.maxAddress),
    requiredDate: params.details.requiredDate.slice(0, 20),
    notes: params.details.notes.trim().slice(0, BLUEPRINT_LIMITS.maxOrderNotes),
    items,
    total,
  };
}

/** Builds the WhatsApp message body. Stays under the Worker's 2000-char cap. */
export function buildCartOrderMessage(
  order: OrderPayload,
  options: { bakeryName?: string; currencySymbol?: string } = {}
): string {
  const sym = options.currencySymbol || '₹';
  const money = (amount: number) => `${sym}${Number(amount || 0).toLocaleString('en-IN')}`;
  const lines = [
    `*NEW ORDER — ${options.bakeryName || 'THE BAKE BOX'}*`,
    `Order Ref: *#${order.ref}*`,
    `--------------------------------`,
    `*Customer:* ${order.customerName}`,
    `*Phone:* ${order.customerPhone}`,
    `*Fulfillment:* ${order.fulfillment}`,
  ];

  if (order.fulfillment === 'Local Delivery' && order.address) {
    lines.push(`*Delivery Address:* ${order.address}`);
  }
  if (order.requiredDate) lines.push(`*Required Date:* ${order.requiredDate}`);

  lines.push('--------------------------------', '*Order Items:*');

  order.items.forEach((item, idx) => {
    lines.push(
      `${idx + 1}. ${item.name} x ${item.quantity} — ${money(item.unitPrice * item.quantity)}`
    );
    const details = item.customDetails;
    if (details) {
      if (details.flavour) lines.push(`   • Flavour: ${details.flavour}`);
      if (details.weight || details.size) {
        lines.push(`   • Size/Weight: ${details.weight || details.size}`);
      }
      if (details.eggless !== undefined) {
        lines.push(`   • Eggless: ${details.eggless ? 'Yes (100% Eggless)' : 'No (Regular)'}`);
      }
      if (details.toppings && details.toppings.length > 0) {
        lines.push(`   • Toppings/Add-ons: ${details.toppings.join(', ')}`);
      }
      if (details.occasion) lines.push(`   • Occasion: ${details.occasion}`);
      if (details.cakeMessage) lines.push(`   • Message on Cake: "${details.cakeMessage}"`);
    }
  });

  if (order.notes) lines.push('--------------------------------', `*Special Notes:* ${order.notes}`);

  lines.push(
    '--------------------------------',
    `*Total Estimated Amount: ${money(order.total)}*`,
    '',
    'Please confirm availability and payment details. Thank you!'
  );

  return lines.join('\n').slice(0, 1950);
}

// ---------------------------------------------------------------------------
// WhatsApp handoff (POST only: customer details never enter a URL)
// ---------------------------------------------------------------------------

/**
 * Posts the inquiry to the worker so customer details never enter a URL.
 * A hidden form keeps the new-tab behaviour and the mobile WhatsApp redirect.
 * `order` is persisted server-side by the Worker with the service role key.
 */
function submitInquiry(
  message: string,
  order?: OrderPayload
): { ok: boolean; url: string } {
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

  if (order) {
    const orderInput = document.createElement('input');
    orderInput.type = 'hidden';
    orderInput.name = 'order';
    orderInput.value = JSON.stringify(order);
    form.appendChild(orderInput);
  }

  document.body.appendChild(form);
  form.submit();
  form.remove();

  return { ok: true, url: endpoint };
}

export async function openWhatsAppCartOrder(params: {
  order: OrderPayload;
  bakeryName?: string;
  currencySymbol?: string;
}): Promise<{ ok: boolean; url: string }> {
  const message = buildCartOrderMessage(params.order, {
    bakeryName: params.bakeryName,
    currencySymbol: params.currencySymbol,
  });
  return submitInquiry(message, params.order);
}

export async function openWhatsAppCustomCakeOrder(params: {
  order: OrderPayload;
  bakeryName?: string;
  currencySymbol?: string;
}): Promise<{ ok: boolean; url: string }> {
  return openWhatsAppCartOrder({ ...params, bakeryName: params.bakeryName });
}

/** Posts a plain inquiry (no order row) to the Worker's WhatsApp handoff. */
export function openWhatsAppMessage(message: string): { ok: boolean; url: string } {
  return submitInquiry(message.trim().slice(0, 1900));
}

/**
 * Opens the WhatsApp order redirect endpoint.
 * The server reads the whatsappNumber securely using the service role key
 * and redirects to https://wa.me/<number>?text=... (mobile) or shows a
 * handoff page with app/web buttons (desktop).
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
 * The server reads the whatsappNumber securely using the service role key.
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
