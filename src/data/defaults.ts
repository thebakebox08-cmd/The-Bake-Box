import type { CustomStudioSettings, Product, StoreSettings } from '../types/bakery';

export const HERO_CAKE_IMAGE = '/src/assets/images/hero_chocolate_truffle_1796994986907.jpg';

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  whatsappNumber: '919876543210',
  storeHours: '10:00 AM – 9:00 PM',
  storeLocation: 'Same-Day Pickup & Local Delivery',
  currencySymbol: '₹',
};

export const DEFAULT_CUSTOM_STUDIO_SETTINGS: CustomStudioSettings = {
  enabled: true,
  badge: 'Bespoke Celebrations',
  heading: 'CUSTOM CAKE STUDIO',
  description:
    'Planning a birthday, anniversary, or intimate celebration? Share your flavor, size, and design vision—we’ll confirm your bespoke bake directly on WhatsApp.',
  highlight1Badge: '24h',
  highlight1Title: 'Minimum Notice',
  highlight1Sub: 'For custom themed & multi-tier cakes',
  highlight2Badge: '100%',
  highlight2Title: 'Eggless Available',
  highlight2Sub: 'Every custom flavor can be baked eggless',
  occasions: ['Birthday', 'Anniversary', 'Wedding', 'Corporate'],
  flavors: [
    'Belgian Dark Chocolate Truffle',
    'Madagascar Vanilla & Fresh Cherry',
    'Lotus Biscoff Caramel',
    'Roasted Hazelnut Praline',
    'Red Velvet Cream Cheese',
  ],
  sizes: [
    '500g (4–6 servings)',
    '1 kg (8–12 servings)',
    '1.5 kg (14–18 servings)',
    '2 kg+ / Tiered Cake',
  ],
  minNoticeDays: 1,
  notesPlaceholder: 'Color palette, inscription, eggless preference, or inspiration details...',
  submitButtonText: 'Send Custom Cake Inquiry on WhatsApp',
};

export const STARTER_PRODUCTS: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    name: 'Belgian Dark Chocolate Truffle',
    category: 'cakes',
    basePrice: 780,
    flavorNote: '70% Belgian ganache and glossy dark truffle glaze',
    description:
      'Velvety layers of moist dark cocoa sponge finished with whipped dark chocolate truffle ganache and delicate gold leaf accents.',
    image: '/src/assets/images/hero_chocolate_truffle_1796994986907.jpg',
    isVisibleInMenu: true,
    isAvailable: true,
    isFeatured: true,
    egglessEnabled: true,
    egglessPrice: 50,
    sizes: [
      { label: '500g', price: 780 },
      { label: '1 kg', price: 1350 },
    ],
    flavours: [
      { label: 'Classic 70% Dark', price: 0 },
      { label: 'Hazelnut Crunch', price: 120 },
    ],
    addons: [
      { label: 'Gold Drip Finish', price: 100 },
      { label: 'Birthday Topper', price: 80 },
    ],
  },
  {
    name: 'Classic Cherry & Vanilla Layer Cake',
    category: 'cakes',
    basePrice: 750,
    flavorNote: 'Madagascar vanilla bean, macerated cherries & chantilly',
    description:
      'Signature soft vanilla bean sponge layered with house-simmered tart cherries and lightly whipped ivory chantilly cream.',
    image: '/src/assets/images/cake_cherry_vanilla_1796994987226.jpg',
    isVisibleInMenu: true,
    isAvailable: true,
    isFeatured: true,
    egglessEnabled: true,
    egglessPrice: 0,
    sizes: [
      { label: '500g', price: 750 },
      { label: '1 kg', price: 1280 },
    ],
    flavours: [
      { label: 'Vanilla & Sour Cherry', price: 0 },
      { label: 'Dark Cocoa & Cherry', price: 90 },
    ],
    addons: [
      { label: 'Extra Fresh Cherries', price: 120 },
      { label: 'Gift Ribbon Box', price: 60 },
    ],
  },
  {
    name: 'Biscoff Caramel Bento Cake',
    category: 'cakes',
    basePrice: 520,
    flavorNote: 'Spiced caramelized biscuit butter, sea-salt caramel & crumble',
    description:
      'Brown-butter vanilla bento cake layered with whipped spiced cookie butter mascarpone and finished with a warm caramel drip.',
    image: '/src/assets/images/cake_biscoff_bento_1796994986995.jpg',
    isVisibleInMenu: true,
    isAvailable: true,
    isFeatured: false,
    egglessEnabled: true,
    egglessPrice: 0,
    sizes: [
      { label: 'Bento (300g)', price: 520 },
      { label: '500g Cake', price: 850 },
    ],
    flavours: [
      { label: 'Biscoff Caramel', price: 0 },
      { label: 'Biscoff Espresso', price: 60 },
    ],
    addons: [{ label: 'Mini Candles Pack', price: 40 }],
  },
  {
    name: 'Assorted Pastry Keepsake Box',
    category: 'boxes',
    basePrice: 480,
    flavorNote: 'Burnt Basque cheesecake, dark chocolate ganache & hazelnut choux',
    description:
      'Packed in a signature biscuit-toned gift box—a curated tasting flight of Basque cheesecake slices, chocolate tarts, and hazelnut praline choux.',
    image: '/src/assets/images/box_assorted_pastries_1796994987233.jpg',
    isVisibleInMenu: true,
    isAvailable: true,
    isFeatured: false,
    egglessEnabled: true,
    egglessPrice: 0,
    sizes: [
      { label: 'Box of 4', price: 480 },
      { label: 'Box of 8', price: 890 },
    ],
    flavours: [
      { label: 'Chef’s Assortment', price: 0 },
      { label: 'All Chocolate Box', price: 70 },
    ],
    addons: [{ label: 'Handwritten Gift Card', price: 30 }],
  },
  {
    name: 'Pistachio Raspberry Tartlet',
    category: 'pastries',
    basePrice: 290,
    flavorNote: 'Roasted green pistachio frangipane & fresh raspberries',
    description:
      'Crisp butter pastry shell filled with roasted pistachio frangipane cream and topped with fresh crimson raspberries.',
    image: '/src/assets/images/pastry_pistachio_tart_1796994986663.jpg',
    isVisibleInMenu: true,
    isAvailable: true,
    isFeatured: false,
    egglessEnabled: true,
    egglessPrice: 0,
    sizes: [
      { label: 'Single Tartlet', price: 290 },
      { label: 'Box of 2', price: 550 },
    ],
    flavours: [
      { label: 'Pistachio & Raspberry', price: 0 },
      { label: 'Pistachio Dark Drizzle', price: 40 },
    ],
    addons: [{ label: 'Gift Sleeve', price: 30 }],
  },
];

export const SEED_PREVIEW_PRODUCTS: Product[] = STARTER_PRODUCTS.map((item, idx) => ({
  ...item,
  id: `seed-${idx + 1}`,
  createdAt: Date.now() - idx * 1000,
}));
