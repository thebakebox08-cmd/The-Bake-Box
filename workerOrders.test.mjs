import test from 'node:test';
import assert from 'node:assert/strict';

const SUPABASE_URL = 'https://supabase.test';
const SERVICE_KEY = 'service-role-key';

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const ORDER_PAYLOAD = {
  ref: 'BB-TEST01',
  type: 'Custom Cake',
  customerName: 'Asha Rao',
  customerPhone: '919876543210',
  fulfillment: 'Store Pickup',
  address: 'Store Pickup — Shop 12',
  requiredDate: '2026-12-25',
  notes: '',
  items: [{ name: 'Chocolate Truffle Cake', quantity: 1, unitPrice: 899 }],
  total: 899,
  hasReferencePhoto: true,
};

const INSERTED_ROW = {
  id: '11111111-1111-4111-8111-111111111111',
  ref: 'BB-TEST01',
  createdAt: '2026-12-17T10:00:00.000Z',
  type: 'Custom Cake',
  fulfillment: 'Store Pickup',
  requiredDate: '2026-12-25',
  items: [{ name: 'Chocolate Truffle Cake', quantity: 1, unitPrice: 899 }],
  total: 899,
  hasReferencePhoto: true,
};

async function postOrder(worker, payload = ORDER_PAYLOAD) {
  return worker.fetch(
    new Request('https://bake.test/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
    { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }
  );
}

test('POST /api/orders maps Supabase array representation into a complete receipt order', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ method, path: url.pathname, headers: init.headers, body: init.body });
    if (url.pathname === '/rest/v1/orders' && method === 'POST') {
      // Supabase returns an array of inserted rows for Prefer: return=representation.
      return jsonResponse([INSERTED_ROW], 201);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const response = await postOrder(worker);
    assert.equal(response.status, 201);
    const data = await response.json();

    assert.equal(data.id, INSERTED_ROW.id);
    assert.equal(data.ref, 'BB-TEST01');
    assert.match(data.ref, /^BB-/);
    assert.equal(data.type, 'Custom Cake');
    assert.equal(data.fulfillment, 'Store Pickup');
    assert.equal(data.requiredDate, '2026-12-25');
    assert.equal(data.createdAt, INSERTED_ROW.createdAt);
    assert.equal(data.total, 899);
    assert.ok(data.total > 0);
    assert.ok(Array.isArray(data.items));
    assert.equal(data.items.length, 1);
    assert.deepEqual(data.items[0], { name: 'Chocolate Truffle Cake', quantity: 1, unitPrice: 899 });
    assert.equal(data.hasReferencePhoto, true);

    // Customer name is shown on the receipt; phone & pickup address stay private.
    assert.equal(data.customerName, 'Asha Rao');
    assert.equal('customerPhone' in data, false);
    assert.equal('address' in data, false);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].headers.Prefer, 'return=representation');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('POST /api/orders falls back to sanitized order when representation row is sparse', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    if (url.pathname === '/rest/v1/orders' && method === 'POST') {
      return jsonResponse([{}], 201);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const response = await postOrder(worker, {
      ...ORDER_PAYLOAD,
      ref: 'BB-FALLBK',
      items: [{ name: 'Butterscotch Cake', quantity: 2, unitPrice: 425 }],
      total: 850,
      hasReferencePhoto: false,
    });
    assert.equal(response.status, 201);
    const data = await response.json();

    assert.equal(data.ref, 'BB-FALLBK');
    assert.ok(Array.isArray(data.items));
    assert.equal(data.items.length, 1);
    assert.deepEqual(data.items[0], { name: 'Butterscotch Cake', quantity: 2, unitPrice: 425 });
    assert.equal(data.total, 850);
    assert.ok(data.total > 0);
    assert.equal(data.fulfillment, 'Store Pickup');
    assert.equal(data.requiredDate, '2026-12-25');
    assert.equal(data.hasReferencePhoto, false);
    assert.equal(typeof data.createdAt, 'string');
    assert.ok(data.createdAt.length > 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('POST /api/orders still accepts a single-object representation response', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    if (url.pathname === '/rest/v1/orders' && method === 'POST') {
      return jsonResponse(INSERTED_ROW, 201);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const response = await postOrder(worker);
    assert.equal(response.status, 201);
    const data = await response.json();
    assert.equal(data.ref, 'BB-TEST01');
    assert.equal(data.items.length, 1);
    assert.equal(data.total, 899);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /api/orders/:id parses stringified items into a complete safe order', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    if (url.pathname === '/rest/v1/orders' && method === 'GET') {
      return jsonResponse([
        {
          ...INSERTED_ROW,
          status: 'Preparing',
          items: JSON.stringify(INSERTED_ROW.items),
        },
      ]);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const response = await worker.fetch(
      new Request(`https://bake.test/api/orders/${INSERTED_ROW.id}`, { method: 'GET' }),
      { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }
    );
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.ref, 'BB-TEST01');
    assert.equal(data.items.length, 1);
    assert.equal(data.total, 899);
    assert.equal(data.customerName, undefined);
    assert.equal(data.status, 'Preparing');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /b/:ref returns 302 redirect to /bill/:uuid when ref exists', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const ORDER_ID = '22222222-2222-4222-8222-222222222222';
  const TEST_REF = 'BB-TEST01';
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    if (url.pathname === '/rest/v1/orders' && method === 'GET' && url.searchParams.get('ref') === `eq.${TEST_REF}`) {
      return jsonResponse([{ id: ORDER_ID }], 200);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const response = await worker.fetch(
      new Request(`https://bake.test/b/${TEST_REF}`, { method: 'GET' }),
      { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }
    );
    assert.equal(response.status, 302);
    const location = response.headers.get('location');
    assert.ok(location, 'Location header must exist');
    // Location is a full URL: https://bake.test/bill/:uuid
    assert.ok(location.includes('/bill/'), 'Location must contain /bill/');
    assert.ok(location.includes(ORDER_ID), 'Location must contain the order UUID');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /b/:ref returns 404 when ref does not exist', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    if (url.pathname === '/rest/v1/orders' && method === 'GET') {
      return jsonResponse([], 200);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const response = await worker.fetch(
      new Request('https://bake.test/b/BB-NONEXIST', { method: 'GET' }),
      { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }
    );
    assert.equal(response.status, 404);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /api/orders/:id/whatsapp returns 302 to wa.me with normalized number and /b/:ref in message', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const ORDER_ID = '33333333-3333-4333-8333-333333333333';
  const TEST_REF = 'BB-TEST01';
  const SETTINGS_ROW = { whatsappNumber: '+91 98765 43210' };
  const ORDER_ROW = {
    id: ORDER_ID,
    ref: TEST_REF,
    type: 'Custom Cake',
    fulfillment: 'Store Pickup',
    requiredDate: '2026-12-25',
    items: [{ name: 'Chocolate Cake', quantity: 1, unitPrice: 899 }],
    total: 899,
    hasReferencePhoto: true,
    createdAt: '2026-12-17T10:00:00.000Z',
  };
  let settingsCalled = false;
  let ordersCalled = false;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    if (url.pathname === '/rest/v1/settings_store' && method === 'GET') {
      settingsCalled = true;
      return jsonResponse([SETTINGS_ROW], 200);
    }
    if (url.pathname === '/rest/v1/orders' && method === 'GET' && url.searchParams.get('id') === `eq.${ORDER_ID}`) {
      ordersCalled = true;
      return jsonResponse([ORDER_ROW], 200);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const response = await worker.fetch(
      new Request(`https://bake.test/api/orders/${ORDER_ID}/whatsapp`, { method: 'GET' }),
      { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }
    );
    assert.equal(response.status, 302);
    const location = response.headers.get('location');
    assert.ok(location, 'Location header must exist');
    // Location is wa.me URL with encoded text param containing /b/BB-TEST01
    assert.ok(location.startsWith('https://wa.me/'), 'Location must start with https://wa.me/');
    assert.ok(location.includes('919876543210'), 'Location must contain normalized number');
    // Check that the encoded text contains /b/BB-TEST01
    const textParam = new URL(location).searchParams.get('text') || '';
    assert.ok(textParam.includes('/b/BB-TEST01'), 'Location text must contain short bill URL');
    assert.ok(settingsCalled, 'settings_store must be queried');
    assert.ok(ordersCalled, 'orders must be queried');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /api/orders/:id/whatsapp returns 404 when order not found', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const SETTINGS_ROW = { whatsappNumber: '+91 98765 43210' };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    if (url.pathname === '/rest/v1/settings_store' && method === 'GET') {
      return jsonResponse([SETTINGS_ROW], 200);
    }
    if (url.pathname === '/rest/v1/orders' && method === 'GET') {
      return jsonResponse([], 200);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const response = await worker.fetch(
      new Request('https://bake.test/api/orders/11111111-1111-4111-8111-111111111111/whatsapp', { method: 'GET' }),
      { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }
    );
    assert.equal(response.status, 404);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

const ADMIN_ENV = {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY: 'publishable-key',
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
};

const ADMIN_USER = {
  id: 'admin-user-1',
  email: 'thebakebox08@gmail.com',
  email_confirmed_at: '2026-12-01T00:00:00.000Z',
  is_anonymous: false,
  app_metadata: { role: 'admin' },
};

const WRONG_EMAIL_ADMIN_USER = {
  ...ADMIN_USER,
  id: 'admin-user-2',
  email: 'other-admin@gmail.com',
};

const NON_ADMIN_USER = {
  id: 'customer-user-1',
  email: 'customer@bakebox.test',
  email_confirmed_at: '2026-12-01T00:00:00.000Z',
  is_anonymous: false,
  app_metadata: {},
};

test('GET /api/admin/storage-usage enforces 401 without token, 403 for non-admin, 200 for admin', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.pathname === '/auth/v1/user') {
      const auth = new Headers(init.headers).get('Authorization') || '';
      if (auth === 'Bearer non-admin-token') return jsonResponse(NON_ADMIN_USER, 200);
      if (auth === 'Bearer wrong-email-admin-token') return jsonResponse(WRONG_EMAIL_ADMIN_USER, 200);
      if (auth === 'Bearer admin-token') return jsonResponse(ADMIN_USER, 200);
      return jsonResponse({ message: 'invalid token' }, 401);
    }
    if (url.pathname === '/rest/v1/orders' && (init.method || 'GET').toUpperCase() === 'GET') {
      return jsonResponse([], 200);
    }
    if (url.pathname === '/storage/v1/object/list/cake-reference-images') {
      return jsonResponse([], 200);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const noTokenRes = await worker.fetch(
      new Request('https://bake.test/api/admin/storage-usage', { method: 'GET' }),
      ADMIN_ENV
    );
    assert.equal(noTokenRes.status, 401);

    const nonAdminRes = await worker.fetch(
      new Request('https://bake.test/api/admin/storage-usage', {
        method: 'GET',
        headers: { Authorization: 'Bearer non-admin-token' },
      }),
      ADMIN_ENV
    );
    assert.equal(nonAdminRes.status, 403);

    const wrongEmailAdminRes = await worker.fetch(
      new Request('https://bake.test/api/admin/storage-usage', {
        method: 'GET',
        headers: { Authorization: 'Bearer wrong-email-admin-token' },
      }),
      ADMIN_ENV
    );
    assert.equal(wrongEmailAdminRes.status, 403);

    const adminRes = await worker.fetch(
      new Request('https://bake.test/api/admin/storage-usage', {
        method: 'GET',
        headers: { Authorization: 'Bearer admin-token' },
      }),
      ADMIN_ENV
    );
    assert.equal(adminRes.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /api/admin/storage-usage lists cake-reference-images under cake-pictures prefix and sums metadata.size', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  let capturedListUrl = null;
  let capturedListBody = null;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.pathname === '/auth/v1/user') return jsonResponse(ADMIN_USER, 200);
    if (url.pathname === '/rest/v1/orders') {
      if (url.searchParams.get('deleted_at') === 'is.null') {
        return jsonResponse([{ id: '1' }, { id: '2' }], 200);
      }
      return jsonResponse([], 200);
    }
    if (url.pathname === '/storage/v1/object/list/cake-reference-images') {
      capturedListUrl = url.pathname;
      capturedListBody = JSON.parse(String(init.body || '{}'));
      return jsonResponse(
        [
          { name: 'a.jpg', metadata: { size: 15000 } },
          { name: 'b.png', metadata: { size: 25000 } },
        ],
        200
      );
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const res = await worker.fetch(
      new Request('https://bake.test/api/admin/storage-usage', {
        method: 'GET',
        headers: { Authorization: 'Bearer admin-token' },
      }),
      ADMIN_ENV
    );
    assert.equal(res.status, 200);
    assert.equal(capturedListUrl, '/storage/v1/object/list/cake-reference-images');
    assert.equal(capturedListBody.prefix, 'cake-pictures');
    const data = await res.json();
    assert.equal(data.photoCount, 2);
    assert.equal(data.orderCount, 2);
    assert.equal(data.usedBytes, 40000 + 2 * 2048);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /api/admin/storage-usage returns 503 when deleted_at column is missing', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.pathname === '/auth/v1/user') return jsonResponse(ADMIN_USER, 200);
    if (url.pathname === '/rest/v1/orders') {
      return jsonResponse(
        { code: '42703', message: 'column orders.deleted_at does not exist' },
        400
      );
    }
    return jsonResponse([], 200);
  };

  try {
    const res = await worker.fetch(
      new Request('https://bake.test/api/admin/storage-usage', {
        method: 'GET',
        headers: { Authorization: 'Bearer admin-token' },
      }),
      ADMIN_ENV
    );
    assert.equal(res.status, 503);
    const text = await res.text();
    assert.match(text, /0009_orders_soft_delete\.sql/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('DELETE /api/admin/customer-data soft-deletes active rows and returns deletedCount and expiresAt', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  let capturedMethod = null;
  let capturedDeletedAtParam = null;
  let capturedBody = null;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.pathname === '/auth/v1/user') return jsonResponse(ADMIN_USER, 200);
    if (url.pathname === '/rest/v1/orders') {
      capturedMethod = (init.method || 'GET').toUpperCase();
      capturedDeletedAtParam = url.searchParams.get('deleted_at');
      capturedBody = JSON.parse(String(init.body || '{}'));
      return jsonResponse([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 200);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const res = await worker.fetch(
      new Request('https://bake.test/api/admin/customer-data', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer admin-token' },
      }),
      ADMIN_ENV
    );
    assert.equal(res.status, 200);
    assert.equal(capturedMethod, 'PATCH');
    assert.equal(capturedDeletedAtParam, 'is.null');
    assert.ok(capturedBody.deleted_at, 'must set deleted_at timestamp');
    const data = await res.json();
    assert.equal(data.deletedCount, 3);
    assert.ok(Date.parse(data.expiresAt) > Date.now());
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('POST /api/admin/customer-data/restore restores soft-deleted rows', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  let capturedMethod = null;
  let capturedDeletedAtParam = null;
  let capturedBody = null;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.pathname === '/auth/v1/user') return jsonResponse(ADMIN_USER, 200);
    if (url.pathname === '/rest/v1/orders') {
      capturedMethod = (init.method || 'GET').toUpperCase();
      capturedDeletedAtParam = url.searchParams.get('deleted_at');
      capturedBody = JSON.parse(String(init.body || '{}'));
      return jsonResponse([{ id: 'a' }, { id: 'b' }], 200);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const res = await worker.fetch(
      new Request('https://bake.test/api/admin/customer-data/restore', {
        method: 'POST',
        headers: { Authorization: 'Bearer admin-token' },
      }),
      ADMIN_ENV
    );
    assert.equal(res.status, 200);
    assert.equal(capturedMethod, 'PATCH');
    assert.equal(capturedDeletedAtParam, 'not.is.null');
    assert.equal(capturedBody.deleted_at, null);
    const data = await res.json();
    assert.equal(data.restoredCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /api/orders/:id, /api/orders/:id/photo, and /b/:ref filter deleted_at=is.null', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const ORDER_ID = '44444444-4444-4444-8444-444444444444';
  const queries = [];
  globalThis.fetch = async (input) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.pathname === '/rest/v1/orders') {
      queries.push(url.searchParams.get('deleted_at'));
      return jsonResponse([], 200);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    await worker.fetch(
      new Request(`https://bake.test/api/orders/${ORDER_ID}`, { method: 'GET' }),
      ADMIN_ENV
    );
    await worker.fetch(
      new Request(`https://bake.test/api/orders/${ORDER_ID}/photo`, { method: 'GET' }),
      ADMIN_ENV
    );
    await worker.fetch(
      new Request('https://bake.test/b/BB-TEST99', { method: 'GET' }),
      ADMIN_ENV
    );
    assert.deepEqual(queries, ['is.null', 'is.null', 'is.null']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('scheduled */10 purgeExpiredCustomerData deletes photos from cake-reference-images before deleting expired rows', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ method, path: url.pathname, body: init.body ? JSON.parse(String(init.body)) : null });
    if (url.pathname === '/rest/v1/orders' && method === 'GET') {
      return jsonResponse(
        [{ id: 'expired-1', referencePhotoPath: 'cake-pictures/expired-1.jpg' }],
        200
      );
    }
    if (url.pathname === '/storage/v1/object/cake-reference-images' && method === 'DELETE') {
      return jsonResponse([{ name: 'cake-pictures/expired-1.jpg' }], 200);
    }
    if (url.pathname === '/rest/v1/orders' && method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const pending = [];
    await worker.scheduled(
      { cron: '*/10 * * * *' },
      ADMIN_ENV,
      { waitUntil: (p) => pending.push(p) }
    );
    await Promise.all(pending);

    assert.equal(calls.length, 3);
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls[0].path, '/rest/v1/orders');
    assert.equal(calls[1].method, 'DELETE');
    assert.equal(calls[1].path, '/storage/v1/object/cake-reference-images');
    assert.deepEqual(calls[1].body, { prefixes: ['cake-pictures/expired-1.jpg'] });
    assert.equal(calls[2].method, 'DELETE');
    assert.equal(calls[2].path, '/rest/v1/orders');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('sendTelegramOrderAlert skips silently when Telegram env secrets are missing', async () => {
  const { sendTelegramOrderAlert } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  let fetchCalls = 0;
  let errorLogs = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return jsonResponse({ ok: true }, 200);
  };
  console.error = () => {
    errorLogs += 1;
  };

  try {
    await sendTelegramOrderAlert({}, INSERTED_ROW);
    await sendTelegramOrderAlert({ TELEGRAM_BOT_TOKEN: 'bot-token' }, INSERTED_ROW);
    await sendTelegramOrderAlert({ TELEGRAM_CHAT_ID: 'chat-id' }, INSERTED_ROW);
    assert.equal(fetchCalls, 0);
    assert.equal(errorLogs, 0);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
});

test('POST /api/orders sends Telegram alert with customer phone and receipt link', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  let telegramBody = null;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    if (url.pathname === '/rest/v1/orders' && method === 'POST') {
      return jsonResponse(
        [{ ...INSERTED_ROW, requiredDate: '2026-12-25 · 04:30 PM', customerPhone: '919876543210' }],
        201
      );
    }
    if (url.pathname === '/botbot-token/sendMessage' && method === 'POST') {
      telegramBody = JSON.parse(String(init.body || '{}'));
      return jsonResponse({ ok: true }, 200);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };
  const pending = [];

  try {
    const response = await worker.fetch(
      new Request('https://bake.test/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...ORDER_PAYLOAD, requiredDate: '2026-12-25 · 04:30 PM' }),
      }),
      {
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
        TELEGRAM_BOT_TOKEN: 'bot-token',
        TELEGRAM_CHAT_ID: 'chat-id',
      },
      { waitUntil: (promise) => pending.push(promise) }
    );

    assert.equal(response.status, 201);
    await Promise.all(pending);
    assert.ok(telegramBody, 'Telegram alert must be sent');
    assert.equal(telegramBody.disable_web_page_preview, true);
    assert.ok(telegramBody.text.includes('Customer: Asha Rao · 9876543210'));
    assert.ok(telegramBody.text.includes('Required: 2026-12-25 · 04:30 PM'));
    assert.ok(
      telegramBody.text.includes(
        `https://the-bake-box.thebakebox08.workers.dev/bill/${INSERTED_ROW.id}`
      )
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('sendTelegramOrderAlert sends clean order fields with link preview disabled', async () => {
  const { sendTelegramOrderAlert } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const env = { TELEGRAM_BOT_TOKEN: 'bot-token', TELEGRAM_CHAT_ID: 'chat-id' };
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    calls.push({
      url,
      method: (init.method || 'GET').toUpperCase(),
      body: JSON.parse(String(init.body || '{}')),
    });
    return jsonResponse({ ok: true }, 200);
  };
  const order = {
    ...INSERTED_ROW,
    customerName: 'Asha Rao',
    customerPhone: '919876543210',
    requiredDate: '2026-12-25 · 04:30 PM',
    hasReferencePhoto: true,
  };

  try {
    await sendTelegramOrderAlert(env, order);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].url.origin, 'https://api.telegram.org');
    assert.equal(calls[0].url.pathname, '/botbot-token/sendMessage');
    assert.deepEqual(Object.keys(calls[0].body).sort(), [
      'chat_id',
      'disable_web_page_preview',
      'text',
    ]);
    assert.equal(calls[0].body.chat_id, 'chat-id');
    assert.equal(calls[0].body.disable_web_page_preview, true);

    const text = calls[0].body.text;
    assert.ok(text.includes('New order received'));
    assert.ok(!text.includes('Order Ref:'));
    assert.ok(text.includes('Customer: Asha Rao · 9876543210'));
    assert.ok(text.includes('Fulfillment: Store Pickup'));
    assert.ok(text.includes('Required: 2026-12-25 · 04:30 PM'));
    assert.ok(text.includes('Items: 1x Chocolate Truffle Cake'));
    assert.ok(text.includes('Total: ₹899'));
    assert.ok(text.includes('Reference Photo: Yes'));
    assert.ok(text.includes(`https://the-bake-box.thebakebox08.workers.dev/bill/${INSERTED_ROW.id}`));
    assert.ok(!text.includes('Admin:'));

    await sendTelegramOrderAlert(env, { ...order, hasReferencePhoto: false });
    assert.ok(calls[1].body.text.includes('Reference Photo: No'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('sendTelegramOrderAlert sends photo via sendPhoto and falls back to sendMessage on failure', async () => {
  const { sendTelegramOrderAlert } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const env = { TELEGRAM_BOT_TOKEN: 'bot-token', TELEGRAM_CHAT_ID: 'chat-id' };
  const calls = [];
  let failPhoto = false;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    calls.push({ url, body: JSON.parse(String(init.body || '{}')) });
    if (failPhoto && url.pathname.endsWith('/sendPhoto')) {
      return jsonResponse({ ok: false }, 500);
    }
    return jsonResponse({ ok: true }, 200);
  };
  const order = {
    ...INSERTED_ROW,
    customerName: 'Asha Rao',
    customerPhone: '919876543210',
    hasReferencePhoto: true,
    referencePhotoPath: 'cake-pictures/test.jpg',
  };
  try {
    await sendTelegramOrderAlert(env, order);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.pathname, '/botbot-token/sendPhoto');
    assert.equal(
      calls[0].body.photo,
      `https://the-bake-box.thebakebox08.workers.dev/api/orders/${INSERTED_ROW.id}/photo`
    );
    assert.ok(calls[0].body.caption.includes('Customer: Asha Rao · 9876543210'));

    calls.length = 0;
    failPhoto = true;
    await sendTelegramOrderAlert(env, order);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url.pathname, '/botbot-token/sendPhoto');
    assert.equal(calls[1].url.pathname, '/botbot-token/sendMessage');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('sendTelegramOrderAlert catches network errors and non-2xx responses without throwing', async () => {
  const { sendTelegramOrderAlert } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const errors = [];
  const env = { TELEGRAM_BOT_TOKEN: 'bot-token', TELEGRAM_CHAT_ID: 'chat-id' };
  console.error = (...args) => {
    errors.push(args.map(String).join(' '));
  };

  try {
    globalThis.fetch = async () => {
      throw new Error('network down');
    };
    await assert.doesNotReject(() => sendTelegramOrderAlert(env, INSERTED_ROW));

    globalThis.fetch = async () => jsonResponse({ ok: false }, 500);
    await assert.doesNotReject(() => sendTelegramOrderAlert(env, INSERTED_ROW));

    assert.equal(errors.length, 2);
    assert.ok(errors.every((line) => line.includes('"event":"telegram.order_alert"') && line.includes('"ok":false')));
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
});

test('purgeDeliveredOrderPhotos deletes storage objects and PATCHes photo fields without deleting orders', async () => {
  const { purgeDeliveredOrderPhotos } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const calls = [];
  const before = Date.now();
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    calls.push({
      method,
      path: url.pathname,
      url,
      headers: init.headers,
      body: init.body ? JSON.parse(String(init.body)) : null,
    });
    if (url.pathname === '/rest/v1/orders' && method === 'GET') {
      return jsonResponse(
        [
          { id: 'order-1', referencePhotoPath: 'cake-pictures/order-1.jpg' },
          { id: 'order-2', referencePhotoPath: 'cake-pictures/order-2.png' },
        ],
        200
      );
    }
    if (url.pathname === '/storage/v1/object/cake-reference-images' && method === 'DELETE') {
      return jsonResponse([], 200);
    }
    if (url.pathname === '/rest/v1/orders' && method === 'PATCH') {
      return new Response(null, { status: 204 });
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    await purgeDeliveredOrderPhotos({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY });
    const after = Date.now();

    assert.equal(calls.length, 3);
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls[0].path, '/rest/v1/orders');
    assert.equal(calls[0].url.searchParams.get('status'), 'eq.Completed');
    assert.equal(calls[0].url.searchParams.get('referencePhotoPath'), 'not.is.null');
    assert.equal(calls[0].url.searchParams.get('select'), 'id,referencePhotoPath');
    const createdAtFilter = calls[0].url.searchParams.get('createdAt') || '';
    assert.ok(createdAtFilter.startsWith('lte.'));
    const cutoff = Date.parse(createdAtFilter.slice(4));
    assert.ok(cutoff >= before - 7 * 24 * 60 * 60 * 1000);
    assert.ok(cutoff <= after - 7 * 24 * 60 * 60 * 1000);

    assert.equal(calls[1].method, 'DELETE');
    assert.equal(calls[1].path, '/storage/v1/object/cake-reference-images');
    assert.deepEqual(calls[1].body, {
      prefixes: ['cake-pictures/order-1.jpg', 'cake-pictures/order-2.png'],
    });

    assert.equal(calls[2].method, 'PATCH');
    assert.equal(calls[2].path, '/rest/v1/orders');
    assert.equal(calls[2].url.searchParams.get('id'), 'in.(order-1,order-2)');
    assert.equal(calls[2].headers.Prefer, 'return=minimal');
    assert.deepEqual(calls[2].body, { referencePhotoPath: null, hasReferencePhoto: false });
    assert.equal(
      calls.some((call) => call.method === 'DELETE' && call.path === '/rest/v1/orders'),
      false
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('scheduled ORDER_PURGE_CRON never deletes orders so unfinished orders never auto-expire', async () => {
  const { default: worker } = await import('./worker.js');
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ method, path: url.pathname, url });
    if (url.pathname.startsWith('/storage/v1/object/list/')) {
      return jsonResponse([], 200);
    }
    return jsonResponse([], 200);
  };

  try {
    const pending = [];
    await worker.scheduled(
      { cron: '15 * * * *' },
      ADMIN_ENV,
      { waitUntil: (p) => pending.push(p) }
    );
    await Promise.all(pending);

    assert.equal(
      calls.some((call) => call.method === 'DELETE' && call.path === '/rest/v1/orders'),
      false
    );
    assert.equal(calls.some((call) => call.url.searchParams.has('expiresAt')), false);
    assert.ok(
      calls.some(
        (call) =>
          call.method === 'GET' &&
          call.path === '/rest/v1/orders' &&
          call.url.searchParams.get('status') === 'eq.Completed' &&
          call.url.searchParams.get('referencePhotoPath') === 'not.is.null'
      )
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
