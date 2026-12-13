import { useEffect, useState } from 'react';
import { ChefHat } from 'lucide-react';
import { formatCurrency } from '../bakeBoxLogic';

/** Recreated "THE BAKE BOX" wordmark with the cake slice inside the B. */
export function BrandLogo({
  className = 'h-11 w-auto',
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <svg
      viewBox={compact ? '0 0 88 92' : '0 0 260 120'}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="THE BAKE BOX"
    >
      {!compact && (
        <text
          x="4"
          y="22"
          fill="#4A251B"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontSize="16"
          fontWeight="600"
          letterSpacing="4.5"
        >
          THE
        </text>
      )}

      <path
        d="M6 28H34C48 28 56 34 56 44C56 50 52 54 46 56C54 58 60 64 60 72C60 83 50 90 34 90H20V94H6V28Z"
        fill="#4A251B"
      />
      <g transform="translate(12, 44)">
        <path d="M19 6C20 2 23 1 25 1" stroke="#F9F6F1" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="18" cy="8.5" r="4" fill="#F9F6F1" />
        <path d="M3 16L18 9L34 19L3 16Z" fill="#F9F6F1" />
        <path d="M3 18.5L34 21.5V25L3 22V18.5Z" fill="#F9F6F1" />
        <path d="M3 24.5L34 27.5V31L3 28V24.5Z" fill="#F9F6F1" />
        <path d="M3 30.5L34 33.5V36.5L3 33.5V30.5Z" fill="#F9F6F1" />
      </g>

      {!compact && (
        <text
          x="58"
          y="88"
          fill="#4A251B"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontSize="74"
          fontWeight="900"
          letterSpacing="-3"
        >
          AKE
        </text>
      )}

      {!compact && (
        <text
          x="26"
          y="114"
          fill="#4A251B"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontSize="16"
          fontWeight="600"
          letterSpacing="5"
        >
          BOX
        </text>
      )}
    </svg>
  );
}

export function BakeryEmblem() {
  return (
    <svg
      width="28"
      height="22"
      viewBox="0 0 28 22"
      fill="none"
      className="mx-auto mb-2"
      aria-hidden="true"
    >
      <path d="M14 19C14 12 9 7 3 6C4 12 8 17 14 19Z" fill="#9E6B52" opacity="0.85" />
      <path d="M14 19C14 11 19 6 25 5C24 12 20 17 14 19Z" fill="#6E4A3A" />
      <circle cx="14" cy="4" r="2.2" fill="#4A251B" />
    </svg>
  );
}

export function VegIndicator({ eggless = true }: { eggless?: boolean }) {
  return (
    <span
      title={eggless ? '100% Eggless / Vegetarian' : 'Contains Egg'}
      className={`inline-flex items-center justify-center w-4 h-4 rounded-[3px] border bg-[#F9F6F1] shrink-0 ${
        eggless ? 'border-[#2E7D32]' : 'border-[#A63A2B]'
      }`}
    >
      <span
        className={`w-2 h-2 rounded-full ${eggless ? 'bg-[#2E7D32]' : 'bg-[#A63A2B]'}`}
      />
    </span>
  );
}

/** Safe image with a graceful fallback. */
export function BakeryImage({
  src,
  alt,
  className = '',
  eager = false,
  width,
  height,
}: {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
  width?: number;
  height?: number;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#E7DDD0] text-[#6E4A3A] ${className}`}
      >
        <ChefHat className="w-8 h-8 opacity-50 mb-1" aria-hidden="true" />
        <span className="text-xs font-medium opacity-70 px-2 text-center">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={eager ? 'high' : 'auto'}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function formatINR(amount: number, currencySymbol = '₹') {
  return formatCurrency(amount, currencySymbol);
}
