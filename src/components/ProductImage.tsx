import { useEffect, useState } from 'react';
import { CakeSlice } from 'lucide-react';

interface ProductImageProps {
  src: string;
  alt: string;
  className?: string;
  /** Lazy by default. The hero/LCP image should pass `eager`. */
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
  /** Intrinsic dimensions reserve layout space (CLS). Defaults match bundled assets. */
  width?: number;
  height?: number;
}

/**
 * Only bundled local assets get a WebP sibling. Remote CMS/Firestore URLs keep
 * their original `src` untouched.
 */
function webpVariant(src: string): string | null {
  return /^\/src\/assets\/images\/[^/]+\.jpe?g$/i.test(src)
    ? src.replace(/\.jpe?g$/i, '.webp')
    : null;
}

export function ProductImage({
  src,
  alt,
  className = '',
  loading = 'lazy',
  fetchPriority = 'auto',
  width = 1200,
  height = 896,
}: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-biscuit/70 via-vanilla to-cream text-espresso p-4 text-center ${className}`}
      >
        <CakeSlice className="w-8 h-8 text-cherry/80 mb-2" aria-hidden="true" />
        <span className="text-xs font-semibold text-espresso/85 line-clamp-2 max-w-[18ch]">
          {alt || 'THE BAKE BOX'}
        </span>
      </div>
    );
  }

  const img = (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      width={width}
      height={height}
    />
  );

  const webp = webpVariant(src);
  if (!webp) return img;

  return (
    <picture>
      <source srcSet={webp} type="image/webp" />
      {img}
    </picture>
  );
}
