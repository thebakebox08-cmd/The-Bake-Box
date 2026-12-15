import { compressProductImage } from './resizeImage';

export interface UploadedCakePicture {
  url: string;
  expiresAt: string;
}

/**
 * Compresses one reference picture in the browser and uploads it through the
 * Worker. The Worker returns a 24-hour signed link; the image never enters the
 * order payload or an application database table.
 */
export async function uploadCakeReferencePicture(
  file: File,
  sessionId: string
): Promise<UploadedCakePicture> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file.');
  }

  const dataUrl = await compressProductImage(file);
  const blob = await (await fetch(dataUrl)).blob();
  const response = await fetch('/api/cake-picture', {
    method: 'POST',
    headers: {
      'Content-Type': 'image/jpeg',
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

  const errorMessage =
    payload &&
    typeof payload === 'object' &&
    'error' in payload &&
    typeof (payload as { error?: unknown }).error === 'string'
      ? (payload as { error: string }).error
      : '';

  if (!response.ok) {
    throw new Error(errorMessage || 'Could not upload picture. Please try again.');
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof (payload as { url?: unknown }).url !== 'string' ||
    typeof (payload as { expiresAt?: unknown }).expiresAt !== 'string'
  ) {
    throw new Error('Could not upload picture. Please try again.');
  }

  return {
    url: (payload as { url: string }).url,
    expiresAt: (payload as { expiresAt: string }).expiresAt,
  };
}
