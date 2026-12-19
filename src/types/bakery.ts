export type ProductCategory = string;

export interface PriceOption {
  label: string;
  price: number;
}

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  basePrice: number;
  flavorNote: string;
  description: string;
  image: string;
  isVisibleInMenu: boolean;
  isAvailable: boolean;
  isFeatured: boolean;
  egglessEnabled: boolean;
  egglessPrice: number;
  sizes: PriceOption[];
  flavours: PriceOption[];
  addons: PriceOption[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  image: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoreSettings {
  /** Read only by admins. The Worker reads it server-side for WhatsApp links. */
  whatsappNumber?: string;
  storeHours: string;
  storeLocation: string;
  currencySymbol: string;
  bakeryName: string;
  tagline: string;
  phoneDisplay: string;
  email: string;
  address: string;
  mapUrl: string;
  pickupInfo: string;
  deliveryInfo: string;
  aboutText: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  offerEnabled: boolean;
  offerTitle: string;
  offerText: string;
  instagramUrl: string;
  facebookUrl: string;
  /** Optional WhatsApp template used in /admin -> Orders notify button (pickup). */
  orderCompletedMessage?: string;
  /** Optional WhatsApp template used in /admin -> Orders notify button (home delivery). */
  orderCompletedDeliveryMessage?: string;
  baker_lat?: number | null;
  baker_lng?: number | null;
  baker_address?: string;
  delivery_base_fare?: number;
  delivery_per_km_rate?: number;
  delivery_free_km?: number;
  delivery_buffer_fee?: number;
  updatedAt?: unknown;
}

export interface PricedOption {
  id: string;
  name: string;
  price: number;
  active: boolean;
}

export interface CustomStudioSettings {
  enabled: boolean;
  badge: string;
  heading: string;
  description: string;
  highlight1Badge: string;
  highlight1Title: string;
  highlight1Sub: string;
  highlight2Badge: string;
  highlight2Title: string;
  highlight2Sub: string;
  occasions: string[];
  flavors: string[];
  sizes: string[];
  minNoticeDays: number;
  notesPlaceholder: string;
  submitButtonText: string;
  cakeFlavours: PricedOption[];
  cakeWeights: PricedOption[];
  cakeToppings: PricedOption[];
  egglessEnabled: boolean;
  egglessPrice: number;
  updatedAt?: unknown;
}

export interface CartItemDetails {
  flavour?: string;
  weight?: string;
  toppings?: string[];
  customTopping?: string;
  eggless?: boolean;
  occasion?: string;
  cakeMessage?: string;
  size?: string;
  addons?: string[];
}

export interface CartItem {
  key: string;
  productId: string;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
  customDetails?: CartItemDetails;
}

export interface OrderItemPayload {
  name: string;
  quantity: number;
  unitPrice: number;
  customDetails?: CartItemDetails;
}

export interface CheckoutDetails {
  customerName: string;
  customerPhone: string;
  fulfillment: string;
  address: string;
  requiredDate: string;
  notes: string;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  delivery_distance_km?: number | null;
  delivery_fee?: number;
}

export interface OrderPayload extends CheckoutDetails {
  ref: string;
  type: string;
  items: OrderItemPayload[];
  total: number;
  hasReferencePhoto?: boolean;
  uploadSessionId?: string;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  delivery_distance_km?: number | null;
  delivery_fee?: number;
}

export interface ReceiptOrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface ReceiptOrder {
  id: string;
  ref: string;
  createdAt: string;
  type: string;
  fulfillment: string;
  requiredDate: string;
  items: ReceiptOrderItem[];
  total: number;
  hasReferencePhoto: boolean;
  referencePhotoUrl?: string;
}

export interface ReceiptOrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface ReceiptOrder {
  id: string;
  ref: string;
  createdAt: string;
  type: string;
  fulfillment: string;
  requiredDate: string;
  items: ReceiptOrderItem[];
  total: number;
  hasReferencePhoto: boolean;
  referencePhotoUrl?: string;
}

export type OrderStatus = 'Pending' | 'Confirmed' | 'Preparing' | 'Ready' | 'Completed';

export interface Order extends CheckoutDetails {
  id: string;
  ref: string;
  createdAt: string;
  expiresAt: string;
  status: OrderStatus | string;
  type: string;
  items: OrderItemPayload[];
  total: number;
  updatedAt?: string;
}

export const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Preparing',
  'Ready',
  'Completed',
];

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  productNameMax: 150,
  flavorNoteMax: 300,
  descriptionMax: 2000,
  imageMax: 900000,
  whatsappNumberMax: 20,
  whatsappPattern: /^[0-9]+$/,
  storeHoursMax: 100,
  storeLocationMax: 200,
  currencySymbolMax: 6,
  studioBadgeMax: 80,
  studioHeadingMax: 120,
  studioDescriptionMax: 1000,
  studioHighlightBadgeMax: 20,
  studioHighlightTitleMax: 80,
  studioHighlightSubMax: 150,
  studioNotesPlaceholderMax: 300,
  studioSubmitButtonMax: 120,
  maxArrayItems: 20,
  maxFlavorsItems: 30,
  maxOrderItems: 20,
  maxCustomerName: 120,
  maxCustomerPhone: 30,
  maxAddress: 500,
  maxOrderNotes: 1000,
  maxOrderTotal: 1_000_000,
} as const;
