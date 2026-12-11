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
  type ProductItem,
} from './bakeBoxLogic';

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

test('isAuthorizedAdminUser requires verified matching admin email', () => {
  assert.equal(isAuthorizedAdminUser(null, 'thebakebox08@gmail.com'), false);
  assert.equal(
    isAuthorizedAdminUser(
      { uid: 'u1', email: 'thebakebox08@gmail.com', emailVerified: false, isAnonymous: false },
      'thebakebox08@gmail.com'
    ),
    false
  );
  assert.equal(
    isAuthorizedAdminUser(
      { uid: 'u2', email: 'other@gmail.com', emailVerified: true, isAnonymous: false },
      'thebakebox08@gmail.com'
    ),
    false
  );
  assert.equal(
    isAuthorizedAdminUser(
      { uid: 'u3', email: 'thebakebox08@gmail.com', emailVerified: true, isAnonymous: true },
      'thebakebox08@gmail.com'
    ),
    false
  );
  assert.equal(
    isAuthorizedAdminUser(
      { uid: 'u4', email: 'TheBakeBox08@gmail.com', emailVerified: true, isAnonymous: false },
      'thebakebox08@gmail.com'
    ),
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
    category: 'cakes',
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

test('WhatsApp URL builders strip non-digits and encode details cleanly', () => {
  const cake: ProductItem = {
    id: 'cake-1',
    name: 'Classic Cherry Cake',
    category: 'cakes',
    basePrice: 750,
  };
  const productUrl = buildWhatsAppProductUrl({
    whatsappNumber: '+91 98765-43210',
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

  assert.ok(productUrl.startsWith('https://wa.me/919876543210?text='));
  assert.ok(decodeURIComponent(productUrl).includes('Classic Cherry Cake'));
  assert.ok(decodeURIComponent(productUrl).includes('Happy Birthday!'));

  const customUrl = buildWhatsAppCustomCakeUrl({
    whatsappNumber: '+91 98765 43210',
    occasion: 'Anniversary',
    flavor: 'Lotus Biscoff Caramel',
    size: '1 kg',
    date: '2026-12-20',
    name: 'Ananya',
    phone: '9876543210',
    notes: 'Pastel cream finish',
  });

  assert.ok(customUrl.startsWith('https://wa.me/919876543210?text='));
  assert.ok(decodeURIComponent(customUrl).includes('Anniversary'));
  assert.ok(decodeURIComponent(customUrl).includes('Pastel cream finish'));
});
