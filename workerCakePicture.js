/**
 * Temporary Custom Cake reference picture storage.
 *
 * Image bytes live only in the private Supabase Storage bucket
 * `cake-reference-images`. Supabase Postgres stores only one active object path
 * per upload session plus a cleanup retry queue. Upload, replacement,
 * retrieval, expiration, and deletion are all server-side with service-role
 * credentials that never reach the browser.
 */

export const CAKE_PICTURE_PATH = '/api/cake-picture';
export const CAKE_PICTURE_SEND_PATH = '/api/cake-picture/send';
export const CAKE_PICTURE_BUCKET = 'cake-reference-images';
export const MAX_CAKE_PICTURE_BYTES = 5_000_000;
const META_GRAPH_VERSION = 'v21.0';
const MAX_WHATSAPP_CAPTION_LENGTH = 1024;
const MAX_CAKE_PICTURE_MESSAGE = 'Image must be 5 MB or smaller.';
export const CAKE_PICTURE_TTL_MS = 24 * 60 * 60 * 1000;
// New uploads use a dedicated prefix. Legacy objects under `references/` are
// intentionally outside all cleanup scans until their removal is approved.
export const CAKE_PICTURE_PREFIX = 'cake-pictures';

const SESSION_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLEANUP_BASE_DELAY_MS = 60 * 1000;
const CLEANUP_MAX_DELAY_MS = 60 * 60 * 1000;
const CLEANUP_BATCH_SIZE = 100;
const EXPIRED_SESSION_BATCH_SIZE = 500;
const STORAGE_LIST_LIMIT = 1000;
const MAX_ORPHAN_LIST_PAGES = 20;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
};

function jsonResponse(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

function errorResponse(message, status, extraHeaders = {}) {
  return jsonResponse({ ok: false, error: message }, status, extraHeaders);
}

function supabaseHeaders(env, extra = {}) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    ...extra,
  };
}

function serviceConfigured(env) {
  return Boolean(env?.SUPABASE_URL && env?.SUPABASE_SERVICE_ROLE_KEY);
}

function logEvent(event, details = {}) {
  console.log(JSON.stringify({ event, ...details }));
}

export function isValidUploadSession(value) {
  return typeof value === 'string' && SESSION_ID_RE.test(value.trim());
}

export function detectImageMime(bytes) {
  if (!(bytes instanceof Uint8Array)) return null;

  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

function extensionForMime(mimeType) {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return null;
}

export function validateCakePictureBytes(bytes) {
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, status: 400, message: 'Empty image file.' };
  }
  if (bytes.byteLength > MAX_CAKE_PICTURE_BYTES) {
    return { ok: false, status: 413, message: MAX_CAKE_PICTURE_MESSAGE };
  }
  const mimeType = detectImageMime(bytes);
  if (!mimeType) {
    return {
      ok: false,
      status: 415,
      message: 'Unsupported image type. Use JPEG, PNG, or WebP.',
    };
  }
  return { ok: true, mimeType, extension: extensionForMime(mimeType) };
}

async function readBodyLimited(request, maxBytes) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    const error = new Error(MAX_CAKE_PICTURE_MESSAGE);
    error.code = 'TOO_LARGE';
    throw error;
  }

  if (!request.body) {
    return new Uint8Array(0);
  }

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        const error = new Error(MAX_CAKE_PICTURE_MESSAGE);
        error.code = 'TOO_LARGE';
        await reader.cancel().catch(() => {});
        throw error;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }

  if (chunks.length === 1) return chunks[0];

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export function buildObjectPath(sessionId, mimeType, nowMs = Date.now()) {
  const suffix =
    globalThis.crypto?.randomUUID?.().slice(0, 8) ||
    Math.random().toString(36).slice(2, 10);
  return `${CAKE_PICTURE_PREFIX}/${sessionId.toLowerCase()}-${nowMs}-${suffix}.${extensionForMime(
    mimeType
  )}`;
}

