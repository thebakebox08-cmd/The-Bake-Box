/**
 * Temporary Custom Cake reference pictures.
 *
 * Pictures live in a private Supabase Storage bucket for 24 hours. The Worker
 * uploads and signs them with the service role key; no image bytes or links
 * are ever written to an application database table. An hourly cron removes
 * expired files.
 */

export const CAKE_PICTURE_PATH = '/api/cake-picture';
export const CAKE_PICTURE_BUCKET = 'cake-reference-images';
export const CAKE_PICTURE_PREFIX = 'references/';
export const CAKE_PICTURE_TTL_SECONDS = 24 * 60 * 60;
export const MAX_CAKE_PICTURE_BYTES = 1_000_000;

const MAX_LISTED_OBJECTS = 20_000;
const LIST_PAGE_LIMIT = 1000;
const OBJECT_NAME_PATTERN =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-(\d{13})\.jpg$/i;

const PICTURE_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

export function sanitizeUploadSessionId(value) {
  if (typeof value !== 'string') return null;
  const id = value.trim().toLowerCase();
  return OBJECT_NAME_PATTERN.test(`${id}-1700000000000.jpg`) ? id : null;
}

export function validateCakePictureUpload({ sessionId, contentType, bytes }) {
  const validSession = sanitizeUploadSessionId(sessionId);
  if (!validSession) {
    return { ok: false, status: 400, error: 'Invalid upload session.' };
  }
  if (typeof contentType !== 'string' || !/^image\/jpeg\s*(?:;|$)/i.test(contentType)) {
    return { ok: false, status: 415, error: 'Please upload a JPEG image.' };
  }
  if (!(bytes instanceof Uint8Array) || bytes.length < 4) {
    return { ok: false, status: 400, error: 'Invalid image file.' };
  }
  if (bytes.length > MAX_CAKE_PICTURE_BYTES) {
    return { ok: false, status: 413, error: 'Picture is too large. Please choose a smaller photo.' };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return { ok: false, status: 400, error: 'Invalid JPEG image.' };
  }
  return { ok: true, sessionId: validSession };
}

export function cakePictureObjectPath(sessionId, nowMs = Date.now()) {
  const id = sanitizeUploadSessionId(sessionId);
  if (!id) throw new Error('Invalid upload session.');
  return `${CAKE_PICTURE_PREFIX}${id}-${Math.trunc(nowMs)}.jpg`;
}

export function isExpiredCakePicture(name, nowMs = Date.now()) {
  const base = String(name || '').split('/').pop() || '';
  const match = OBJECT_NAME_PATTERN.exec(base);
  if (!match || !sanitizeUploadSessionId(match[1])) return false;
  const uploadedAt = Number(match[2]);
  if (!Number.isFinite(uploadedAt)) return false;
  return nowMs >= uploadedAt + CAKE_PICTURE_TTL_SECONDS * 1000;
}

function storageBaseUrl(env) {
  return `${String(env.SUPABASE_URL || '').replace(/\/+$/, '')}/storage/v1`;
}

function storageHeaders(env, extra = {}) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    ...extra,
  };
}

function normalizeObjectPath(name) {
  const raw = typeof name === 'string' ? name.replace(/^\/+/, '') : '';
  if (!raw || raw.endsWith('/')) return null;
  return raw.startsWith(CAKE_PICTURE_PREFIX) ? raw : `${CAKE_PICTURE_PREFIX}${raw}`;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...PICTURE_SECURITY_HEADERS,
    },
  });
}

async function listAllCakePictureObjects(env, prefix) {
  const items = [];
  for (let offset = 0; offset < MAX_LISTED_OBJECTS; offset += LIST_PAGE_LIMIT) {
    const res = await fetch(`${storageBaseUrl(env)}/object/list/${CAKE_PICTURE_BUCKET}`, {
      method: 'POST',
      headers: storageHeaders(env, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        prefix,
        limit: LIST_PAGE_LIMIT,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      }),
    });
    if (!res.ok) throw new Error(`Storage list failed: ${res.status}`);
    const page = await res.json();
    if (!Array.isArray(page) || page.length === 0) break;
    items.push(...page);
    if (page.length < LIST_PAGE_LIMIT) break;
  }
  return items;
}

async function deleteCakePictureObjects(env, paths) {
  for (let i = 0; i < paths.length; i += LIST_PAGE_LIMIT) {
    const res = await fetch(`${storageBaseUrl(env)}/object/${CAKE_PICTURE_BUCKET}`, {
      method: 'DELETE',
      headers: storageHeaders(env, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: paths.slice(i, i + LIST_PAGE_LIMIT) }),
    });
    if (!res.ok) throw new Error(`Storage delete failed: ${res.status}`);
  }
}

