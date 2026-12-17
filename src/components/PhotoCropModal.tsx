import { type ReactNode, useEffect, useRef, useState } from 'react';
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface PhotoCropModalProps {
  imageUrl: string;
  fileName: string;
  onCancel: () => void;
  onApply: (croppedFile: File) => void;
}

const CROP_SIZE = 280;
const EXPORT_MAX_DIM = 1200;

/**
 * Interactive mobile-friendly photo cropper with touch/pointer drag and zoom
 * controls. Sharp flat geometry matching THE BAKE BOX aesthetic.
 */
export function PhotoCropModal({
  imageUrl,
  fileName,
  onCancel,
  onApply,
}: PhotoCropModalProps): ReactNode {
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);

  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  const baseScale = naturalSize
    ? Math.max(CROP_SIZE / naturalSize.w, CROP_SIZE / naturalSize.h)
    : 1;
  const effectiveScale = baseScale * zoom;

  const clampOffset = (nx: number, ny: number, scale: number) => {
    if (!naturalSize) return { x: 0, y: 0 };
    const maxOffsetX = Math.max(0, (naturalSize.w * scale - CROP_SIZE) / 2);
    const maxOffsetY = Math.max(0, (naturalSize.h * scale - CROP_SIZE) / 2);
    return {
      x: Math.min(maxOffsetX, Math.max(-maxOffsetX, nx)),
      y: Math.min(maxOffsetY, Math.max(-maxOffsetY, ny)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy, effectiveScale));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.min(3, Math.max(1, nextZoom));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, baseScale * clampedZoom));
  };

  const handleReset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleApply = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize || exporting) return;
    setExporting(true);
    try {
      const outputDim = Math.min(
        EXPORT_MAX_DIM,
        Math.max(CROP_SIZE, Math.round(CROP_SIZE / effectiveScale))
      );
      const canvas = document.createElement('canvas');
      canvas.width = outputDim;
      canvas.height = outputDim;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const srcSize = CROP_SIZE / effectiveScale;
      const srcCenterX = naturalSize.w / 2 - offset.x / effectiveScale;
      const srcCenterY = naturalSize.h / 2 - offset.y / effectiveScale;
      const sx = Math.max(0, srcCenterX - srcSize / 2);
      const sy = Math.max(0, srcCenterY - srcSize / 2);

      ctx.fillStyle = '#F9F6F1';
      ctx.fillRect(0, 0, outputDim, outputDim);
      ctx.drawImage(img, sx, sy, srcSize, srcSize, 0, 0, outputDim, outputDim);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.9)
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#120D0B]/95 p-4"
    >
      <div className="w-full max-w-[360px] border border-[#3A2B24] bg-[#1A120E] text-[#F9F6F1] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2E221D] px-4 py-3">
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#E6DCD0]">
            Crop Reference Photo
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

        <div className="p-4">
          <p className="mb-3 text-center font-mono text-[10px] uppercase tracking-[0.12em] text-[#A8968A]">
            Drag to position · Zoom to frame
          </p>

          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative mx-auto overflow-hidden border-2 border-[#F9F6F1] bg-[#0B0807] touch-none select-none cursor-grab active:cursor-grabbing"
            style={{ width: CROP_SIZE, height: CROP_SIZE }}
          >
            <img
              ref={imgRef}
              src={imageUrl}
              alt="Crop preview"
              draggable={false}
              onLoad={(e) => {
                const target = e.currentTarget;
                setNaturalSize({ w: target.naturalWidth, h: target.naturalHeight });
              }}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
              style={{
                width: naturalSize ? naturalSize.w * effectiveScale : 'auto',
                height: naturalSize ? naturalSize.h * effectiveScale : 'auto',
                transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
              }}
            />
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.25)}
              aria-label="Zoom out"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-[#3A2B24] bg-[#120D0B] text-[#E6DCD0] hover:bg-[#2A1D17]"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              aria-label="Crop zoom"
              className="w-full accent-[#F9F6F1]"
            />
            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.25)}
              aria-label="Zoom in"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-[#3A2B24] bg-[#120D0B] text-[#E6DCD0] hover:bg-[#2A1D17]"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 border border-[#3A2B24] bg-[#120D0B] px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#D8C7B8] hover:bg-[#2A1D17]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-10 items-center justify-center border border-[#3A2B24] bg-[#120D0B] px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#D8C7B8] hover:bg-[#2A1D17]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={exporting || !naturalSize}
              className="inline-flex min-h-10 items-center justify-center bg-[#F9F6F1] px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#120D0B] hover:bg-[#E7DDD0] disabled:opacity-50"
            >
              {exporting ? 'Saving…' : 'Apply'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
