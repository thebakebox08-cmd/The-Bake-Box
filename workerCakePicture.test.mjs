import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAKE_PICTURE_TTL_MS,
  MAX_CAKE_PICTURE_BYTES,
  buildObjectPath,
  getActiveCakePictureForSession,
  handleCakePictureRequest,
  handleCakePictureSend,
  purgeExpiredCakePictures,
  validateCakePictureBytes,
} from './workerCakePicture.js';

const SESSION = '5c1f0a2e-7b4a-4f43-9f8e-2d1c3b4a5e6f';
const OTHER_SESSION = '9a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const STORAGE_BUCKET = 'cake-reference-images';
const PICTURE_PREFIX = 'cake-pictures';
const SUPABASE_URL = 'https://fake.supabase.co';
const SERVICE_KEY = 'test-service-role-key';
const PHONE_NUMBER_ID = '1234567890';
const WA_TOKEN = 'test-meta-token';
const STORE_WHATSAPP = '919401391803';
const T0 = Date.UTC(2026, 11, 15, 10, 0, 0);

function jpeg(size = 64) {
  const bytes = new Uint8Array(Math.max(size, 4));
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return bytes;
}

function png(size = 64) {
  const bytes = new Uint8Array(Math.max(size, 8));
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
}

function webp(size = 64) {
  const bytes = new Uint8Array(Math.max(size, 12));
  bytes.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  return bytes;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function headerValue(headers, name) {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers || {})) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

function shouldFail(value, key) {
  return typeof value === 'function' ? Boolean(value(key)) : Boolean(value);
}

/**
 * Supabase stand-in for metadata, atomic session swap, cleanup queue, private
 * Storage objects, and listing. Service-role headers are required on every call.
 */
