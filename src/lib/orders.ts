/**
 * Order payload accepted / returned by the new /api/orders routes.
 * Only safe fields are stored / exposed — no customerName / phone / address / notes.
 */
export interface ReceiptOrder {
  /** Unique order ID assigned by Supabase. */
  id: string;
  /** Human-friendly ref like BB-XXXX. */
  ref: string;
  /** ISO creation time. */
  createdAt: string;
  /** Order type. */
  type: string;
  /** Fulfillment mode. */
  fulfillment: string;
  /** Required date if set. */
  requiredDate: string;
  /** Item summaries. */
  items: ReceiptOrderItem[];
  /** Total in smallest currency unit. */
  total: number;
  /** True if a reference picture was previewed locally. */
  hasReferencePhoto: boolean;
}

export interface ReceiptOrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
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
    type: payload.type,
    fulfillment: payload.fulfillment,
    requiredDate: payload.requiredDate,
    items: payload.items,
    total: payload.total,
    hasReferencePhoto: payload.hasReferencePhoto ?? false,
  };
}