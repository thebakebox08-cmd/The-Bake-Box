import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  Download,
  Loader2,
  MessageCircle,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { domToPng } from 'modern-screenshot';
import { ThermalReceipt } from './ThermalReceipt';
import type { ReceiptOrder } from '../lib/orders';
import {
  playPrinterFeedSound,
  primePrinterAudio,
  stopPrinterSound,
} from '../lib/printerSound';

export const PRINT_DURATION_MS = 1450;

export interface ThermalPrinterFeedProps {
  order: ReceiptOrder;
  whatsappHref: string;
  variant?: 'modal' | 'page';
  onPrintComplete?: () => void;
  onStatusChange?: (status: { showControls: boolean }) => void;
}

async function waitForReceiptImages(container: HTMLElement): Promise<void> {
  const images = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    images.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        });
      }
      if (typeof img.decode === 'function') {
        await img.decode().catch(() => {});
      }
    })
  );
}

/**
 * Shared thermal receipt printer slot + stepped `-100%` paper feed + Web Audio
 * sound + detach/settle physics + Replay Print + PNG download + WhatsApp handoff.
 */
export function ThermalPrinterFeed({
  order,
  whatsappHref,
  variant = 'page',
  onPrintComplete,
  onStatusChange,
}: ThermalPrinterFeedProps): ReactNode {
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
  const onPrintCompleteRef = useRef(onPrintComplete);
  const onStatusChangeRef = useRef(onStatusChange);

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

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncHeight);
      observer.observe(feed);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [printRun, reducedMotion, order]);

  useEffect(() => {
    onPrintCompleteRef.current = onPrintComplete;
  }, [onPrintComplete]);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => setReducedMotion(mql.matches);
    handleChange();
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, []);

  const showControls = printed || reducedMotion;

  useEffect(() => {
    onStatusChangeRef.current?.({ showControls });
  }, [showControls]);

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
      await waitForReceiptImages(receiptRef.current);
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

  const isPrintingActive = printing && !printed && !reducedMotion;

  const printerSlotAndFeed = (
    <div
      className={
        variant === 'modal'
          ? '-mt-5 mx-auto w-full max-w-[350px]'
          : 'mx-auto w-full max-w-[400px]'
      }
    >
      {/* Matte-black printer slot header with orange -> green status LED */}
      <div
        className={`relative z-20 border border-[#2A2A2A] bg-[#141414] px-3.5 pt-3 shadow-[0_12px_28px_rgba(0,0,0,0.45)] ${
          variant === 'modal' ? 'pb-0' : 'pb-3'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.2em] text-[#D4D4D4]">
            <Printer className="h-3 w-3" aria-hidden="true" />
            Thermal Receipt
          </span>
          <span className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[#A3A3A3]">
            <span>{showControls ? 'READY' : 'PRINTING'}</span>
            <span
              className={`h-2 w-2 transition-colors ${
                showControls
                  ? 'bg-[#22C55E] shadow-[0_0_10px_rgba(34,197,94,0.9)]'
                  : 'bg-[#F97316] shadow-[0_0_10px_rgba(249,115,22,0.9)]'
              }`}
              aria-hidden="true"
            />
          </span>
        </div>

        <div className="relative mt-2 h-3.5 overflow-hidden border border-[#000000] bg-[#090909] shadow-[inset_0_2px_6px_rgba(0,0,0,0.95)]">
          <div
            className={`receipt-slit-glow absolute inset-x-2 top-1/2 h-[3px] -translate-y-1/2 ${
              showControls ? 'bg-[#22C55E]' : 'bg-[#F97316]'
            } ${isPrintingActive ? 'is-printing' : ''}`}
            aria-hidden="true"
          />
        </div>
      </div>

      <div
        key={printRun}
        ref={viewportRef}
        className={`receipt-viewport relative z-10 overflow-hidden px-1 sm:px-3 ${
          variant === 'page' ? '-mt-2' : ''
        }`}
      >
        <div
          ref={feedRef}
          className={`receipt-feed mx-auto w-full max-w-[326px] ${
            printed && !reducedMotion
              ? 'is-detached'
              : printing && !reducedMotion
                ? 'is-printing'
                : ''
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
              referencePhotoUrl={order.referencePhotoUrl}
            />
          </div>
        </div>
      </div>
    </div>
  );

  const actionsContent = showControls ? (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-1.5 bg-[#25D366] px-3 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#111111] transition-colors hover:bg-[#1FB858] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141414] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] sm:gap-2 sm:px-4"
        >
          <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Send to WhatsApp</span>
        </a>

        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="inline-flex min-h-12 items-center justify-center gap-1.5 bg-[#141414] px-3 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#F9F6F1] transition-colors hover:bg-[#2A2A2A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141414] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1] disabled:cursor-not-allowed disabled:opacity-60 sm:gap-2 sm:px-4"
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
          className="flex items-start gap-2 border border-[#E63946]/30 bg-[#E63946]/5 p-3 text-xs font-medium leading-relaxed text-[#A63A2B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{downloadError}</span>
        </p>
      )}

      <button
        type="button"
        onClick={handleReplay}
        className="mx-auto flex min-h-9 items-center justify-center gap-2 border border-[#D6CEC2] px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#141414] transition-colors hover:bg-[#EFE8DE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141414] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F9F6F1]"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Replay Print</span>
      </button>
    </div>
  ) : (
    <div
      className="flex min-h-12 items-center justify-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-[#444444]"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-4 w-4 animate-spin text-[#141414]" aria-hidden="true" />
      <span>Printing receipt…</span>
    </div>
  );

  if (variant === 'modal') {
    return (
      <>
        <div className="relative bg-[#E7DDD0] px-4 pb-4 sm:px-6">{printerSlotAndFeed}</div>
        <div className="border-t border-[#D6CEC2] bg-[#F9F6F1] p-4 sm:p-5">{actionsContent}</div>
      </>
    );
  }

  return (
    <div className="space-y-5">
      <div className="border border-[#D6CEC2] bg-[#E7DDD0] p-4 shadow-xl sm:p-6">
        {printerSlotAndFeed}
      </div>
      <div className="border border-[#D6CEC2] bg-[#F9F6F1] p-4 shadow-sm sm:p-5">
        {actionsContent}
      </div>
    </div>
  );
}
