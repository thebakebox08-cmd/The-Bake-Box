import type { OrderPayload } from '../types/bakery';

export const MAX_CAKE_PICTURE_BYTES = 5_000_000;
const MAX_CAKE_PICTURE_MESSAGE = 'Image must be 5 MB or smaller.';

export interface UploadedCakePicture {
  expiresAt: string;
  mimeType: string;
  sizeBytes: number;
  replaced: boolean;
  cleanupPending: boolean;
}

export interface PictureOrderSendResult {
  whatsappUrl: string;
  orderRef: string | null;
}

export function validateCakePictureFile(file: File): { ok: boolean; error?: string } {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'Please choose an image file.' };
  }
  if (file.size > MAX_CAKE_PICTURE_BYTES) {
    return { ok: false, error: MAX_CAKE_PICTURE_MESSAGE };
  }
  return { ok: true };
}

async function compressToJpegBlob(file: File): Promise<Blob> {
  const { compressProductImage } = await import('./resizeImage');
  const dataUrl = await compressProductImage(file);
  return (await fetch(dataUrl)).blob();
}

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: unknown };
    if (typeof payload?.error === 'string' && payload.error.trim()) {
      return payload.error;
    }
  } catch {
    // Fall through to the generic message.
  }
  return fallback;
}

/**
 * Compresses one reference picture in the browser and uploads it through the
 * Worker into the private Supabase Storage bucket. The response never
 * contains a public URL.
 */
export async function uploadCakeReferencePicture(
  file: File,
  sessionId: string,
  options: { compress?: (file: File) => Promise<Blob> } = {}
): Promise<UploadedCakePicture> {
  const validation = validateCakePictureFile(file);
  if (!validation.ok) {
    throw new Error(validation.error || 'Please choose a valid image.');
  }

  const blob = await (options.compress || compressToJpegBlob)(file);
  const response = await fetch('/api/cake-picture', {
    method: 'POST',
    headers: {
      'Content-Type': blob.type || 'image/jpeg',
      'X-Upload-Session': sessionId,
    },
    body: blob,
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Fall back to the generic message below.
  }

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === 'object' &&
      typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : '';
    throw new Error(message || 'Could not upload picture. Please try again.');
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof (payload as { expiresAt?: unknown }).expiresAt !== 'string'
  ) {
    throw new Error('Could not upload picture. Please try again.');
  }

  const data = payload as {
    expiresAt: string;
    mimeType?: unknown;
    sizeBytes?: unknown;
    replaced?: unknown;
    cleanupPending?: unknown;
  };
  return {
    expiresAt: data.expiresAt,
    mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'image/jpeg',
    sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : blob.size,
    replaced: data.replaced === true,
    cleanupPending: data.cleanupPending === true,
  };
}

const HANDOFF_ERROR = 'Could not prepare WhatsApp. Please try again.';

function safeWhatsAppHandoffUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.trim() !== value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'wa.me' ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !/^\/\d{7,15}$/.test(url.pathname) ||
    !url.searchParams.get('text')
  ) {
    return null;
  }
  return value;
}

/**
 * Saves the picture order server-side and returns a wa.me handoff URL whose
 * recipient comes from the current settings_store.whatsappNumber. The image
 * stays private in Storage until expiry; no public URL is returned.
 */
export async function sendCakePictureOrder(params: {
  sessionId: string;
  caption: string;
  order?: OrderPayload;
}): Promise<PictureOrderSendResult> {
  const response = await fetch('/api/cake-picture/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: params.sessionId,
      caption: params.caption,
      ...(params.order ? { order: params.order } : {}),
    }),
  });

  if (!response.ok) {
    throw new Error(await readError(response, HANDOFF_ERROR));
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error(HANDOFF_ERROR);
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    (payload as { ok?: unknown }).ok !== true
  ) {
    throw new Error(HANDOFF_ERROR);
  }

  const data = payload as { whatsappUrl?: unknown; orderRef?: unknown };
  const whatsappUrl = safeWhatsAppHandoffUrl(data.whatsappUrl);
  if (!whatsappUrl) {
    throw new Error(HANDOFF_ERROR);
  }

  return {
    whatsappUrl,
    orderRef: typeof data.orderRef === 'string' && data.orderRef ? data.orderRef : null,
  };
}

/** Removes the current temporary picture immediately. */
export async function removeCakeReferencePicture(sessionId: string): Promise<void> {
  const response = await fetch('/api/cake-picture', {
    method: 'DELETE',
    headers: { 'X-Upload-Session': sessionId },
  });
  if (!response.ok) {
    throw new Error(await readError(response, 'Could not remove picture. Please try again.'));
  }
}
