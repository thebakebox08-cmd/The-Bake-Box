import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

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

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full-screen cake reference photo"
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black touch-none select-none"
      onClick={(e) => {
        if (scale === 1 && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close photo viewer"
        className="fixed top-4 right-4 z-10 inline-flex h-10 w-10 items-center justify-center bg-black/60 text-white hover:bg-black/80"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={() => updateScale(scale > 1.2 ? 1 : 2.5)}
        onClick={(e) => {
          if (scale === 1 && e.target === e.currentTarget) {
            onClose();
          }
        }}
        className="flex h-full w-full items-center justify-center overflow-hidden"
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="h-full w-full object-contain transition-transform duration-100 ease-out"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          }}
        />
      </div>
    </div>,
    document.body
  );
}
