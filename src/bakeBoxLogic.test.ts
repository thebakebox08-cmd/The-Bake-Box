import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isFirebaseConfigured,
  isAuthorizedAdminUid,
  isAuthorizedAdminUser,
  getStartingPrice,
  formatCurrency,
  calculateItemTotal,
  buildWhatsAppProductUrl,
  buildWhatsAppCustomCakeUrl,
  cartKeyFor,
  buildProductCartItem,
  validateCheckout,
  buildOrderPayload,
  buildCartOrderMessage,
  type ProductItem,
} from './bakeBoxLogic';
import type { Product } from './types/bakery';

test('isFirebaseConfigured rejects placeholders and accepts real config', () => {
  assert.equal(
    isFirebaseConfigured({ apiKey: 'YOUR_FIREBASE_API_KEY', projectId: 'YOUR_PROJECT_ID' }),
    false
  );
  assert.equal(
    isFirebaseConfigured({ apiKey: 'AIzaSyRealKey123', projectId: 'the-bake-box-prod' }),
    true
  );
});

test('isAuthorizedAdminUid rejects anonymous or mismatched UIDs', () => {
  assert.equal(isAuthorizedAdminUid(null, 'admin-123'), false);
  assert.equal(isAuthorizedAdminUid({ uid: 'admin-123', isAnonymous: true }, 'admin-123'), false);
  assert.equal(isAuthorizedAdminUid({ uid: 'other-user', isAnonymous: false }, 'admin-123'), false);
  assert.equal(isAuthorizedAdminUid({ uid: 'admin-123', isAnonymous: false }, 'admin-123'), true);
});

test('isAuthorizedAdminUser requires a verified app_metadata admin role', () => {
  assert.equal(
    isAuthorizedAdminUser(
      { uid: 'u1', email: 'admin@example.com', emailVerified: false, isAnonymous: false }
    ),
    false
  );
  assert.equal(
    isAuthorizedAdminUser(
      { uid: 'u2', email: 'other@gmail.com', emailVerified: true, isAnonymous: false }
    ),
    false
  );
  assert.equal(
    isAuthorizedAdminUser(
      { uid: 'u3', email: 'admin@example.com', emailVerified: true, isAnonymous: true }
    ),
    false
  );
  assert.equal(
    isAuthorizedAdminUser({
      uid: 'u4',
      email: 'TheBakeBox08@gmail.com',
      emailVerified: true,
      isAnonymous: false,
      app_metadata: { role: 'admin' },
    }),
    true
  );
});

test('getStartingPrice & formatCurrency compute lowest option price', () => {
  assert.equal(
    getStartingPrice({
      basePrice: 900,
      sizes: [
        { label: '500g', price: 750 },
        { label: '1 kg', price: 1280 },
      ],
    }),
    750
  );
  assert.equal(getStartingPrice({ basePrice: 480, sizes: [] }), 480);
  assert.equal(formatCurrency(1350, '₹'), '₹1,350');
});

test('calculateItemTotal sums size override, flavour, eggless, and addons', () => {
  const cake: ProductItem = {
    id: 'cake-1',
    name: 'Belgian Dark Chocolate Truffle',
    category: 'Signature Cakes',
    basePrice: 780,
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
  };

  assert.equal(calculateItemTotal(cake, 1, 1, true, [0, 1]), 1700);
  assert.equal(calculateItemTotal(cake, 0, 0, false, []), 780);
});

const PRODUCT: Product = {
  id: 'p1',
  name: 'Belgian Dark Chocolate Truffle',
  category: 'Signature Cakes',
  basePrice: 780,
  flavorNote: '70% Belgian ganache',
  description: 'Velvety dark chocolate layers.',
  image: '/hero.webp',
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
};

test('cartKeyFor treats the same product with different options as separate lines', () => {
  const plain = cartKeyFor('p1', { sizeIdx: 0 });
  const large = cartKeyFor('p1', { sizeIdx: 1 });
  const eggless = cartKeyFor('p1', { sizeIdx: 0, isEggless: true });
  const addons = cartKeyFor('p1', { sizeIdx: 0, addonIndices: [1, 0] });
  const addonsReordered = cartKeyFor('p1', { sizeIdx: 0, addonIndices: [0, 1] });

  assert.notEqual(plain, large);
  assert.notEqual(plain, eggless);
  assert.notEqual(plain, addons);
  assert.equal(addons, addonsReordered);
});

test('buildProductCartItem carries label, details, and computed price', () => {
  const item = buildProductCartItem(PRODUCT, {
    sizeIdx: 1,
    flavourIdx: 1,
    isEggless: true,
    addonIndices: [0],
    cakeMessage: 'Happy Birthday Rhea',
  });

  assert.equal(item.unitPrice, 1350 + 120 + 50 + 100);
  assert.equal(item.name, 'Belgian Dark Chocolate Truffle (1 kg)');
  assert.equal(item.customDetails?.flavour, 'Hazelnut Crunch');
  assert.equal(item.customDetails?.eggless, true);
  assert.deepEqual(item.customDetails?.toppings, ['Gold Drip Finish']);
  assert.equal(item.customDetails?.cakeMessage, 'Happy Birthday Rhea');
  assert.equal(item.quantity, 1);
});

