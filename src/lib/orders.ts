import { ORDER_STATUSES, type OrderStatus } from '../types/bakery';

/**
 * Order payload accepted / returned by the new /api/orders routes.
 * Only safe fields are stored / exposed — no customerName / phone / address / notes.
 */
export interface ReceiptOrder {
  /** Unique order ID assigned by Supabase. */
  id?: string;
  /** Human-friendly ref like BB-XXXX. */
  ref: string;
  /** ISO creation time. */
  createdAt: string;
  /** Current fulfilment status shown on the customer bill. */
  status: OrderStatus;
  /** Order type. */
  type?: string;
  /** Customer name. */
  customerName?: string;
  /** Fulfillment mode. */
  fulfillment: string;
  /** Delivery address (Home Delivery only). */
  address?: string;
  /** Required date if set. */
  requiredDate: string;
  /** Item summaries. */
  items: ReceiptOrderItem[];
  /** Total in rupees. */
  total: number;
  /** True if a reference picture was previewed locally. */
  hasReferencePhoto: boolean;
  /** Same-origin URL for the uploaded custom cake reference photo. */
  referencePhotoUrl?: string;
  /** Optional delivery coordinates and fee metadata (Home Delivery only). */
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  delivery_distance_km?: number | null;
  delivery_fee?: number;
}

export interface ReceiptOrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
  toppings?: string[];
  cakeMessage?: string;
}

/**
 * Parse and bound receipt items from an API response or stored order row.
 * Accepts an array or a JSON-encoded array and throws when no usable items exist.
 */
export function normalizeReceiptItems(rawItems: unknown): ReceiptOrderItem[] {
  let parsed = rawItems;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      throw new Error('Invalid receipt items');
    }
  }
  if (!Array.isArray(parsed)) throw new Error('Invalid receipt items');

  const items = parsed
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    )
    .map((item) => {
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      const quantity = Math.trunc(Number(item.quantity));
      const unitPrice = Number(item.unitPrice);
      const custom =
        item.customDetails && typeof item.customDetails === 'object' && !Array.isArray(item.customDetails)
          ? (item.customDetails as Record<string, unknown>)
          : null;
      const rawToppings = Array.isArray(item.toppings)
        ? item.toppings
        : Array.isArray(custom?.toppings)
          ? custom.toppings
          : [];
      const toppings = rawToppings
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim());
      const customTopping =
        typeof custom?.customTopping === 'string' ? custom.customTopping.trim() : '';
      if (customTopping) toppings.push(customTopping);
      const rawMsg =
        typeof item.cakeMessage === 'string'
          ? item.cakeMessage
          : typeof custom?.cakeMessage === 'string'
            ? custom.cakeMessage
            : '';
      const cakeMessage = rawMsg.trim() || undefined;
      return {
        name: name || 'Item',
        quantity: Number.isFinite(quantity) && quantity >= 1 ? Math.min(99, quantity) : 1,
        unitPrice: Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : 0,
        ...(toppings.length > 0 ? { toppings } : {}),
        ...(cakeMessage ? { cakeMessage } : {}),
      };
    });

  if (items.length === 0) throw new Error('Invalid receipt items');
  return items;
}

/** Map an API status value to a known ORDER_STATUSES entry, defaulting to Pending. */
export function normalizeReceiptStatus(raw: unknown): OrderStatus {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return ORDER_STATUSES.find((status) => status.toLowerCase() === value) ?? 'Pending';
}

/**
 * Normalize a POST/GET /api/orders response into a complete ReceiptOrder.
 * Accepts either the worker object or a raw Supabase row array, and guarantees
 * a non-empty ref, non-empty items, and a positive total.
 */
