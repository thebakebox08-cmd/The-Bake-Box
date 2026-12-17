import { type ReactNode, useEffect, useRef, useState } from 'react';
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface PhotoLightboxModalProps {
  src: string;
  alt: string;
  onClose: () => void;
}

/**
 * Full-screen high-clarity photo lightbox supporting pinch-to-zoom,
 * double-tap zoom, pan, and +/-/reset controls.
 */
export function PhotoLightboxModal({
  src,
  alt,
  onClose,
}: PhotoLightboxModalProps): ReactNode {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const panRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef(1);
  const lastTapRef = useRef(0);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const updateScale = (next: number) => {
    const clamped = Math.min(4, Math.max(1, Number(next.toFixed(2))));
    setScale(clamped);
    if (clamped === 1) setOffset({ x: 0, y: 0 });
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartScaleRef.current = scale;
      panRef.current = null;
      return;
    }
    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        updateScale(scale > 1.2 ? 1 : 2.5);
        lastTapRef.current = 0;
        return;
      }
      lastTapRef.current = now;
      if (scale > 1) {
        panRef.current = {
          startX: e.touches[0].clientX,
          startY: e.touches[0].clientY,
          origX: offset.x,
          origY: offset.y,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      updateScale(pinchStartScaleRef.current * (dist / pinchStartDistRef.current));
      return;
    }
    if (e.touches.length === 1 && panRef.current && scale > 1) {
      setOffset({
        x: panRef.current.origX + (e.touches[0].clientX - panRef.current.startX),
        y: panRef.current.origY + (e.touches[0].clientY - panRef.current.startY),
      });
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
    panRef.current = null;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full-screen cake reference photo"
      className="fixed inset-0 z-[60] flex flex-col bg-[#120D0B]/98 text-[#F9F6F1]"
    >
      {/* Top toolbar */}
      <div className="flex items-center justify-between border-b border-[#2E221D] bg-[#1A120E] px-4 py-3">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#D8C7B8]">
          Ref. Cake Photo · {Math.round(scale * 100)}%
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => updateScale(scale - 0.5)}
            aria-label="Zoom out"
            className="inline-flex h-8 w-8 items-center justify-center border border-[#3A2B24] bg-[#120D0B] text-[#F9F6F1] hover:bg-[#2A1D17]"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => updateScale(scale + 0.5)}
            aria-label="Zoom in"
            className="inline-flex h-8 w-8 items-center justify-center border border-[#3A2B24] bg-[#120D0B] text-[#F9F6F1] hover:bg-[#2A1D17]"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => updateScale(1)}
            aria-label="Reset zoom"
            className="inline-flex h-8 w-8 items-center justify-center border border-[#3A2B24] bg-[#120D0B] text-[#F9F6F1] hover:bg-[#2A1D17]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo viewer"
            className="inline-flex h-8 w-8 items-center justify-center border border-[#F9F6F1]/25 bg-[#120D0B] text-[#F9F6F1] hover:bg-[#2A1D17]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Zoomable viewport */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={() => updateScale(scale > 1.2 ? 1 : 2.5)}
        className="relative flex flex-1 items-center justify-center overflow-hidden p-4 touch-none select-none"
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="max-h-full max-w-full object-contain transition-transform duration-100 ease-out"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          }}
        />
      </div>

      <p className="border-t border-[#2E221D] bg-[#1A120E] py-2.5 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-[#A8968A]">
        Pinch or double-tap to zoom
      </p>
    </div>
  );
}
