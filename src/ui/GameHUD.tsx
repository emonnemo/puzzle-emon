import React, { useEffect, useState } from 'react';
import {
  Home,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Volume2,
  VolumeX,
  RotateCcw,
  RotateCw,
  Camera,
  Sparkles,
  FlipVertical2,
  Shuffle,
  HelpCircle,
  Clock,
  Layers,
  Share2,
  Cloud,
  Users,
  MapPin,
} from 'lucide-react';
import { selectProgressPct, usePuzzleStore } from '../store/usePuzzleStore';
import { useAuthStore } from '../store/useAuthStore';
import { useCoopStore } from '../store/useCoopStore';
import { pieceActionBridge } from '../scene/DragController';
import { TableSurfaceId } from '../types/puzzle';

function formatClock(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

const SURFACES: { id: TableSurfaceId; label: string; swatch: string }[] = [
  { id: 'oak', label: 'Oak Wood', swatch: 'bg-amber-800' },
  { id: 'felt', label: 'Felt Mat', swatch: 'bg-emerald-900' },
  { id: 'marble', label: 'Marble', swatch: 'bg-stone-300' },
];

export const GameHUD: React.FC = () => {
  const config = usePuzzleStore((s) => s.config);
  const clusters = usePuzzleStore((s) => s.clusters);
  const elapsedSeconds = usePuzzleStore((s) => s.elapsedSeconds);
  const isPouring = usePuzzleStore((s) => s.isPouring);
  const completed = usePuzzleStore((s) => s.completed);
  const draggingClusterId = usePuzzleStore((s) => s.draggingClusterId);
  const selectedClusterId = usePuzzleStore((s) => s.selectedClusterId);
  const surface = usePuzzleStore((s) => s.surface);
  const showGhost = usePuzzleStore((s) => s.showGhost);
  const showReference = usePuzzleStore((s) => s.showReference);
  const muted = usePuzzleStore((s) => s.muted);
  const cloudSyncStatus = usePuzzleStore((s) => s.cloudSyncStatus);
  const cloudSyncError = usePuzzleStore((s) => s.cloudSyncError);
  const progressPct = usePuzzleStore(selectProgressPct);
  const user = useAuthStore((s) => s.user);
  const coopStatus = useCoopStore((s) => s.status);
  const coopPlayers = useCoopStore((s) => s.players);
  const openCoopModal = useCoopStore((s) => s.openCoopModal);

  const exitToHome = usePuzzleStore((s) => s.exitToHome);
  const openShareModal = usePuzzleStore((s) => s.openShareModal);
  const setSurface = usePuzzleStore((s) => s.setSurface);
  const toggleGhost = usePuzzleStore((s) => s.toggleGhost);
  const toggleReference = usePuzzleStore((s) => s.toggleReference);
  const toggleMuted = usePuzzleStore((s) => s.toggleMuted);
  const triggerCameraPreset = usePuzzleStore((s) => s.triggerCameraPreset);
  const flipAllFaceDown = usePuzzleStore((s) => s.flipAllFaceDown);
  const rescrambleLoosePieces = usePuzzleStore((s) => s.rescrambleLoosePieces);
  const tickTimer = usePuzzleStore((s) => s.tickTimer);
  const persistCurrentState = usePuzzleStore((s) => s.persistCurrentState);

  const [showControls, setShowControls] = useState(false);
  const [showSyncDetails, setShowSyncDetails] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      tickTimer();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [tickTimer]);

  useEffect(() => {
    const autosave = window.setInterval(() => {
      void persistCurrentState();
    }, 15000);
    return () => window.clearInterval(autosave);
  }, [persistCurrentState]);

  if (!config) return null;

  const totalPieces = config.rows * config.cols;
  const activePieceTarget = draggingClusterId || selectedClusterId;

  return (
    <>
      {/* Top Bar */}
      <div className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex flex-col gap-2 px-3 sm:px-4 safe-top">
        <div className="flex items-center justify-between gap-2">
          {/* Left: Home & Title */}
          <div className="pointer-events-auto flex items-center gap-2 bg-stone-950/82 backdrop-blur-md border border-stone-800/90 rounded-2xl px-2.5 sm:px-3 py-1.5 sm:py-2 shadow-xl min-w-0">
            <button
              type="button"
              onClick={() => void exitToHome()}
              className="p-2 rounded-xl bg-stone-800/80 hover:bg-stone-700 text-stone-200 transition cursor-pointer shrink-0"
              title="Save & Back to Studio"
            >
              <Home className="w-4 h-4" />
            </button>
            <div className="pr-1 min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-stone-100 leading-tight max-w-[115px] sm:max-w-[220px] truncate">
                {config.title}
              </div>
              <div className="text-[10px] sm:text-[11px] text-stone-400 truncate">
                {config.aspectRatioId} • {totalPieces} pcs
              </div>
            </div>
          </div>

          {/* Center (Desktop/Tablet): Progress & Timer */}
          <div className="pointer-events-auto hidden md:flex items-center gap-4 bg-stone-950/82 backdrop-blur-md border border-stone-800/90 rounded-2xl px-4 py-2 shadow-xl">
            <div className="flex items-center gap-2 min-w-[155px]">
              <div className="flex-1">
                <div className="flex items-center justify-between text-[11px] font-medium mb-1">
                  <span className="text-stone-400">Progress</span>
                  <span className="text-amber-300 tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-stone-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="h-6 w-px bg-stone-800" />

            <div className="flex items-center gap-1.5 text-xs text-stone-300 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              {formatClock(elapsedSeconds)}
            </div>

            <div className="h-6 w-px bg-stone-800" />

            <div
              className="flex items-center gap-1.5 text-xs text-stone-300 tabular-nums"
              title="Remaining separate clusters"
            >
              <Layers className="w-3.5 h-3.5 text-stone-400" />
              <span>{clusters.length}</span>
            </div>
          </div>

          {/* Right: Co-op, Share, Surface, Audio, Help */}
          <div className="pointer-events-auto flex items-center gap-1.5 bg-stone-950/82 backdrop-blur-md border border-stone-800/90 rounded-2xl px-2 py-1.5 sm:py-2 shadow-xl shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 px-1.5 border-r border-stone-800">
              {SURFACES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSurface(s.id)}
                  title={`Table surface: ${s.label}`}
                  className={`w-6 h-6 rounded-full ${s.swatch} border-2 transition cursor-pointer ${
                    surface === s.id
                      ? 'border-amber-400 scale-110 shadow-md shadow-amber-500/30'
                      : 'border-stone-700 opacity-70 hover:opacity-100'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={openCoopModal}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                coopStatus === 'connected'
                  ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border-emerald-400/45'
                  : 'bg-stone-800/80 hover:bg-stone-700 text-stone-200 border-stone-700/80'
              }`}
              title="Play together live on this table"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {coopStatus === 'connected' ? `Co-op (${coopPlayers.length})` : 'Co-op'}
              </span>
              {coopStatus === 'connected' && (
                <span className="sm:hidden text-[11px]">{coopPlayers.length}</span>
              )}
            </button>

            <button
              type="button"
              onClick={openShareModal}
              className="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 text-xs font-semibold transition cursor-pointer"
              title="Create shareable puzzle link"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>

            {user && (
              <button
                type="button"
                onClick={() => {
                  if (cloudSyncStatus === 'error') {
                    setShowSyncDetails((v) => !v);
                  } else {
                    void persistCurrentState();
                  }
                }}
                className="flex items-center gap-1 p-1.5 rounded-xl hover:bg-stone-800 text-[11px] text-stone-400 transition cursor-pointer"
                title={
                  cloudSyncError
                    ? `Cloud sync error: ${cloudSyncError} (click for details)`
                    : `Cloud save status: ${cloudSyncStatus} (click to sync now)`
                }
              >
                <Cloud
                  className={`w-4 h-4 ${
                    cloudSyncStatus === 'synced'
                      ? 'text-emerald-400'
                      : cloudSyncStatus === 'syncing'
                      ? 'text-amber-400 animate-pulse'
                      : cloudSyncStatus === 'error'
                      ? 'text-red-400'
                      : 'text-stone-500'
                  }`}
                />
              </button>
            )}

            <button
              type="button"
              onClick={toggleMuted}
              className="p-2 rounded-xl hover:bg-stone-800 text-stone-300 hover:text-stone-100 transition cursor-pointer"
              title={muted ? 'Unmute sounds' : 'Mute sounds'}
            >
              {muted ? (
                <VolumeX className="w-4 h-4 text-stone-500" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowControls((v) => !v)}
              className={`p-2 rounded-xl transition cursor-pointer ${
                showControls
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'hover:bg-stone-800 text-stone-300 hover:text-stone-100'
              }`}
              title="Controls & table surface"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Compact Mobile Progress & Timer Strip (< md screens) */}
        <div className="pointer-events-auto flex md:hidden items-center gap-3 self-center bg-stone-950/78 backdrop-blur-md border border-stone-800/80 rounded-full px-3.5 py-1 text-[11px] shadow-lg">
          <div className="flex items-center gap-2">
            <div className="w-16 h-1.5 rounded-full bg-stone-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-amber-300 font-semibold tabular-nums">{progressPct}%</span>
          </div>
          <span className="text-stone-700">•</span>
          <span className="inline-flex items-center gap-1 text-stone-300 tabular-nums">
            <Clock className="w-3 h-3 text-amber-400" />
            {formatClock(elapsedSeconds)}
          </span>
          <span className="text-stone-700">•</span>
          <span className="inline-flex items-center gap-1 text-stone-400 tabular-nums">
            <Layers className="w-3 h-3" />
            {clusters.length}
          </span>
        </div>
      </div>

      {/* Pouring banner */}
      {isPouring && (
        <div className="pointer-events-none fixed top-24 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full bg-amber-500/90 text-stone-950 px-4 py-1.5 text-xs font-bold shadow-lg animate-pulse whitespace-nowrap">
          <Sparkles className="w-3.5 h-3.5" />
          Pouring pieces onto the table...
        </div>
      )}

      {/* Cloud Sync Error Popover */}
      {showSyncDetails && cloudSyncError && (
        <div className="fixed top-20 right-3 sm:right-4 z-40 w-[calc(100vw-24px)] max-w-sm rounded-2xl bg-red-950/95 backdrop-blur-md border border-red-500/45 p-4 text-xs text-red-100 shadow-2xl space-y-2.5">
          <div className="font-semibold flex items-center justify-between">
            <span>Cloud Sync Error</span>
            <button
              type="button"
              onClick={() => setShowSyncDetails(false)}
              className="text-red-300 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          <p className="font-mono text-[11px] bg-black/30 rounded-xl p-2.5 break-words text-red-200">
            {cloudSyncError}
          </p>
          <button
            type="button"
            onClick={() => {
              setShowSyncDetails(false);
              void persistCurrentState();
            }}
            className="w-full py-2 rounded-xl bg-red-500 hover:bg-red-400 text-stone-950 font-bold text-xs transition cursor-pointer"
          >
            Retry Sync
          </button>
        </div>
      )}

      {/* Controls & Mobile Surface Quick Sheet */}
      {showControls && (
        <div className="fixed top-20 right-3 sm:right-4 z-30 w-[calc(100vw-24px)] max-w-xs rounded-2xl bg-stone-950/94 backdrop-blur-md border border-stone-700/80 p-4 text-xs text-stone-300 shadow-2xl">
          <div className="font-semibold text-stone-100 mb-3 flex items-center justify-between">
            <span>Controls &amp; Table</span>
            <button
              type="button"
              onClick={() => setShowControls(false)}
              className="p-1 text-stone-500 hover:text-stone-200 cursor-pointer"
            >
              ✕
            </button>
          </div>

          {/* Mobile Table Surface Picker */}
          <div className="sm:hidden mb-3.5 pb-3 border-b border-stone-800">
            <div className="text-[11px] text-stone-400 mb-2">Table Surface</div>
            <div className="grid grid-cols-3 gap-2">
              {SURFACES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSurface(s.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border text-[11px] font-medium transition cursor-pointer ${
                    surface === s.id
                      ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                      : 'bg-stone-900 border-stone-800 text-stone-400'
                  }`}
                >
                  <span className={`w-3 h-3 rounded-full ${s.swatch} border border-white/20`} />
                  {s.label.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          <ul className="space-y-2">
            <li className="flex justify-between gap-2">
              <span className="text-stone-400">Move Piece</span>
              <span className="font-medium text-amber-200">1-Finger / Left Drag</span>
            </li>
            <li className="flex justify-between gap-2">
              <span className="text-stone-400">Flip Face-Down</span>
              <span className="font-medium text-amber-200">Double-Tap / F</span>
            </li>
            {config.rotationEnabled && (
              <li className="flex justify-between gap-2">
                <span className="text-stone-400">Rotate 90°</span>
                <span className="font-medium text-amber-200">Tap Bar / R, Q, E</span>
              </li>
            )}
            <li className="flex justify-between gap-2">
              <span className="text-stone-400">Pan Table</span>
              <span className="font-medium text-stone-200">1-Finger Empty Table</span>
            </li>
            <li className="flex justify-between gap-2">
              <span className="text-stone-400">Zoom &amp; Tilt 3D</span>
              <span className="font-medium text-stone-200">2-Finger Pinch / Right Drag</span>
            </li>
            {coopStatus === 'connected' && (
              <li className="flex justify-between gap-2">
                <span className="text-stone-400">Ping Table (Co-op)</span>
                <span className="font-medium text-emerald-300">Ping Button / P Key</span>
              </li>
            )}
          </ul>
        </div>
      )}

      {/* Bottom Area: Floating Touch Piece Action Pill + Main Dock */}
      <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 flex flex-col items-center gap-2 px-3 safe-bottom">
        {/* Thumb-friendly Rotate / Flip / Ping Bar when a piece is selected or being dragged */}
        {activePieceTarget && !isPouring && !completed && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex items-center gap-1.5 bg-stone-950/90 backdrop-blur-md border border-amber-500/40 rounded-2xl p-1.5 shadow-2xl shadow-black/60 touch-none"
          >
            {config.rotationEnabled && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  pieceActionBridge.rotate?.(1);
                }}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-stone-800/90 active:bg-amber-500 active:text-stone-950 hover:bg-stone-700 text-stone-100 text-xs font-semibold transition cursor-pointer"
                title="Rotate Left 90° (Q)"
              >
                <RotateCcw className="w-4 h-4" />
                <span>-90°</span>
              </button>
            )}

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                pieceActionBridge.flip?.();
              }}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500/20 active:bg-amber-500 active:text-stone-950 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold transition cursor-pointer"
              title="Flip Piece (F)"
            >
              <FlipVertical2 className="w-4 h-4" />
              <span>Flip</span>
            </button>

            {config.rotationEnabled && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  pieceActionBridge.rotate?.(-1);
                }}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-stone-800/90 active:bg-amber-500 active:text-stone-950 hover:bg-stone-700 text-stone-100 text-xs font-semibold transition cursor-pointer"
                title="Rotate Right 90° (R)"
              >
                <RotateCw className="w-4 h-4" />
                <span>+90°</span>
              </button>
            )}

            {coopStatus === 'connected' && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  pieceActionBridge.pingSelected?.();
                }}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-500/20 active:bg-emerald-500 active:text-stone-950 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-semibold transition cursor-pointer"
                title="Ping piece for teammates (P)"
              >
                <MapPin className="w-4 h-4" />
                <span className="hidden sm:inline">Ping</span>
              </button>
            )}
          </div>
        )}

        {/* Main Bottom Action Dock */}
        <div className="pointer-events-auto max-w-full overflow-x-auto flex items-center gap-1 bg-stone-950/88 backdrop-blur-md border border-stone-800/90 rounded-2xl p-1.5 sm:p-2 shadow-2xl">
          <button
            type="button"
            onClick={toggleReference}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer shrink-0 ${
              showReference
                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                : 'text-stone-300 hover:bg-stone-800'
            }`}
          >
            <ImageIcon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span className="hidden xs:inline sm:inline">Ref</span>
          </button>

          <button
            type="button"
            onClick={toggleGhost}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer shrink-0 ${
              showGhost
                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                : 'text-stone-300 hover:bg-stone-800'
            }`}
          >
            {showGhost ? (
              <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            ) : (
              <EyeOff className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            )}
            <span className="hidden sm:inline">Ghost Guide</span>
          </button>

          <div className="h-5 w-px bg-stone-800 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={flipAllFaceDown}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium text-stone-300 hover:bg-stone-800 hover:text-stone-100 transition cursor-pointer shrink-0"
            title="Flip all face-down pieces face-up"
          >
            <FlipVertical2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span className="hidden sm:inline">Flip All</span>
          </button>

          <button
            type="button"
            onClick={rescrambleLoosePieces}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium text-stone-300 hover:bg-stone-800 hover:text-stone-100 transition cursor-pointer shrink-0"
            title="Spread loose pieces around the outer table"
          >
            <Shuffle className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span className="hidden sm:inline">Tidy Loose</span>
          </button>

          <div className="h-5 w-px bg-stone-800 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={() => triggerCameraPreset('top')}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium text-stone-300 hover:bg-stone-800 hover:text-stone-100 transition cursor-pointer shrink-0"
            title="Top-down view"
          >
            <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span className="hidden sm:inline">Top View</span>
          </button>

          <button
            type="button"
            onClick={() => triggerCameraPreset('default')}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium text-stone-300 hover:bg-stone-800 hover:text-stone-100 transition cursor-pointer shrink-0"
            title="Reset 3D camera"
          >
            <RotateCcw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span className="hidden sm:inline">Reset Cam</span>
          </button>
        </div>
      </div>
    </>
  );
};
