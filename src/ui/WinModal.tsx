import React from 'react';
import { Trophy, Clock, Layers, Home, Eye, Share2 } from 'lucide-react';
import { usePuzzleStore } from '../store/usePuzzleStore';

function formatTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

export const WinModal: React.FC = () => {
  const {
    showWinModal,
    config,
    elapsedSeconds,
    imageUrl,
    dismissWinModal,
    exitToHome,
    openShareModal,
  } = usePuzzleStore();

  if (!showWinModal || !config) return null;

  const totalPieces = config.rows * config.cols;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-stone-950/65 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl bg-stone-900/95 border border-amber-500/40 p-6 shadow-2xl shadow-black/70 text-center">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-lg shadow-amber-900/50 mb-4">
          <Trophy className="w-7 h-7 text-stone-950" />
        </div>

        <h2 className="text-2xl font-bold text-stone-50 mb-1">Puzzle Complete!</h2>
        <p className="text-sm text-stone-400 mb-5">{config.title}</p>

        {imageUrl && (
          <div className="mb-5 rounded-2xl overflow-hidden border border-stone-700/80 bg-stone-950 max-h-52 flex items-center justify-center">
            <img src={imageUrl} alt={config.title} className="w-full h-full object-contain max-h-52" />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 mb-6">
          <div className="rounded-2xl bg-stone-950/70 border border-stone-800 p-3">
            <div className="flex items-center justify-center gap-1.5 text-xs text-stone-400 mb-1">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              Time
            </div>
            <div className="text-lg font-bold text-stone-100 tabular-nums">
              {formatTime(elapsedSeconds)}
            </div>
          </div>
          <div className="rounded-2xl bg-stone-950/70 border border-stone-800 p-3">
            <div className="flex items-center justify-center gap-1.5 text-xs text-stone-400 mb-1">
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              Pieces
            </div>
            <div className="text-lg font-bold text-stone-100 tabular-nums">{totalPieces}</div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              dismissWinModal();
              openShareModal();
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            Share Puzzle Link
          </button>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={dismissWinModal}
              className="flex-1 py-2.5 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              Admire 3D
            </button>
            <button
              type="button"
              onClick={() => void exitToHome()}
              className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Home className="w-4 h-4" />
              New Puzzle
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