function createFakeSupabase() {
  const objects = new Map();
  const sessions = new Map();
  const queue = new Map();
  const calls = [];
  const config = {
    nowMs: T0,
    failRpc: false,
    failQueueEnqueue: false,
    failStoragePut: false,
    failStorageDelete: () => false,
    failStorageList: false,
    failStorageGet: false,
    failSessionDelete: false,
    rpcDelayMs: 0,
    whatsappNumber: STORE_WHATSAPP,
  };
  let rpcLock = Promise.resolve();

  function withRpcLock(task) {
    const run = rpcLock.then(task, task);
    rpcLock = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  function nowIso() {
    return new Date(config.nowMs).toISOString();
  }

  function putObject(path, bytes, contentType, createdAt = nowIso()) {
    objects.set(path, {
      bytes: new Uint8Array(bytes),
      contentType,
      created_at: createdAt,
    });
  }

  async function fetchImpl(input, init = {}) {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    const headers = init.headers || {};
    const bodyText =
      typeof init.body === 'string'
        ? init.body
        : init.body instanceof Uint8Array || init.body == null
          ? null
          : String(init.body);
    const bodyBytes =
      init.body instanceof Uint8Array
        ? init.body.slice()
        : init.body instanceof ArrayBuffer
          ? new Uint8Array(init.body.slice(0))
          : null;
    calls.push({ method, path: url.pathname, search: url.search, headers, bodyText, bodyBytes });

    if (headers.apikey !== SERVICE_KEY || headers.Authorization !== `Bearer ${SERVICE_KEY}`) {
      return jsonResponse({ message: 'unauthorized' }, 401);
    }

    if (url.pathname === '/rest/v1/settings_store' && method === 'GET') {
      return jsonResponse([{ whatsappNumber: config.whatsappNumber }]);
    }

    const storageBase = `/storage/v1/object/${STORAGE_BUCKET}`;
    const storageListBase = `/storage/v1/object/list/${STORAGE_BUCKET}`;

    if (url.pathname === storageListBase && method === 'POST') {
      if (config.failStorageList) return jsonResponse({ message: 'list failed' }, 500);
      const body = JSON.parse(bodyText || '{}');
      const prefix = String(body.prefix || '').replace(/\/+$/, '');
      const limit = Number(body.limit) || 100;
      const offset = Number(body.offset) || 0;
      const matching = [...objects.entries()]
        .filter(([path]) => !prefix || path.startsWith(`${prefix}/`))
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(offset, offset + limit)
        .map(([path, object]) => ({
          name: prefix ? path.slice(prefix.length + 1) : path,
          id: path,
          updated_at: object.created_at,
          created_at: object.created_at,
          metadata: { mimetype: object.contentType, size: object.bytes.byteLength },
        }));
      return jsonResponse(matching);
    }

    if (url.pathname === storageBase && method === 'DELETE') {
      const body = JSON.parse(bodyText || '{}');
      const prefixes = Array.isArray(body.prefixes) ? body.prefixes : [];
      const current = nowIso();
      if (prefixes.some((path) => shouldFail(config.failStorageDelete, path))) {
        return jsonResponse({ message: 'delete failed' }, 500);
      }
      for (const prefix of prefixes) objects.delete(prefix);
      return jsonResponse(
        prefixes.map((name) => ({ name, bucket_id: STORAGE_BUCKET, created_at: current }))
      );
    }

    if (url.pathname.startsWith(`${storageBase}/`)) {
      const objectPath = url.pathname
        .slice(storageBase.length + 1)
        .split('/')
        .map((part) => decodeURIComponent(part))
        .join('/');

      if (method === 'POST' || method === 'PUT') {
        if (config.failStoragePut) return jsonResponse({ message: 'upload failed' }, 500);
        putObject(
          objectPath,
          bodyBytes || new Uint8Array(0),
          String(headerValue(headers, 'content-type') || 'application/octet-stream'),
          nowIso()
        );
        return jsonResponse({ Key: `${STORAGE_BUCKET}/${objectPath}`, Id: 'test-object-id' });
      }

      if (method === 'GET') {
        if (config.failStorageGet) return jsonResponse({ message: 'download failed' }, 500);
        const object = objects.get(objectPath);
        if (!object) return jsonResponse({ message: 'not found' }, 404);
        return new Response(object.bytes.slice(), {
          status: 200,
          headers: {
            'Content-Type': object.contentType,
            'Content-Length': String(object.bytes.byteLength),
          },
        });
      }
    }

    if (url.pathname === '/rest/v1/rpc/replace_cake_picture_session' && method === 'POST') {
      return withRpcLock(async () => {
        if (config.rpcDelayMs > 0) await delay(config.rpcDelayMs);
        if (config.failRpc) return jsonResponse({ message: 'rpc failed' }, 500);
        const body = JSON.parse(bodyText || '{}');
        if (!/^[0-9a-f-]{36}$/i.test(body.p_session_id || '')) {
          return jsonResponse({ message: 'invalid session' }, 400);
        }
        const previous = sessions.has(body.p_session_id)
          ? sessions.get(body.p_session_id).object_path
          : null;
        sessions.set(body.p_session_id, {
          session_id: body.p_session_id,
          object_path: body.p_object_path,
          mime_type: body.p_mime_type,
          size_bytes: body.p_size_bytes,
          expires_at: body.p_expires_at,
        });
        return jsonResponse(previous);
      });
    }

    if (url.pathname === '/rest/v1/cake_picture_sessions') {
      if (method === 'GET') {
        const filter = url.searchParams.get('session_id') || '';
        if (filter) {
          const id = filter.startsWith('eq.') ? filter.slice(3) : '';
          const row = sessions.get(id);
          return jsonResponse(row ? [row] : []);
        }
        const expiresFilter = url.searchParams.get('expires_at') || '';
        const inclusive = expiresFilter.startsWith('lte.');
        const cutoff =
          inclusive || expiresFilter.startsWith('lt.')
            ? expiresFilter.slice(inclusive ? 4 : 3)
            : null;
        const limit = Number(url.searchParams.get('limit')) || 100;
        const rows = [...sessions.values()]
          .filter((row) => {
            if (!cutoff) return true;
            return inclusive ? row.expires_at <= cutoff : row.expires_at < cutoff;
          })
          .slice(0, limit);
        return jsonResponse(rows);
      }
      if (method === 'DELETE') {
        if (config.failSessionDelete) {
          return jsonResponse({ message: 'session delete failed' }, 500);
        }
        const filter = url.searchParams.get('session_id') || '';
        const id = filter.startsWith('eq.') ? filter.slice(3) : '';
        sessions.delete(id);
        return new Response(null, { status: 204 });
      }
    }

    if (url.pathname === '/rest/v1/cake_picture_cleanup_queue') {
      if (method === 'GET') {
        const filter = url.searchParams.get('next_attempt_at') || '';
        const cutoff = filter.startsWith('lte.') ? filter.slice(4) : null;
        const limit = Number(url.searchParams.get('limit')) || 100;
        const rows = [...queue.values()]
          .filter((row) => !cutoff || row.next_attempt_at <= cutoff)
          .sort((a, b) => a.next_attempt_at.localeCompare(b.next_attempt_at))
          .slice(0, limit);
        return jsonResponse(rows);
      }
      if (method === 'POST') {
        if (config.failQueueEnqueue) {
          return jsonResponse({ message: 'queue enqueue failed' }, 500);
        }
        const body = JSON.parse(bodyText || '{}');
        const existing = queue.get(body.object_path);
        if (
          existing &&
          String(headerValue(headers, 'prefer') || '').includes('resolution=ignore-duplicates')
        ) {
          return new Response(null, { status: 201 });
        }
        queue.set(body.object_path, {
          object_path: body.object_path,
          reason: body.reason ?? existing?.reason ?? 'delete_failed',
          attempts: existing?.attempts ?? 0,
          last_error: body.last_error ?? existing?.last_error ?? '',
          next_attempt_at: existing?.next_attempt_at ?? nowIso(),
          created_at: existing?.created_at ?? nowIso(),
        });
        return new Response(null, { status: 201 });
      }
      if (method === 'PATCH') {
        const filter = url.searchParams.get('object_path') || '';
        const objectPath = filter.startsWith('eq.') ? decodeURIComponent(filter.slice(3)) : '';
        const row = queue.get(objectPath);
        if (row) queue.set(objectPath, { ...row, ...JSON.parse(bodyText || '{}') });
        return new Response(null, { status: 204 });
      }
      if (method === 'DELETE') {
        const filter = url.searchParams.get('object_path') || '';
        const objectPath = filter.startsWith('eq.') ? decodeURIComponent(filter.slice(3)) : '';
        queue.delete(objectPath);
        return new Response(null, { status: 204 });
      }
    }

    return jsonResponse({ message: `unhandled ${method} ${url.pathname}` }, 404);
  }

  return {
    fetchImpl,
    objects,
    sessions,
    queue,
    calls,
    config,
    putObject,
    env: {
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    },
    setNow(ms) {
      config.nowMs = ms;
    },
  };
}

/** In-memory Meta WhatsApp Cloud API stand-in. */
function createFakeMeta() {
  const calls = [];
  const config = {
    mediaStatus: 200,
    messageStatus: 200,
    failNetwork: false,
  };

  async function fetchImpl(input, init = {}) {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    const kind = url.pathname.endsWith('/media')
      ? 'media'
      : url.pathname.endsWith('/messages')
        ? 'message'
        : 'other';
    const call = {
      kind,
      method,
      path: url.pathname,
      headers: init.headers || {},
      body: init.body,
      form: null,
      json: null,
    };
    if (init.body instanceof FormData) {
      call.form = {};
      for (const [key, value] of init.body.entries()) {
        call.form[key] =
          value instanceof Blob
            ? {
                size: value.size,
                type: value.type,
                bytes: new Uint8Array(await value.arrayBuffer()),
              }
            : value;
      }
    } else if (typeof init.body === 'string') {
      try {
        call.json = JSON.parse(init.body);
      } catch {
        call.json = null;
      }
    }
    calls.push(call);

    if (config.failNetwork) throw new Error('meta network failed');
    if (kind === 'media') {
      if (config.mediaStatus !== 200) {
        return jsonResponse({ error: { message: 'media upload failed' } }, config.mediaStatus);
      }
      return jsonResponse({ id: 'meta-media-123' });
    }
    if (kind === 'message') {
      if (config.messageStatus !== 200) {
        return jsonResponse({ error: { message: 'message failed' } }, config.messageStatus);
      }
      return jsonResponse({ messages: [{ id: 'wamid.test' }] });
    }
    return jsonResponse({ error: 'unexpected meta path' }, 404);
  }

  return { calls, config, fetchImpl };
}

function createContext() {
  const fake = createFakeSupabase();
  const meta = createFakeMeta();
  const env = {
    ...fake.env,
    WHATSAPP_PHONE_NUMBER_ID: PHONE_NUMBER_ID,
    WHATSAPP_ACCESS_TOKEN: WA_TOKEN,
  };
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.hostname === 'graph.facebook.com') return meta.fetchImpl(input, init);
    return fake.fetchImpl(input, init);
  };
  const options = () => ({
    fetchImpl,
    now: () => fake.config.nowMs,
  });
  return { fake, meta, env, fetchImpl, options };
}

function uploadRequest(bytes, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.session !== null) {
    headers.set('X-Upload-Session', options.session ?? SESSION);
  }
  return new Request('https://bake.test/api/cake-picture', {
    method: 'POST',
    headers,
    body: bytes,
  });
}

function removeRequest(session = SESSION) {
  return new Request('https://bake.test/api/cake-picture', {
    method: 'DELETE',
    headers: { 'X-Upload-Session': session },
  });
}

function sendRequest(body, options = {}) {
  return new Request('https://bake.test/api/cake-picture/send', {
    method: options.method || 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(options.method ? {} : { body: JSON.stringify(body) }),
  });
}

