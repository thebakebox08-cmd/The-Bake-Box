import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { AlertCircle, Download, Loader2, MessageCircle, Printer, RotateCcw, X } from 'lucide-react';
import { domToPng } from 'modern-screenshot';
import { formatCurrency } from '../bakeBoxLogic';
import { ThermalReceipt } from './ThermalReceipt';
import type { ReceiptOrder } from '../lib/orders';
import { normalizeWhatsAppNumber } from '../lib/orders';
import {
  playPrinterFeedSound,
  primePrinterAudio,
  stopPrinterSound,
} from '../lib/printerSound';

const PRINT_DURATION_MS = 1450;

interface ReceiptPrinterModalProps {
  order: ReceiptOrder;
  onClose: () => void;
  onPrintComplete?: () => void;
  whatsappNumber: string;
}

/**
 * Receipt printer modal — dark-chocolate printer slot with a warm amber slit,
 * stepped-motor thermal feed, CSS serrated paper edge, replay, WhatsApp handoff
 * and PNG download. All order data comes from real props.
 */
export function ReceiptPrinterModal({
  order,
  onClose,
  onPrintComplete,
  whatsappNumber,
}: ReceiptPrinterModalProps): ReactNode {
  const [printed, setPrinted] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printRun, setPrintRun] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const receiptRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onPrintCompleteRef = useRef(onPrintComplete);

  useLayoutEffect(() => {
    const feed = feedRef.current;
    const viewport = viewportRef.current;
    if (!feed || !viewport) return;

    let cancelled = false;
    const syncHeight = () => {
      if (cancelled) return;
      const height = feed.offsetHeight;
      if (height > 0) viewport.style.setProperty('--receipt-height', `${height}px`);
    };

    syncHeight();
    document.fonts?.ready.then(syncHeight).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [printRun, reducedMotion, order]);

  useEffect(() => {
    onPrintCompleteRef.current = onPrintComplete;
  }, [onPrintComplete]);

  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => setReducedMotion(mql.matches);
    handleChange();
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, []);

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

  useEffect(() => {
    if (reducedMotion) {
      setPrinting(false);
      setPrinted(true);
      onPrintCompleteRef.current?.();
      return;
    }

    setPrinting(false);
    setPrinted(false);

    let frameA = 0;
    let frameB = 0;
    let timer = 0;
    let feedStarted = false;

    // Paint one frame at translateY(-100%), then trigger the stepped feed.
    frameA = window.requestAnimationFrame(() => {
      frameB = window.requestAnimationFrame(() => {
        feedStarted = true;
        setPrinting(true);
        playPrinterFeedSound();
        timer = window.setTimeout(() => {
          setPrinted(true);
          onPrintCompleteRef.current?.();
        }, PRINT_DURATION_MS);
      });
    });

    return () => {
      window.cancelAnimationFrame(frameA);
      window.cancelAnimationFrame(frameB);
      if (feedStarted) window.clearTimeout(timer);
      stopPrinterSound();
    };
  }, [printRun, reducedMotion]);

  const handleReplay = () => {
    primePrinterAudio();
    setDownloadError('');
    setPrinting(false);
    setPrinted(false);
    setPrintRun((run) => run + 1);
  };

  const handleDownload = async () => {
    if (!receiptRef.current || downloading) return;
    setDownloadError('');
    setDownloading(true);

    try {
      await document.fonts.ready;
      const dataUrl = await domToPng(receiptRef.current, {
        scale: 2,
        backgroundColor: '#EFE8DE',
      });

      const safeRef = (order.ref || 'order').replace(/[^a-z0-9_-]+/gi, '-');
      const link = document.createElement('a');
      link.download = `bill-${safeRef}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error('Receipt download failed:', error);
      setDownloadError('Could not prepare the bill image. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const normalizedWhatsApp = normalizeWhatsAppNumber(whatsappNumber);
  const whatsappMessage = `Hi THE BAKE BOX, here is my order ${order.ref}. Total: ${formatCurrency(order.total)}.${
    order.hasReferencePhoto ? ' I will attach my reference cake photo.' : ''
  }`;
  const whatsappHref = order.id
    ? `/api/orders/${order.id}/whatsapp`
    : normalizedWhatsApp
      ? `https://wa.me/${normalizedWhatsApp}?text=${encodeURIComponent(whatsappMessage)}`
      : `/api/whatsapp-chat`;
  const showControls = printed || reducedMotion;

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

          {/* Printer slot + paper feed */}
          <div className="relative bg-[#E7DDD0] px-4 pb-4 sm:px-6">
            <div className="-mt-5 mx-auto w-full max-w-[350px]">
              <div className="relative z-20 rounded-t-xl border border-[#4A2A1E] bg-[#2B150E] px-3.5 pb-0 pt-3 shadow-[0_12px_28px_rgba(43,21,14,0.4)]">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.2em] text-[#E9C98F]/85">
                    <Printer className="h-3 w-3" aria-hidden="true" />
                    Thermal Receipt
                  </span>
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[#F9C855] shadow-[0_0_10px_rgba(249,200,85,0.9)]"
                    aria-hidden="true"
                  />
                </div>

                <div className="relative mt-2 h-3.5 overflow-hidden rounded-full border border-[#160A06] bg-[#120805] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]">
                  <div
                    className={`receipt-slit-glow absolute inset-x-2 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-[#F9C855] ${
                      printing ? 'is-printing' : ''
                    }`}
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div
                key={printRun}
                ref={viewportRef}
                className="receipt-viewport relative z-10 overflow-hidden px-1 sm:px-3"
              >
                <div
                  ref={feedRef}
                  className={`receipt-feed mx-auto w-full max-w-[326px] ${
                    printing && !reducedMotion ? 'is-printing' : ''
                  }`}
                >
                  <div ref={receiptRef}>
                    <ThermalReceipt
                      ref={order.ref}
                      items={order.items}
                      total={order.total}
                      createdAt={order.createdAt}
                      fulfillment={order.fulfillment}
                      requiredDate={order.requiredDate}
                      hasReferencePhoto={order.hasReferencePhoto}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Post-print actions */}
          <div className="border-t border-[#E2D7C8] bg-[#F9F6F1] p-4 sm:p-5">
            {showControls ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full bg-[#25D366] px-3 py-3 text-[11px] font-bold uppercase tracking-[0.06em] text-[#3D1F16] shadow-sm transition-colors hover:bg-[#1FB858] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] sm:gap-2 sm:px-4"
                  >
                    <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Send to WhatsApp</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={downloading}
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full bg-[#6E4A3A] px-3 py-3 text-[11px] font-bold uppercase tracking-[0.06em] text-[#F9F6F1] shadow-sm transition-colors hover:bg-[#4A251B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] disabled:cursor-not-allowed disabled:opacity-60 sm:gap-2 sm:px-4"
                  >
                    {downloading ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{downloading ? 'Preparing…' : 'Download Bill'}</span>
                  </button>
                </div>

                {downloadError && (
                  <p
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-[#E63946]/30 bg-[#E63946]/5 p-3 text-xs font-medium leading-relaxed text-[#A63A2B]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{downloadError}</span>
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleReplay}
                  className="mx-auto flex min-h-9 items-center justify-center gap-2 rounded-full px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#6E4A3A] transition-colors hover:bg-[#EFE8DE] hover:text-[#4A251B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Replay Print</span>
                </button>
              </div>
            ) : (
              <div
                className="flex min-h-12 items-center justify-center gap-2 text-xs font-semibold text-[#6B5E55]"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="h-4 w-4 animate-spin text-[#6E4A3A]" aria-hidden="true" />
                <span>Printing receipt…</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
