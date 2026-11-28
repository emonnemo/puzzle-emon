import React, { useEffect, useState } from 'react';
import { Play, ArrowLeft, Sparkles, Layers, RotateCw, AlertCircle, Loader2 } from 'lucide-react';
import { ASPECT_RATIO_PRESETS, SharedPuzzlePayload } from '../types/puzzle';
import { clearShareSlugFromUrl, fetchSharedPuzzleBySlug } from '../store/cloudSync';
import { usePuzzleStore } from '../store/usePuzzleStore';

interface SharedPuzzleLoaderProps {
  shareSlug: string;
  onDismiss: () => void;
}

export const SharedPuzzleLoader: React.FC<SharedPuzzleLoaderProps> = ({
  shareSlug,
  onDismiss,
}) => {
  const startSharedPuzzle = usePuzzleStore((s) => s.startSharedPuzzle);
  const [loading, setLoading] = useState(true);
  const [launching, setLaunching] = useState(false);
  const [payload, setPayload] = useState<SharedPuzzlePayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await fetchSharedPuzzleBySlug(shareSlug);
        if (cancelled) return;
        if (!data) {
          setError('This puzzle link could not be found or is no longer shared.');
        } else {
          setPayload(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load shared puzzle.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [shareSlug]);

  const handlePlay = async () => {
    if (!payload) return;
    setLaunching(true);
    setError(null);
    try {
      await startSharedPuzzle(payload);
      clearShareSlugFromUrl();
      onDismiss();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start shared puzzle.');
      setLaunching(false);
    }
  };

  const handleBack = () => {
    clearShareSlugFromUrl();
    onDismiss();
  };

  return (
    <div className="w-full h-full flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,_#292018_0%,_#14110f_55%,_#0c0a09_100%)] text-stone-100">
      <div className="w-full max-w-lg rounded-3xl bg-stone-900/90 border border-stone-700/80 p-6 sm:p-7 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-stone-950" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Shared Puzzle Invitation
              </div>
              <div className="text-xs text-stone-400">Puzzle Emon 3D Tabletop</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-300 transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Studio
          </button>
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center text-stone-400 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
            <span className="text-sm">Fetching shared puzzle...</span>
          </div>
        ) : error ? (
          <div className="py-10 text-center space-y-4">
            <AlertCircle className="w-10 h-10 text-red-400 mx-auto" />
            <p className="text-sm text-stone-300">{error}</p>
            <button
              type="button"
              onClick={handleBack}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-sm transition cursor-pointer"
            >
              Create Your Own Puzzle
            </button>
          </div>
        ) : payload ? (
          <div className="space-y-5">
            <div className="rounded-2xl overflow-hidden border border-stone-700/80 bg-stone-950 max-h-64 flex items-center justify-center">
              <img
                src={payload.imageUrl}
                alt={payload.title}
                className="w-full h-full object-contain max-h-64"
              />
            </div>

            <div>
              <h1 className="text-xl font-bold text-stone-50">{payload.title}</h1>
              <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-stone-300">
                <span className="px-2.5 py-1 rounded-lg bg-stone-800 border border-stone-700">
                  {ASPECT_RATIO_PRESETS[payload.aspectRatioId].dimensionsCm}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-800 border border-stone-700">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  {payload.cols * payload.rows} pieces
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-800 border border-stone-700">
                  <RotateCw className="w-3.5 h-3.5 text-amber-400" />
                  {payload.rotationEnabled ? '90° Rotation' : 'Upright Only'}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={launching}
              onClick={() => void handlePlay()}
              className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-stone-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-900/40 transition cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              {launching ? 'Cutting 3D Pieces...' : `Pour ${payload.cols * payload.rows} Pieces & Play`}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
