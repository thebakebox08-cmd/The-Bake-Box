import type {
  Category,
  CustomStudioSettings,
  Product,
  StoreSettings,
} from '../types/bakery';

export const HERO_CAKE_IMAGE = '/src/assets/images/hero_chocolate_truffle_1796994986907.webp';

export const IMAGES = {
  hero: '/src/assets/images/hero_chocolate_truffle_1796994986907.webp',
  cherryCake: '/src/assets/images/cake_cherry_vanilla_1796994987226.webp',
  biscoffBento: '/src/assets/images/cake_biscoff_bento_1796994986995.webp',
  pastryBox: '/src/assets/images/box_assorted_pastries_1796994987233.webp',
  pistachioTart: '/src/assets/images/pastry_pistachio_tart_1796994986663.webp',
} as const;

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  whatsappNumber: '',
  storeHours: '10:00 AM – 9:00 PM',
  storeLocation: 'Same-Day Pickup & Home Delivery',
  currencySymbol: '₹',
  bakeryName: 'THE BAKE BOX',
  tagline: 'Handcrafted Cakes & Artisanal Bakes',
  phoneDisplay: '+91 88221 02434',
  email: 'thebakebox08@gmail.com',
  address: 'Borborua, near Dristi Opticals, Dibrugarh, Assam 786007',
  mapUrl:
    'https://www.google.com/maps/search/?api=1&query=THE+BAKE+BOX+Borborua+Dibrugarh+Assam+786007',
  pickupInfo:
    'Freshly boxed orders are ready for complimentary store pickup at our Dibrugarh kitchen. Same-day pickup is available for select menu items.',
  deliveryInfo:
    'Local doorstep delivery across Dibrugarh town via temperature-conscious couriers. Custom cakes require a minimum 24-hour advance notice.',
  aboutText:
    'Born from a love for slow-baked sponge, pure Belgian couverture chocolate, and seasonal Indian flavours, THE BAKE BOX crafts every cake fresh to order in small batches in Dibrugarh, Assam. Whether it is a milestone birthday, an intimate anniversary, or a quiet afternoon craving, every box leaves our kitchen warm, honest, and beautifully finished.',
  heroEyebrow: 'FRESHLY HANDCRAFTED EVERY MORNING',
  heroTitle: 'Freshly Baked,\nJust for You!',
  heroSubtitle:
    'Artisanal celebration cakes, flaky pastries, and decadent jar cakes baked fresh daily with real butter, single-origin cocoa, and pure warmth.',
  heroImage: IMAGES.hero,
  offerEnabled: true,
  offerTitle: 'Weekend Celebration Offer',
  offerText:
    'Complimentary handcrafted chocolate truffle jar on custom cake orders above ₹1,500.',
  instagramUrl: 'https://instagram.com',
  facebookUrl: 'https://facebook.com',
  orderCompletedMessage: '',
  orderCompletedDeliveryMessage: '',
  baker_lat: null,
  baker_lng: null,
  baker_address: '',
  delivery_base_fare: 20,
  delivery_per_km_rate: 10,
  delivery_free_km: 0,
  delivery_buffer_fee: 10,
};

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'cat-signature',
    name: 'Signature Cakes',
    description:
      'Hand-frosted celebration layer cakes for birthdays, anniversaries, and milestones.',
    image: IMAGES.cherryCake,
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'cat-boxes',
    name: 'Dessert Boxes',
    description: 'Curated pastry and dessert keepsake boxes, packed for gifting.',
    image: IMAGES.pastryBox,
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'cat-pastries',
    name: 'Fresh Pastries',
    description: 'Delicate layered slices and tarts baked fresh every morning.',
    image: IMAGES.pistachioTart,
    sortOrder: 3,
    isActive: true,
  },
];