function encodeObjectPath(path) {
  return String(path)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function storageObjectUrl(env, path) {
  return `${env.SUPABASE_URL}/storage/v1/object/${CAKE_PICTURE_BUCKET}/${encodeObjectPath(path)}`;
}

async function uploadStorageObject(env, path, mimeType, bytes, fetchImpl) {
  const res = await fetchImpl(storageObjectUrl(env, path), {
    method: 'POST',
    headers: supabaseHeaders(env, {
      'Content-Type': mimeType,
      'cache-control': 'max-age=0',
      'x-upsert': 'false',
    }),
    body: bytes,
  });
  return { ok: res.ok, status: res.status };
}

async function deleteStorageObject(env, path, fetchImpl) {
  try {
    const res = await fetchImpl(
      `${env.SUPABASE_URL}/storage/v1/object/${CAKE_PICTURE_BUCKET}`,
      {
        method: 'DELETE',
        headers: supabaseHeaders(env, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prefixes: [path] }),
      }
    );
    // A missing object already counts as deleted, keeping deletes idempotent.
    if (res.ok || res.status === 404) {
      return { ok: true, status: res.status };
    }
    return {
      ok: false,
      status: res.status,
      error: `storage delete status ${res.status}`,
    };
  } catch (error) {
    return { ok: false, status: 0, error: String(error?.message || error) };
  }
}

