import { type ReactNode, useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';

interface PhotoCropModalProps {
  imageUrl: string;
  fileName: string;
  onCancel: () => void;
  onApply: (croppedFile: File) => void;
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e';

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIN_CROP_PX = 64;
const EXPORT_MAX_DIM = 1200;

/**
 * Full-screen WhatsApp-style photo cropper: pure black canvas, dimmed outer
 * mask, L-shaped corner handles with >= 36px touch targets, 3x3 grid shown
 * only while dragging, and minimal Cancel / Rotate / Done bottom bar.
 */
export function PhotoCropModal({
  imageUrl,
  fileName,
  onCancel,
  onApply,
}: PhotoCropModalProps): ReactNode {
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [dispSize, setDispSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 0, h: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [exporting, setExporting] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const cropBoxRef = useRef<HTMLDivElement>(null);
  const cropRef = useRef<CropRect>(crop);
  const rafRef = useRef<number>(0);
  const dragRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    orig: CropRect;
  } | null>(null);

  useEffect(() => {
    cropRef.current = crop;
  }, [crop]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, [onCancel]);

  const rotatedNatural = naturalSize
    ? rotation === 90 || rotation === 270
      ? { w: naturalSize.h, h: naturalSize.w }
      : { w: naturalSize.w, h: naturalSize.h }
    : null;

  useEffect(() => {
    if (!rotatedNatural) return;
    const computeFit = () => {
      const maxW = Math.max(200, (stageRef.current?.clientWidth || window.innerWidth) - 16);
      const maxH = Math.max(240, window.innerHeight - 140);
      const scale = Math.min(maxW / rotatedNatural.w, maxH / rotatedNatural.h, 1);
      const w = Math.max(MIN_CROP_PX, Math.round(rotatedNatural.w * scale));
      const h = Math.max(MIN_CROP_PX, Math.round(rotatedNatural.h * scale));
      setDispSize({ w, h });
      setCrop({ x: 0, y: 0, w, h });
    };
    computeFit();
    window.addEventListener('resize', computeFit);
    return () => window.removeEventListener('resize', computeFit);
  }, [rotatedNatural?.w, rotatedNatural?.h]);

  const isModified =
    rotation !== 0 ||
    (dispSize.w > 0 &&
      (crop.x !== 0 || crop.y !== 0 || crop.w !== dispSize.w || crop.h !== dispSize.h));

  const handleRotate = () => {
    setRotation((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270);
  };

  const handleReset = () => {
    setRotation(0);
    if (dispSize.w && dispSize.h) {
      setCrop({ x: 0, y: 0, w: dispSize.w, h: dispSize.h });
    }
  };

  const startDrag = (handle: DragHandle, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...cropRef.current },
    };
  };

  const onDragMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !dispSize.w || !dispSize.h) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const { orig, handle } = drag;

    let next: CropRect;
    if (handle === 'move') {
      const nx = Math.min(dispSize.w - orig.w, Math.max(0, orig.x + dx));
      const ny = Math.min(dispSize.h - orig.h, Math.max(0, orig.y + dy));
      next = { ...orig, x: nx, y: ny };
    } else {
      let left = orig.x;
      let top = orig.y;
      let right = orig.x + orig.w;
      let bottom = orig.y + orig.h;

      if (handle.includes('w')) left = Math.min(right - MIN_CROP_PX, Math.max(0, orig.x + dx));
      if (handle.includes('e')) right = Math.max(left + MIN_CROP_PX, Math.min(dispSize.w, orig.x + orig.w + dx));
      if (handle.includes('n')) top = Math.min(bottom - MIN_CROP_PX, Math.max(0, orig.y + dy));
      if (handle.includes('s')) bottom = Math.max(top + MIN_CROP_PX, Math.min(dispSize.h, orig.y + orig.h + dy));

      next = { x: left, y: top, w: right - left, h: bottom - top };
    }

    cropRef.current = next;
    if (!rafRef.current) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = 0;
        const el = cropBoxRef.current;
        if (!el) return;
        const c = cropRef.current;
        el.style.left = `${c.x}px`;
        el.style.top = `${c.y}px`;
        el.style.width = `${c.w}px`;
        el.style.height = `${c.h}px`;
      });
    }
  };

  const endDrag = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setIsDragging(false);
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    setCrop(cropRef.current);
  };

  const handleApply = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize || !rotatedNatural || !dispSize.w || !dispSize.h || exporting) return;
    setExporting(true);
    try {
      const rotCanvas = document.createElement('canvas');
      rotCanvas.width = rotatedNatural.w;
      rotCanvas.height = rotatedNatural.h;
      const rotCtx = rotCanvas.getContext('2d');
      if (!rotCtx) return;

      rotCtx.save();
      if (rotation === 90) {
        rotCtx.translate(rotatedNatural.w, 0);
        rotCtx.rotate(Math.PI / 2);
      } else if (rotation === 180) {
        rotCtx.translate(rotatedNatural.w, rotatedNatural.h);
        rotCtx.rotate(Math.PI);
      } else if (rotation === 270) {
        rotCtx.translate(0, rotatedNatural.h);
        rotCtx.rotate(-Math.PI / 2);
      }
      rotCtx.drawImage(img, 0, 0);
      rotCtx.restore();

      const activeCrop = cropRef.current;
      const scaleX = rotatedNatural.w / dispSize.w;
      const scaleY = rotatedNatural.h / dispSize.h;
      const sx = Math.max(0, Math.round(activeCrop.x * scaleX));
      const sy = Math.max(0, Math.round(activeCrop.y * scaleY));
      const sw = Math.max(1, Math.min(rotatedNatural.w - sx, Math.round(activeCrop.w * scaleX)));
      const sh = Math.max(1, Math.min(rotatedNatural.h - sy, Math.round(activeCrop.h * scaleY)));

      const outScale = Math.min(1, EXPORT_MAX_DIM / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * outScale));
      const outH = Math.max(1, Math.round(sh * outScale));

      const outCanvas = document.createElement('canvas');
      outCanvas.width = outW;
      outCanvas.height = outH;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) return;

      outCtx.fillStyle = '#F9F6F1';
      outCtx.fillRect(0, 0, outW, outH);
      outCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob(resolve, 'image/jpeg', 0.9)
      );
      if (!blob) return;

      const baseName = fileName.replace(/\.[^.]+$/, '') || 'cake-reference';
      const croppedFile = new File([blob], `${baseName}-cropped.jpg`, { type: 'image/jpeg' });
      onApply(croppedFile);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Crop reference cake photo"
      className="fixed inset-0 z-50 flex flex-col bg-black text-white select-none"
    >
      {/* Optional minimal Reset button when modified */}
      <div className="flex h-11 items-center justify-end px-4">
        {isModified && (
          <button
            type="button"
            onClick={handleReset}
            className="px-2 py-1 text-xs font-medium text-white/80 hover:text-white"
          >
            Reset
          </button>
        )}
      </div>

      {/* Full-screen centered photo stage */}
      <div ref={stageRef} className="flex flex-1 items-center justify-center overflow-hidden px-2">
        <img
          ref={imgRef}
          src={imageUrl}
          alt=""
          onLoad={(e) => {
            const target = e.currentTarget;
            setNaturalSize({ w: target.naturalWidth, h: target.naturalHeight });
          }}
          className="sr-only"
        />

        {dispSize.w > 0 && dispSize.h > 0 && (
          <div
            className="relative overflow-hidden bg-black"
            style={{ width: dispSize.w, height: dispSize.h }}
          >
            <img
              src={imageUrl}
              alt="Crop preview"
              draggable={false}
              className="pointer-events-none block max-w-none select-none"
              style={{
                width: rotation === 90 || rotation === 270 ? dispSize.h : dispSize.w,
                height: rotation === 90 || rotation === 270 ? dispSize.w : dispSize.h,
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
              }}
            />

            {/* Resizable crop box with dimmed outer mask */}
            <div
              ref={cropBoxRef}
              data-testid="crop-box"
              onPointerDown={(e) => startDrag('move', e)}
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className="absolute border border-white/90 touch-none cursor-move"
              style={{
                left: crop.x,
                top: crop.y,
                width: crop.w,
                height: crop.h,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.65)',
              }}
            >
              {/* 3x3 rule-of-thirds grid shown only while dragging */}
              <div
                className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                  isDragging ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/40" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/40" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/40" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/40" />
              </div>

              {/* 4 Corner L-brackets (>= 36px touch targets) */}
              <div
                data-handle="nw"
                onPointerDown={(e) => startDrag('nw', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -left-3 -top-3 h-9 w-9 touch-none cursor-nwse-resize"
              >
                <span className="absolute left-3 top-3 h-4 w-4 border-l-[3px] border-t-[3px] border-white" />
              </div>
              <div
                data-handle="ne"
                onPointerDown={(e) => startDrag('ne', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -right-3 -top-3 h-9 w-9 touch-none cursor-nesw-resize"
              >
                <span className="absolute right-3 top-3 h-4 w-4 border-r-[3px] border-t-[3px] border-white" />
              </div>
              <div
                data-handle="sw"
                onPointerDown={(e) => startDrag('sw', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -bottom-3 -left-3 h-9 w-9 touch-none cursor-nesw-resize"
              >
                <span className="absolute bottom-3 left-3 h-4 w-4 border-b-[3px] border-l-[3px] border-white" />
              </div>
              <div
                data-handle="se"
                onPointerDown={(e) => startDrag('se', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -bottom-3 -right-3 h-9 w-9 touch-none cursor-nwse-resize"
              >
                <span className="absolute bottom-3 right-3 h-4 w-4 border-b-[3px] border-r-[3px] border-white" />
              </div>

              {/* 4 Edge drag bars (>= 36px touch targets) */}
              <div
                data-handle="n"
                onPointerDown={(e) => startDrag('n', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -top-4 left-1/2 flex h-9 w-12 -translate-x-1/2 touch-none cursor-ns-resize items-center justify-center"
              >
                <span className="h-[3px] w-7 bg-white" />
              </div>
              <div
                data-handle="s"
                onPointerDown={(e) => startDrag('s', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -bottom-4 left-1/2 flex h-9 w-12 -translate-x-1/2 touch-none cursor-ns-resize items-center justify-center"
              >
                <span className="h-[3px] w-7 bg-white" />
              </div>
              <div
                data-handle="w"
                onPointerDown={(e) => startDrag('w', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -left-4 top-1/2 flex h-12 w-9 -translate-y-1/2 touch-none cursor-ew-resize items-center justify-center"
              >
                <span className="h-7 w-[3px] bg-white" />
              </div>
              <div
                data-handle="e"
                onPointerDown={(e) => startDrag('e', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -right-4 top-1/2 flex h-12 w-9 -translate-y-1/2 touch-none cursor-ew-resize items-center justify-center"
              >
                <span className="h-7 w-[3px] bg-white" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Minimal WhatsApp-style bottom bar */}
      <div className="flex items-center justify-between bg-black/90 px-5 pb-6 pt-3">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-10 px-2 text-sm font-medium text-white/90 hover:text-white"
        >
          Cancel
        </button>

        <button
          type="button"
          onClick={handleRotate}
          aria-label="Rotate 90 degrees"
          className="inline-flex h-10 w-10 items-center justify-center text-white/90 hover:text-white"
        >
          <RotateCw className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={handleApply}
          disabled={exporting || !naturalSize}
          className="min-h-10 rounded-full bg-white px-5 py-1.5 text-sm font-semibold text-black transition-opacity hover:bg-white/90 disabled:opacity-50"
        >
          {exporting ? 'Saving…' : 'Done'}
        </button>
      </div>
    </div>
  );
}