const DETAILS = {
  customerName: 'Ananya Sharma',
  customerPhone: '+91 98640 11223',
  fulfillment: 'Store Pickup',
  address: 'Store Pickup — Dibrugarh',
  requiredDate: '2099-01-01',
  notes: '',
};

test('validateCheckout rejects incomplete details', () => {
  assert.match(
    validateCheckout({ ...DETAILS, customerName: '' }, { hasItems: true }) ?? '',
    /name/i
  );
  assert.match(
    validateCheckout({ ...DETAILS, customerPhone: '12' }, { hasItems: true }) ?? '',
    /phone/i
  );
  assert.match(validateCheckout(DETAILS, { hasItems: false }) ?? '', /empty/i);
  assert.match(
    validateCheckout(
      { ...DETAILS, fulfillment: 'Local Delivery', address: '' },
      { hasItems: true }
    ) ?? '',
    /address/i
  );
  assert.match(
    validateCheckout({ ...DETAILS, requiredDate: '2000-01-01' }, { hasItems: true }) ?? '',
    /date/i
  );
  assert.equal(validateCheckout(DETAILS, { hasItems: true }), null);
});

test('buildOrderPayload caps quantities and recomputes the total', () => {
  const cart = [
    buildProductCartItem(PRODUCT, { sizeIdx: 1 }),
    buildProductCartItem(PRODUCT, { sizeIdx: 1 }),
    buildProductCartItem(PRODUCT, { sizeIdx: 1 }),
  ];
  cart[0].quantity = 2;
  cart[1].quantity = 500;
  cart[2].unitPrice = -50;

  const payload = buildOrderPayload({ cart, details: DETAILS, ref: 'BB-TEST1' });

  assert.equal(payload.ref, 'BB-TEST1');
  assert.equal(payload.items[0].quantity, 2);
  assert.equal(payload.items[1].quantity, 99);
  assert.equal(payload.items[2].unitPrice, 0);
  assert.equal(payload.total, 1350 * 2 + 1350 * 99);
  assert.equal(payload.customerName, 'Ananya Sharma');
});

test('buildCartOrderMessage includes every order field the kitchen needs', () => {
  const cart = [buildProductCartItem(PRODUCT, { sizeIdx: 0, isEggless: true })];
  const payload = buildOrderPayload({
    cart,
    details: { ...DETAILS, notes: 'Please call on arrival.' },
    ref: 'BB-MSG1',
  });
  const message = buildCartOrderMessage(payload, { bakeryName: 'THE BAKE BOX' });

  assert.ok(message.includes('BB-MSG1'));
  assert.ok(message.includes('Ananya Sharma'));
  assert.ok(message.includes('+91 98640 11223'));
  assert.ok(message.includes('Store Pickup'));
  assert.ok(message.includes('Belgian Dark Chocolate Truffle'));
  assert.ok(message.includes('Eggless: Yes'));
  assert.ok(message.includes('Please call on arrival.'));
  assert.ok(message.length <= 1950);
});

test('legacy URL builders keep details out of the query string', () => {
  const cake: ProductItem = {
    id: 'cake-1',
    name: 'Classic Cherry Cake',
    category: 'Signature Cakes',
    basePrice: 750,
  };
  const productUrl = buildWhatsAppProductUrl({
    whatsappNumber: '',
    currencySymbol: '₹',
    item: cake,
    sizeLabel: '500g',
    flavourLabel: 'Vanilla & Sour Cherry',
    isEggless: true,
    addons: ['Gift Ribbon Box'],
    messageNote: 'Happy Birthday!',
    totalPrice: 810,
    customerName: 'Rhea',
    customerPhone: '9876543210',
  });

  assert.ok(productUrl.startsWith('/api/whatsapp-order?text='));
  assert.ok(decodeURIComponent(productUrl).includes('Classic Cherry Cake'));
  assert.ok(decodeURIComponent(productUrl).includes('Happy Birthday!'));
  assert.ok(!productUrl.includes('919876543210'));

  const customUrl = buildWhatsAppCustomCakeUrl({
    whatsappNumber: '',
    occasion: 'Anniversary',
    flavor: 'Lotus Biscoff Caramel',
    size: '1 kg',
    date: '2026-12-20',
    name: 'Ananya',
    phone: '9876543210',
    notes: 'Pastel cream finish',
  });

  assert.ok(customUrl.startsWith('/api/whatsapp-order?text='));
  assert.ok(decodeURIComponent(customUrl).includes('Anniversary'));
  assert.ok(decodeURIComponent(customUrl).includes('Pastel cream finish'));
});
