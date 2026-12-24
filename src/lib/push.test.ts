import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPushNotification } from '../../workerPush.js';

test('formatPushNotification builds payload for every pushed status', () => {
  for (const status of ['Confirmed', 'Preparing', 'Ready', 'Completed']) {
    const payload = formatPushNotification(status, 'BB-TEST01');
    assert.ok(payload);
    assert.equal(payload.order_ref, 'BB-TEST01');
    assert.equal(payload.status, status);
    assert.equal(payload.icon, '/favicon.svg?v=2');
    assert.equal(payload.url, '/bill/BB-TEST01');
    assert.match(payload.title, /\S/);
    assert.match(payload.body, /BB-TEST01/);
  }
});

test('formatPushNotification uses expected customer copy', () => {
  assert.deepEqual(formatPushNotification('Confirmed', 'BB-1001'), {
    title: 'Order Confirmed',
    body: "Your order BB-1001 is confirmed. We'll start preparing it soon.",
    icon: '/favicon.svg?v=2',
    url: '/bill/BB-1001',
    order_ref: 'BB-1001',
    status: 'Confirmed',
  });
  assert.equal(formatPushNotification('Ready', 'BB-1001')?.title, 'Order Ready');
  assert.equal(formatPushNotification('Completed', 'BB-1001')?.title, 'Order Completed');
  assert.match(formatPushNotification('Preparing', 'BB-1001')?.body ?? '', /freshly prepared/);
});

test('formatPushNotification skips Pending and invalid refs', () => {
  assert.equal(formatPushNotification('Pending', 'BB-TEST01'), null);
  assert.equal(formatPushNotification('Ready', ''), null);
  assert.equal(formatPushNotification('Ready', '   '), null);
  assert.equal(formatPushNotification('Archived', 'BB-TEST01'), null);
});

test('formatPushNotification encodes ref in bill url', () => {
  const payload = formatPushNotification('Ready', 'BB-1 2');
  assert.equal(payload?.url, '/bill/BB-1%202');
});