async function upload(ctx, bytes, options = {}) {
  return handleCakePictureRequest(uploadRequest(bytes, options), ctx.env, ctx.options());
}

async function remove(ctx, session = SESSION) {
  return handleCakePictureRequest(removeRequest(session), ctx.env, ctx.options());
}

function storageUploadCalls(fake) {
  return fake.calls.filter(
    (call) =>
      call.path.startsWith(`/storage/v1/object/${STORAGE_BUCKET}/`) &&
      (call.method === 'POST' || call.method === 'PUT')
  );
}

function storageDeleteCalls(fake) {
  return fake.calls.filter(
    (call) =>
      call.method === 'DELETE' && call.path === `/storage/v1/object/${STORAGE_BUCKET}`
  );
}

function storageGetCalls(fake) {
  return fake.calls.filter(
    (call) =>
      call.method === 'GET' && call.path.startsWith(`/storage/v1/object/${STORAGE_BUCKET}/`)
  );
}

function storageListCalls(fake) {
  return fake.calls.filter(
    (call) =>
      call.method === 'POST' &&
      call.path === `/storage/v1/object/list/${STORAGE_BUCKET}`
  );
}

test('validates JPEG, PNG, and WebP magic bytes and 5 MB boundaries', () => {
  assert.deepEqual(validateCakePictureBytes(jpeg()), {
    ok: true,
    mimeType: 'image/jpeg',
    extension: 'jpg',
  });
  assert.equal(validateCakePictureBytes(png()).mimeType, 'image/png');
  assert.equal(validateCakePictureBytes(webp()).mimeType, 'image/webp');

  assert.equal(validateCakePictureBytes(new Uint8Array(0)).status, 400);
  assert.equal(
    validateCakePictureBytes(new TextEncoder().encode('GIF89a not supported')).status,
    415
  );
  assert.equal(
    validateCakePictureBytes(new TextEncoder().encode('<script>alert(1)</script>')).status,
    415
  );
  assert.equal(validateCakePictureBytes(jpeg(MAX_CAKE_PICTURE_BYTES)).ok, true);
  assert.equal(validateCakePictureBytes(jpeg(MAX_CAKE_PICTURE_BYTES + 1)).status, 413);
  assert.equal(MAX_CAKE_PICTURE_BYTES, 5_000_000);
});

test('rejects invalid or missing upload sessions before touching storage or Supabase', async () => {
  const ctx = createContext();

  for (const session of [
    null,
    '',
    'not-a-uuid',
    '../../orders',
    '5c1f0a2e-7b4a-4f43-9f8e-2d1c3b4a5e6',
  ]) {
    const response = await upload(ctx, jpeg(), { session });
    assert.equal(response.status, 400);
  }

  assert.equal(ctx.fake.calls.length, 0);
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.sessions.size, 0);
});

test('rejects a file whose declared type is image but contents are not an allowed image', async () => {
  const ctx = createContext();
  const response = await upload(ctx, new TextEncoder().encode('just some text'), {
    headers: { 'Content-Type': 'image/jpeg' },
  });

  assert.equal(response.status, 415);
  assert.match((await response.json()).error, /JPEG, PNG, or WebP/);
  assert.equal(ctx.fake.calls.length, 0);
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.sessions.size, 0);
});

test('rejects files over 5 MB without storing anything', async () => {
  const ctx = createContext();
  const oversized = jpeg(MAX_CAKE_PICTURE_BYTES + 1);
  const response = await upload(ctx, oversized);

  assert.equal(response.status, 413);
  assert.match((await response.json()).error, /5 MB/);
  assert.equal(ctx.fake.calls.length, 0);
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.sessions.size, 0);
});

test('accepts an upload at exactly the 5 MB limit and stores the full object in Supabase Storage', async () => {
  const ctx = createContext();
  const bytes = jpeg(MAX_CAKE_PICTURE_BYTES);
  const response = await upload(ctx, bytes);

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.sizeBytes, MAX_CAKE_PICTURE_BYTES);
  const session = ctx.fake.sessions.get(SESSION);
  assert.equal(session.size_bytes, MAX_CAKE_PICTURE_BYTES);
  assert.equal(ctx.fake.objects.get(session.object_path).bytes.byteLength, MAX_CAKE_PICTURE_BYTES);
  const put = storageUploadCalls(ctx.fake);
  assert.equal(put.length, 1);
  assert.equal(
    put[0].path,
    `/storage/v1/object/${STORAGE_BUCKET}/${session.object_path}`
  );
  assert.equal(put[0].bodyBytes.byteLength, MAX_CAKE_PICTURE_BYTES);
  assert.equal(headerValue(put[0].headers, 'x-upsert'), 'false');
});

test('first image is stored only in the private Supabase bucket and expires in 24 hours', async () => {
  const ctx = createContext();
  const bytes = png(128);
  const response = await upload(ctx, bytes, {
    headers: { 'Content-Type': 'application/octet-stream' },
  });

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.mimeType, 'image/png');
  assert.equal(body.sizeBytes, 128);
  assert.equal(body.replaced, false);
  assert.equal(body.expiresAt, new Date(T0 + CAKE_PICTURE_TTL_MS).toISOString());
  assert.equal('url' in body, false);

  const session = ctx.fake.sessions.get(SESSION);
  assert.ok(session);
  assert.match(
    session.object_path,
    new RegExp(String.raw`^${PICTURE_PREFIX}/${SESSION}-\d+-[0-9a-f]{8}\.png$`)
  );
  assert.equal(session.mime_type, 'image/png');
  assert.equal(session.size_bytes, 128);
  assert.equal(session.expires_at, new Date(T0 + CAKE_PICTURE_TTL_MS).toISOString());

  const stored = ctx.fake.objects.get(session.object_path);
  assert.ok(stored);
  assert.equal(stored.contentType, 'image/png');
  assert.deepEqual([...stored.bytes], [...bytes]);
  assert.equal(ctx.fake.objects.size, 1);
  assert.equal(ctx.fake.queue.size, 0);

  const put = storageUploadCalls(ctx.fake)[0];
  assert.equal(put.headers.apikey, SERVICE_KEY);
  assert.equal(put.headers.Authorization, `Bearer ${SERVICE_KEY}`);
  assert.equal(headerValue(put.headers, 'content-type'), 'image/png');
  assert.equal(headerValue(put.headers, 'cache-control'), 'max-age=0');
  assert.equal(
    ctx.fake.calls.every((call) => call.headers.apikey === SERVICE_KEY),
    true
  );
});

test('valid WebP upload is stored with webp content type', async () => {
  const ctx = createContext();
  const response = await upload(ctx, webp());

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.mimeType, 'image/webp');
  const session = ctx.fake.sessions.get(SESSION);
  assert.match(session.object_path, /\.webp$/);
  assert.equal(ctx.fake.objects.get(session.object_path).contentType, 'image/webp');
});

