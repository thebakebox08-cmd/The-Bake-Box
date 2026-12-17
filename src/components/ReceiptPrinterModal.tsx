import { type ReactNode, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { formatCurrency } from '../bakeBoxLogic';
import type { ReceiptOrder } from '../lib/orders';
import { normalizeWhatsAppNumber } from '../lib/orders';
import { ThermalPrinterFeed } from './ThermalPrinterFeed';

interface ReceiptPrinterModalProps {
  order: ReceiptOrder;
  onClose: () => void;
  onPrintComplete?: () => void;
  whatsappNumber: string;
}

/**
 * Receipt printer modal — dark-chocolate printer housing wrapping the shared
 * ThermalPrinterFeed component.
 */
export function ReceiptPrinterModal({
  order,
  onClose,
  onPrintComplete,
  whatsappNumber,
}: ReceiptPrinterModalProps): ReactNode {
  const [showControls, setShowControls] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, [onClose]);

  const normalizedWhatsApp = normalizeWhatsAppNumber(whatsappNumber);
  const whatsappMessage = `Hi THE BAKE BOX, here is my order ${order.ref}. Total: ${formatCurrency(order.total)}.${
    order.hasReferencePhoto ? ' I will attach my reference cake photo.' : ''
  }`;
  const whatsappHref = order.id
    ? `/api/orders/${order.id}/whatsapp`
    : normalizedWhatsApp
      ? `https://wa.me/${normalizedWhatsApp}?text=${encodeURIComponent(whatsappMessage)}`
      : `/api/whatsapp-chat`;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-[#2B1D16]/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
          tabIndex={-1}
          onClick={(event) => event.stopPropagation()}
          className="relative w-full max-w-[430px] overflow-hidden rounded-2xl border border-[#E2D7C8] bg-[#F9F6F1] text-left shadow-2xl outline-none"
        >
          {/* Printer housing header */}
          <div className="relative overflow-hidden bg-[#2B150E] px-5 pb-9 pt-5 text-center sm:px-6">
            <div
              className="pointer-events-none absolute -bottom-8 left-1/2 h-24 w-56 -translate-x-1/2 rounded-full bg-[#F9C855]/10 blur-2xl"
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="absolute right-3 top-3 z-30 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#F9F6F1]/15 bg-[#F9F6F1]/10 text-[#F9F6F1] transition-colors hover:bg-[#F9F6F1]/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9C855] focus-visible:ring-offset-2 focus-visible:ring-offset-[#2B150E]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#E9C98F]">
              The Bake Box
            </p>
            <h2
              id="receipt-modal-title"
              className="mt-1 font-heading text-xl font-extrabold tracking-tight text-[#F9F6F1] sm:text-2xl"
            >
              {showControls ? 'Your Bill Is Ready' : 'Printing Your Bill'}
            </h2>
            <p
              className="mx-auto mt-2 max-w-[285px] text-xs leading-relaxed text-[#D8C7B8]"
              role="status"
              aria-live="polite"
            >
              {showControls
                ? `Order ${order.ref} is saved. Send it on WhatsApp or download a copy.`
                : 'Your receipt is feeding out of the printer.'}
            </p>
          </div>

          <ThermalPrinterFeed
            order={order}
            whatsappHref={whatsappHref}
            variant="modal"
            onPrintComplete={onPrintComplete}
            onStatusChange={({ showControls: ready }) => setShowControls(ready)}
          />
        </div>
      </div>
    </div>
  );
}