/** Removes earlier uploads for one browser session so only one picture stays active. */
async function deletePreviousSessionPictures(env, sessionId, keepPath) {
  const prefix = `${CAKE_PICTURE_PREFIX}${sessionId}-`;
  const items = await listAllCakePictureObjects(env, prefix);
  const paths = items
    .map((item) => normalizeObjectPath(item?.name))
    .filter((path) => path && path !== keepPath);
  if (paths.length > 0) await deleteCakePictureObjects(env, paths);
  return paths.length;
}

async function signCakePicture(env, objectPath) {
  const res = await fetch(
    `${storageBaseUrl(env)}/object/sign/${CAKE_PICTURE_BUCKET}/${objectPath}`,
    {
      method: 'POST',
      headers: storageHeaders(env, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn: CAKE_PICTURE_TTL_SECONDS }),
    }
  );
  if (!res.ok) throw new Error(`Storage sign failed: ${res.status}`);
  const data = await res.json();
  if (!data || typeof data.signedURL !== 'string') {
    throw new Error('Storage sign response missing signedURL');
  }
  if (/^https?:\/\//i.test(data.signedURL)) return data.signedURL;
  const path = data.signedURL.startsWith('/') ? data.signedURL : `/${data.signedURL}`;
  return `${storageBaseUrl(env)}${path}`;
}

/** POST /api/cake-picture — raw JPEG body with X-Upload-Session UUID header. */
export async function handleCakePictureUpload(request, env, options = {}) {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'POST', ...PICTURE_SECURITY_HEADERS },
    });
  }

  if (typeof options.rateLimit === 'function' && options.rateLimit()) {
    return new Response('Too many requests', {
      status: 429,
      headers: { 'Retry-After': '60', ...PICTURE_SECURITY_HEADERS },
    });
  }

  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Cake picture upload skipped: SUPABASE_SERVICE_ROLE_KEY is not set');
    return jsonResponse({ error: 'Picture uploads are not configured.' }, 503);
  }

  const sessionId = request.headers.get('x-upload-session');
  const contentType = request.headers.get('content-type') || '';
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_CAKE_PICTURE_BYTES) {
    return jsonResponse({ error: 'Picture is too large. Please choose a smaller photo.' }, 413);
  }

  let bytes;
  try {
    bytes = new Uint8Array(await request.arrayBuffer());
  } catch {
    return jsonResponse({ error: 'Could not read image file.' }, 400);
  }

  const validation = validateCakePictureUpload({ sessionId, contentType, bytes });
  if (!validation.ok) return jsonResponse({ error: validation.error }, validation.status);

  const now = Date.now();
  const objectPath = cakePictureObjectPath(validation.sessionId, now);
  const uploadUrl = `${storageBaseUrl(env)}/object/${CAKE_PICTURE_BUCKET}/${objectPath}`;

  try {
    const uploadRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: storageHeaders(env, {
        'Content-Type': 'image/jpeg',
        'cache-control': 'max-age=300',
        'x-upsert': 'true',
      }),
      body: bytes,
    });
    if (!uploadRes.ok) {
      console.error(
        JSON.stringify({ event: 'cake-picture.upload', ok: false, status: uploadRes.status })
      );
      return jsonResponse({ error: 'Could not upload picture. Please try again.' }, 502);
    }

    let signedUrl;
    try {
      signedUrl = await signCakePicture(env, objectPath);
    } catch (err) {
      await deleteCakePictureObjects(env, [objectPath]).catch(() => {});
      throw err;
    }

    try {
      await deletePreviousSessionPictures(env, validation.sessionId, objectPath);
    } catch (err) {
      console.error('Cake picture previous upload cleanup error:', err);
    }

    return jsonResponse({
      url: signedUrl,
      expiresAt: new Date(now + CAKE_PICTURE_TTL_SECONDS * 1000).toISOString(),
    });
  } catch (err) {
    console.error('Cake picture upload error:', err);
    return jsonResponse({ error: 'Could not upload picture. Please try again.' }, 502);
  }
}

/** Hourly cron: delete bucket files older than 24 hours. */
export async function purgeExpiredCakePictures(env, nowMs = Date.now()) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Cake picture purge skipped: SUPABASE_SERVICE_ROLE_KEY is not set');
    return { ok: false, deleted: 0 };
  }

  try {
    const items = await listAllCakePictureObjects(env, CAKE_PICTURE_PREFIX);
    const expiredPaths = items
      .map((item) => normalizeObjectPath(item?.name))
      .filter((path) => path && isExpiredCakePicture(path, nowMs));
    if (expiredPaths.length > 0) await deleteCakePictureObjects(env, expiredPaths);
    console.log(
      JSON.stringify({
        event: 'cake-pictures.purge',
        ok: true,
        deleted: expiredPaths.length,
        at: new Date().toISOString(),
      })
    );
    return { ok: true, deleted: expiredPaths.length };
  } catch (err) {
    console.error('Cake picture purge error:', err);
    return { ok: false, deleted: 0 };
  }
}