test('replacement deletes the previous Storage object and keeps one active image', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const firstPath = ctx.fake.sessions.get(SESSION).object_path;

  ctx.fake.setNow(T0 + 60_000);
  const response = await upload(ctx, png());

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.replaced, true);
  assert.equal(body.cleanupPending, false);
  const secondPath = ctx.fake.sessions.get(SESSION).object_path;
  assert.notEqual(secondPath, firstPath);
  assert.equal(ctx.fake.objects.has(firstPath), false);
  assert.equal(ctx.fake.objects.has(secondPath), true);
  assert.equal(ctx.fake.objects.size, 1);
  assert.equal(ctx.fake.sessions.size, 1);
  assert.equal(ctx.fake.queue.size, 0);
  assert.equal(storageDeleteCalls(ctx.fake).length, 1);
});

test('failed replacement leaves the old Storage image active and removes the new object', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const oldPath = ctx.fake.sessions.get(SESSION).object_path;
  const oldSession = { ...ctx.fake.sessions.get(SESSION) };

  ctx.fake.config.failRpc = true;
  ctx.fake.setNow(T0 + 60_000);
  const response = await upload(ctx, png());

  assert.equal(response.status, 500);
  assert.equal(ctx.fake.sessions.get(SESSION).object_path, oldPath);
  assert.deepEqual(ctx.fake.sessions.get(SESSION), oldSession);
  assert.equal(ctx.fake.objects.has(oldPath), true);
  assert.equal(ctx.fake.objects.size, 1);
  assert.equal(ctx.fake.queue.size, 0);
});

test('concurrent replacements leave one Storage object and delete every previous upload', async () => {
  const ctx = createContext();
  ctx.fake.config.rpcDelayMs = 5;
  const uploads = [jpeg(), png(), webp(), jpeg(), png(), webp()];

  const responses = await Promise.all(uploads.map((bytes) => upload(ctx, bytes)));
  assert.deepEqual(
    responses.map((response) => response.status),
    uploads.map(() => 201)
  );

  assert.equal(ctx.fake.sessions.size, 1);
  assert.equal(ctx.fake.objects.size, 1);
  const activePath = ctx.fake.sessions.get(SESSION).object_path;
  assert.equal(ctx.fake.objects.has(activePath), true);
  assert.equal(ctx.fake.queue.size, 0);
  assert.equal(
    ctx.fake.calls.filter((call) => call.path.endsWith('/replace_cake_picture_session')).length,
    uploads.length
  );
});

test('concurrent uploads for different sessions do not replace each other', async () => {
  const ctx = createContext();
  ctx.fake.config.rpcDelayMs = 5;

  const [first, second] = await Promise.all([
    upload(ctx, jpeg(), { session: SESSION }),
    upload(ctx, png(), { session: OTHER_SESSION }),
  ]);

  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(ctx.fake.sessions.size, 2);
  assert.equal(ctx.fake.objects.size, 2);
  assert.equal(ctx.fake.objects.has(ctx.fake.sessions.get(SESSION).object_path), true);
  assert.equal(ctx.fake.objects.has(ctx.fake.sessions.get(OTHER_SESSION).object_path), true);
});

test('Storage upload failure returns 502 and leaves the active image untouched', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const activePath = ctx.fake.sessions.get(SESSION).object_path;

  ctx.fake.config.failStoragePut = true;
  const response = await upload(ctx, png());

  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /Could not store image/);
  assert.equal(ctx.fake.sessions.get(SESSION).object_path, activePath);
  assert.equal(ctx.fake.objects.size, 1);
  assert.equal(ctx.fake.objects.has(activePath), true);
  assert.equal(ctx.fake.queue.size, 0);
});

test('missing Supabase service config fails safely for uploads and cron', async () => {
  const fake = createFakeSupabase();
  const env = { ...fake.env };
  delete env.SUPABASE_SERVICE_ROLE_KEY;
  const response = await handleCakePictureRequest(uploadRequest(jpeg()), env, {
    fetchImpl: fake.fetchImpl,
    now: () => fake.config.nowMs,
  });
  assert.equal(response.status, 500);
  assert.equal(fake.calls.length, 0);

  const purge = await purgeExpiredCakePictures(env, {
    fetchImpl: fake.fetchImpl,
    now: () => fake.config.nowMs,
  });
  assert.deepEqual(purge, { ok: false, reason: 'not_configured' });
  assert.equal(fake.calls.length, 0);
});

test('remove deletes the Storage object and session; repeated remove is a no-op', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const activePath = ctx.fake.sessions.get(SESSION).object_path;

  const first = await remove(ctx);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), {
    ok: true,
    removed: true,
    cleanupPending: false,
  });
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.objects.has(activePath), false);
  assert.equal(ctx.fake.sessions.size, 0);
  assert.equal(storageDeleteCalls(ctx.fake).length, 1);

  const second = await remove(ctx);
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), {
    ok: true,
    removed: false,
    cleanupPending: false,
  });
  assert.equal(storageDeleteCalls(ctx.fake).length, 1);
});

test('replacement succeeds when Storage delete fails; cron retries cleanup', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const oldPath = ctx.fake.sessions.get(SESSION).object_path;

  let allowDelete = false;
  ctx.fake.config.failStorageDelete = (key) => key === oldPath && !allowDelete;
  ctx.fake.setNow(T0 + 60_000);
  const response = await upload(ctx, png());

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.replaced, true);
  assert.equal(body.cleanupPending, true);
  assert.notEqual(ctx.fake.sessions.get(SESSION).object_path, oldPath);
  assert.equal(ctx.fake.objects.has(oldPath), true);
  assert.equal(ctx.fake.queue.size, 1);
  const queued = ctx.fake.queue.get(oldPath);
  assert.equal(queued.reason, 'replaced');
  assert.equal(queued.attempts, 0);

  ctx.fake.setNow(T0 + 30_000);
  await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(ctx.fake.objects.has(oldPath), true);
  assert.equal(ctx.fake.queue.size, 1);

  allowDelete = true;
  ctx.fake.setNow(T0 + 2 * 60 * 60 * 1000);
  const summary = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(summary.cleanup.deleted, 1);
  assert.equal(ctx.fake.objects.has(oldPath), false);
  assert.equal(ctx.fake.queue.size, 0);
  assert.equal(ctx.fake.objects.size, 1);
  assert.equal(ctx.fake.sessions.size, 1);
});

