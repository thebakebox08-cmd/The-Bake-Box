import { type ReactNode, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { ReceiptOrder } from '../lib/orders';
import { normalizeWhatsAppNumber } from '../lib/orders';
import { ThermalPrinterFeed } from './ThermalPrinterFeed';
import { BillOrderStatus } from './BillOrderStatus';

interface ReceiptPrinterModalProps {
  order: ReceiptOrder;
  onClose: () => void;
  onPrintComplete?: () => void;
  whatsappNumber: string;
}

/**
 * Full-viewport dark espresso thermal-printer stage wrapping the shared
 * bottom-up ThermalPrinterFeed choreography.
 */
export function ReceiptPrinterModal({
  order,
  onClose,
  onPrintComplete,
  whatsappNumber,
}: ReceiptPrinterModalProps): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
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
  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://the-bake-box.thebakebox08.workers.dev';
  const shortCode = order.ref || (order.id ? order.id.replace(/-/g, '').slice(0, 12) : '');
  const shortBillUrl = shortCode ? `${origin}/b/${shortCode}` : origin;
  const productNames = order.items.map((it) => it.name?.trim() || 'Item').join(', ') || 'Order';
  const fallbackText = [
    `Customer: ${order.customerName || 'Guest'}`,
    `Items: ${productNames}`,
    `Total: ₹${Number(order.total || 0).toLocaleString('en-IN')}`,
    `Track order & receipt: ${shortBillUrl}`,
  ].join('\n');
  const whatsappHref = order.id
    ? `/api/orders/${order.id}/whatsapp`
    : normalizedWhatsApp
      ? `https://wa.me/${normalizedWhatsApp}?text=${encodeURIComponent(fallbackText)}`
      : `/api/whatsapp-chat`;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Receipt for order ${order.ref}`}
      tabIndex={-1}
      className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden bg-[#120D0B] bg-[radial-gradient(circle_at_50%_42%,rgba(42,29,23,0.55)_0%,rgba(18,13,11,0.98)_78%)] outline-none"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close receipt"
        className="fixed right-4 top-4 z-50 inline-flex h-10 w-10 items-center justify-center border border-[#F9F6F1]/20 bg-[#1A120E]/90 text-[#F9F6F1] transition-colors hover:border-[#F9F6F1]/40 hover:bg-[#2A1D17] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      <div
        className="flex min-h-full w-full flex-col px-4 py-8 pt-[max(4.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:pt-8"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="my-auto mx-auto flex w-full max-w-lg flex-col items-center">
          <div className="mb-4 w-full max-w-[420px]">
            <BillOrderStatus
              status={order.status}
              requiredDate={order.requiredDate}
              fulfillment={order.fulfillment}
            />
          </div>
          <ThermalPrinterFeed
            order={order}
            whatsappHref={whatsappHref}
            variant="modal"
            onPrintComplete={onPrintComplete}
          />
          <p className="mt-4 w-full max-w-[420px] px-2 text-center text-[11px] leading-snug text-[#D8C7B8]">
            Save this link to check your live order status anytime.
          </p>
        </div>
      </div>
    </div>
  );
}