async function downloadStorageObject(env, path, mimeType, fetchImpl) {
  const res = await fetchImpl(storageObjectUrl(env, path), {
    headers: supabaseHeaders(env),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`storage download failed: ${res.status}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const contentType = extensionForMime(mimeType)
    ? mimeType
    : res.headers.get('content-type') || 'application/octet-stream';
  return {
    key: path,
    size: bytes.byteLength,
    contentType,
    async arrayBuffer() {
      return bytes.slice().buffer;
    },
  };
}

async function enqueueCleanup(env, objectPath, reason, errorText, fetchImpl) {
  try {
    const res = await fetchImpl(
      `${env.SUPABASE_URL}/rest/v1/cake_picture_cleanup_queue`,
      {
        method: 'POST',
        headers: supabaseHeaders(env, {
          'Content-Type': 'application/json',
          Prefer: 'resolution=ignore-duplicates,return=minimal',
        }),
        body: JSON.stringify({
          object_path: objectPath,
          reason,
          last_error: String(errorText || '').slice(0, 500),
        }),
      }
    );
    if (!res.ok) {
      console.error(
        JSON.stringify({
          event: 'cake_picture.cleanup.enqueue_failed',
          status: res.status,
          object_path: objectPath,
        })
      );
    }
    return res.ok;
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.cleanup.enqueue_error',
        error: String(error?.message || error),
      })
    );
    return false;
  }
}

async function deleteObjectOrQueue(env, objectPath, reason, fetchImpl) {
  const result = await deleteStorageObject(env, objectPath, fetchImpl);
  if (result.ok) return { deleted: true, cleanupPending: false };

  await enqueueCleanup(
    env,
    objectPath,
    reason,
    result.error || `storage delete status ${result.status}`,
    fetchImpl
  );
  return { deleted: false, cleanupPending: true };
}

async function replaceSessionActive(
  env,
  sessionId,
  objectPath,
  mimeType,
  sizeBytes,
  expiresAt,
  fetchImpl
) {
  const res = await fetchImpl(
    `${env.SUPABASE_URL}/rest/v1/rpc/replace_cake_picture_session`,
    {
      method: 'POST',
      headers: supabaseHeaders(env, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        p_session_id: sessionId,
        p_object_path: objectPath,
        p_mime_type: mimeType,
        p_size_bytes: sizeBytes,
        p_expires_at: expiresAt,
      }),
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`replace_cake_picture_session failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const previous = await res.json();
  return typeof previous === 'string' ? previous : null;
}

async function getActiveSession(env, sessionId, fetchImpl) {
  const res = await fetchImpl(
    `${env.SUPABASE_URL}/rest/v1/cake_picture_sessions?session_id=eq.${encodeURIComponent(
      sessionId
    )}&select=session_id,object_path,mime_type,expires_at&limit=1`,
    { headers: supabaseHeaders(env) }
  );
  if (!res.ok) {
    throw new Error(`session lookup failed: ${res.status}`);
  }
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function deleteSessionRow(env, sessionId, fetchImpl) {
  const res = await fetchImpl(
    `${env.SUPABASE_URL}/rest/v1/cake_picture_sessions?session_id=eq.${encodeURIComponent(
      sessionId
    )}`,
    {
      method: 'DELETE',
      headers: supabaseHeaders(env, { Prefer: 'return=minimal' }),
    }
  );
  return res.ok;
}

async function handleUpload(request, env, options) {
  const fetchImpl = options.fetchImpl || fetch;
  const nowMs = options.now ? options.now() : Date.now();

  if (options.rateLimit?.()) {
    return errorResponse('Too many requests', 429, { 'Retry-After': '60' });
  }
  if (!serviceConfigured(env)) {
    console.error('Cake picture storage not configured: Supabase service config is not set');
    return errorResponse('Configuration error', 500);
  }

  const sessionId = (request.headers.get('X-Upload-Session') || '').trim();
  if (!isValidUploadSession(sessionId)) {
    return errorResponse('Invalid or missing upload session.', 400);
  }

  let bytes;
  try {
    bytes = await readBodyLimited(request, MAX_CAKE_PICTURE_BYTES);
  } catch (error) {
    if (error?.code === 'TOO_LARGE') {
      return errorResponse(MAX_CAKE_PICTURE_MESSAGE, 413);
    }
    return errorResponse('Could not read upload.', 400);
  }

  const validation = validateCakePictureBytes(bytes);
  if (!validation.ok) {
    return errorResponse(validation.message, validation.status);
  }

  const normalizedSession = sessionId.toLowerCase();
  const objectPath = buildObjectPath(normalizedSession, validation.mimeType, nowMs);

  let upload;
  try {
    upload = await uploadStorageObject(
      env,
      objectPath,
      validation.mimeType,
      bytes,
      fetchImpl
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.upload.storage_error',
        error: String(error?.message || error),
      })
    );
    return errorResponse('Could not store image. Please try again.', 502);
  }
  if (!upload.ok) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.upload.storage_failed',
        status: upload.status,
      })
    );
    return errorResponse('Could not store image. Please try again.', 502);
  }

  const expiresAt = new Date(nowMs + CAKE_PICTURE_TTL_MS).toISOString();
  let previousPath;
  try {
    previousPath = await replaceSessionActive(
      env,
      normalizedSession,
      objectPath,
      validation.mimeType,
      bytes.byteLength,
      expiresAt,
      fetchImpl
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.upload.session_swap_failed',
        error: String(error?.message || error),
      })
    );
    // Old active image stays untouched; remove the newly uploaded object.
    await deleteObjectOrQueue(env, objectPath, 'failed_replace_cleanup', fetchImpl);
    return errorResponse('Could not save image. Please try again.', 500);
  }

  let cleanupPending = false;
  if (previousPath && previousPath !== objectPath) {
    const oldDeletion = await deleteObjectOrQueue(
      env,
      previousPath,
      'replaced',
      fetchImpl
    );
    cleanupPending = oldDeletion.cleanupPending;
  }

  logEvent('cake_picture.upload.replaced', {
    session_id: normalizedSession,
    replaced: Boolean(previousPath && previousPath !== objectPath),
    cleanup_pending: cleanupPending,
  });

  return jsonResponse(
    {
      ok: true,
      expiresAt,
      mimeType: validation.mimeType,
      sizeBytes: bytes.byteLength,
      replaced: Boolean(previousPath && previousPath !== objectPath),
      cleanupPending,
    },
    201
  );
}

