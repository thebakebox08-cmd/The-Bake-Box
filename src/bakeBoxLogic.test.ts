import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAuthorizedAdminUid,
  isAuthorizedAdminUser,
  getStartingPrice,
  formatCurrency,
  calculateItemTotal,
  cartKeyFor,
  buildProductCartItem,
  validateCheckout,
  validateRequiredDateTime,
  buildOrderPayload,
  buildCartOrderMessage,
  type ProductItem,
} from './bakeBoxLogic';
import type { Product } from './types/bakery';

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
      email: 'other-admin@example.com',
      emailVerified: true,
      isAnonymous: false,
      app_metadata: { role: 'admin' },
    }),
    false
  );
  assert.equal(
    isAuthorizedAdminUser({
      uid: 'u5',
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
      { ...DETAILS, fulfillment: 'Home Delivery', address: '' },
      { hasItems: true }
    ) ?? '',
    /home delivery address/i
  );
  assert.match(
    validateCheckout({ ...DETAILS, requiredDate: '2000-01-01' }, { hasItems: true }) ?? '',
    /date/i
  );
  assert.equal(validateCheckout(DETAILS, { hasItems: true }), null);
});

test('validateRequiredDateTime rejects a past IST pickup time today', () => {
  // 12:00 UTC == 17:30 IST on 2026-12-24.
  const now = new Date('2026-12-24T12:00:00.000Z');
  assert.match(
    validateRequiredDateTime('2026-12-24 · 5:00 PM', { now }) ?? '',
    /future pickup\/delivery time/i
  );
  assert.equal(validateRequiredDateTime('2026-12-24 · 5:31 PM', { now }), null);
  assert.equal(validateRequiredDateTime('2026-12-25 · 5:00 PM', { now }), null);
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

  assert.ok(!message.includes('Order Ref'));
  assert.ok(!message.includes('BB-MSG1'));
  assert.ok(message.includes('Ananya Sharma'));
  assert.ok(message.includes('+91 98640 11223'));
  assert.ok(message.includes('Store Pickup'));
  assert.ok(message.includes('Belgian Dark Chocolate Truffle'));
  assert.ok(message.includes('Eggless: Yes'));
  assert.ok(message.includes('Please call on arrival.'));
  assert.ok(message.length <= 1950);
});

test('home delivery order uses Home Delivery wording in payload and WhatsApp message', () => {
  const details = {
    ...DETAILS,
    fulfillment: 'Home Delivery',
    address: 'House 12, Dibrugarh',
  };
  const cart = [buildProductCartItem(PRODUCT, { sizeIdx: 0 })];
  const payload = buildOrderPayload({ cart, details, ref: 'BB-HOME1' });
  const message = buildCartOrderMessage(payload, { bakeryName: 'THE BAKE BOX' });

  assert.equal(validateCheckout(details, { hasItems: true }), null);
  assert.equal(payload.fulfillment, 'Home Delivery');
  assert.match(message, /\*Fulfillment:\* Home Delivery/);
  assert.match(message, /\*Delivery Address:\* House 12, Dibrugarh/);
  assert.ok(!message.includes('Local Delivery'));
});

test('custom cake message includes customer and cake details', () => {
  const payload = buildOrderPayload({
    cart: [
      {
        key: 'custom-cake|test',
        productId: 'custom-cake',
        name: 'Custom Cake — Belgian Dark Chocolate Truffle',
        image: '/cake.webp',
        unitPrice: 1650,
        quantity: 1,
        customDetails: {
          flavour: 'Belgian Dark Chocolate Truffle',
          weight: '1 kg',
          size: '1 kg',
          toppings: ['Chocolate curls'],
          customTopping: 'Gold leaf',
          eggless: true,
          occasion: 'Birthday',
          cakeMessage: 'Happy Birthday',
        },
      },
    ],
    details: {
      ...DETAILS,
      fulfillment: 'Home Delivery',
      address: 'House 12, Dibrugarh',
      notes: 'Please call on arrival.',
    },
    type: 'Custom Cake',
    ref: 'BB-CAKE1',
  });
  const message = buildCartOrderMessage(payload, { bakeryName: 'THE BAKE BOX' });

  assert.ok(message.includes('Ananya Sharma'));
  assert.ok(message.includes('+91 98640 11223'));
  assert.ok(message.includes('Home Delivery'));
  assert.ok(message.includes('House 12, Dibrugarh'));
  assert.ok(message.includes('Custom Cake — Belgian Dark Chocolate Truffle'));
  assert.ok(message.includes('Flavour: Belgian Dark Chocolate Truffle'));
  assert.ok(message.includes('Size/Weight: 1 kg'));
  assert.ok(message.includes('Eggless: Yes (100% Eggless)'));
  assert.ok(message.includes('Toppings/Add-ons: Chocolate curls'));
  assert.ok(message.includes('Custom Topping: Gold leaf'));
  assert.ok(message.includes('Occasion: Birthday'));
  assert.ok(message.includes('Message on Cake: "Happy Birthday"'));
  assert.ok(message.includes('Please call on arrival.'));
  assert.ok(!message.includes('BB-CAKE1'));
});

test('custom topping is kept on the order and included in the WhatsApp message', () => {
  const base = buildProductCartItem(PRODUCT, { sizeIdx: 0 });
  const cart = [
    {
      ...base,
      customDetails: { ...base.customDetails, customTopping: 'Chocolate curls' },
    },
  ];
  const payload = buildOrderPayload({ cart, details: DETAILS, ref: 'BB-TOP1' });
  const message = buildCartOrderMessage(payload, { bakeryName: 'THE BAKE BOX' });

  assert.equal(payload.items[0].customDetails?.customTopping, 'Chocolate curls');
  assert.ok(message.includes('Custom Topping: Chocolate curls'));
  assert.ok(!message.includes('BB-TOP1'));
});


