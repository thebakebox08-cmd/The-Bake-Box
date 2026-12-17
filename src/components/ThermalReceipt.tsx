import { type ReactNode } from 'react';
import { formatCurrency } from '../bakeBoxLogic';

export interface ThermalReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface ThermalReceiptProps {
  ref: string;
  items: ThermalReceiptItem[];
  total: number;
  createdAt: string;
  fulfillment?: string;
  requiredDate?: string;
  hasReferencePhoto?: boolean;
  referencePhotoUrl?: string;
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

/**
 * Thermal receipt printed on cream `#F9F6F1` paper with `#3D1F16` ink and a
 * CSS `receipt-zigzag` serrated lower edge. Driven only by real order props.
 */
export function ThermalReceipt({
  ref,
  items,
  total,
  createdAt,
  fulfillment,
  requiredDate,
  hasReferencePhoto,
  referencePhotoUrl,
  className = '',
}: ThermalReceiptProps): ReactNode {
  return (
    <div className={`w-full text-[#3D1F16] ${className}`.trim()}>
      <div className="border-x border-t border-[#E2D7C8] bg-[#F9F6F1] px-5 pb-4 pt-8 shadow-[0_10px_24px_rgba(43,21,14,0.16)] sm:px-6">
        <div className="text-center">
          <p className="font-heading text-base font-extrabold uppercase tracking-[0.2em] text-[#3D1F16]">
            THE BAKE BOX
          </p>
          <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.22em] text-[#8C6D58]">
            Artisan Bakes &amp; Celebration Cakes
          </p>
          <div className="mt-3 space-y-0.5 font-mono text-[10px] leading-relaxed text-[#6B5E55]">
            <p className="break-words">
              Order <span className="font-bold text-[#3D1F16]">{ref}</span>
            </p>
            <p className="tabular-nums">{formatReceiptTimestamp(createdAt)}</p>
          </div>
        </div>

        <div className="my-4 border-t border-dashed border-[#CDBBA8]" aria-hidden="true" />

        <div className="space-y-3">
          {items.map((item, index) => (
            <div key={`${item.name}-${index}`} className="space-y-1">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 break-words font-heading text-[13px] font-bold leading-snug text-[#3D1F16]">
                  <span className="mr-1.5 font-mono text-[10px] font-semibold text-[#8C6D58]">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {item.name}
                </p>
                <p className="shrink-0 whitespace-nowrap font-mono text-xs font-bold tabular-nums text-[#3D1F16]">
                  {formatCurrency(item.quantity * item.unitPrice)}
                </p>
              </div>
              <p className="font-mono text-[10px] tabular-nums text-[#6B5E55]">
                {item.quantity} × {formatCurrency(item.unitPrice)}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-baseline justify-between gap-4 border-t-2 border-[#3D1F16] pt-3">
          <span className="font-heading text-xs font-bold uppercase tracking-[0.16em] text-[#3D1F16]">
            Total
          </span>
          <span className="whitespace-nowrap font-heading text-2xl font-extrabold leading-none tabular-nums text-[#3D1F16]">
            {formatCurrency(total)}
          </span>
        </div>

        {(fulfillment || requiredDate) && (
          <div className="mt-4 space-y-1 border-t border-dashed border-[#CDBBA8] pt-3 font-mono text-[10px] leading-relaxed text-[#6B5E55]">
            {fulfillment && (
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0">Fulfillment</span>
                <span className="min-w-0 break-words text-right font-bold text-[#3D1F16]">
                  {fulfillment}
                </span>
              </div>
            )}
            {requiredDate && (
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0">Required</span>
                <span className="text-right font-bold tabular-nums text-[#3D1F16]">
                  {formatRequiredDate(requiredDate)}
                </span>
              </div>
            )}
          </div>
        )}

        {referencePhotoUrl ? (
          <div className="mt-3 border-t border-dashed border-[#CDBBA8] pt-3">
            <p className="mb-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#8C6D58]">
              Ref. Cake Photo
            </p>
            <div className="overflow-hidden rounded-lg border border-[#E2D7C8] bg-[#EFE8DE] p-1">
              <img
                src={referencePhotoUrl}
                alt="Custom cake reference"
                loading="eager"
                decoding="sync"
                className="mx-auto max-h-40 w-full rounded object-cover"
              />
            </div>
          </div>
        ) : (
          hasReferencePhoto && (
            <p className="mt-3 border-t border-dashed border-[#CDBBA8] pt-3 font-mono text-[10px] font-bold uppercase tracking-[0.08em] leading-relaxed text-[#6E4A3A]">
              Ref. Photo: Attach in WhatsApp
            </p>
          )
        )}

        <p className="mt-4 text-center font-mono text-[9px] uppercase tracking-[0.18em] leading-relaxed text-[#8C6D58]">
          Thank you for celebrating with us
        </p>
      </div>

      <div className="receipt-zigzag w-full" aria-hidden="true" />
    </div>
  );
}