async function handleRemove(request, env, options) {
  const fetchImpl = options.fetchImpl || fetch;

  if (options.rateLimit?.()) {
    return errorResponse('Too many requests', 429, { 'Retry-After': '60' });
  }
  if (!serviceConfigured(env)) {
    console.error('Cake picture storage not configured: Supabase service config is not set');
    return errorResponse('Configuration error', 500);
  }

  const sessionId = (request.headers.get('X-Upload-Session') || '').trim().toLowerCase();
  if (!isValidUploadSession(sessionId)) {
    return errorResponse('Invalid or missing upload session.', 400);
  }

  let session;
  try {
    session = await getActiveSession(env, sessionId, fetchImpl);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.remove.lookup_failed',
        error: String(error?.message || error),
      })
    );
    return errorResponse('Could not load image session.', 500);
  }

  if (!session) {
    return jsonResponse({ ok: true, removed: false, cleanupPending: false }, 200);
  }

  const deletion = await deleteObjectOrQueue(
    env,
    session.object_path,
    'removed',
    fetchImpl
  );

  let sessionDeleted = false;
  try {
    sessionDeleted = await deleteSessionRow(env, sessionId, fetchImpl);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.remove.session_delete_error',
        error: String(error?.message || error),
      })
    );
  }

  if (!sessionDeleted) {
    return errorResponse('Could not update image session. Please try again.', 500);
  }

  return jsonResponse(
    { ok: true, removed: true, cleanupPending: deletion.cleanupPending },
    200
  );
}

/**
 * Server-side retrieval for WhatsApp delivery. Never returns a public or
 * signed URL; callers receive the private Storage bytes directly.
 */
export async function getActiveCakePictureForSession(env, sessionId, options = {}) {
  if (!serviceConfigured(env)) {
    return { ok: false, status: 500, error: 'Configuration error' };
  }
  if (!isValidUploadSession(sessionId)) {
    return { ok: false, status: 400, error: 'Invalid or missing upload session.' };
  }

  const fetchImpl = options.fetchImpl || fetch;
  const nowMs = options.now ? options.now() : Date.now();
  const normalizedSession = sessionId.trim().toLowerCase();

  let session;
  try {
    session = await getActiveSession(env, normalizedSession, fetchImpl);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.retrieve.lookup_failed',
        error: String(error?.message || error),
      })
    );
    return { ok: false, status: 502, error: 'Could not load image session.' };
  }

  if (!session || !session.object_path) {
    return { ok: false, status: 404, error: 'Image not found.' };
  }

  const expiresAtMs = Date.parse(session.expires_at || '');
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
    return { ok: false, status: 404, error: 'Image not found.' };
  }

  let object;
  try {
    object = await downloadStorageObject(
      env,
      session.object_path,
      session.mime_type,
      fetchImpl
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.retrieve.storage_error',
        error: String(error?.message || error),
      })
    );
    return { ok: false, status: 502, error: 'Could not load image.' };
  }

  if (!object) {
    return { ok: false, status: 404, error: 'Image not found.' };
  }

  return {
    ok: true,
    status: 200,
    object,
    contentType: object.contentType,
    sizeBytes: object.size,
    expiresAt: session.expires_at,
  };
}

/**
 * Retrieve a stored cake reference photo by its Storage object path.
 * Used by GET /api/orders/:id/photo to stream bytes on the same origin.
 */
export async function downloadCakePictureByPath(env, objectPath, fetchImpl = fetch) {
  if (!serviceConfigured(env) || typeof objectPath !== 'string' || !objectPath.trim()) {
    return null;
  }
  return downloadStorageObject(env, objectPath.trim(), '', fetchImpl);
}

export async function getStoreWhatsAppNumber(env, fetchImpl) {
  const res = await fetchImpl(
    `${env.SUPABASE_URL}/rest/v1/settings_store?select=whatsappNumber&limit=1`,
    { headers: supabaseHeaders(env) }
  );
  if (!res.ok) {
    throw new Error(`settings lookup failed: ${res.status}`);
  }
  const rows = await res.json();
  const raw = Array.isArray(rows) ? rows[0]?.whatsappNumber : '';
  const digits = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
  return /^\d{7,15}$/.test(digits) ? digits : null;
}