test('failed cleanup retry increments attempts and backs off without losing the queue item', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const oldPath = ctx.fake.sessions.get(SESSION).object_path;
  ctx.fake.config.failStorageDelete = (key) => key === oldPath;

  await remove(ctx);
  assert.equal(ctx.fake.sessions.size, 0);
  assert.equal(ctx.fake.objects.has(oldPath), true);
  assert.equal(ctx.fake.queue.size, 1);
  assert.equal(ctx.fake.queue.get(oldPath).reason, 'removed');

  const firstNow = T0 + 2 * 60 * 60 * 1000;
  ctx.fake.setNow(firstNow);
  const firstSummary = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(firstSummary.cleanup.retried, 1);
  assert.equal(ctx.fake.queue.get(oldPath).attempts, 1);
  assert.ok(Date.parse(ctx.fake.queue.get(oldPath).next_attempt_at) > firstNow);
  assert.equal(ctx.fake.objects.has(oldPath), true);

  ctx.fake.setNow(firstNow + 30_000);
  await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(ctx.fake.queue.get(oldPath).attempts, 1);

  ctx.fake.config.failStorageDelete = () => false;
  ctx.fake.setNow(firstNow + 3 * 60 * 60 * 1000);
  const finalSummary = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(finalSummary.cleanup.deleted, 1);
  assert.equal(ctx.fake.queue.size, 0);
  assert.equal(ctx.fake.objects.has(oldPath), false);
});

test('remove reports cleanup pending instead of failing when Storage deletion fails', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const activePath = ctx.fake.sessions.get(SESSION).object_path;
  ctx.fake.config.failStorageDelete = (key) => key === activePath;

  const response = await remove(ctx);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    removed: true,
    cleanupPending: true,
  });
  assert.equal(ctx.fake.sessions.size, 0);
  assert.equal(ctx.fake.objects.has(activePath), true);
  assert.equal(ctx.fake.queue.has(activePath), true);
});

test('expired sessions are kept before 24 hours and purged from Storage at 24 hours', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const activePath = ctx.fake.sessions.get(SESSION).object_path;

  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS - 1);
  const before = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(before.expired.expired, 0);
  assert.equal(ctx.fake.sessions.has(SESSION), true);
  assert.equal(ctx.fake.objects.has(activePath), true);

  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS);
  const after = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(after.expired.expired, 1);
  assert.equal(after.expired.cleanupPending, 0);
  assert.equal(ctx.fake.sessions.has(SESSION), false);
  assert.equal(ctx.fake.objects.has(activePath), false);
  assert.equal(ctx.fake.queue.size, 0);
});

test('expiration queues failed Storage deletion, removes the session, and retries later', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const activePath = ctx.fake.sessions.get(SESSION).object_path;
  ctx.fake.config.failStorageDelete = (key) => key === activePath;

  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS);
  const expired = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(expired.expired.expired, 1);
  assert.equal(expired.expired.cleanupPending, 1);
  assert.equal(ctx.fake.sessions.has(SESSION), false);
  assert.equal(ctx.fake.objects.has(activePath), true);
  assert.equal(ctx.fake.queue.get(activePath).reason, 'expired');

  ctx.fake.config.failStorageDelete = () => false;
  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS + 2 * 60 * 60 * 1000);
  const retried = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(retried.cleanup.deleted, 1);
  assert.equal(ctx.fake.objects.has(activePath), false);
  assert.equal(ctx.fake.queue.size, 0);
});

test('orphan purge removes only expired new-prefix uploads and never touches legacy references', async () => {
  const ctx = createContext();
  const oldKey = `${PICTURE_PREFIX}/old-abandoned.jpg`;
  const freshKey = `${PICTURE_PREFIX}/fresh-abandoned.jpg`;
  const legacyOldKey = 'references/legacy-old.jpg';
  const legacyFreshKey = 'references/legacy-fresh.jpg';
  const oldIso = new Date(T0 - CAKE_PICTURE_TTL_MS - 1).toISOString();
  ctx.fake.putObject(oldKey, jpeg(), 'image/jpeg', new Date(T0 - CAKE_PICTURE_TTL_MS).toISOString());
  ctx.fake.putObject(freshKey, jpeg(), 'image/jpeg', new Date(T0 - 60_000).toISOString());
  ctx.fake.putObject(legacyOldKey, jpeg(), 'image/jpeg', oldIso);
  ctx.fake.putObject(legacyFreshKey, jpeg(), 'image/jpeg', oldIso);
  ctx.fake.setNow(T0);

  const summary = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(summary.orphans.checked, 2);
  assert.equal(summary.orphans.deleted, 1);
  assert.equal(ctx.fake.objects.has(oldKey), false);
  assert.equal(ctx.fake.objects.has(freshKey), true);
  assert.equal(ctx.fake.objects.has(legacyOldKey), true);
  assert.equal(ctx.fake.objects.has(legacyFreshKey), true);
  assert.equal(ctx.fake.objects.size, 3);
  assert.equal(storageListCalls(ctx.fake).length, 1);
  assert.equal(
    storageListCalls(ctx.fake)[0].path,
    `/storage/v1/object/list/${STORAGE_BUCKET}`
  );
  assert.equal(JSON.parse(storageListCalls(ctx.fake)[0].bodyText).prefix, PICTURE_PREFIX);
});

test('orphan purge follows Storage offsets beyond the first 1000 objects', async () => {
  const ctx = createContext();
  const created = new Date(T0 - 60_000).toISOString();
  for (let index = 0; index < 1000; index += 1) {
    await ctx.fake.putObject(
      `${PICTURE_PREFIX}/a-fresh-${String(index).padStart(4, '0')}.jpg`,
      jpeg(),
      'image/jpeg',
      created
    );
  }
  const oldKey = `${PICTURE_PREFIX}/zzzz-old.jpg`;
  ctx.fake.putObject(
    oldKey,
    jpeg(),
    'image/jpeg',
    new Date(T0 - CAKE_PICTURE_TTL_MS - 1).toISOString()
  );
  ctx.fake.setNow(T0);

  const summary = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(summary.orphans.checked, 1001);
  assert.equal(summary.orphans.deleted, 1);
  assert.equal(ctx.fake.objects.has(oldKey), false);
  assert.equal(ctx.fake.objects.size, 1000);
  const lists = storageListCalls(ctx.fake);
  assert.equal(lists.length, 2);
  assert.equal(JSON.parse(lists[0].bodyText).offset, 0);
  assert.equal(JSON.parse(lists[1].bodyText).offset, 1000);
});

test('orphan purge is the fallback when Storage delete and queue enqueue both fail', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg())).status, 201);
  const oldPath = ctx.fake.sessions.get(SESSION).object_path;

  ctx.fake.config.failStorageDelete = (key) => key === oldPath;
  ctx.fake.config.failQueueEnqueue = true;
  ctx.fake.setNow(T0 + 60_000);
  const response = await upload(ctx, png());

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.cleanupPending, true);
  assert.equal(ctx.fake.objects.has(oldPath), true);
  assert.equal(ctx.fake.queue.size, 0);

  ctx.fake.config.failStorageDelete = () => false;
  ctx.fake.config.failQueueEnqueue = false;
  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS + 1);
  const summary = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(summary.orphans.deleted, 1);
  assert.equal(ctx.fake.objects.has(oldPath), false);
  assert.equal(ctx.fake.objects.size, 1);
  assert.equal(ctx.fake.sessions.size, 1);
});

