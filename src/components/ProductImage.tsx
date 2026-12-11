import { useEffect, useState } from 'react';
import { CakeSlice } from 'lucide-react';

interface ProductImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function ProductImage({ src, alt, className = '' }: ProductImageProps) {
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

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