export function receiptOrderFromResponse(raw: unknown): ReceiptOrder {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new Error('Invalid order response');
  }
  const row = candidate as Record<string, unknown>;

  const ref = typeof row.ref === 'string' ? row.ref.trim() : '';
  if (!ref) throw new Error('Invalid order response: missing ref');

  const items = normalizeReceiptItems(row.items);
  const computedTotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const reportedTotal = Number(row.total);
  const total =
    Number.isFinite(reportedTotal) && reportedTotal > 0 ? reportedTotal : computedTotal;
  if (!(total > 0)) throw new Error('Invalid order response: missing total');

  const fulfillment = typeof row.fulfillment === 'string' ? row.fulfillment.trim() : '';
  const createdAt =
    typeof row.createdAt === 'string' && row.createdAt
      ? row.createdAt
      : new Date().toISOString();

  const referencePhotoUrl =
    typeof row.referencePhotoUrl === 'string' && row.referencePhotoUrl.startsWith('/')
      ? row.referencePhotoUrl
      : undefined;

  const customerName =
    typeof row.customerName === 'string' && row.customerName.trim()
      ? row.customerName.trim()
      : undefined;
  const address =
    (fulfillment || 'Store Pickup') === 'Home Delivery' &&
    typeof row.address === 'string' &&
    row.address.trim()
      ? row.address.trim()
      : undefined;

  return {
    id: typeof row.id === 'string' && row.id ? row.id : undefined,
    ref,
    createdAt,
    status: normalizeReceiptStatus(row.status),
    type: typeof row.type === 'string' && row.type ? row.type : undefined,
    customerName,
    fulfillment: fulfillment || 'Store Pickup',
    address,
    requiredDate: typeof row.requiredDate === 'string' ? row.requiredDate : '',
    items,
    total,
    hasReferencePhoto: row.hasReferencePhoto === true || Boolean(referencePhotoUrl),
    referencePhotoUrl,
    delivery_lat: row.delivery_lat != null && Number.isFinite(Number(row.delivery_lat)) ? Number(row.delivery_lat) : null,
    delivery_lng: row.delivery_lng != null && Number.isFinite(Number(row.delivery_lng)) ? Number(row.delivery_lng) : null,
    delivery_distance_km: row.delivery_distance_km != null && Number.isFinite(Number(row.delivery_distance_km)) ? Number(row.delivery_distance_km) : null,
    delivery_fee: Number.isFinite(Number(row.delivery_fee)) && Number(row.delivery_fee) > 0 ? Number(row.delivery_fee) : 0,
  };
}

/** Helper: build a safe receipt-order from an OrderPayload. */
export function buildReceiptOrder(payload: {
  ref: string;
  type: string;
  fulfillment: string;
  requiredDate: string;
  items: { name: string; quantity: number; unitPrice: number }[];
  total: number;
  hasReferencePhoto?: boolean;
}): ReceiptOrder {
  return {
    id: crypto.randomUUID(),
    ref: payload.ref,
    createdAt: new Date().toISOString(),
    status: 'Pending',
    type: payload.type,
    fulfillment: payload.fulfillment,
    requiredDate: payload.requiredDate,
    items: payload.items,
    total: payload.total,
    hasReferencePhoto: payload.hasReferencePhoto ?? false,
  };
}

export function normalizeWhatsAppNumber(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  const withoutLeadingZero = digits.replace(/^0+/, '');
  const withCountry = withoutLeadingZero.length === 10 ? '91' + withoutLeadingZero : withoutLeadingZero;
  return /^\d{7,15}$/.test(withCountry) ? withCountry : null;
}

export const DEFAULT_ORDER_COMPLETED_MESSAGE =
  'Hi {name}, {items} from {bakery} is ready for pickup!';

export const DEFAULT_ORDER_COMPLETED_DELIVERY_MESSAGE =
  'Hi {name}, {items} from {bakery} is ready for home delivery!';

export function isDeliveryFulfillment(fulfillment: string | undefined): boolean {
  return /delivery/i.test(fulfillment ?? '');
}

export function formatOrderItemsSummary(
  items: Array<{ name?: string; quantity?: number }> | undefined
): string {
  if (!Array.isArray(items) || items.length === 0) return 'your order';
  const parts = items
    .map((item) => {
      const name = typeof item?.name === 'string' ? item.name.trim() : '';
      if (!name) return '';
      const qty = Math.max(1, Math.trunc(Number(item?.quantity) || 1));
      return qty > 1 ? `${qty}x ${name}` : name;
    })
    .filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'your order';
}

export function formatOrderCompletedMessage(
  template: string | undefined,
  vars: { name: string; bakery: string; items?: string },
  fallback: string = DEFAULT_ORDER_COMPLETED_MESSAGE
): string {
  const base = template && template.trim() ? template.trim() : fallback;
  return base
    .replace(/\{name\}/g, vars.name)
    .replace(/\{bakery\}/g, vars.bakery)
    .replace(/\{items\}/g, vars.items?.trim() ? vars.items.trim() : 'your order');
}