test('Worker-side retrieval downloads private Storage bytes without any public URL', async () => {
  const ctx = createContext();
  const bytes = jpeg(256);
  assert.equal((await upload(ctx, bytes)).status, 201);

  const active = await getActiveCakePictureForSession(ctx.env, SESSION, ctx.options());
  assert.equal(active.ok, true);
  assert.equal(active.status, 200);
  assert.equal(active.contentType, 'image/jpeg');
  assert.equal(active.sizeBytes, 256);
  assert.equal(active.object.key, ctx.fake.sessions.get(SESSION).object_path);
  const fetched = new Uint8Array(await active.object.arrayBuffer());
  assert.deepEqual([...fetched], [...bytes]);
  assert.equal('url' in active, false);
  assert.equal(storageGetCalls(ctx.fake).length, 1);
  assert.equal(
    storageGetCalls(ctx.fake)[0].headers.Authorization,
    `Bearer ${SERVICE_KEY}`
  );
  assert.equal(JSON.stringify(active).includes('http'), false);

  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS);
  const expired = await getActiveCakePictureForSession(ctx.env, SESSION, ctx.options());
  assert.equal(expired.ok, false);
  assert.equal(expired.status, 404);
  assert.equal(storageGetCalls(ctx.fake).length, 1);

  const missing = await getActiveCakePictureForSession(ctx.env, OTHER_SESSION, ctx.options());
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 404);
});

test('worker routes /api/cake-picture and hourly cron runs orders, Storage cleanup, and RPC purge', async () => {
  const { default: worker } = await import('./worker.js');
  const ctx = createContext();
  const assetsCalls = [];
  const env = {
    ...ctx.env,
    ASSETS: {
      async fetch(request) {
        assetsCalls.push(request.url);
        return new Response('asset', { status: 200 });
      },
    },
  };

  const routeResponse = await worker.fetch(
    new Request('https://bake.test/api/cake-picture', { method: 'GET' }),
    env
  );
  assert.equal(routeResponse.status, 405);
  assert.equal(assetsCalls.length, 0);

  const sendRouteResponse = await worker.fetch(
    new Request('https://bake.test/api/cake-picture/send', { method: 'GET' }),
    env
  );
  assert.equal(sendRouteResponse.status, 405);
  assert.equal(assetsCalls.length, 0);

  const originalFetch = globalThis.fetch;
  const cronCalls = [];
  const waitUntilPromises = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    cronCalls.push(`${(init.method || 'GET').toUpperCase()} ${url.pathname}`);
    if (url.pathname === '/rest/v1/orders') {
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/rest/v1/cake_picture_cleanup_queue') {
      return jsonResponse([]);
    }
    if (url.pathname === '/rest/v1/cake_picture_sessions') {
      return jsonResponse([]);
    }
    if (url.pathname === `/storage/v1/object/list/${STORAGE_BUCKET}`) {
      return jsonResponse([]);
    }
    return jsonResponse({ message: 'unexpected cron request' }, 500);
  };

  try {
    await worker.scheduled(
      { cron: '15 * * * *' },
      env,
      {
        waitUntil(promise) {
          waitUntilPromises.push(promise);
        },
      }
    );
    await Promise.all(waitUntilPromises);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(waitUntilPromises.length, 1);
  assert.ok(cronCalls.includes('DELETE /rest/v1/orders'));
  assert.ok(cronCalls.includes('GET /rest/v1/cake_picture_cleanup_queue'));
  assert.ok(cronCalls.includes('GET /rest/v1/cake_picture_sessions'));
  assert.ok(cronCalls.includes(`POST /storage/v1/object/list/${STORAGE_BUCKET}`));
  assert.equal(
    cronCalls.filter((call) => call === `POST /storage/v1/object/list/${STORAGE_BUCKET}`).length,
    1
  );
});

test('send uploads active private Storage image to Meta and deletes it immediately after acceptance', async () => {
  const ctx = createContext();
  const bytes = jpeg(256);
  assert.equal((await upload(ctx, bytes)).status, 201);
  const saved = [];
  const caption = [
    '*NEW ORDER — THE BAKE BOX*',
    '*Customer:* Ananya Sharma',
    '*Phone:* +91 98640 11223',
    '*Fulfillment:* Home Delivery',
    '*Delivery Address:* House 12, Dibrugarh',
    '*Required Date:* 2026-12-20',
    '1. Custom Cake — ₹1,650',
    '   • Flavour: Belgian Dark Chocolate Truffle',
    '   • Size/Weight: 1 kg',
    '   • Eggless: Yes (100% Eggless)',
    '   • Toppings/Add-ons: Chocolate curls',
    '   • Occasion: Birthday',
    '   • Message on Cake: "Happy Birthday"',
    '*Total Estimated Amount: ₹1,650*',
  ].join('\n');

  const response = await handleCakePictureSend(
    sendRequest({
      sessionId: SESSION,
      caption,
      order: { ref: 'BB-SEND1', items: [] },
    }),
    ctx.env,
    {
      fetchImpl: ctx.fetchImpl,
      now: () => ctx.fake.config.nowMs,
      saveOrder: async (raw) => {
        saved.push(raw);
      },
    }
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.accepted, true);
  assert.equal(body.status, 'accepted');
  assert.equal('delivered' in body, false);
  assert.equal(body.cleanupPending, false);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].ref, 'BB-SEND1');

  const mediaCall = ctx.meta.calls.find((call) => call.kind === 'media');
  assert.equal(mediaCall.method, 'POST');
  assert.equal(mediaCall.path, `/v21.0/${PHONE_NUMBER_ID}/media`);
  assert.equal(mediaCall.headers.Authorization, `Bearer ${WA_TOKEN}`);
  assert.equal(mediaCall.form.messaging_product, 'whatsapp');
  assert.equal(mediaCall.form.type, 'image/jpeg');
  assert.deepEqual([...mediaCall.form.file.bytes], [...bytes]);

  const messageCall = ctx.meta.calls.find((call) => call.kind === 'message');
  assert.equal(messageCall.method, 'POST');
  assert.equal(messageCall.path, `/v21.0/${PHONE_NUMBER_ID}/messages`);
  assert.equal(messageCall.headers.Authorization, `Bearer ${WA_TOKEN}`);
  assert.equal(messageCall.json.messaging_product, 'whatsapp');
  assert.equal(messageCall.json.to, STORE_WHATSAPP);
  assert.equal(messageCall.json.type, 'image');
  assert.equal(messageCall.json.image.id, 'meta-media-123');
  assert.equal(messageCall.json.image.caption, caption);
  assert.equal('link' in messageCall.json.image, false);

  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.sessions.size, 0);
  assert.equal(storageDeleteCalls(ctx.fake).length, 1);
  assert.equal(storageGetCalls(ctx.fake).length, 1);
});

