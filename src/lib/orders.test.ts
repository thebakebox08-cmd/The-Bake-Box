import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ORDER_COMPLETED_DELIVERY_MESSAGE,
  formatOrderCompletedMessage,
  formatOrderItemsSummary,
  isDeliveryFulfillment,
  normalizeReceiptItems,
  normalizeReceiptStatus,
  receiptOrderFromResponse,
} from './orders';

test('normalizeReceiptItems parses JSON strings and clamps values', () => {
  const items = normalizeReceiptItems(
    JSON.stringify([
      { name: '  Chocolate Truffle Cake ', quantity: '0', unitPrice: '899' },
      { name: '', quantity: 2.9, unitPrice: -50 },
    ])
  );
  assert.deepEqual(items, [
    { name: 'Chocolate Truffle Cake', quantity: 1, unitPrice: 899 },
    { name: 'Item', quantity: 2, unitPrice: 0 },
  ]);
});

test('normalizeReceiptItems rejects empty, malformed, or non-array input', () => {
  assert.throws(() => normalizeReceiptItems([]), /Invalid/i);
  assert.throws(() => normalizeReceiptItems('not json'), /Invalid/i);
  assert.throws(() => normalizeReceiptItems([null, 'nope']), /Invalid/i);
  assert.throws(() => normalizeReceiptItems({ name: 'Cake' }), /Invalid/i);
});

test('receiptOrderFromResponse maps a worker order response into a complete ReceiptOrder', () => {
  const receipt = receiptOrderFromResponse({
    id: '11111111-1111-4111-8111-111111111111',
    ref: 'BB-TEST01',
    createdAt: '2026-12-17T10:00:00.000Z',
    status: 'Preparing',
    type: 'Custom Cake',
    fulfillment: 'Store Pickup',
    requiredDate: '2026-12-25',
    items: [{ name: 'Chocolate Truffle Cake', quantity: 1, unitPrice: 899 }],
    total: 899,
    hasReferencePhoto: true,
  });

  assert.equal(receipt.id, '11111111-1111-4111-8111-111111111111');
  assert.match(receipt.ref, /^BB-/);
  assert.equal(receipt.ref, 'BB-TEST01');
  assert.equal(receipt.items.length, 1);
  assert.equal(receipt.items[0].name, 'Chocolate Truffle Cake');
  assert.equal(receipt.total, 899);
  assert.ok(receipt.total > 0);
  assert.equal(receipt.fulfillment, 'Store Pickup');
  assert.equal(receipt.requiredDate, '2026-12-25');
  assert.equal(receipt.hasReferencePhoto, true);
  assert.equal(receipt.status, 'Preparing');
});

test('normalizeReceiptStatus falls back to Pending for missing or unknown values', () => {
  assert.equal(normalizeReceiptStatus('ready'), 'Ready');
  assert.equal(normalizeReceiptStatus(' Completed '), 'Completed');
  assert.equal(normalizeReceiptStatus(undefined), 'Pending');
  assert.equal(normalizeReceiptStatus('Archived'), 'Pending');
});

test('receiptOrderFromResponse accepts an array representation and computes missing total', () => {
  const receipt = receiptOrderFromResponse([
    {
      id: 'order-id',
      ref: 'BB-ARRAY1',
      items: JSON.stringify([{ name: 'Red Velvet Cake', quantity: 2, unitPrice: 450 }]),
    },
  ]);

  assert.equal(receipt.ref, 'BB-ARRAY1');
  assert.equal(receipt.items.length, 1);
  assert.equal(receipt.total, 900);
  assert.equal(receipt.fulfillment, 'Store Pickup');
  assert.equal(receipt.hasReferencePhoto, false);
  assert.equal(receipt.status, 'Pending');
  assert.ok(receipt.createdAt);
});

test('receiptOrderFromResponse never returns undefined ref, empty items, or zero total', () => {
  assert.throws(
    () => receiptOrderFromResponse({ ref: '', items: [{ name: 'Cake', quantity: 1, unitPrice: 500 }] }),
    /Invalid/i
  );
  assert.throws(() => receiptOrderFromResponse({ ref: 'BB-EMPTY', items: [] }), /Invalid/i);
  assert.throws(
    () => receiptOrderFromResponse({ ref: 'BB-ZERO', items: [{ name: 'Cake', quantity: 1, unitPrice: 0 }] }),
    /Invalid/i
  );
  assert.throws(() => receiptOrderFromResponse(null), /Invalid/i);
});

test('formatOrderItemsSummary formats single, multi-quantity, and empty items', () => {
  assert.equal(formatOrderItemsSummary([]), 'your order');
  assert.equal(
    formatOrderItemsSummary([
      { name: 'Custom Cake', quantity: 1 },
      { name: 'Brownie', quantity: 2 },
    ]),
    'Custom Cake, 2x Brownie'
  );
});

test('formatOrderCompletedMessage handles pickup and delivery templates with defaults', () => {
  assert.equal(isDeliveryFulfillment('Home Delivery'), true);
  assert.equal(isDeliveryFulfillment('Store Pickup'), false);
  assert.equal(
    formatOrderCompletedMessage('Pickup {items} for {name} at {bakery}', {
      name: 'Asha',
      bakery: 'THE BAKE BOX',
      items: 'Chocolate Truffle Cake, 2x Brownie',
    }),
    'Pickup Chocolate Truffle Cake, 2x Brownie for Asha at THE BAKE BOX'
  );
  assert.equal(
    formatOrderCompletedMessage('   ', {
      name: 'Asha',
      bakery: 'THE BAKE BOX',
      items: 'Chocolate Truffle Cake',
    }),
    'Hi Asha, Chocolate Truffle Cake from THE BAKE BOX is ready for pickup!'
  );
  assert.equal(
    formatOrderCompletedMessage(
      '',
      { name: 'Asha', bakery: 'THE BAKE BOX' },
      DEFAULT_ORDER_COMPLETED_DELIVERY_MESSAGE
    ),
    'Hi Asha, your order from THE BAKE BOX is ready for home delivery!'
  );
});
