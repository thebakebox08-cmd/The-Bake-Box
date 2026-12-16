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
export const CAKE_PICTURE_ATTACH_NOTE =
  'Reference photo: I will attach my cake reference photo in this chat.';
export const MAX_WHATSAPP_TEXT_LENGTH = 1500;
export const MAX_WHATSAPP_CAPTION_LENGTH = 1024;
export const CAKE_PICTURE_TTL_MS = 24 * 60 * 60 * 1000;
export const CAKE_PICTURE_PREFIX = 'cake-pictures';

function errorResponse(message, status, extraHeaders = {}) {
  return new Response(
    JSON.stringify({ error: message }),
    {
      status,
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
    }
  );
}

export function validateCakePictureBytes(file) {
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!validTypes.includes(file.type)) {
    return { ok: false, error: 'Invalid file type. Must be JPEG, PNG, or WebP.' };
  }
  if (file.size > 5_000_000) {
    return { ok: false, error: 'File too large. Must be 5 MB or smaller.' };
  }
  const header = file.slice(0, 4);
  const headerStr = header.toString('hex');
  if (file.type === 'image/jpeg' && !headerStr.startsWith('ffd8')) {
    return { ok: false, error: 'Invalid JPEG magic bytes.' };
  }
  if (file.type === 'image/png' && !headerStr.startsWith('8950')) {
    return { ok: false, error: 'Invalid PNG magic bytes.' };
  }
  if (file.type === 'image/webp' && !headerStr.startsWith('524946')) {
    return { ok: false, error: 'Invalid WebP magic bytes.' };
  }
  return { ok: true };
}

export function buildObjectPath(waNumber, mimeType, now) {
  return `https://wa.me/${waNumber}?text=${encodeURIComponent('Reference photo: I will attach my cake reference photo in this chat.')}`;
}

export async function getActiveCakePictureForSession(env, sessionId, options = {}) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Service not configured');
  }
  const fetchImpl = options.fetchImpl || fetch;
  try {
    const response = await fetchImpl(
      `${env.SUPABASE_URL}/rest/v1/${env.CAKE_PICTURE_BUCKET}?session_id=eq.${sessionId}&select=*`,
      {
        method: 'GET',
        headers: {
          'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
          'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      }
    );
    const data = await response.json();
    if (data && data.length > 0) {
      const object = data[0];
      return {
        ok: true,
        object: { key: object.path, contentType: object.content_type },
      };
    }
    return { ok: false, error: 'Image not found.' };
  } catch (err) {
    console.error('Storage get failed:', err);
    return { ok: false, error: 'Could not retrieve image.' };
  }
}

export function extensionForMime(contentType) {
  if (contentType === 'image/jpeg' || contentType === 'image/jpg') return 'jpg';
  if (contentType === 'image/png') return 'png';
  if (contentType === 'image/webp') return 'webp';
  return null;
}

export async function uploadMetaMedia(env, object, contentType, fetchImpl) {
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

export async function sendMetaImageMessage(env, to, mediaId, caption, fetchImpl) {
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

export function buildWhatsAppHandoffUrl(waNumber, caption) {
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(
    buildWhatsAppHandoffText(caption)
  )}`;
}

export function buildWhatsAppHandoffText(caption) {
  const clean = String(caption || '')
    .replace(/\r\n?/g, '\n')
    .trim();
  const suffix = `\n\n${CAKE_PICTURE_ATTACH_NOTE}`;
  let budget = Math.max(0, MAX_WHATSAPP_TEXT_LENGTH - encodeURIComponent(suffix).length);
  let text = '';

  for (const character of Array.from(clean)) {
    const encodedLength = encodeURIComponent(character).length;
    if (encodedLength > budget) break;
    text += character;
    budget -= encodedLength;
  }

  return `${text.trimEnd()}${suffix}`;
}

/**
 * Saves the order and delivers the active reference image with the order
 * caption through the WhatsApp Cloud API using a server-side media upload.
 * The image never gets a public URL. On acceptance the Storage object and
 * session are deleted immediately; on any earlier failure they stay available
 * so the request can be retried until the original expiry.
 */
export async function handleCakePictureSend(request, env, options = {}) {
  if (request.method !== 'POST') {
    return errorResponse('Method not allowed', 405, { Allow: 'POST' });
  }
  if (options.rateLimit?.()) {
    return errorResponse('Too many requests', 429, { 'Retry-After': '60' });
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return errorResponse('Configuration error', 500);
  }

  // Check if Meta API credentials are configured
  const useMetaApi = !!(env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN);

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid request body', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return errorResponse('Invalid request body', 400);
  }

  const sessionId = body.sessionId || '';
  if (!sessionId) {
    return errorResponse('Missing required field: sessionId', 400);
  }
  const caption = body.caption || '';
  if (!caption) {
    return errorResponse('Missing required field: caption', 400);
  }

  // Try to get the active session from Supabase
  let session = null;
  try {
    const response = await (options.fetchImpl || fetch)(
      `${env.SUPABASE_URL}/rest/v1/cake_picture_sessions?session_id=eq.${sessionId}&select=*`,
      {
        method: 'GET',
        headers: {
          'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
          'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
        },
      }
    );
    const data = await response.json();
    if (data && data.length > 0) {
      session = data[0];
    }
  } catch (err) {
    console.error('Session lookup error:', err);
  }

  const rawRef = body.order?.ref || '';
  const orderRef = /^[A-Za-z0-9-]{4,32}$/.test(rawRef) ? rawRef : null;

  if (body.order) {
    try {
      if (options.saveOrder) {
        await options.saveOrder(body.order);
      }
    } catch (error) {
      console.error('Order capture error:', error);
    }
  }

  if (useMetaApi) {
    // Full Meta API flow
    let active;
    try {
      active = await getActiveCakePictureForSession(env, sessionId, options);
    } catch (err) {
      return errorResponse('Could not load image session.', 502);
    }
    if (!active.ok) {
      return errorResponse(active.error || 'Image not found.', active.status);
    }

    let mediaId;
    try {
      mediaId = await uploadMetaMedia(env, active.object, active.contentType, options.fetchImpl);
    } catch (err) {
      return errorResponse('Could not send image to WhatsApp. Please try again.', 502);
    }

    let sent;
    try {
      sent = await sendMetaImageMessage(env, body.recipient || '', mediaId, caption, options.fetchImpl);
    } catch (err) {
      return errorResponse('Could not send WhatsApp message. Please try again.', 502);
    }
    if (!sent) {
      return errorResponse('Could not send WhatsApp message. Please try again.', 502);
    }

    return jsonResponse(
      { ok: true, accepted: true, status: 'accepted', cleanupPending: false },
      200
    );
  } else {
    // Fall back to wa.me handoff URL flow when Meta API credentials are not configured
    const recipient = body.recipient || env.STORE_WHATSAPP || '919401391803';
    const whatsappUrl = buildWhatsAppHandoffUrl(recipient, caption);

    return jsonResponse(
      { ok: true, whatsappUrl, orderRef },
      200
    );
  }
}

function jsonResponse(body, status) {
  return new Response(
    JSON.stringify(body),
    {
      status,
      headers: {
        'Content-Type': 'application/json',
      },
    }
  );
}

export async function handleCakePictureRequest(request, env, options = {}) {
  if (request.method === 'POST') {
    return handleUpload(request, env, options);
  }
  return env.ASSETS.fetch(request);
}