export function normalizeWhatsAppNumber(raw) {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  const withoutLeadingZero = digits.replace(/^0+/, '');
  const withCountry = withoutLeadingZero.length === 10 ? '91' + withoutLeadingZero : withoutLeadingZero;
  return /^\d{7,15}$/.test(withCountry) ? withCountry : null;
}

async function uploadMetaMedia(env, object, contentType, fetchImpl) {
  const bytes = await object.arrayBuffer();
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', contentType);
  form.append(
    'file',
    new Blob([bytes], { type: contentType }),
    `reference.${extensionForMime(contentType) || 'jpg'}`
  );

  const res = await fetchImpl(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/media`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` },
      body: form,
    }
  );
  const payload = await res.json().catch(() => null);
  if (!res.ok || typeof payload?.id !== 'string' || !payload.id) {
    throw new Error(`meta media upload failed: ${res.status}`);
  }
  return payload.id;
}

async function sendMetaImageMessage(env, to, mediaId, caption, fetchImpl) {
  const res = await fetchImpl(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'image',
        image: {
          id: mediaId,
          caption: caption.slice(0, MAX_WHATSAPP_CAPTION_LENGTH),
        },
      }),
    }
  );
  return res.ok;
}

/**
 * Delivers the active reference image with the order caption through the
 * WhatsApp Cloud API using a server-side media upload. The image never gets a
 * public URL. On acceptance the Storage object and session are deleted
 * immediately; on any earlier failure they stay available so the request can
 * be retried until the original expiry.
 */
export async function handleCakePictureSend(request, env, options = {}) {
  if (request.method !== 'POST') {
    return errorResponse('Method not allowed', 405, { Allow: 'POST' });
  }
  if (options.rateLimit?.()) {
    return errorResponse('Too many requests', 429, { 'Retry-After': '60' });
  }
  if (!serviceConfigured(env)) {
    console.error('Cake picture send skipped: Supabase service config is not set');
    return errorResponse('Configuration error', 500);
  }
  if (!env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_ACCESS_TOKEN) {
    console.error('Cake picture send skipped: WhatsApp Cloud API credentials are not set');
    return errorResponse('WhatsApp image sending not configured', 503);
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > 32_000) {
    return errorResponse('Request body too large', 413);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid request body', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return errorResponse('Invalid request body', 400);
  }

  const sessionId =
    typeof body.sessionId === 'string' ? body.sessionId.trim().toLowerCase() : '';
  if (!isValidUploadSession(sessionId)) {
    return errorResponse('Invalid or missing upload session.', 400);
  }
  const caption = typeof body.caption === 'string' ? body.caption.trim() : '';
  if (!caption) {
    return errorResponse('Missing required field: caption', 400);
  }

  const fetchImpl = options.fetchImpl || fetch;
  const active = await getActiveCakePictureForSession(env, sessionId, options);
  if (!active.ok) {
    return errorResponse(active.error || 'Image not found.', active.status);
  }

  let recipient;
  try {
    recipient = await getStoreWhatsAppNumber(env, fetchImpl);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.send.settings_failed',
        error: String(error?.message || error),
      })
    );
    return errorResponse('Configuration error', 500);
  }
  if (!recipient) {
    console.error('Cake picture send skipped: whatsappNumber not configured');
    return errorResponse('WhatsApp not configured', 503);
  }

  if (typeof options.saveOrder === 'function' && body.order != null) {
    try {
      await options.saveOrder(body.order);
    } catch (error) {
      // Match the text order flow: storage failure must not block WhatsApp.
      console.error('Order capture error:', error);
    }
  }

  let mediaId;
  try {
    mediaId = await uploadMetaMedia(env, active.object, active.contentType, fetchImpl);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.send.media_failed',
        error: String(error?.message || error),
      })
    );
    return errorResponse('Could not send image to WhatsApp. Please try again.', 502);
  }

  let sent;
  try {
    sent = await sendMetaImageMessage(env, recipient, mediaId, caption, fetchImpl);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.send.message_failed',
        error: String(error?.message || error),
      })
    );
    sent = false;
  }
  if (!sent) {
    return errorResponse('Could not send image to WhatsApp. Please try again.', 502);
  }

  const objectPath = active.object.key;
  const deletion = await deleteObjectOrQueue(env, objectPath, 'whatsapp_sent', fetchImpl);
  await deleteSessionRow(env, sessionId, fetchImpl).catch(() => false);

  // Meta's 2xx only means the API accepted the message. Actual delivery is
  // reported asynchronously by Meta webhook statuses, tracked separately.
  logEvent('cake_picture.send.accepted', {
    session_id: sessionId,
    cleanup_pending: deletion.cleanupPending,
  });

  return jsonResponse(
    { ok: true, accepted: true, status: 'accepted', cleanupPending: deletion.cleanupPending },
    200
  );
}

