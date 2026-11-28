import React, { useCallback, useState } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import { ZoomIn, ZoomOut, Grid3X3 } from 'lucide-react';
import { ASPECT_RATIO_PRESETS, AspectRatioId, DifficultyTier } from '../types/puzzle';
import type { CropAreaPixels } from '../engine/imageProcessor';

interface CropperStepProps {
  imageSrc: string;
  aspectRatioId: AspectRatioId;
  difficulty: DifficultyTier;
  onCropComplete: (cropArea: CropAreaPixels) => void;
}

export const CropperStep: React.FC<CropperStepProps> = ({
  imageSrc,
  aspectRatioId,
  difficulty,
  onCropComplete,
}) => {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [showGridPreview, setShowGridPreview] = useState(true);

  const preset = ASPECT_RATIO_PRESETS[aspectRatioId];
  const grid = preset.grids[difficulty];

  const handleCropComplete = useCallback(
    (_croppedArea: Area, croppedAreaPixels: Area) => {
      onCropComplete({
        x: croppedAreaPixels.x,
        y: croppedAreaPixels.y,
        width: croppedAreaPixels.width,
        height: croppedAreaPixels.height,
      });
    },
    [onCropComplete]
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="relative w-full h-[270px] sm:h-[390px] rounded-2xl overflow-hidden bg-stone-950 border border-stone-800 shadow-inner touch-none">
        <Cropper
          image={imageSrc}
          crop={crop}
          zoom={zoom}
          aspect={preset.aspect}
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onCropComplete={handleCropComplete}
          showGrid={false}
          style={{
            cropAreaStyle: showGridPreview
              ? {
                  backgroundImage: `
                    linear-gradient(to right, rgba(251,191,36,0.5) 1px, transparent 1px),
                    linear-gradient(to bottom, rgba(251,191,36,0.5) 1px, transparent 1px)
                  `,
                  backgroundSize: `${100 / grid.cols}% ${100 / grid.rows}%`,
                }
              : undefined,
          }}
          classes={{
            containerClassName: 'rounded-2xl',
            cropAreaClassName:
              '!border-2 !border-amber-400/90 !shadow-[0_0_0_9999px_rgba(12,10,9,0.68)]',
          }}
        />

        {/* Subtle badge showing live cut dimensions */}
        <div className="pointer-events-none absolute top-3 left-3 z-20 flex items-center gap-2 rounded-full bg-stone-950/80 backdrop-blur-md px-3 py-1 text-xs font-medium text-amber-200 border border-amber-500/30">
          <span>{preset.dimensionsCm}</span>
          <span className="text-stone-500">•</span>
          <span>
            {grid.cols} × {grid.rows} ({grid.cols * grid.rows} pcs)
          </span>
        </div>

        {/* Toggle cut grid overlay */}
        <button
          type="button"
          onClick={() => setShowGridPreview((v) => !v)}
          className={`absolute top-3 right-3 z-20 flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium backdrop-blur-md border transition cursor-pointer ${
            showGridPreview
              ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
              : 'bg-stone-950/75 text-stone-400 border-stone-700 hover:text-stone-200'
          }`}
        >
          <Grid3X3 className="w-3.5 h-3.5" />
          Cut Preview
        </button>
      </div>

      {/* Zoom slider */}
      <div className="flex items-center gap-3 px-2">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(1, Number((z - 0.15).toFixed(2))))}
          className="p-1.5 rounded-lg bg-stone-800/80 hover:bg-stone-700 text-stone-300 transition cursor-pointer"
          aria-label="Zoom out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <input
          type="range"
          min={1}
          max={3}
          step={0.02}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="w-full accent-amber-500 cursor-pointer"
        />
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
          className="p-1.5 rounded-lg bg-stone-800/80 hover:bg-stone-700 text-stone-300 transition cursor-pointer"
          aria-label="Zoom in"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <span className="text-xs text-stone-400 w-12 text-right tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
      </div>
    </div>
  );
};
