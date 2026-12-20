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
  Power,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { domToPng } from 'modern-screenshot';
import { ThermalReceipt } from './ThermalReceipt';
import type { ReceiptOrder } from '../lib/orders';
import {
  PRINTER_FEED_DURATION_MS,
  isPrinterAudioBlocked,
  playPrinterFeedSound,
  primePrinterAudio,
  stopPrinterSound,
} from '../lib/printerSound';

const DETACH_DURATION_MS = 450;

type PrintPhase = 'ready' | 'feeding' | 'detaching' | 'settled';

export interface ThermalPrinterFeedProps {
  order: ReceiptOrder;
  whatsappHref: string;
  variant?: 'modal' | 'page';
  autoPlay?: boolean;
  onPrintComplete?: () => void;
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
 * Bottom-anchored matte dark-espresso thermal printer with 4-phase bottom-up
 * choreography: Ready -> Stepped Upward Feed (4.0s) -> Tear-Off & Printer Exit ->
 * Settle & Sharp Action Bar.
 */
export function ThermalPrinterFeed({
  order,
  whatsappHref,
  variant = 'page',
  autoPlay = true,
  onPrintComplete,
}: ThermalPrinterFeedProps): ReactNode {
  const [phase, setPhase] = useState<PrintPhase>(() => (autoPlay ? 'ready' : 'settled'));
  const [hasStarted, setHasStarted] = useState(() => (autoPlay ? variant === 'modal' : true));
  const [printRun, setPrintRun] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [showSoundPrompt, setShowSoundPrompt] = useState(false);

  const receiptRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const feedStartTimeRef = useRef<number>(0);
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

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncHeight);
      observer.observe(feed);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [printRun, order]);

  useEffect(() => {
    onPrintCompleteRef.current = onPrintComplete;
  }, [onPrintComplete]);

  useEffect(() => {
    if (!hasStarted || (!autoPlay && printRun === 0)) {
      if (!hasStarted) setPhase('ready');
      return;
    }

    setPhase('ready');

    let frameA = 0;
    let frameB = 0;
    let detachTimer = 0;
    let settleTimer = 0;

    // Phase 1 -> Phase 2: paint initial peek at slot lip, then start stepped upward feed.
    frameA = window.requestAnimationFrame(() => {
      frameB = window.requestAnimationFrame(() => {
        feedStartTimeRef.current = Date.now();
        setPhase('feeding');
        if (printRun === 0) {
          playPrinterFeedSound();
        }
        if (isPrinterAudioBlocked()) {
          setShowSoundPrompt(true);
        }

        // Phase 3: tear-off, LED swap, printer exits down, receipt tilts -2.5deg.
        detachTimer = window.setTimeout(() => {
          setPhase('detaching');

          // Phase 4: receipt straightens to 0deg and reveals sharp action bar.
          settleTimer = window.setTimeout(() => {
            setPhase('settled');
            setShowSoundPrompt(false);
            stopPrinterSound();
            onPrintCompleteRef.current?.();
          }, DETACH_DURATION_MS);
        }, PRINTER_FEED_DURATION_MS);
      });
    });

    return () => {
      window.cancelAnimationFrame(frameA);
      window.cancelAnimationFrame(frameB);
      window.clearTimeout(detachTimer);
      window.clearTimeout(settleTimer);
    };
  }, [printRun, hasStarted]);

  useEffect(() => {
    return () => stopPrinterSound();
  }, []);

  const handleUnlockSound = () => {
    primePrinterAudio();
    const elapsed = feedStartTimeRef.current ? Date.now() - feedStartTimeRef.current : 0;
    const remainingMs = Math.max(250, PRINTER_FEED_DURATION_MS - elapsed);
    playPrinterFeedSound({ remainingMs });
    setShowSoundPrompt(false);
  };

  const handleStartPrint = () => {
    primePrinterAudio();
    playPrinterFeedSound();
    setShowSoundPrompt(false);
    setDownloadError('');
    setHasStarted(true);
    setPhase('ready');
    setPrintRun((run) => run + 1);
  };

  const handleReplay = () => {
    handleStartPrint();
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
        backgroundColor: '#120D0B',
      });

      const safeRef = (order.ref || 'order').replace(/[^a-z0-9_-]+/gi, '-');
      const link = document.createElement('a');
      link.download = `${safeRef}-receipt.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();

      if (order.referencePhotoUrl) {
        window.setTimeout(() => {
          void handleDownloadPhoto();
        }, 300);
      }
    } catch (error) {
      console.error('Receipt download failed:', error);
      setDownloadError('Could not prepare the bill image. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadPhoto = async () => {
    if (!order.referencePhotoUrl) return;
    const safeRef = (order.ref || 'order').replace(/[^a-z0-9_-]+/gi, '-');
    try {
      const res = await fetch(order.referencePhotoUrl);
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `${safeRef}-photo.jpg`;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore fallback photo download failure
    }
  };

  const isPrinting = phase === 'ready' || phase === 'feeding';
  const isComplete = phase === 'detaching' || phase === 'settled';
  const isSettled = phase === 'settled';
  const printerExited = isComplete;

  return (
    <div
      onPointerDown={showSoundPrompt && isPrinting ? handleUnlockSound : undefined}
      className={`relative flex w-full flex-col items-center justify-end ${
        variant === 'modal' ? 'py-2' : 'py-3'
      }`}
    >
      {showSoundPrompt && isPrinting && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleUnlockSound();
          }}
          className="mb-3 inline-flex items-center gap-1.5 border border-[#4B3930] bg-[#1A120E] px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#F9F6F1] shadow-md hover:bg-[#2A1D17]"
        >
          <Volume2 className="h-3.5 w-3.5 text-[#F97316]" aria-hidden="true" />
          <span>TAP FOR SOUND</span>
        </button>
      )}
      {/* Receipt viewport anchored right above the bottom printer slot */}
      <div
        key={printRun}
        ref={viewportRef}
        className={`receipt-viewport relative z-10 w-full max-w-[346px] px-2 ${
          isPrinting ? 'overflow-hidden' : 'overflow-visible'
        }`}
      >
        {isPrinting && (
          <div
            className="pointer-events-none absolute inset-x-2 bottom-0 z-20 h-4 bg-gradient-to-t from-black/50 to-transparent"
            aria-hidden="true"
          />
        )}
        <div
          ref={feedRef}
          className={`receipt-feed mx-auto w-full max-w-[326px] ${
            phase === 'feeding'
              ? 'is-printing'
              : phase === 'detaching'
                ? 'is-detached'
                : phase === 'settled'
                  ? 'is-settled'
                  : ''
          }`}
        >
          <div ref={receiptRef}>
            <ThermalReceipt
              ref={order.ref}
              items={order.items}
              total={order.total}
              createdAt={order.createdAt}
              customerName={order.customerName}
              fulfillment={order.fulfillment}
              address={order.address}
              requiredDate={order.requiredDate}
              hasReferencePhoto={order.hasReferencePhoto}
              referencePhotoUrl={order.referencePhotoUrl}
              delivery_lat={order.delivery_lat}
              delivery_lng={order.delivery_lng}
              delivery_distance_km={order.delivery_distance_km}
              delivery_fee={order.delivery_fee}
            />
          </div>
        </div>
      </div>

      {/* Bottom-anchored matte dark-espresso/charcoal thermal printer machine */}
      {!isSettled && (
        <div
          className={`relative z-20 w-full max-w-[420px] transition-all duration-500 ease-out ${
            printerExited
              ? 'pointer-events-none translate-y-[120%] opacity-0'
              : 'translate-y-0 opacity-100'
          }`}
          aria-hidden={printerExited}
        >
        <div className="border border-[#3A2B24] border-t-[#544036] bg-gradient-to-b from-[#1D1614] to-[#120E0D] px-4 pb-4 pt-3 shadow-[0_-16px_42px_rgba(0,0,0,0.8)]">
          {/* Top row: etched brand mark + orange printing LED */}
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-[9px] font-bold uppercase tracking-[0.24em] text-[#7A665B]">
              THE BAKE BOX
            </span>
            <span
              title="Printing status"
              className={`h-2.5 w-2.5 rounded-full transition-all duration-200 ${
                isPrinting
                  ? 'bg-[#F97316] shadow-[0_0_10px_2px_rgba(249,115,22,0.85)]'
                  : 'bg-[#2B1F18]'
              }`}
            />
          </div>

          {/* Recessed dark paper slot */}
          <div className="relative mt-2.5 h-3.5 border border-[#000000] bg-[#070504] shadow-[inset_0_3px_8px_rgba(0,0,0,0.95)]">
            <div
              className={`absolute inset-x-3 top-1/2 h-[2px] -translate-y-1/2 transition-opacity duration-300 ${
                isPrinting ? 'bg-[#F97316]/65 opacity-100' : 'bg-[#22C55E]/40 opacity-0'
              }`}
            />
          </div>

          {/* Bottom deck: green ready LED (left) + tactile POWER & FEED/PAPER controls (right) */}
          <div className="mt-3.5 flex items-end justify-between gap-4">
            <div className="flex items-center gap-2">
              <span
                title="Ready status"
                className={`h-2.5 w-2.5 rounded-full transition-all duration-200 ${
                  isComplete
                    ? 'bg-[#22C55E] shadow-[0_0_10px_2px_rgba(34,197,94,0.85)]'
                    : 'bg-[#19231B]'
                }`}
              />
              <span className="font-mono text-[8px] font-bold uppercase tracking-[0.18em] text-[#6E5C52]">
                {isPrinting ? 'BUSY' : 'READY'}
              </span>
            </div>

            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={handleReplay}
                aria-label="Power / Replay Print"
                className="flex h-7 w-7 items-center justify-center border border-[#3A2B24] bg-[#181210] text-[#9E8B80] transition-colors hover:border-[#6E5C52] hover:text-[#F9F6F1] active:translate-y-[1px]"
              >
                <Power className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={handleReplay}
                  className="h-7 rounded-full border border-[#3A2B24] bg-[#241B17] px-3.5 font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[#E6DCD0] transition-colors hover:border-[#6E5C52] hover:bg-[#2F231E] active:translate-y-[1px]"
                >
                  FEED
                </button>
                <span className="mt-1 font-mono text-[7px] font-bold uppercase tracking-[0.2em] text-[#6E5C52]">
                  PAPER
                </span>
              </div>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Ready-to-print trigger on /bill/:id */}
      {!hasStarted && (
        <div className="relative z-30 mt-5 w-full max-w-[420px]">
          <button
            type="button"
            onClick={handleStartPrint}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 bg-[#F9F6F1] px-4 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#120D0B] shadow-[0_10px_24px_rgba(0,0,0,0.55)] transition-colors hover:bg-[#E7DDD0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9F6F1]"
          >
            <Power className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Print Bill</span>
          </button>
        </div>
      )}

      {/* Phase 4: Settled sharp-edged action bar */}
      {isSettled && (
        <div className="relative z-30 mt-5 w-full max-w-[420px] space-y-3 border border-[#2E221D] bg-[#1A120E] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.65)]">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center justify-center gap-2 bg-[#25D366] px-4 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#111111] transition-colors hover:bg-[#1FB858] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9F6F1]"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Send to WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="inline-flex min-h-12 items-center justify-center gap-2 border border-[#4B3930] bg-[#F9F6F1] px-4 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#120D0B] transition-colors hover:bg-[#E7DDD0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9F6F1] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{downloading ? 'Preparing…' : 'Download Bill'}</span>
            </button>

            {order.referencePhotoUrl && (
              <button
                type="button"
                onClick={handleDownloadPhoto}
                className="sm:col-span-2 inline-flex min-h-9 items-center justify-center gap-1.5 border border-[#4B3930] bg-[#1A120E] px-3 py-2 text-[10px] font-bold uppercase tracking-[0.1em] text-[#D8C7B8] transition-colors hover:bg-[#2A1D17] hover:text-[#F9F6F1]"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Download Photo</span>
              </button>
            )}
          </div>

          {downloadError && (
            <p
              role="alert"
              className="flex items-start gap-2 border border-[#E63946]/40 bg-[#E63946]/10 p-3 text-xs font-medium leading-relaxed text-[#FCA5A5]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{downloadError}</span>
            </p>
          )}

          <button
            type="button"
            onClick={handleReplay}
            className="mx-auto flex min-h-9 w-full items-center justify-center gap-2 border border-[#3A2B24] bg-[#120D0B] px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#D8C7B8] transition-colors hover:border-[#6E5C52] hover:text-[#F9F6F1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9F6F1]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Replay Print</span>
          </button>
        </div>
      )}
    </div>
  );
}
