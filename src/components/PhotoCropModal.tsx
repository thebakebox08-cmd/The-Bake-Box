import { type ReactNode, useEffect, useRef, useState } from 'react';
import { RotateCw, RotateCcw, X } from 'lucide-react';

interface PhotoCropModalProps {
  imageUrl: string;
  fileName: string;
  onCancel: () => void;
  onApply: (croppedFile: File) => void;
}

type AspectMode = 'free' | '1:1' | '4:5';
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
 * Classic gallery-style cropper (WhatsApp / Google Photos style):
 * full photo fitted on a dark stage, resizable crop box with 4 corner
 * L-brackets, 4 edge handles, 3x3 rule-of-thirds grid, Free/1:1/4:5 ratios,
 * and 90-degree rotation.
 */
export function PhotoCropModal({
  imageUrl,
  fileName,
  onCancel,
  onApply,
}: PhotoCropModalProps): ReactNode {
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [aspect, setAspect] = useState<AspectMode>('free');
  const [dispSize, setDispSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 0, h: 0 });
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
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  const rotatedNatural = naturalSize
    ? rotation === 90 || rotation === 270
      ? { w: naturalSize.h, h: naturalSize.w }
      : { w: naturalSize.w, h: naturalSize.h }
    : null;

  // Compute fitted display dimensions inside the mobile-friendly stage
  useEffect(() => {
    if (!rotatedNatural) return;
    const computeFit = () => {
      const maxW = Math.min(340, (stageRef.current?.clientWidth || 340) - 16);
      const maxH = Math.min(420, Math.round(window.innerHeight * 0.52));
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

  const targetRatio = aspect === '1:1' ? 1 : aspect === '4:5' ? 4 / 5 : null;

  const applyAspect = (nextAspect: AspectMode) => {
    setAspect(nextAspect);
    if (!dispSize.w || !dispSize.h) return;
    if (nextAspect === 'free') return;
    const ratio = nextAspect === '1:1' ? 1 : 4 / 5;
    let w = dispSize.w;
    let h = Math.round(w / ratio);
    if (h > dispSize.h) {
      h = dispSize.h;
      w = Math.round(h * ratio);
    }
    w = Math.max(MIN_CROP_PX, w);
    h = Math.max(MIN_CROP_PX, h);
    setCrop({
      x: Math.round((dispSize.w - w) / 2),
      y: Math.round((dispSize.h - h) / 2),
      w,
      h,
    });
  };

  const handleRotate = () => {
    setRotation((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270);
  };

  const handleReset = () => {
    setRotation(0);
    setAspect('free');
    if (dispSize.w && dispSize.h) {
      setCrop({ x: 0, y: 0, w: dispSize.w, h: dispSize.h });
    }
  };

  const startDrag = (handle: DragHandle, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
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

      let w = right - left;
      let h = bottom - top;

      if (targetRatio) {
        if (handle === 'n' || handle === 's') {
          w = Math.min(dispSize.w - left, Math.max(MIN_CROP_PX, Math.round(h * targetRatio)));
          h = Math.round(w / targetRatio);
        } else {
          h = Math.min(dispSize.h - top, Math.max(MIN_CROP_PX, Math.round(w / targetRatio)));
          w = Math.round(h * targetRatio);
        }
        if (handle.includes('w')) left = Math.max(0, right - w);
        if (handle.includes('n')) top = Math.max(0, bottom - h);
      }

      next = { x: left, y: top, w, h };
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
      // 1. Render rotated source onto an offscreen canvas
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

      // 2. Map crop box from display coords to rotated natural pixels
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
      className="fixed inset-0 z-50 flex flex-col bg-[#120D0B] text-[#F9F6F1]"
    >
      {/* Top bar */}
      <div className="flex items-center justify-between border-b border-[#2E221D] bg-[#1A120E] px-4 py-3">
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#E6DCD0]">
          Crop Photo
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel crop"
          className="inline-flex h-8 w-8 items-center justify-center border border-[#3A2B24] bg-[#120D0B] text-[#F9F6F1] hover:bg-[#2A1D17]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Full-photo stage */}
      <div
        ref={stageRef}
        className="flex flex-1 items-center justify-center overflow-hidden p-2"
      >
        {/* Hidden natural-size loader */}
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
            className="relative overflow-hidden bg-[#0B0807] select-none"
            style={{ width: dispSize.w, height: dispSize.h }}
          >
            {/* Rotated full photo */}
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
              className="absolute border border-[#F9F6F1]/90 touch-none cursor-move"
              style={{
                left: crop.x,
                top: crop.y,
                width: crop.w,
                height: crop.h,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.62)',
              }}
            >
              {/* Rule-of-thirds 3x3 grid */}
              <div className="pointer-events-none absolute inset-0">
                <div className="absolute inset-y-0 left-1/3 w-px bg-[#F9F6F1]/30" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-[#F9F6F1]/30" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-[#F9F6F1]/30" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-[#F9F6F1]/30" />
              </div>

              {/* 4 Corner L-brackets */}
              <div
                data-handle="nw"
                onPointerDown={(e) => startDrag('nw', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -left-2 -top-2 h-6 w-6 touch-none cursor-nwse-resize"
              >
                <span className="absolute left-2 top-2 h-3.5 w-3.5 border-l-[3px] border-t-[3px] border-[#F9F6F1]" />
              </div>
              <div
                data-handle="ne"
                onPointerDown={(e) => startDrag('ne', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -right-2 -top-2 h-6 w-6 touch-none cursor-nesw-resize"
              >
                <span className="absolute right-2 top-2 h-3.5 w-3.5 border-r-[3px] border-t-[3px] border-[#F9F6F1]" />
              </div>
              <div
                data-handle="sw"
                onPointerDown={(e) => startDrag('sw', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -bottom-2 -left-2 h-6 w-6 touch-none cursor-nesw-resize"
              >
                <span className="absolute bottom-2 left-2 h-3.5 w-3.5 border-b-[3px] border-l-[3px] border-[#F9F6F1]" />
              </div>
              <div
                data-handle="se"
                onPointerDown={(e) => startDrag('se', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -bottom-2 -right-2 h-6 w-6 touch-none cursor-nwse-resize"
              >
                <span className="absolute bottom-2 right-2 h-3.5 w-3.5 border-b-[3px] border-r-[3px] border-[#F9F6F1]" />
              </div>

              {/* 4 Edge drag handles */}
              <div
                data-handle="n"
                onPointerDown={(e) => startDrag('n', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -top-2 left-1/2 h-4 w-10 -translate-x-1/2 touch-none cursor-ns-resize flex items-center justify-center"
              >
                <span className="h-[3px] w-6 bg-[#F9F6F1]" />
              </div>
              <div
                data-handle="s"
                onPointerDown={(e) => startDrag('s', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -bottom-2 left-1/2 h-4 w-10 -translate-x-1/2 touch-none cursor-ns-resize flex items-center justify-center"
              >
                <span className="h-[3px] w-6 bg-[#F9F6F1]" />
              </div>
              <div
                data-handle="w"
                onPointerDown={(e) => startDrag('w', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -left-2 top-1/2 h-10 w-4 -translate-y-1/2 touch-none cursor-ew-resize flex items-center justify-center"
              >
                <span className="h-6 w-[3px] bg-[#F9F6F1]" />
              </div>
              <div
                data-handle="e"
                onPointerDown={(e) => startDrag('e', e)}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                className="absolute -right-2 top-1/2 h-10 w-4 -translate-y-1/2 touch-none cursor-ew-resize flex items-center justify-center"
              >
                <span className="h-6 w-[3px] bg-[#F9F6F1]" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom controls: aspect pills + action row */}
      <div className="border-t border-[#2E221D] bg-[#1A120E] px-4 pb-4 pt-3 space-y-3">
        <div className="flex items-center justify-center gap-2">
          {(['free', '1:1', '4:5'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => applyAspect(mode)}
              className={`min-h-8 border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] transition-colors ${
                aspect === mode
                  ? 'border-[#F9F6F1] bg-[#F9F6F1] text-[#120D0B]'
                  : 'border-[#3A2B24] bg-[#120D0B] text-[#D8C7B8] hover:border-[#6E5C52]'
              }`}
            >
              {mode === 'free' ? 'Free' : mode}
            </button>
          ))}
        </div>

        <div className="mx-auto grid max-w-[420px] grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-10 items-center justify-center border border-[#3A2B24] bg-[#120D0B] px-2 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#D8C7B8] hover:bg-[#2A1D17]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleRotate}
            className="inline-flex min-h-10 items-center justify-center gap-1 border border-[#3A2B24] bg-[#120D0B] px-2 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#D8C7B8] hover:bg-[#2A1D17]"
          >
            <RotateCw className="h-3 w-3" aria-hidden="true" />
            <span>Rotate</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-10 items-center justify-center gap-1 border border-[#3A2B24] bg-[#120D0B] px-2 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#D8C7B8] hover:bg-[#2A1D17]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={exporting || !naturalSize}
            className="inline-flex min-h-10 items-center justify-center bg-[#F9F6F1] px-2 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#120D0B] hover:bg-[#E7DDD0] disabled:opacity-50"
          >
            {exporting ? 'Saving…' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