export async function handleCakePictureRequest(request, env, options = {}) {
  if (request.method === 'POST') {
    return handleUpload(request, env, options);
  }
  if (request.method === 'DELETE') {
    return handleRemove(request, env, options);
  }
  return errorResponse('Method not allowed', 405, { Allow: 'POST, DELETE' });
}

// ---------------------------------------------------------------------------
// Hourly cron cleanup
// ---------------------------------------------------------------------------

async function processCleanupQueue(env, fetchImpl, nowMs) {
  const nowIso = new Date(nowMs).toISOString();
  const res = await fetchImpl(
    `${env.SUPABASE_URL}/rest/v1/cake_picture_cleanup_queue?next_attempt_at=lte.${encodeURIComponent(
      nowIso
    )}&select=object_path,attempts&order=next_attempt_at.asc&limit=${CLEANUP_BATCH_SIZE}`,
    { headers: supabaseHeaders(env) }
  );
  if (!res.ok) {
    console.error(
      JSON.stringify({ event: 'cake_picture.cleanup.list_failed', status: res.status })
    );
    return { processed: 0, deleted: 0, retried: 0 };
  }

  const rows = await res.json();
  let deleted = 0;
  let retried = 0;

  for (const row of Array.isArray(rows) ? rows : []) {
    const objectPath = row?.object_path;
    if (!objectPath) continue;
    const deletion = await deleteStorageObject(env, objectPath, fetchImpl);
    if (deletion.ok) {
      await fetchImpl(
        `${env.SUPABASE_URL}/rest/v1/cake_picture_cleanup_queue?object_path=eq.${encodeURIComponent(
          objectPath
        )}`,
        {
          method: 'DELETE',
          headers: supabaseHeaders(env, { Prefer: 'return=minimal' }),
        }
      ).catch(() => {});
      deleted += 1;
      continue;
    }

    const attempts = (Number(row.attempts) || 0) + 1;
    const delayMs = Math.min(
      CLEANUP_MAX_DELAY_MS,
      CLEANUP_BASE_DELAY_MS * 2 ** Math.min(attempts - 1, 6)
    );
    await fetchImpl(
      `${env.SUPABASE_URL}/rest/v1/cake_picture_cleanup_queue?object_path=eq.${encodeURIComponent(
        objectPath
      )}`,
      {
        method: 'PATCH',
        headers: supabaseHeaders(env, {
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        }),
        body: JSON.stringify({
          attempts,
          last_error: deletion.error || `storage delete status ${deletion.status}`,
          next_attempt_at: new Date(nowMs + delayMs).toISOString(),
        }),
      }
    ).catch(() => {});
    retried += 1;
  }

  return { processed: rows?.length || 0, deleted, retried };
}

