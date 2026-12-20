import { type ReactNode, useEffect, useState } from 'react';
import { formatCurrency } from '../bakeBoxLogic';
import { PhotoLightboxModal } from './PhotoLightboxModal';

export interface ThermalReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
  toppings?: string[];
  cakeMessage?: string;
}

export interface ThermalReceiptProps {
  ref: string;
  items: ThermalReceiptItem[];
  total: number;
  createdAt: string;
  customerName?: string;
  fulfillment?: string;
  address?: string;
  requiredDate?: string;
  hasReferencePhoto?: boolean;
  referencePhotoUrl?: string;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  delivery_distance_km?: number | null;
  deliveryDistanceKm?: number | null;
  delivery_fee?: number;
  deliveryFee?: number;
  className?: string;
}

function formatReceiptTimestamp(dateIso: string) {
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) return dateIso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRequiredDate(dateIso: string) {
  const date = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateIso;
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const BARCODE_WEIGHTS = [2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1, 2, 1, 3, 1, 2, 1, 1, 2, 3, 1, 2];

/**
 * Thermal receipt printed on warm cream `#F9F6F1` paper with crisp black `#111111`
 * monospace typography, dashed/double dividers, serrated top/bottom edges, and
 * a bottom barcode. Driven only by real order props.
 */
export function ThermalReceipt({
  ref,
  items,
  total,
  createdAt,
  customerName,
  fulfillment,
  address,
  requiredDate,
  hasReferencePhoto,
  referencePhotoUrl,
  delivery_lat,
  delivery_lng,
  delivery_distance_km,
  deliveryDistanceKm,
  delivery_fee,
  deliveryFee,
  className = '',
}: ThermalReceiptProps): ReactNode {
  const [copiedLocation, setCopiedLocation] = useState(false);
  const hasDeliveryCoords =
    typeof delivery_lat === 'number' &&
    Number.isFinite(delivery_lat) &&
    typeof delivery_lng === 'number' &&
    Number.isFinite(delivery_lng);
  const coordsText = hasDeliveryCoords
    ? `${delivery_lat.toFixed(6)}, ${delivery_lng.toFixed(6)}`
    : '';
  const mapsLocationUrl = hasDeliveryCoords
    ? `https://www.google.com/maps/search/?api=1&query=${delivery_lat.toFixed(6)},${delivery_lng.toFixed(6)}`
    : '';
  const handleCopyLocation = async () => {
    if (!coordsText) return;
    try {
      await navigator.clipboard.writeText(coordsText);
      setCopiedLocation(true);
      window.setTimeout(() => setCopiedLocation(false), 1500);
    } catch {
      window.prompt('Copy coordinates:', coordsText);
    }
  };
  const effectiveDeliveryFee = Math.max(
    0,
    Math.round(Number(delivery_fee ?? deliveryFee ?? 0) || 0)
  );
  const rawDistance =
    typeof delivery_distance_km === 'number'
      ? delivery_distance_km
      : typeof deliveryDistanceKm === 'number'
        ? deliveryDistanceKm
        : null;
  const isDelivery = /delivery/i.test(fulfillment ?? '');
  const [photoFailed, setPhotoFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setPhotoFailed(false);
    setLightboxOpen(false);
  }, [referencePhotoUrl]);

  const itemsSubtotal = items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
    0
  );
  const displayDeliveryFee =
    effectiveDeliveryFee > 0
      ? effectiveDeliveryFee
      : isDelivery && total > itemsSubtotal
        ? Math.round(total - itemsSubtotal)
        : 0;
  const displaySubtotal =
    displayDeliveryFee > 0 ? Math.max(0, total - displayDeliveryFee) : itemsSubtotal;
  const showPhoto = Boolean(referencePhotoUrl) && !photoFailed;

  return (
    <div className={`w-full font-mono text-[#111111] ${className}`.trim()}>
      <div className="receipt-zigzag-top w-full" aria-hidden="true" />

      <div className="border-x border-[#D6CEC2] bg-[#F9F6F1] px-5 pb-4 pt-5 shadow-[0_12px_28px_rgba(0,0,0,0.18)] sm:px-6">
        <div className="text-center">
          <p className="text-base font-extrabold uppercase tracking-[0.22em] text-[#111111]">
            THE BAKE BOX
          </p>
          <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444]">
            Artisan Bakes &amp; Celebration Cakes
          </p>
          <div className="mt-3 space-y-1 text-[10px] leading-relaxed text-[#333333]">
            {hasDeliveryCoords ? (
              <div className="flex items-center justify-center gap-2" data-screenshot-ignore="true">
                <button
                  type="button"
                  onClick={handleCopyLocation}
                  className="inline-flex items-center justify-center rounded-md border border-[#111111] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#111111] transition hover:bg-[#111111] hover:text-[#F9F6F1]"
                >
                  {copiedLocation ? 'Copied!' : 'Copy Location'}
                </button>
                <a
                  href={mapsLocationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-md border border-[#888888] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#333333] transition hover:border-[#111111] hover:text-[#111111]"
                >
                  Open Map
                </a>
              </div>
            ) : null}
            <p className="tabular-nums">{formatReceiptTimestamp(createdAt)}</p>
          </div>
        </div>

        <div className="my-3.5 border-t border-dashed border-[#888888]" aria-hidden="true" />

        <div className="space-y-3">
          {items.map((item, index) => (
            <div key={`${item.name}-${index}`} className="space-y-0.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <span className="w-5 shrink-0 pt-[1px] text-[10px] font-semibold tabular-nums text-[#555555]">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <p className="min-w-0 flex-1 break-words text-[12px] font-bold leading-snug text-[#111111]">
                    {item.name}
                  </p>
                </div>
                <p className="shrink-0 whitespace-nowrap text-xs font-bold tabular-nums text-[#111111]">
                  {formatCurrency(item.quantity * item.unitPrice)}
                </p>
              </div>
              <p className="text-[10px] tabular-nums text-[#444444]">
                {item.quantity} × {formatCurrency(item.unitPrice)}
              </p>
              {item.toppings && item.toppings.length > 0 && (
                <p className="text-[10px] leading-snug text-[#333333]">
                  Toppings: {item.toppings.join(', ')}
                </p>
              )}
              {item.cakeMessage && (
                <p className="text-[10px] leading-snug text-[#333333]">
                  Cake Msg: &quot;{item.cakeMessage}&quot;
                </p>
              )}
            </div>
          ))}
        </div>

        {displayDeliveryFee > 0 && (
          <div className="mt-3 space-y-1.5 border-t border-dashed border-[#888888] pt-2.5 text-[11px] font-bold text-[#111111]">
            <div className="flex items-baseline justify-between gap-4">
              <span className="uppercase tracking-[0.06em]">Subtotal</span>
              <span className="whitespace-nowrap tabular-nums">
                {formatCurrency(displaySubtotal)}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <span className="uppercase tracking-[0.06em]">
                Delivery Fee{typeof rawDistance === 'number' ? ` (${rawDistance.toFixed(1)} km)` : ''}
              </span>
              <span className="whitespace-nowrap tabular-nums">
                {formatCurrency(displayDeliveryFee)}
              </span>
            </div>
          </div>
        )}

        <div className="mt-4 flex items-baseline justify-between gap-4 border-y-2 border-double border-[#111111] py-2.5">
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#111111]">
            TOTAL
          </span>
          <span className="whitespace-nowrap text-2xl font-extrabold leading-none tabular-nums text-[#111111]">
            {formatCurrency(total)}
          </span>
        </div>

        {(customerName || fulfillment || requiredDate) && (
          <div className="mt-3.5 space-y-1 border-b border-dashed border-[#888888] pb-3 text-[10px] leading-relaxed text-[#333333]">
            {customerName && (
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0 uppercase">Customer</span>
                <span className="min-w-0 break-words text-right font-bold capitalize text-[#111111]">
                  {customerName}
                </span>
              </div>
            )}
            {fulfillment && (
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0 uppercase">Fulfillment</span>
                <span className="min-w-0 break-words text-right font-bold text-[#111111]">
                  {fulfillment}
                </span>
              </div>
            )}
            {fulfillment === 'Home Delivery' && address && (
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0 uppercase">Location</span>
                <span className="min-w-0 break-words text-right font-bold text-[#111111]">
                  {address}
                </span>
              </div>
            )}
            {requiredDate && (
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0 uppercase">Required</span>
                <span className="text-right font-bold tabular-nums text-[#111111]">
                  {formatRequiredDate(requiredDate)}
                </span>
              </div>
            )}
          </div>
        )}

        {showPhoto ? (
          <div className="mt-3 border-b border-dashed border-[#888888] pb-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#333333]">
                Ref. Cake Photo
              </p>
              <span className="text-[8px] font-bold uppercase tracking-[0.14em] text-[#6E4A3A]">
                Tap to zoom
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="Open full-screen cake reference photo"
              className="block w-full cursor-zoom-in border border-[#CFC7BA] bg-[#EFE8DE] p-1 text-left transition-opacity hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
            >
              <img
                src={referencePhotoUrl}
                alt="Custom cake reference"
                loading="eager"
                decoding="sync"
                onError={() => setPhotoFailed(true)}
                className="mx-auto max-h-44 w-full object-cover"
              />
            </button>
          </div>
        ) : (
          hasReferencePhoto && !referencePhotoUrl && (
            <p className="mt-3 border-b border-dashed border-[#888888] pb-3 text-[10px] font-bold uppercase tracking-[0.08em] leading-relaxed text-[#111111]">
              Ref. Photo: Attach in WhatsApp
            </p>
          )
        )}

        <div className="mt-4 text-center">
          <div
            className="mx-auto flex h-7 w-44 items-stretch justify-center gap-[1.5px]"
            aria-hidden="true"
          >
            {BARCODE_WEIGHTS.map((weight, idx) => (
              <span
                key={idx}
                className="bg-[#111111]"
                style={{ width: `${weight * 1.5}px` }}
              />
            ))}
          </div>
          <p className="mt-1.5 text-[9px] font-bold uppercase tracking-[0.2em] text-[#333333]">
            {ref}
          </p>
          <p className="mt-1 text-[9px] uppercase tracking-[0.18em] leading-relaxed text-[#555555]">
            Thank you for celebrating with us
          </p>
        </div>
      </div>

      <div className="receipt-zigzag w-full" aria-hidden="true" />

      {lightboxOpen && showPhoto && referencePhotoUrl && (
        <PhotoLightboxModal
          src={referencePhotoUrl}
          alt="Custom cake reference"
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
