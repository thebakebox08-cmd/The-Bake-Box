export type ProductCategory = 'cakes' | 'boxes' | 'pastries';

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

export interface StoreSettings {
  whatsappNumber: string;
  storeHours: string;
  storeLocation: string;
  currencySymbol: string;
  updatedAt?: unknown;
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
  updatedAt?: unknown;
}

export interface SemanticSearchMatch {
  id: string;
  score: number;
  matchPercent: number;
}

export const AUTHORIZED_ADMIN_EMAIL = 'thebakebox08@gmail.com';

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
} as const;
