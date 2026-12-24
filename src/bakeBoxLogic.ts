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

/** The single Gmail account allowed to access the admin panel. */
export const ALLOWED_ADMIN_EMAIL = 'thebakebox08@gmail.com';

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
  if (user.email.trim().toLowerCase() !== ALLOWED_ADMIN_EMAIL) return false;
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

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
export const DEFAULT_PREFERRED_TIME = '17:30';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function istDateParts(now: Date): { year: number; month: number; day: number; minutes: number } {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

function formatMinutesOfDay(minutes: number): string {
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

/** Today's calendar date in IST (Asia/Kolkata, UTC+05:30). */
export function todayIso(now = new Date()): string {
  const parts = istDateParts(now);
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/** Earliest order date in IST, offset by whole calendar days. */
export function minimumOrderDate(offsetDays = 0, now = new Date()): string {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  shifted.setUTCDate(shifted.getUTCDate() + Math.max(0, Math.trunc(offsetDays)));
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(
    shifted.getUTCDate()
  )}`;
}

export interface ParsedRequiredDateTime {
  dateIso: string;
  time24?: string;
}

/** Parse "YYYY-MM-DD" or "YYYY-MM-DD · h:mm AM/PM" (also accepts 24-hour times). */
export function parseRequiredDateTime(value: string): ParsedRequiredDateTime | null {
  const match = /^(\d{4}-\d{2}-\d{2})(?:\s*·\s*(.+))?$/.exec(value.trim());
  if (!match) return null;
  const dateIso = match[1];
  const [year, month, day] = dateIso.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const normalizedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    normalizedDate.getUTCFullYear() !== year ||
    normalizedDate.getUTCMonth() !== month - 1 ||
    normalizedDate.getUTCDate() !== day
  ) {
    return null;
  }
  const rawTime = match[2]?.trim();
  if (!rawTime) return { dateIso };

  const twelveHour = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(rawTime);
  if (twelveHour) {
    const hour12 = Number(twelveHour[1]);
    const minute = Number(twelveHour[2]);
    if (hour12 < 1 || hour12 > 12 || minute < 0 || minute > 59) return null;
    const period = twelveHour[3].toUpperCase();
    const hour24 = (hour12 % 12) + (period === 'PM' ? 12 : 0);
    return { dateIso, time24: `${pad2(hour24)}:${pad2(minute)}` };
  }

  const twentyFourHour = /^(\d{1,2}):(\d{2})$/.exec(rawTime);
  if (twentyFourHour) {
    const hour = Number(twentyFourHour[1]);
    const minute = Number(twentyFourHour[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return { dateIso, time24: `${pad2(hour)}:${pad2(minute)}` };
  }

  return null;
}

function requiredDateTimeToIstMs(dateIso: string, time24: string): number {
  const [year, month, day] = dateIso.split('-').map(Number);
  const [hour, minute] = time24.split(':').map(Number);
  return Date.UTC(year, month - 1, day, hour, minute) - IST_OFFSET_MS;
}

/** Validate a required date (and optional time) against IST "now" and earliest date. */
export function validateRequiredDateTime(
  value: string,
  options: { now?: Date; minDate?: string } = {}
): string | null {
  const now = options.now ?? new Date();
  const parsed = parseRequiredDateTime(value);
  if (!parsed) return 'Please choose a valid date and time.';

  const minDate = options.minDate ?? todayIso(now);
  if (parsed.dateIso < minDate) {
    return 'Please choose a date on or after the earliest available date.';
  }

  const today = todayIso(now);
  if (parsed.dateIso < today) {
    return 'Please choose a future date and time.';
  }
  if (parsed.dateIso === today && parsed.time24) {
    const targetMs = requiredDateTimeToIstMs(parsed.dateIso, parsed.time24);
    if (targetMs <= now.getTime()) {
      return 'Please choose a future pickup/delivery time.';
    }
  }
  return null;
}

/**
 * Default pickup/delivery slot: today at 5:30 PM IST when still ahead,
 * otherwise the next 15-minute future slot, or tomorrow at 5:30 PM.
 */
export function nextValidPreferredSlot(
  now = new Date(),
  minDate = todayIso(now)
): { date: string; time: string } {
  const today = todayIso(now);
  if (minDate > today) return { date: minDate, time: DEFAULT_PREFERRED_TIME };

  const parts = istDateParts(now);
  const [defaultHour, defaultMinute] = DEFAULT_PREFERRED_TIME.split(':').map(Number);
  const defaultMinutes = defaultHour * 60 + defaultMinute;
  if (defaultMinutes > parts.minutes) {
    return { date: today, time: DEFAULT_PREFERRED_TIME };
  }

  const nextSlot = (Math.floor(parts.minutes / 15) + 1) * 15;
  if (nextSlot < 24 * 60) {
    return { date: today, time: formatMinutesOfDay(nextSlot) };
  }
  return { date: minimumOrderDate(1, now), time: DEFAULT_PREFERRED_TIME };
}

export function isPhoneValid(phone: string): boolean {
  const trimmed = phone.trim();
  if (!/^[0-9+\s()-]+$/.test(trimmed)) return false;
  return trimmed.replace(/\D/g, '').length >= 7;
}

export function validateCheckout(
  details: CheckoutDetails,
  options: { minDate?: string; hasItems?: boolean; now?: Date } = {}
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
  if (details.fulfillment === 'Home Delivery' && details.address.trim().length < 5) {
    return 'Please enter your home delivery address.';
  }
  if (details.address.trim().length > BLUEPRINT_LIMITS.maxAddress) {
    return 'That delivery address is too long.';
  }
  if (!details.requiredDate) return 'Please choose your preferred date.';
  const dateTimeError = validateRequiredDateTime(details.requiredDate, {
    now: options.now,
    minDate: options.minDate,
  });
  if (dateTimeError) return dateTimeError;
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
  hasReferencePhoto?: boolean;
  uploadSessionId?: string;
}): OrderPayload {
  const items = params.cart.slice(0, BLUEPRINT_LIMITS.maxOrderItems).map((item) => ({
    name: item.name.slice(0, 160),
    quantity: Math.max(1, Math.min(99, Math.trunc(item.quantity))),
    unitPrice: Math.max(0, Number(item.unitPrice) || 0),
    customDetails: item.customDetails,
  }));

  const fulfillment =
    params.details.fulfillment === 'Home Delivery' ? 'Home Delivery' : 'Store Pickup';
  const delivery_lat =
    fulfillment === 'Home Delivery' &&
    typeof params.details.delivery_lat === 'number' &&
    Number.isFinite(params.details.delivery_lat)
      ? params.details.delivery_lat
      : null;
  const delivery_lng =
    fulfillment === 'Home Delivery' &&
    typeof params.details.delivery_lng === 'number' &&
    Number.isFinite(params.details.delivery_lng)
      ? params.details.delivery_lng
      : null;
  const delivery_distance_km =
    fulfillment === 'Home Delivery' &&
    typeof params.details.delivery_distance_km === 'number' &&
    Number.isFinite(params.details.delivery_distance_km) &&
    params.details.delivery_distance_km >= 0
      ? Number(params.details.delivery_distance_km.toFixed(2))
      : null;
  const delivery_fee =
    fulfillment === 'Home Delivery' &&
    Number.isFinite(Number(params.details.delivery_fee)) &&
    Number(params.details.delivery_fee) > 0
      ? Math.round(Number(params.details.delivery_fee))
      : 0;

  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const total = Math.min(BLUEPRINT_LIMITS.maxOrderTotal, subtotal + delivery_fee);

  const hasCustom = items.some((item) => Boolean(item.customDetails));

  return {
    ref: params.ref ?? generateOrderRef(),
    type:
      params.type ??
      (hasCustom ? 'Custom & Storefront' : 'Storefront Order'),
    customerName: params.details.customerName.trim().slice(0, BLUEPRINT_LIMITS.maxCustomerName),
    customerPhone: params.details.customerPhone.trim().slice(0, BLUEPRINT_LIMITS.maxCustomerPhone),
    fulfillment,
    address: params.details.address.trim().slice(0, BLUEPRINT_LIMITS.maxAddress),
    requiredDate: params.details.requiredDate.slice(0, 32),
    notes: params.details.notes.trim().slice(0, BLUEPRINT_LIMITS.maxOrderNotes),
    items,
    total,
    delivery_lat,
    delivery_lng,
    delivery_distance_km,
    delivery_fee,
    hasReferencePhoto: params.hasReferencePhoto,
    uploadSessionId: params.uploadSessionId,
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
    `--------------------------------`,
    `*Customer:* ${order.customerName}`,
    `*Phone:* ${order.customerPhone}`,
    `*Fulfillment:* ${order.fulfillment}`,
  ];

  if (order.fulfillment === 'Home Delivery' && order.address) {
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
      if (details.customTopping) {
        lines.push(`   • Custom Topping: ${details.customTopping}`);
      }
      if (details.occasion) lines.push(`   • Occasion: ${details.occasion}`);
      if (details.cakeMessage) lines.push(`   • Message on Cake: "${details.cakeMessage}"`);
    }
  });

  if (order.notes) lines.push('--------------------------------', `*Special Notes:* ${order.notes}`);

  if (order.fulfillment === 'Home Delivery' && (order.delivery_fee ?? 0) > 0) {
    lines.push('--------------------------------', `*Delivery Fee:* ${money(order.delivery_fee ?? 0)}`);
  }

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

/** Posts a plain inquiry (no order row) to the Worker's WhatsApp handoff. */
export function openWhatsAppMessage(message: string): { ok: boolean; url: string } {
  return submitInquiry(message.trim().slice(0, 1900));
}



export function formatPreferredTime12h(time24: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time24.trim());
  if (!m) return '';
  const h = Number(m[1]);
  const min = m[2];
  if (!Number.isFinite(h) || h < 0 || h > 23) return '';
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${min} ${suffix}`;
}

export interface SavedAddress {
  id: string;
  label?: string;
  address: string;
  landmark: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
  deliveryFee: number;
  recipientName?: string;
  recipientPhone?: string;
}

export interface SharedCustomerDetails {
  customerName: string;
  customerPhone: string;
  fulfillment: string;
  address: string;
  requiredDate: string;
  notes: string;
  deliveryLat: number | null;
  deliveryLng: number | null;
  deliveryDistanceKm: number | null;
  deliveryEstimated: boolean;
  deliveryFee: number;
  locationConfirmed: boolean;
  confirmedAddress: string;
  confirmedLandmark: string;
  savedAddresses?: SavedAddress[];
  selectedAddressId?: string;
}
