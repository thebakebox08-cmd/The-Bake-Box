/**
 * Receipt printer modal — opens over a warm espresso backdrop.
 * - Dark-chocolate slot (`bg-[#251B16]`) with confined amber/caramel glow (`rgba(#F9C855, .25)`).
 * - Receipt cream paper (`#F9F6F1`) with `#3D1F16` monospace ink.
 * - Subtle top inset shadow under the slot.
 * - CSS serrated/zigzag bottom edge feeding downward out of the slot.
 * - ~1.4s animation with a stepped-motor feel; honors `prefers-reduce-motion`.
 */
import { type ReactNode, useState, useEffect } from 'react';
import { ExternalLink } from 'lucide-react';
import { formatDateTime } from '../lib/receipt';
import { domToPng } from 'modern-screenshot';

const ANIMATION_DURATION = 1400;
const STEPPED_DELAY = 200; // 7 steps × 200ms = 1.4s

interface ReceiptPrinterModalProps {
  order: {
    ref: string;
    items: { name: string; quantity: number; unitPrice: number }[];
    total: number;
    createdAt: string;
    fulfillment: string;
    requiredDate: string;
    hasReferencePhoto?: boolean;
  };
  onClose: () => void;
  onPrintComplete?: () => void;
  whatsappNumber: string;
}

