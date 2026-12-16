import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CAKE_PICTURE_BYTES,
  removeCakeReferencePicture,
  sendCakePictureOrder,
  uploadCakeReferencePicture,
  validateCakePictureFile,
} from './cakePicture';

const SESSION = '5c1f0a2e-7b4a-4f43-9f8e-2d1c3b4a5e6f';

function cakeFile(size = 32, type = 'image/jpeg', name = 'cake.jpg') {
  const bytes = new Uint8Array(Math.max(size, 4));
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return new File([bytes], name, { type });
}

test('validates picture file type and the 5 MB boundary', () => {
  assert.equal(MAX_CAKE_PICTURE_BYTES, 5_000_000);
  assert.equal(validateCakePictureFile(cakeFile(32)).ok, true);
  assert.equal(validateCakePictureFile(cakeFile(32, 'text/plain', 'cake.txt')).ok, false);
  assert.equal(validateCakePictureFile(cakeFile(MAX_CAKE_PICTURE_BYTES)).ok, true);
  assert.equal(validateCakePictureFile(cakeFile(MAX_CAKE_PICTURE_BYTES + 1)).ok, false);
});

test('uploads compressed bytes to the private Worker endpoint without expecting a URL', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    return new Response(
      JSON.stringify({
        ok: true,
        expiresAt: '2026-12-16T10:00:00.000Z',
        mimeType: 'image/jpeg',
        sizeBytes: 4,
        replaced: false,
        cleanupPending: false,
      }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const compressed = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], {
      type: 'image/jpeg',
    });
    const uploaded = await uploadCakeReferencePicture(cakeFile(64), SESSION, {
      compress: async () => compressed,
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/cake-picture');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(
      (calls[0].init.headers as Record<string, string>)['X-Upload-Session'],
      SESSION
    );
    assert.equal((calls[0].init.headers as Record<string, string>)['Content-Type'], 'image/jpeg');
    assert.equal(calls[0].init.body, compressed);
    assert.equal(uploaded.expiresAt, '2026-12-16T10:00:00.000Z');
    assert.equal(uploaded.replaced, false);
    assert.equal('url' in uploaded, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('upload surfaces server error message and rejects oversized files before network', async () => {
  let called = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    called = true;
    return new Response(JSON.stringify({ ok: false, error: 'Could not store image.' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    await assert.rejects(
      uploadCakeReferencePicture(cakeFile(MAX_CAKE_PICTURE_BYTES + 1), SESSION, {
        compress: async () => new Blob([]),
      }),
      /5 MB or smaller/
    );
    assert.equal(called, false);

    await assert.rejects(
      uploadCakeReferencePicture(cakeFile(64), SESSION, {
        compress: async () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], {
          type: 'image/jpeg',
        }),
      }),
      /Could not store image\./
    );
    assert.equal(called, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

const HANDOFF_URL = `https://wa.me/919401391803?text=${encodeURIComponent(
  'Order text\n\nReference photo: I will attach my cake reference photo in this chat.'
)}`;

test('sending the picture order posts session, caption, and order and returns the wa.me handoff URL', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    return new Response(
      JSON.stringify({ ok: true, whatsappUrl: HANDOFF_URL, orderRef: 'BB-FRONT' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const order = {
      ref: 'BB-FRONT',
      type: 'Custom Cake',
      customerName: 'Asha',
      customerPhone: '+91 98765 43210',
      fulfillment: 'Store Pickup',
      address: 'Store Pickup — Main Road',
      requiredDate: '2026-12-20',
      notes: '',
      items: [{ name: 'Custom Cake', quantity: 1, unitPrice: 1500 }],
      total: 1500,
    };
    const result = await sendCakePictureOrder({
      sessionId: SESSION,
      caption: 'Order text',
      order,
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/cake-picture/send');
    assert.equal(calls[0].init.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
      sessionId: SESSION,
      caption: 'Order text',
      order,
    });
    assert.deepEqual(result, { whatsappUrl: HANDOFF_URL, orderRef: 'BB-FRONT' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('picture order send rejects missing or non-wa.me handoff URLs', async () => {
  const originalFetch = globalThis.fetch;
  const responses = [
    { ok: true, orderRef: 'BB-NOURL' },
    { ok: true, whatsappUrl: 'https://evil.example/phish', orderRef: 'BB-BAD' },
    { ok: true, whatsappUrl: 'javascript:alert(1)', orderRef: 'BB-BAD' },
    { ok: true, whatsappUrl: 'http://wa.me/919401391803?text=hi', orderRef: 'BB-BAD' },
  ];
  let index = 0;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(responses[index++]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  try {
    for (let i = 0; i < responses.length; i += 1) {
      await assert.rejects(
        sendCakePictureOrder({ sessionId: SESSION, caption: 'Order text' }),
        /Could not prepare WhatsApp\. Please try again\./
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('failed picture order send throws the Worker error so the form can retry', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({ ok: false, error: 'Image not found.' }),
      { status: 404, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    await assert.rejects(
      sendCakePictureOrder({ sessionId: SESSION, caption: 'Order text' }),
      /Image not found\./
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('removing a picture calls DELETE with the upload session header', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ ok: true, removed: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    await removeCakeReferencePicture(SESSION);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/cake-picture');
    assert.equal(calls[0].init.method, 'DELETE');
    assert.equal(
      (calls[0].init.headers as Record<string, string>)['X-Upload-Session'],
      SESSION
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
