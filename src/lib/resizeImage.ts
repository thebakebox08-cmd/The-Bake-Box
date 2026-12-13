import { BLUEPRINT_LIMITS } from '../types/bakery';
import { supabase } from '../supabase';

/**
 * Reads an image file, downscales it to 800px, and returns a JPEG data URL.
 * Rejects when the result would exceed the stored image cap.
 */
export function compressProductImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose an image file.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 800;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > BLUEPRINT_LIMITS.imageMax) {
          reject(new Error('Image is too large after compression. Use a smaller photo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(ev.target?.result ?? '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses a product image and uploads it to Supabase Storage.
 * Returns the public URL string to store in products.image.
 * Keeps base64 blobs out of the products table payload.
 */
export async function uploadProductImage(file: File): Promise<string> {
  const dataUrl = await compressProductImage(file);
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const fileName = `${crypto.randomUUID()}.jpg`;

  const { error } = await supabase
    .storage
    .from('product-images')
    .upload(fileName, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;

  const { data } = supabase.storage.from('product-images').getPublicUrl(fileName);
  return data.publicUrl;
}