export function ReceiptPrinterModal({
  order,
  onClose,
  onPrintComplete,
  whatsappNumber,
}: {
  order: {
    ref: string;
    items: { name: string; quantity: number; unitPrice: number }[];
    total: number;
    createdAt: string;
    fulfillment: string;
    requiredDate: string;
    hasReferencePhoto?: boolean;
  };
  onClose: () => void;
  onPrintComplete?: () => void;
  whatsappNumber: string;
}): ReactNode {
  const [visible, setVisible] = useState(true);
  const [printed, setPrinted] = useState(false);

  // Detect prefers-reduced-motion
  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => {
      // no-op; pill buttons will appear based on printed timeout or immediate setBelow
    };
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, []);

  // Animation completes → reveal post-print pill buttons after ANIMATION_DURATION
  useEffect(() => {
    const timeout = setTimeout(() => {
      setPrinted(true); // reveal pill buttons after modal animation
    }, ANIMATION_DURATION);
    return () => clearTimeout(timeout);
  }, []);

  // If reduced-motion, show pill buttons immediately
  const shouldShowPrinted = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? true : printed;

  if (!visible) return null;

  const dateStr = formatDateTime(order.createdAt);
  const itemRows = order.items.map((it, i) => (
    <div
      key={i}
      className="flex items-baseline justify-between py-1 text-xs text-[#3D1F16]"
    >
      <span className="font-heading font-bold">{i + 1}. {it.name}</span>
      <span className="font-mono tabular-nums">×{it.quantity}</span>
      <span className="font-mono tabular-nums">₹{it.unitPrice.toLocaleString('en-IN')}</span>
      <span className="font-mono tabular-nums">₹{(it.quantity * it.unitPrice).toLocaleString('en-IN')}</span>
    </div>
  ));

  const photoLine = order.hasReferencePhoto
    ? <p className="mt-2 text-[11px] text-[#8C6D58]">Ref. Photo: Attach in WhatsApp</p>
    : null;

  return (
    <>
      {visible && (
        <div
          className="fixed inset-0 z-50 items-center justify-center p-4"
          onClick={onClose}
          aria-modal="true"
          role="dialog"
        >
          <div
            className="relative bg-[#2B1D16]/60 backdrop-blur-sm max-w-md w-full rounded-2xl p-6 transform overflow-hidden"
            style={{
              animation: `modalIn ${ANIMATION_DURATION}ms cubic-bezier(0.16, 1, 0.3, 1) forwards`,
            }}
          >
            {/* Shadow under the slot */}
            <div className="absolute top-0 left-0 right-0 h-6 bg-black/10 -translate-y-1/2 opacity-60" />
            {/* Slot (dark chocolate) with amber/car glow */}
            <div
              className="relative bg-[#251B16] h-16 rounded-t-md overflow-hidden mb-4"
              style={{
                boxShadow: '0 0 0 1px rgba(249, 246, 241, 0.3), 0 4px 12px rgba(0, 0, 0, 0.4)',
              }}
            >
              {/* Glow stripe along lower edge of slot */}
              <div
                className="absolute bottom-0 left-0 right-0 h-1.5 bg-gradient-to-t from-transparent via-amber-300/25 to-transparent"
                style={{
                  animation: 'glowPulse 2s ease-in-out infinite',
                }}
              />
            </div>

            {/* Receipt paper animation rise */}
            <div
              className="relative bg-[#F9F6F1] border border-[#E2D7C8] rounded-2xl p-6 shadow-sm receipt-print-wrapper"
              style={{
                animation: `receiptRise ${ANIMATION_DURATION}ms cubic-bezier(0.16, 1, 0.3, 1) forwards`,
              }}
            >
              <h3 className="font-heading text-base font-bold text-[#3D1F16] mb-4">THE BAKE BOX</h3>
              <p className="text-[11px] text-[#6B5E55] mb-4">Order <strong>{order.ref}</strong> {dateStr}</p>

              {itemRows}

              <div className="pt-3 border-t border-[#E5DACB] mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#5C4A3E]">Total</span>
                <span className="font-heading text-xl font-extrabold text-[#3D1F16] tabular-nums">₹{order.total.toLocaleString('en-IN')}</span>
              </div>

              {photoLine}
            </div>
          </div>
        </div>
      )}

      {/* Close button – inside the modal, fixed to top-right corner */}
      {visible && (
        <button
          onClick={onClose}
          className="absolute top-2 right-2 rounded-full bg-[#EFE8DE]/80 p-1.5 hover:bg-[#EFE8DE] text-[#4A251B] transition-colors"
          aria-label="Close printer modal"
        >
          <span className="font-bold text-xs" aria-hidden="true">✕</span>
        </button>
      )}

      {/* Serrated / zigzag bottom edge of the slot (visible through the paper cutout) – inside modal container */}
      {visible && (
        <div
          className="absolute bottom-0 left-1/2 -translate-x-1/2 w-10 h-6 bg-[#251B16] opacity-80"
          style={{
            animation: `serratedFeed ${ANIMATION_DURATION}ms step-end forwards`,
          }}
        >
          <div className="h-1.5 rounded-t-full bg-current" style={{ width: '30%', margin: '0 auto 1px' }} />
          <div className="h-1.5 rounded-t-full bg-current" style={{ width: '20%', margin: '0 auto 1px' }} />
          <div className="h-1.5 rounded-t-full bg-current" style={{ width: '25%', margin: '0 auto 1px' }} />
          <div className="h-1.5 rounded-t-full bg-current" style={{ width: '15%', margin: '0 auto 1px' }} />
          <div className="h-1.5 rounded-t-full bg-current" style={{ width: '18%', margin: '0 auto 1px' }} />
        </div>
      )}

      {/* Post-print pill buttons – appear after modal animation completes */}
      {shouldShowPrinted && (
        <div className="flex gap-3 pt-4">
          {/* Send to WhatsApp button */}
          <button
            onClick={() => window.open(`https://wa.me/${whatsappNumber || ''}?text=`, '_blank')}
            className="flex-1 py-2.5 px-5 rounded-full bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold uppercase tracking-[0.1em] transition-colors shadow-sm"
            aria-label="Send to WhatsApp"
          >
            <ExternalLink className="w-4 h-4" aria-hidden="true" />Send to WhatsApp
          </button>

          {/* Download Bill button – PNG export via modern-screenshot */}
          <button
            onClick={async () => {
              await document.fonts.ready;
              const element = document.querySelector('.receipt-print-wrapper') as HTMLElement;
              if (!element) return;
              const dataUrl = await domToPng(element, {
                width: 1240,
                height: 1748,
                quality: 2,
              });
              const link = document.createElement('a');
              link.download = `bill-${order.ref}.png`;
              link.href = dataUrl;
              link.click();
            }}
            className="flex-1 py-2.5 px-5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-white text-xs font-bold uppercase tracking-[0.1em] transition-colors shadow-sm"
            aria-label="Download Bill as PNG"
          >
            <ExternalLink className="w-4 h-4" aria-hidden="true" />Download Bill
          </button>
        </div>
      )}

      {/* Print-ready CSS (injected for the animation frames) */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @keyframes modalIn {
          from { opacity: 0; transform: scale(0.95) translateY(10px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes receiptRise {
          from { opacity: 0; transform: translateY(20px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes glowPulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.6; }
        }
        @keyframes serratedFeed {
          to { transform: translateY(1ch); }
        }
        @media (prefers-reduced-motion: reduce) {
          * {
            animation: none !important;
            transition: none !important;
          }
          .serratedFeed > div {
            animation: none !important;
          }
        }
      `,
        }}
      />
    </>
  );
}