export const DEFAULT_CUSTOM_STUDIO_SETTINGS: CustomStudioSettings = {
  enabled: true,
  badge: 'Bespoke Celebrations',
  heading: 'CUSTOM CAKE STUDIO',
  description:
    'Planning a birthday, anniversary, or intimate celebration? Share your flavour, size, and design vision—we’ll confirm your bespoke bake directly on WhatsApp.',
  highlight1Badge: '24h',
  highlight1Title: 'Minimum Notice',
  highlight1Sub: 'For custom themed & multi-tier cakes',
  highlight2Badge: '100%',
  highlight2Title: 'Eggless Available',
  highlight2Sub: 'Every custom flavour can be baked eggless',
  occasions: ['Birthday', 'Anniversary', 'Wedding', 'Baby Shower', 'Festival', 'Just Because'],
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
  cakeFlavours: [
    { id: 'fl-1', name: 'Belgian Dark Chocolate', price: 0, active: true },
    { id: 'fl-2', name: 'Classic Vanilla Bean', price: 0, active: true },
    { id: 'fl-3', name: 'Red Velvet Cream Cheese', price: 150, active: true },
    { id: 'fl-4', name: 'Royal Rasmalai Pistachio', price: 200, active: true },
    { id: 'fl-5', name: 'Lotus Biscoff Caramel', price: 250, active: true },
    { id: 'fl-6', name: 'Fresh Strawberry & Cream', price: 120, active: true },
  ],
  cakeWeights: [
    { id: 'wt-1', name: '500g (Serves 4–6)', price: 750, active: true },
    { id: 'wt-2', name: '1 kg (Serves 8–12)', price: 1400, active: true },
    { id: 'wt-3', name: '1.5 kg (Serves 14–18)', price: 2050, active: true },
    { id: 'wt-4', name: '2 kg Two-Tier (Serves 20–25)', price: 2800, active: true },
  ],
  cakeToppings: [
    { id: 'tp-1', name: 'Fresh Seasonal Berries', price: 180, active: true },
    { id: 'tp-2', name: 'Belgian Chocolate Drip & Shards', price: 140, active: true },
    { id: 'tp-3', name: 'Roasted Hazelnut & Ferrero Garnish', price: 220, active: true },
    { id: 'tp-4', name: 'Edible Gold Leaf & Macarons', price: 280, active: true },
    { id: 'tp-5', name: 'Swiss Meringue Buttercream Finish', price: 160, active: true },
    { id: 'tp-6', name: 'Pistachio & Rose Petal Crown', price: 150, active: true },
  ],
  egglessEnabled: true,
  egglessPrice: 100,
};

export const STARTER_PRODUCTS: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    name: 'Belgian Dark Chocolate Truffle',
    category: 'Signature Cakes',
    basePrice: 780,
    flavorNote: '70% Belgian ganache and glossy dark truffle glaze',
    description:
      'Velvety layers of moist dark cocoa sponge finished with whipped dark chocolate truffle ganache and delicate gold leaf accents.',
    image: IMAGES.hero,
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
    category: 'Signature Cakes',
    basePrice: 750,
    flavorNote: 'Madagascar vanilla bean, macerated cherries & chantilly',
    description:
      'Signature soft vanilla bean sponge layered with house-simmered tart cherries and lightly whipped ivory chantilly cream.',
    image: IMAGES.cherryCake,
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
    category: 'Signature Cakes',
    basePrice: 520,
    flavorNote: 'Spiced caramelized biscuit butter, sea-salt caramel & crumble',
    description:
      'Brown-butter vanilla bento cake layered with whipped spiced cookie butter mascarpone and finished with a warm caramel drip.',
    image: IMAGES.biscoffBento,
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
    category: 'Dessert Boxes',
    basePrice: 480,
    flavorNote: 'Burnt Basque cheesecake, dark chocolate ganache & hazelnut choux',
    description:
      'Packed in a signature biscuit-toned gift box—a curated tasting flight of Basque cheesecake slices, chocolate tarts, and hazelnut praline choux.',
    image: IMAGES.pastryBox,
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
    category: 'Fresh Pastries',
    basePrice: 290,
    flavorNote: 'Roasted green pistachio frangipane & fresh raspberries',
    description:
      'Crisp butter pastry shell filled with roasted pistachio frangipane cream and topped with fresh crimson raspberries.',
    image: IMAGES.pistachioTart,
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
