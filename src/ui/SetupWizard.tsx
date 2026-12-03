import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  Sparkles,
  Play,
  RotateCw,
  Layers,
  Clock,
  Trash2,
  Image as ImageIcon,
  CheckCircle2,
  ArrowLeft,
  Cloud,
  LogOut,
  User as UserIcon,
  Users,
} from 'lucide-react';
import {
  ASPECT_RATIO_PRESETS,
  AspectRatioId,
  CutStyle,
  DIFFICULTY_META,
  DifficultyTier,
} from '../types/puzzle';
import {
  CropAreaPixels,
  generateStarterArtwork,
  renderCroppedImage,
} from '../engine/imageProcessor';
import { usePuzzleStore } from '../store/usePuzzleStore';
import { useAuthStore } from '../store/useAuthStore';
import { useCoopStore } from '../store/useCoopStore';
import { CropperStep } from './CropperStep';

const RATIO_ORDER: AspectRatioId[] = ['50:70', '70:50', '50:50', '30:90'];
const DIFFICULTY_ORDER: DifficultyTier[] = ['casual', 'classic', 'medium', 'challenge'];

function formatTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const SetupWizard: React.FC = () => {
  const {
    savedPuzzles,
    isSyncingLocalToCloud,
    refreshSavedPuzzles,
    startNewPuzzle,
    resumeSavedPuzzle,
    deleteSavedPuzzle,
  } = usePuzzleStore();
  const { user, openAuthModal, signOut } = useAuthStore();
  const openCoopModal = useCoopStore((s) => s.openCoopModal);

  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [aspectRatioId, setAspectRatioId] = useState<AspectRatioId>('50:70');
  const [difficulty, setDifficulty] = useState<DifficultyTier>('casual');
  const [cutStyle, setCutStyle] = useState<CutStyle>('classic');
  const [rotationEnabled, setRotationEnabled] = useState(true);
  const [faceDownScramble, setFaceDownScramble] = useState(true);
  const [cropArea, setCropArea] = useState<CropAreaPixels | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refreshSavedPuzzles();
  }, [refreshSavedPuzzles, user?.id]);

  const starters = useMemo(
    () => [
      { id: 'sunset' as const, label: 'Lantern Lake', subtitle: 'Warm dusk & mountains' },
      { id: 'botanical' as const, label: 'Botanical Bloom', subtitle: 'Rich floral pattern' },
      { id: 'coastal' as const, label: 'Amalfi Cove', subtitle: 'Colorful cliffside bay' },
    ],
    []
  );

  const handleFile = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please upload a PNG, JPG, or WebP image file.');
      return;
    }
    setErrorMsg(null);
    const url = URL.createObjectURL(file);
    setRawImageSrc(url);
    const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    setTitle(cleanName.slice(0, 36));
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDraggingFile(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handlePickStarter = (variant: 'sunset' | 'botanical' | 'coastal', label: string) => {
    setErrorMsg(null);
    const dataUrl = generateStarterArtwork(variant);
    setRawImageSrc(dataUrl);
    setTitle(label);
  };

  const handleStart = async () => {
    if (!rawImageSrc || !cropArea) return;
    setIsBuilding(true);
    setErrorMsg(null);
    try {
      const processed = await renderCroppedImage(rawImageSrc, cropArea, 2048);
      await startNewPuzzle({
        title: title || 'Custom Photo Puzzle',
        aspectRatioId,
        difficulty,
        cutStyle,
        rotationEnabled,
        faceDownScramble,
        imageBlob: processed.blob,
        imageUrl: processed.objectUrl,
        thumbnailDataUrl: processed.thumbnailDataUrl,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to prepare puzzle image.');
      setIsBuilding(false);
    }
  };

  const activePreset = ASPECT_RATIO_PRESETS[aspectRatioId];
  const activeGrid = activePreset.grids[difficulty];

  return (
    <div className="w-full h-full overflow-y-auto bg-[radial-gradient(ellipse_at_top,_#292018_0%,_#14110f_55%,_#0c0a09_100%)] text-stone-100">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 sm:py-10">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-900/40">
              <Sparkles className="w-6 h-6 text-stone-950" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-50">
                Puzzle Emon
              </h1>
              <p className="text-sm text-stone-400">
                3D Tabletop Physics Jigsaw Studio — upload, crop, pour &amp; assemble
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            {rawImageSrc && (
              <button
                type="button"
                onClick={() => {
                  setRawImageSrc(null);
                  setCropArea(null);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-800/80 hover:bg-stone-700/80 text-sm font-medium text-stone-200 border border-stone-700/70 transition cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Change Photo
              </button>
            )}

            <button
              type="button"
              onClick={openCoopModal}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-xs sm:text-sm font-semibold text-emerald-200 border border-emerald-500/35 transition cursor-pointer"
            >
              <Users className="w-4 h-4 text-emerald-400" />
              Join Room
            </button>

            {user ? (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-900/90 border border-emerald-500/35 text-xs">
                <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-stone-200 max-w-[140px] truncate">{user.email}</span>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="p-1 rounded-lg hover:bg-stone-800 text-stone-400 hover:text-stone-200 transition cursor-pointer"
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 text-xs sm:text-sm font-medium text-amber-200 border border-amber-500/30 transition cursor-pointer"
              >
                <UserIcon className="w-4 h-4 text-amber-400" />
                Cloud Sign In
              </button>
            )}
          </div>
        </header>

        {errorMsg && (
          <div className="mb-6 rounded-xl bg-red-950/60 border border-red-500/40 px-4 py-3 text-sm text-red-200">
            {errorMsg}
          </div>
        )}

        {!rawImageSrc ? (
          /* STEP 1: Upload Photo or Resume Saved Puzzle */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
            <div className="lg:col-span-7 flex flex-col gap-6">
              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`group relative rounded-3xl border-2 border-dashed p-10 sm:p-14 text-center transition-all cursor-pointer ${
                  isDraggingFile
                    ? 'border-amber-400 bg-amber-500/10 scale-[1.01]'
                    : 'border-stone-700/80 bg-stone-900/50 hover:border-amber-500/60 hover:bg-stone-900/80'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                />
                <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center mb-5 group-hover:scale-105 transition">
                  <Upload className="w-8 h-8 text-amber-400" />
                </div>
                <h2 className="text-xl font-semibold text-stone-100 mb-2">
                  Drop your photo here to make a 3D puzzle
                </h2>
                <p className="text-sm text-stone-400 max-w-md mx-auto mb-5">
                  Photos stay 100% private in your browser. Next, you&apos;ll crop to real-world
                  puzzle dimensions like <span className="text-amber-300 font-medium">50 × 70 cm</span>.
                </p>
                <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm shadow-lg shadow-amber-900/30 transition">
                  <ImageIcon className="w-4 h-4" />
                  Choose Image
                </span>
              </div>

              {/* Built-in Starter Artworks */}
              <div className="rounded-3xl bg-stone-900/55 border border-stone-800/90 p-5">
                <div className="flex items-center justify-between mb-3.5">
                  <h3 className="text-sm font-semibold text-stone-200 uppercase tracking-wider">
                    Or try a built-in studio artwork
                  </h3>
                  <span className="text-xs text-stone-500">Instant start</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {starters.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handlePickStarter(s.id, s.label)}
                      className="text-left p-3.5 rounded-2xl bg-stone-800/60 hover:bg-stone-800 border border-stone-700/60 hover:border-amber-500/50 transition group cursor-pointer"
                    >
                      <div
                        className={`h-20 rounded-xl mb-3 ${
                          s.id === 'sunset'
                            ? 'bg-gradient-to-br from-indigo-900 via-rose-700 to-amber-400'
                            : s.id === 'botanical'
                            ? 'bg-gradient-to-br from-emerald-950 via-teal-800 to-amber-500'
                            : 'bg-gradient-to-br from-sky-700 via-cyan-600 to-orange-400'
                        } group-hover:scale-[1.02] transition`}
                      />
                      <div className="font-semibold text-sm text-stone-100">{s.label}</div>
                      <div className="text-xs text-stone-400">{s.subtitle}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Saved Puzzles Column */}
            <div className="lg:col-span-5 rounded-3xl bg-stone-900/55 border border-stone-800/90 p-5 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-stone-200 uppercase tracking-wider">
                  Your Table ({savedPuzzles.length})
                </h3>
                <span className="text-xs text-stone-500">
                  {isSyncingLocalToCloud ? (
                    <span className="text-amber-300 animate-pulse">Syncing local puzzles...</span>
                  ) : user ? (
                    'Local + Cloud Synced'
                  ) : (
                    'Saved locally'
                  )}
                </span>
              </div>

              {savedPuzzles.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4 text-stone-500">
                  <Layers className="w-10 h-10 mb-3 opacity-40" />
                  <p className="text-sm font-medium text-stone-400 mb-1">No puzzles in progress</p>
                  <p className="text-xs max-w-xs">
                    Your uploaded photos and exact 3D piece positions are automatically saved in
                    your browser so you can resume anytime.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3 overflow-y-auto max-h-[470px] pr-1">
                  {savedPuzzles.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3.5 p-3 rounded-2xl bg-stone-800/55 border border-stone-700/60 hover:border-amber-500/40 transition"
                    >
                      <img
                        src={item.thumbnailDataUrl}
                        alt={item.title}
                        className="w-16 h-16 rounded-xl object-cover bg-stone-950 shrink-0 border border-stone-700/70"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-sm text-stone-100 truncate">
                            {item.title}
                          </span>
                          {item.completed && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          )}
                          {(item.syncSource === 'cloud' || item.syncSource === 'synced') && (
                            <span title={item.syncSource === 'cloud' ? 'Cloud save' : 'Synced with cloud'}>
                              <Cloud className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-stone-400 mt-0.5 flex items-center gap-2">
                          <span>{item.aspectRatioId}</span>
                          <span>•</span>
                          <span>{item.totalPieces} pcs</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatTime(item.elapsedSeconds)}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-stone-900 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              item.completed ? 'bg-emerald-400' : 'bg-amber-400'
                            }`}
                            style={{ width: `${item.progressPct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void resumeSavedPuzzle(item.id, item.cloudPuzzleId)}
                          className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold transition cursor-pointer"
                        >
                          {item.completed ? 'View' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteSavedPuzzle(item.id, item.cloudPuzzleId)}
                          className="p-1.5 rounded-xl bg-stone-900/70 hover:bg-red-950/70 text-stone-400 hover:text-red-300 flex items-center justify-center transition cursor-pointer"
                          title="Delete saved puzzle"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* STEP 2: Crop, Aspect Ratio & Difficulty Config */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
            <div className="lg:col-span-7 rounded-3xl bg-stone-900/65 border border-stone-800 p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-semibold text-stone-100">
                  1. Frame &amp; Crop Your Puzzle
                </h2>
                <span className="text-xs text-stone-400">Drag image to pan, slider to zoom</span>
              </div>
              <CropperStep
                imageSrc={rawImageSrc}
                aspectRatioId={aspectRatioId}
                difficulty={difficulty}
                onCropComplete={setCropArea}
              />
            </div>

            <div className="lg:col-span-5 rounded-3xl bg-stone-900/65 border border-stone-800 p-5 flex flex-col gap-5">
              {/* Title */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                  Puzzle Name
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="My Tabletop Puzzle"
                  className="w-full px-3.5 py-2 rounded-xl bg-stone-950/80 border border-stone-700/80 text-sm text-stone-100 focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* Aspect Ratio Presets */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-400 mb-2">
                  2. Board Proportions
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {RATIO_ORDER.map((rid) => {
                    const p = ASPECT_RATIO_PRESETS[rid];
                    const selected = rid === aspectRatioId;
                    return (
                      <button
                        key={rid}
                        type="button"
                        onClick={() => setAspectRatioId(rid)}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition cursor-pointer ${
                          selected
                            ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                            : 'bg-stone-950/50 border-stone-800 text-stone-300 hover:border-stone-600'
                        }`}
                      >
                        <div
                          className={`shrink-0 rounded border ${
                            selected
                              ? 'border-amber-400 bg-amber-400/20'
                              : 'border-stone-600 bg-stone-800'
                          }`}
                          style={{
                            width:
                              p.aspect >= 2
                                ? 28
                                : p.aspect > 1
                                ? 24
                                : p.aspect < 1
                                ? 16
                                : 20,
                            height:
                              p.aspect >= 2
                                ? 11
                                : p.aspect > 1
                                ? 17
                                : p.aspect < 1
                                ? 23
                                : 20,
                          }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{p.dimensionsCm}</div>
                          <div className="text-[11px] text-stone-400 truncate">{p.label}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Piece Count */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-400 mb-2">
                  3. Piece Count
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {DIFFICULTY_ORDER.map((tier) => {
                    const meta = DIFFICULTY_META[tier];
                    const g = activePreset.grids[tier];
                    const count = g.cols * g.rows;
                    const selected = tier === difficulty;
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setDifficulty(tier)}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          selected
                            ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                            : 'bg-stone-950/50 border-stone-800 text-stone-300 hover:border-stone-600'
                        }`}
                      >
                        <div className="flex items-baseline justify-between">
                          <span className="text-sm font-semibold">{count} pcs</span>
                          <span className="text-[11px] text-stone-400">{meta.label}</span>
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5">{meta.description}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tactile Physics Toggles */}
              <div className="flex flex-col gap-2.5 pt-1">
                {/* Cut Style Selector */}
                <div className="p-3 rounded-xl bg-stone-950/50 border border-stone-800">
                  <div className="text-xs font-semibold uppercase tracking-wider text-stone-400 mb-2">
                    Cut Style
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCutStyle('classic')}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        cutStyle === 'classic'
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 border'
                          : 'bg-stone-900/70 border border-stone-700/60 text-stone-400 hover:border-stone-600'
                      }`}
                    >
                      Classic
                    </button>
                    <button
                      type="button"
                      onClick={() => setCutStyle('random')}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        cutStyle === 'random'
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 border'
                          : 'bg-stone-900/70 border border-stone-700/60 text-stone-400 hover:border-stone-600'
                      }`}
                    >
                      Random ✦
                    </button>
                  </div>
                  <div className="text-[11px] text-stone-500 mt-1.5">
                    {cutStyle === 'classic'
                      ? 'Uniform traditional jigsaw shapes'
                      : 'Varied tab sizes, positions &amp; shapes — more organic'}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-stone-950/50 border border-stone-800 cursor-pointer">
                  <div className="flex items-center gap-2.5">
                    <RotateCw className="w-4 h-4 text-amber-400" />
                    <div>
                      <div className="text-xs font-semibold text-stone-200">Piece Rotation (90°)</div>
                      <div className="text-[11px] text-stone-400">
                        Rotate pieces with R / Q / E while dragging
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={rotationEnabled}
                    onChange={(e) => setRotationEnabled(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-stone-950/50 border border-stone-800 cursor-pointer">
                  <div className="flex items-center gap-2.5">
                    <Layers className="w-4 h-4 text-amber-400" />
                    <div>
                      <div className="text-xs font-semibold text-stone-200">
                        Face-Down Pour Scramble
                      </div>
                      <div className="text-[11px] text-stone-400">
                        Some pieces land upside-down; press F or double-click to flip
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={faceDownScramble}
                    onChange={(e) => setFaceDownScramble(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 cursor-pointer"
                  />
                </label>
              </div>

              {/* Start CTA */}
              <button
                type="button"
                disabled={isBuilding || !cropArea}
                onClick={() => void handleStart()}
                className="mt-auto w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-stone-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-900/40 transition cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                {isBuilding
                  ? 'Cutting 3D Pieces...'
                  : `Cut & Pour ${activeGrid.cols * activeGrid.rows} Pieces onto Table`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