async function purgeExpiredSessions(env, fetchImpl, nowMs) {
  const nowIso = new Date(nowMs).toISOString();
  const res = await fetchImpl(
    `${env.SUPABASE_URL}/rest/v1/cake_picture_sessions?expires_at=lte.${encodeURIComponent(
      nowIso
    )}&select=session_id,object_path&limit=${EXPIRED_SESSION_BATCH_SIZE}`,
    { headers: supabaseHeaders(env) }
  );
  if (!res.ok) {
    console.error(
      JSON.stringify({ event: 'cake_picture.expire.list_failed', status: res.status })
    );
    return { expired: 0, cleanupPending: 0 };
  }

  const rows = await res.json();
  let expired = 0;
  let cleanupPending = 0;

  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.session_id || !row?.object_path) continue;
    const deletion = await deleteObjectOrQueue(
      env,
      row.object_path,
      'expired',
      fetchImpl
    );
    if (deletion.cleanupPending) cleanupPending += 1;
    await deleteSessionRow(env, row.session_id, fetchImpl).catch(() => false);
    expired += 1;
  }

  return { expired, cleanupPending };
}

async function listStorageObjects(env, fetchImpl, prefix, offset) {
  const res = await fetchImpl(
    `${env.SUPABASE_URL}/storage/v1/object/list/${CAKE_PICTURE_BUCKET}`,
    {
      method: 'POST',
      headers: supabaseHeaders(env, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        prefix,
        limit: STORAGE_LIST_LIMIT,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`storage list failed: ${res.status}`);
  }
  const objects = await res.json();
  return Array.isArray(objects) ? objects : [];
}

async function purgeOrphanObjects(env, fetchImpl, nowMs) {
  const cutoff = nowMs - CAKE_PICTURE_TTL_MS;
  const prefix = CAKE_PICTURE_PREFIX;
  let offset = 0;
  let checked = 0;
  let deleted = 0;
  let cleanupPending = 0;

  for (let page = 0; page < MAX_ORPHAN_LIST_PAGES; page += 1) {
    let pageObjects;
    try {
      pageObjects = await listStorageObjects(env, fetchImpl, prefix, offset);
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'cake_picture.orphan.list_failed',
          error: String(error?.message || error),
        })
      );
      break;
    }

    checked += pageObjects.length;
    const expiredPaths = [];

    for (const object of pageObjects) {
      const name = typeof object?.name === 'string' ? object.name : '';
      if (!name) continue;
      const uploadedAtMs = Date.parse(object.uploaded_at || object.created_at || '');
      if (!Number.isFinite(uploadedAtMs) || uploadedAtMs > cutoff) continue;
      expiredPaths.push(
        name.startsWith(`${prefix}/`) ? name : `${prefix}/${name}`
      );
    }

    let pageDeleted = 0;
    for (const objectPath of expiredPaths) {
      const deletion = await deleteObjectOrQueue(
        env,
        objectPath,
        'orphan_expired',
        fetchImpl
      );
      if (deletion.deleted) {
        deleted += 1;
        pageDeleted += 1;
      }
      if (deletion.cleanupPending) cleanupPending += 1;
    }

    if (pageObjects.length < STORAGE_LIST_LIMIT) break;
    // Deleted objects shift later rows toward the start of the listing.
    offset += pageObjects.length - pageDeleted;
  }

  return { checked, deleted, cleanupPending };
}

/**
 * Hourly worker cron: retry failed deletions, expire sessions older than
 * 24 hours, and delete abandoned orphaned storage objects older than 24 hours.
 */
export async function purgeExpiredCakePictures(env, options = {}) {
  if (!serviceConfigured(env)) {
    console.error('Cake picture purge skipped: Supabase service config is not set');
    return { ok: false, reason: 'not_configured' };
  }

  const fetchImpl = options.fetchImpl || fetch;
  const nowMs = options.now ? options.now() : Date.now();

  const summary = { cleanup: null, expired: null, orphans: null };
  try {
    summary.cleanup = await processCleanupQueue(env, fetchImpl, nowMs);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.cleanup.error',
        error: String(error?.message || error),
      })
    );
  }
  try {
    summary.expired = await purgeExpiredSessions(env, fetchImpl, nowMs);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.expire.error',
        error: String(error?.message || error),
      })
    );
  }
  try {
    summary.orphans = await purgeOrphanObjects(env, fetchImpl, nowMs);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cake_picture.orphan.error',
        error: String(error?.message || error),
      })
    );
  }

  logEvent('cake_picture.purge', summary);
  return { ok: true, ...summary };
}