test('recipient changes made in settings_store take effect without code changes or hardcoding', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg(96))).status, 201);
  const first = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'First recipient' }),
    ctx.env,
    ctx.options()
  );
  assert.equal(first.status, 200);

  const NEW_RECIPIENT = '919876543210';
  ctx.fake.config.whatsappNumber = NEW_RECIPIENT;
  ctx.fake.setNow(T0 + 60_000);
  assert.equal((await upload(ctx, png(96))).status, 201);
  const second = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'Second recipient' }),
    ctx.env,
    ctx.options()
  );
  assert.equal(second.status, 200);

  const messages = ctx.meta.calls.filter((call) => call.kind === 'message');
  assert.equal(messages.length, 2);
  assert.equal(messages[0].json.to, STORE_WHATSAPP);
  assert.equal(messages[1].json.to, NEW_RECIPIENT);
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.sessions.size, 0);
});

test('failed WhatsApp media upload keeps Storage image and session so the same request can retry', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg(128))).status, 201);
  const objectPath = ctx.fake.sessions.get(SESSION).object_path;
  const request = () =>
    sendRequest({ sessionId: SESSION, caption: 'Retry order', order: { ref: 'BB-RETRY' } });

  ctx.meta.config.mediaStatus = 500;
  const failed = await handleCakePictureSend(request(), ctx.env, {
    fetchImpl: ctx.fetchImpl,
    now: () => ctx.fake.config.nowMs,
  });
  assert.equal(failed.status, 502);
  assert.equal(ctx.fake.objects.has(objectPath), true);
  assert.equal(ctx.fake.sessions.has(SESSION), true);
  assert.equal(ctx.meta.calls.filter((call) => call.kind === 'message').length, 0);
  assert.equal(storageDeleteCalls(ctx.fake).length, 0);

  ctx.meta.config.mediaStatus = 200;
  const retried = await handleCakePictureSend(request(), ctx.env, {
    fetchImpl: ctx.fetchImpl,
    now: () => ctx.fake.config.nowMs,
  });
  assert.equal(retried.status, 200);
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.sessions.size, 0);
  assert.equal(ctx.meta.calls.filter((call) => call.kind === 'media').length, 2);
  assert.equal(ctx.meta.calls.filter((call) => call.kind === 'message').length, 1);
  assert.equal(storageDeleteCalls(ctx.fake).length, 1);
});

test('failed WhatsApp message send keeps Storage image and session for retry', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, png(128))).status, 201);
  const objectPath = ctx.fake.sessions.get(SESSION).object_path;
  const request = () =>
    sendRequest({ sessionId: SESSION, caption: 'Retry message' });

  ctx.meta.config.messageStatus = 400;
  const failed = await handleCakePictureSend(request(), ctx.env, {
    fetchImpl: ctx.fetchImpl,
    now: () => ctx.fake.config.nowMs,
  });
  assert.equal(failed.status, 502);
  assert.equal(ctx.fake.objects.has(objectPath), true);
  assert.equal(ctx.fake.sessions.has(SESSION), true);
  assert.equal(storageDeleteCalls(ctx.fake).length, 0);

  ctx.meta.config.messageStatus = 200;
  const retried = await handleCakePictureSend(request(), ctx.env, {
    fetchImpl: ctx.fetchImpl,
    now: () => ctx.fake.config.nowMs,
  });
  assert.equal(retried.status, 200);
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.sessions.size, 0);
  assert.equal(storageDeleteCalls(ctx.fake).length, 1);
});

test('accepted WhatsApp send queues cleanup when immediate Storage delete fails', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg(128))).status, 201);
  const objectPath = ctx.fake.sessions.get(SESSION).object_path;
  ctx.fake.config.failStorageDelete = () => true;

  const response = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'Cleanup queue' }),
    ctx.env,
    { fetchImpl: ctx.fetchImpl, now: () => ctx.fake.config.nowMs }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.accepted, true);
  assert.equal(body.status, 'accepted');
  assert.equal(body.cleanupPending, true);
  assert.equal(ctx.fake.sessions.size, 0);
  assert.equal(ctx.fake.queue.has(objectPath), true);
  assert.equal(ctx.fake.queue.get(objectPath).reason, 'whatsapp_sent');
  assert.equal(ctx.fake.objects.has(objectPath), true);

  ctx.fake.config.failStorageDelete = () => false;
  const summary = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(summary.cleanup.deleted, 1);
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.queue.size, 0);
});

test('send validates config, session, caption, active image, and recipient without losing the image', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg(128))).status, 201);
  const objectPath = ctx.fake.sessions.get(SESSION).object_path;
  const noMeta = { ...ctx.env, WHATSAPP_PHONE_NUMBER_ID: '', WHATSAPP_ACCESS_TOKEN: '' };
  const options = { fetchImpl: ctx.fetchImpl, now: () => ctx.fake.config.nowMs };

  const unconfigured = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'Order' }),
    noMeta,
    options
  );
  assert.equal(unconfigured.status, 503);
  assert.equal(ctx.fake.objects.has(objectPath), true);
  assert.equal(ctx.meta.calls.length, 0);

  const badSession = await handleCakePictureSend(
    sendRequest({ sessionId: 'not-a-uuid', caption: 'Order' }),
    ctx.env,
    options
  );
  assert.equal(badSession.status, 400);

  const noCaption = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: '   ' }),
    ctx.env,
    options
  );
  assert.equal(noCaption.status, 400);

  const missingImage = await handleCakePictureSend(
    sendRequest({ sessionId: OTHER_SESSION, caption: 'Order' }),
    ctx.env,
    options
  );
  assert.equal(missingImage.status, 404);

  ctx.fake.config.whatsappNumber = '';
  const noRecipient = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'Order' }),
    ctx.env,
    options
  );
  assert.equal(noRecipient.status, 503);
  assert.equal(ctx.fake.objects.has(objectPath), true);
  assert.equal(ctx.meta.calls.length, 0);

  const wrongMethod = await handleCakePictureSend(
    sendRequest({}, { method: 'GET' }),
    ctx.env,
    options
  );
  assert.equal(wrongMethod.status, 405);
});

