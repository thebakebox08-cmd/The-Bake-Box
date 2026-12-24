/**
 * Web Push helpers for order-status notifications.
 * Uses Web Crypto only (VAPID ES256 + RFC 8291 aes128gcm), no Node-only deps.
 */

export const ORDER_PUSH_STATUSES = ['Confirmed', 'Preparing', 'Ready', 'Completed'];

const STATUS_COPY = {
  Confirmed: {
    title: 'Order Confirmed',
    body: (ref) => `Your order ${ref} is confirmed. We'll start preparing it soon.`,
  },
  Preparing: {
    title: 'Order Being Prepared',
    body: (ref) => `Your order ${ref} is now being freshly prepared.`,
  },
  Ready: {
    title: 'Order Ready',
    body: (ref) => `Your order ${ref} is ready!`,
  },
  Completed: {
    title: 'Order Completed',
    body: (ref) => `Your order ${ref} is completed. Thank you for choosing THE BAKE BOX!`,
  },
};

const textEncoder = new TextEncoder();

export function formatPushNotification(status, orderRef) {
  const copy = STATUS_COPY[status];
  const ref = typeof orderRef === 'string' ? orderRef.trim() : '';
  if (!copy || !ref) return null;
  return {
    title: copy.title,
    body: copy.body(ref),
    icon: '/favicon.svg?v=2',
    url: `/bill/${encodeURIComponent(ref)}`,
    order_ref: ref,
    status,
  };
}

export function isValidPushSubscription(subscription) {
  if (!subscription || typeof subscription !== 'object') return false;
  const endpoint = subscription.endpoint;
  const p256dh = subscription.keys?.p256dh;
  const auth = subscription.keys?.auth;
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return false;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:') return false;
  } catch {
    return false;
  }
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return false;
  const p256dhBytes = base64UrlToBytes(p256dh);
  const authBytes = base64UrlToBytes(auth);
  return Boolean(p256dhBytes && p256dhBytes.length === 65 && authBytes && authBytes.length === 16);
}

function base64UrlToBytes(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concatBytes(...arrays) {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

function uint32BigEndian(value) {
  return new Uint8Array([
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ]);
}

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

async function importVapidPrivateKey(publicKey, privateKey) {
  const publicBytes = base64UrlToBytes(publicKey);
  const privateBytes = base64UrlToBytes(privateKey);
  if (!publicBytes || publicBytes.length !== 65 || publicBytes[0] !== 0x04) {
    throw new Error('Invalid VAPID public key');
  }
  if (!privateBytes || privateBytes.length !== 32) {
    throw new Error('Invalid VAPID private key');
  }
  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: bytesToBase64Url(publicBytes.slice(1, 33)),
      y: bytesToBase64Url(publicBytes.slice(33, 65)),
      d: bytesToBase64Url(privateBytes),
      ext: true,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
}

async function buildVapidHeader(endpoint, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  const publicKey = env.VAPID_PUBLIC_KEY;
  const privateKey = env.VAPID_PRIVATE_KEY;
  const subject = env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;

  const audience = new URL(endpoint).origin;
  const header = bytesToBase64Url(textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = bytesToBase64Url(
    textEncoder.encode(
      JSON.stringify({
        aud: audience,
        exp: nowSeconds + 12 * 60 * 60,
        sub: subject,
      })
    )
  );
  const unsigned = `${header}.${claims}`;
  const key = await importVapidPrivateKey(publicKey, privateKey);
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    textEncoder.encode(unsigned)
  );
  const jwt = `${unsigned}.${bytesToBase64Url(new Uint8Array(signature))}`;
  return `vapid t=${jwt}, k=${publicKey}`;
}

async function encryptPayload(subscription, payloadBytes) {
  const uaPublicBytes = base64UrlToBytes(subscription.keys.p256dh);
  const authSecret = base64UrlToBytes(subscription.keys.auth);
  if (!uaPublicBytes || uaPublicBytes.length !== 65 || !authSecret || authSecret.length !== 16) {
    throw new Error('Invalid push subscription keys');
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const ephemeral = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey));
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      ephemeral.privateKey,
      256
    )
  );

  const keyInfo = concatBytes(
    textEncoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );
  const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, textEncoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, textEncoder.encode('Content-Encoding: nonce\0'), 12);

  const plaintext = concatBytes(payloadBytes, new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext)
  );

  const recordSize = 4096;
  const header = concatBytes(salt, uint32BigEndian(recordSize), new Uint8Array([asPublicBytes.length]), asPublicBytes);
  return concatBytes(header, ciphertext);
}

/**
 * Send one Web Push message. Returns the fetch Response; throws on crypto/config errors.
 */
export async function sendWebPush(env, subscription, payload, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const nowSeconds = options.nowSeconds;
  const authorization = await buildVapidHeader(subscription.endpoint, env, nowSeconds);
  if (!authorization) throw new Error('VAPID keys not configured');

  const payloadBytes = textEncoder.encode(JSON.stringify(payload));
  const body = await encryptPayload(subscription, payloadBytes);

  return fetchImpl(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'normal',
    },
    body,
  });
}

/**
 * Best-effort push fan-out for an order status change.
 * Deletes stale 404/410 subscriptions; never throws.
 */
export async function notifyOrderStatusPush(env, orderRef, status, options = {}) {
  try {
    const payload = formatPushNotification(status, orderRef);
    if (!payload) return;
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return;

    const fetchImpl = options.fetchImpl || fetch;
    const headers = {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    };
    const listRes = await fetchImpl(
      `${env.SUPABASE_URL}/rest/v1/order_push_subscriptions?order_ref=eq.${encodeURIComponent(orderRef)}&select=id,endpoint,p256dh,auth`,
      { headers }
    );
    if (!listRes.ok) return;
    const rows = await listRes.json().catch(() => []);
    if (!Array.isArray(rows) || rows.length === 0) return;

    await Promise.allSettled(
      rows.map(async (row) => {
        try {
          const res = await sendWebPush(
            env,
            {
              endpoint: row.endpoint,
              keys: { p256dh: row.p256dh, auth: row.auth },
            },
            payload,
            { fetchImpl, nowSeconds: options.nowSeconds }
          );
          if (res.status === 404 || res.status === 410) {
            await fetchImpl(
              `${env.SUPABASE_URL}/rest/v1/order_push_subscriptions?id=eq.${encodeURIComponent(row.id)}`,
              { method: 'DELETE', headers }
            ).catch(() => {});
          }
        } catch (error) {
          console.error(JSON.stringify({ event: 'push.send.failed', ok: false, error: String(error) }));
        }
      })
    );
  } catch (error) {
    console.error(JSON.stringify({ event: 'push.notify.failed', ok: false, error: String(error) }));
  }
}