test('send rejects expired image and truncates long caption to WhatsApp limit', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg(64))).status, 201);
  const options = { fetchImpl: ctx.fetchImpl, now: () => ctx.fake.config.nowMs };

  ctx.fake.setNow(T0 + 60_000);
  const longCaption = 'x'.repeat(1500);
  const response = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: longCaption }),
    ctx.env,
    options
  );
  assert.equal(response.status, 200);
  const messageCall = ctx.meta.calls.find((call) => call.kind === 'message');
  assert.equal(messageCall.json.image.caption.length, 1024);

  assert.equal((await upload(ctx, jpeg(64))).status, 201);
  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS + 60_000);
  const expired = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'Expired order' }),
    ctx.env,
    options
  );
  assert.equal(expired.status, 404);
  assert.equal(ctx.meta.calls.filter((call) => call.kind === 'media').length, 1);
});

test('failed send preserves image for retry before expiry without resetting expiry', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg(96))).status, 201);
  const objectPath = ctx.fake.sessions.get(SESSION).object_path;
  const originalExpiry = ctx.fake.sessions.get(SESSION).expires_at;
  const options = { fetchImpl: ctx.fetchImpl, now: () => ctx.fake.config.nowMs };

  ctx.meta.config.mediaStatus = 500;
  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS - 1);
  const failed = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'Order before expiry' }),
    ctx.env,
    options
  );
  assert.equal(failed.status, 502);
  assert.equal(ctx.fake.objects.has(objectPath), true);
  assert.equal(ctx.fake.sessions.has(SESSION), true);
  assert.equal(ctx.fake.sessions.get(SESSION).expires_at, originalExpiry);

  ctx.meta.config.mediaStatus = 200;
  const retried = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'Order before expiry' }),
    ctx.env,
    options
  );
  assert.equal(retried.status, 200);
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.sessions.size, 0);
});

test('expired image is not sent after a prior failed attempt and is removed by cron', async () => {
  const ctx = createContext();
  assert.equal((await upload(ctx, jpeg(96))).status, 201);
  const objectPath = ctx.fake.objects.keys().next().value;
  const options = { fetchImpl: ctx.fetchImpl, now: () => ctx.fake.config.nowMs };

  ctx.meta.config.mediaStatus = 500;
  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS - 1);
  const failed = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'Failed order' }),
    ctx.env,
    options
  );
  assert.equal(failed.status, 502);

  ctx.meta.config.mediaStatus = 200;
  ctx.fake.setNow(T0 + CAKE_PICTURE_TTL_MS);
  const expired = await handleCakePictureSend(
    sendRequest({ sessionId: SESSION, caption: 'Expired order' }),
    ctx.env,
    options
  );
  assert.equal(expired.status, 404);
  assert.equal(ctx.meta.calls.filter((call) => call.kind === 'message').length, 0);
  assert.equal(ctx.fake.objects.has(objectPath), true);

  const summary = await purgeExpiredCakePictures(ctx.env, ctx.options());
  assert.equal(summary.expired.expired, 1);
  assert.equal(ctx.fake.objects.size, 0);
  assert.equal(ctx.fake.sessions.size, 0);
});

test('object paths are session-scoped and contain no user-supplied path characters', () => {
  const path = buildObjectPath(SESSION.toUpperCase(), 'image/jpeg', T0);
  assert.match(
    path,
    new RegExp(String.raw`^${PICTURE_PREFIX}/${SESSION}-${T0}-[0-9a-f]{8}\.jpg$`)
  );
});

test('no-image order handoff reads current settings_store.whatsappNumber on every request', async () => {
  const { default: worker } = await import('./worker.js');
  const env = {
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  };
  const NEXT_RECIPIENT = '919811122233';
  let currentNumber = STORE_WHATSAPP;
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    calls.push(`${method} ${url.pathname}`);
    if (url.pathname === '/rest/v1/settings_store' && method === 'GET') {
      return jsonResponse([{ whatsappNumber: currentNumber }]);
    }
    if (url.pathname === '/rest/v1/orders' && method === 'POST') {
      return new Response(null, { status: 204 });
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const first = await worker.fetch(
      new Request('https://bake.test/api/whatsapp-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (desktop)',
        },
        body: JSON.stringify({
          text: 'No-image order A',
          order: {
            ref: 'BB-NOIMG1',
            customerName: 'Asha',
            customerPhone: '919876543210',
            fulfillment: 'Store Pickup',
            items: [{ name: 'Cake', quantity: 1, unitPrice: 500 }],
          },
        }),
      }),
      env
    );
    assert.equal(first.status, 200);
    const html = await first.text();
    assert.ok(html.includes(`https://wa.me/${STORE_WHATSAPP}?text=`));
    assert.ok(html.includes(`https://web.whatsapp.com/send?phone=${STORE_WHATSAPP}&text=`));
    assert.equal(html.includes(NEXT_RECIPIENT), false);

    currentNumber = NEXT_RECIPIENT;
    const second = await worker.fetch(
      new Request('https://bake.test/api/whatsapp-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (iPhone; Mobile)',
        },
        body: JSON.stringify({ text: 'No-image order B' }),
      }),
      env
    );
    assert.equal(second.status, 302);
    const location = second.headers.get('location') || '';
    assert.ok(location.startsWith(`https://wa.me/${NEXT_RECIPIENT}?text=`));
    assert.equal(location.includes(STORE_WHATSAPP), false);

    currentNumber = '';
    const missing = await worker.fetch(
      new Request('https://bake.test/api/whatsapp-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'No-image order C' }),
      }),
      env
    );
    assert.equal(missing.status, 503);
    assert.equal(calls.filter((call) => call === 'POST /rest/v1/orders').length, 1);
    assert.equal(
      calls.filter((call) => call === 'GET /rest/v1/settings_store').length,
      3
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('contact link redirect resolves current settings_store.whatsappNumber server-side', async () => {
  const { default: worker } = await import('./worker.js');
  const env = {
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  };
  const NEXT_RECIPIENT = '919833344455';
  let currentNumber = STORE_WHATSAPP;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.pathname === '/rest/v1/settings_store') {
      return jsonResponse([{ whatsappNumber: currentNumber }]);
    }
    return jsonResponse({ message: 'unexpected request' }, 500);
  };

  try {
    const first = await worker.fetch(
      new Request('https://bake.test/api/whatsapp-chat', { method: 'GET' }),
      env
    );
    assert.equal(first.status, 302);
    assert.equal(first.headers.get('location'), `https://wa.me/${STORE_WHATSAPP}`);

    currentNumber = NEXT_RECIPIENT;
    const second = await worker.fetch(
      new Request('https://bake.test/api/whatsapp-chat', { method: 'GET' }),
      env
    );
    assert.equal(second.status, 302);
    assert.equal(second.headers.get('location'), `https://wa.me/${NEXT_RECIPIENT}`);

    currentNumber = '';
    const missing = await worker.fetch(
      new Request('https://bake.test/api/whatsapp-chat', { method: 'GET' }),
      env
    );
    assert.equal(missing.status, 503);

    const wrongMethod = await worker.fetch(
      new Request('https://bake.test/api/whatsapp-chat', { method: 'POST' }),
      env
    );
    assert.equal(wrongMethod.status, 405);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
