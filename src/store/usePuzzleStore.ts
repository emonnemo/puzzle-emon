import { create } from 'zustand';
import type { RapierRigidBody } from '@react-three/rapier';
import {
  ASPECT_RATIO_PRESETS,
  AspectRatioId,
  ClusterState,
  CutStyle,
  DifficultyTier,
  PieceMeta,
  PuzzleConfig,
  QuatTuple,
  SavedPuzzleRecord,
  SavedPuzzleSummary,
  SharedPuzzlePayload,
  TableSurfaceId,
  Vec3Tuple,
} from '../types/puzzle';
import { createSeededRandom, randRange, randomSeed } from '../engine/prng';
import { generatePuzzlePieceMetas } from '../engine/jigsawCut';
import {
  computeProgressPct,
  findAndMergeSnaps,
  isQuaternionFaceUp,
  makeFlatQuaternion,
} from '../engine/snapLogic';
import { soundEngine } from '../engine/audio';
import {
  deletePuzzleLocal,
  getAllLocalPuzzleRecords,
  listSavedPuzzles,
  loadPuzzleLocal,
  savePuzzleLocal,
} from './persistence';
import {
  buildShareUrl,
  deleteCloudPuzzleSession,
  listCloudSavedPuzzles,
  loadCloudPuzzleSession,
  publishPuzzleToCloud,
  syncSessionToCloud,
} from './cloudSync';
import { useAuthStore } from './useAuthStore';
import { coopPuzzleBridge, useCoopStore } from './useCoopStore';

/**
 * Shared mutable registry of active Rapier RigidBody instances keyed by clusterId.
 * Kept outside Zustand state so 60fps physics loops never trigger React renders.
 */
export const clusterBodyRegistry = new Map<string, RapierRigidBody>();

export interface CameraPresetCommand {
  id: number;
  mode: 'default' | 'top' | 'celebrate';
}

export interface SnapPulseEvent {
  id: number;
  position: Vec3Tuple;
}

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

let cloudSyncInFlight = false;
let bulkSyncInFlight = false;

interface PuzzleStore {
  view: 'home' | 'playing';
  config: PuzzleConfig | null;
  imageBlob: Blob | null;
  imageUrl: string | null;
  thumbnailDataUrl: string | null;
  piecesMeta: PieceMeta[];
  clusters: ClusterState[];
  /** True while the 3D puzzle box pour-out animation is running */
  isPouring: boolean;
  pourSessionId: number;
  /** Currently held cluster ID */
  draggingClusterId: string | null;
  /** Last tapped/selected cluster ID (for mobile/tablet touch rotate & flip controls) */
  selectedClusterId: string | null;
  /** Hover hint position when dragged piece is in snap range */
  snapHintPoint: Vec3Tuple | null;
  /** Recent snap burst FX */
  snapPulse: SnapPulseEvent | null;
  elapsedSeconds: number;
  completed: boolean;
  showWinModal: boolean;
  shareModalOpen: boolean;
  cloudSyncStatus: CloudSyncStatus;
  cloudSyncError: string | null;
  isSyncingLocalToCloud: boolean;
  surface: TableSurfaceId;
  showGhost: boolean;
  showReference: boolean;
  muted: boolean;
  cameraPreset: CameraPresetCommand;
  savedPuzzles: SavedPuzzleSummary[];

  refreshSavedPuzzles: () => Promise<void>;
  syncAllLocalPuzzlesToCloud: () => Promise<void>;
  startNewPuzzle: (params: {
    title: string;
    aspectRatioId: AspectRatioId;
    difficulty: DifficultyTier;
    cutStyle: CutStyle;
    rotationEnabled: boolean;
    faceDownScramble: boolean;
    imageBlob: Blob;
    imageUrl: string;
    thumbnailDataUrl: string;
  }) => Promise<void>;
  startSharedPuzzle: (payload: SharedPuzzlePayload) => Promise<void>;
  resumeSavedPuzzle: (id: string, cloudPuzzleId?: string) => Promise<void>;
  deleteSavedPuzzle: (id: string, cloudPuzzleId?: string) => Promise<void>;
  publishAndGetShareUrl: () => Promise<string>;
  openShareModal: () => void;
  closeShareModal: () => void;
  exitToHome: () => Promise<void>;
  setPouringDone: () => void;
  setDraggingClusterId: (id: string | null) => void;
  setSelectedClusterId: (id: string | null) => void;
  setSnapHintPoint: (pt: Vec3Tuple | null) => void;
  attemptSnapOnDrop: (droppedClusterId: string, finalPos: Vec3Tuple, finalQuat: QuatTuple) => void;
  flipAllFaceDown: () => void;
  rescrambleLoosePieces: () => void;
  tickTimer: () => void;
  setSurface: (surface: TableSurfaceId) => void;
  toggleGhost: () => void;
  toggleReference: () => void;
  toggleMuted: () => void;
  triggerCameraPreset: (mode: CameraPresetCommand['mode']) => void;
  dismissWinModal: () => void;
  persistCurrentState: () => Promise<void>;
}

/**
 * Generates initial scattered poses inside a tight pour column above the table
 * so the 3D puzzle box pour animation releases pieces naturally under gravity.
 */
function buildInitialPourClusters(config: PuzzleConfig, metas: PieceMeta[]): ClusterState[] {
  const rng = createSeededRandom(config.seed ^ 0x5f3759df);
  const clusters: ClusterState[] = [];

  const order = metas.map((m) => m.id);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  const spreadX = Math.min(3.4, config.worldWidth * 0.55);
  const spreadZ = Math.min(2.6, config.worldHeight * 0.45);

  order.forEach((pieceId, idx) => {
    const meta = metas[pieceId];
    const layer = Math.floor(idx / 10);
    const angle = randRange(rng, 0, Math.PI * 2);
    const r = Math.sqrt(rng());

    const x = -2.2 + Math.cos(angle) * r * spreadX + randRange(rng, -0.3, 0.3);
    const z = -0.6 + Math.sin(angle) * r * spreadZ + randRange(rng, -0.3, 0.3);
    const y = 2.2 + layer * (config.pieceThickness * 3.4 + 0.14) + randRange(rng, 0, 0.12);

    const yaw = config.rotationEnabled
      ? Math.floor(rng() * 4) * (Math.PI / 2) + randRange(rng, -0.25, 0.25)
      : randRange(rng, -0.18, 0.18);

    const faceUp = config.faceDownScramble ? rng() > 0.36 : true;
    const quat = makeFlatQuaternion(yaw, faceUp);

    clusters.push({
      id: `c-${pieceId}`,
      pieceIds: [pieceId],
      centroidX: meta.solvedX,
      centroidZ: meta.solvedZ,
      position: [x, y, z],
      quaternion: quat,
    });
  });

  clusters.sort((a, b) => a.pieceIds[0] - b.pieceIds[0]);
  return clusters;
}

/**
 * Snapshots live physics positions/rotations from the Rapier registry into ClusterState[].
 */
export function snapshotLiveClusters(clusters: ClusterState[]): ClusterState[] {
  return clusters.map((c) => {
    const body = clusterBodyRegistry.get(c.id);
    if (!body) return c;
    try {
      const t = body.translation();
      const r = body.rotation();
      return {
        ...c,
        position: [t.x, t.y, t.z],
        quaternion: [r.x, r.y, r.z, r.w],
      };
    } catch {
      return c;
    }
  });
}

export const usePuzzleStore = create<PuzzleStore>((set, get) => ({
  view: 'home',
  config: null,
  imageBlob: null,
  imageUrl: null,
  thumbnailDataUrl: null,
  piecesMeta: [],
  clusters: [],
  isPouring: false,
  pourSessionId: 0,
  draggingClusterId: null,
  selectedClusterId: null,
  snapHintPoint: null,
  snapPulse: null,
  elapsedSeconds: 0,
  completed: false,
  showWinModal: false,
  shareModalOpen: false,
  cloudSyncStatus: 'idle',
  cloudSyncError: null,
  isSyncingLocalToCloud: false,
  surface: 'oak',
  showGhost: false,
  showReference: typeof window !== 'undefined' ? window.innerWidth >= 640 : true,
  muted: false,
  cameraPreset: { id: 0, mode: 'default' },
  savedPuzzles: [],

  refreshSavedPuzzles: async () => {
    try {
      const localList = await listSavedPuzzles();
      const user = useAuthStore.getState().user;
      const cloudList = user ? await listCloudSavedPuzzles(user.id) : [];

      // Merge local & cloud lists, deduplicating by cloudPuzzleId
      const byCloudId = new Map<string, SavedPuzzleSummary>();
      const localOnly: SavedPuzzleSummary[] = [];

      for (const item of localList) {
        if (item.cloudPuzzleId) {
          byCloudId.set(item.cloudPuzzleId, item);
        } else {
          localOnly.push(item);
        }
      }

      for (const cloudItem of cloudList) {
        const cid = cloudItem.cloudPuzzleId;
        if (!cid) continue;
        const existing = byCloudId.get(cid);
        if (!existing) {
          byCloudId.set(cid, cloudItem);
        } else if (cloudItem.updatedAt > existing.updatedAt) {
          byCloudId.set(cid, {
            ...cloudItem,
            id: existing.id,
            syncSource: 'synced',
          });
        } else {
          byCloudId.set(cid, {
            ...existing,
            syncSource: 'synced',
          });
        }
      }

      const merged = [...localOnly, ...Array.from(byCloudId.values())].sort(
        (a, b) => b.updatedAt - a.updatedAt
      );
      set({ savedPuzzles: merged });
    } catch {
      // IndexedDB or cloud unavailable
    }
  },

  syncAllLocalPuzzlesToCloud: async () => {
    const user = useAuthStore.getState().user;
    if (!user || bulkSyncInFlight) return;

    bulkSyncInFlight = true;
    set({ isSyncingLocalToCloud: true });

    try {
      const localRecords = await getAllLocalPuzzleRecords();
      const unsynced = localRecords.filter((rec) => !rec.config.cloudPuzzleId);

      for (const rec of unsynced) {
        // Re-check auth in case user signed out mid-loop
        const activeUser = useAuthStore.getState().user;
        if (!activeUser || activeUser.id !== user.id) break;

        try {
          const { cloudPuzzleId, shareSlug } = await syncSessionToCloud({
            userId: user.id,
            config: rec.config,
            imageBlob: rec.imageBlob,
            clusters: rec.clusters,
            elapsedSeconds: rec.elapsedSeconds,
            surface: rec.surface || 'oak',
            completed: rec.completed,
          });

          const updatedConfig: PuzzleConfig = {
            ...rec.config,
            cloudPuzzleId,
            shareSlug,
          };

          await savePuzzleLocal({
            ...rec,
            config: updatedConfig,
          });

          // If this puzzle is currently open in the active session, attach its cloud IDs
          const current = get();
          if (current.config && current.config.id === rec.id && !current.config.cloudPuzzleId) {
            set({
              config: { ...current.config, cloudPuzzleId, shareSlug },
              cloudSyncStatus: 'synced',
            });
          }
        } catch {
          // Continue syncing remaining puzzles if one fails
        }
      }

      await get().refreshSavedPuzzles();
    } finally {
      bulkSyncInFlight = false;
      set({ isSyncingLocalToCloud: false });
    }
  },

  startNewPuzzle: async ({
    title,
    aspectRatioId,
    difficulty,
    cutStyle,
    rotationEnabled,
    faceDownScramble,
    imageBlob,
    imageUrl,
    thumbnailDataUrl,
  }) => {
    const prevUrl = get().imageUrl;
    if (prevUrl && prevUrl !== imageUrl && prevUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prevUrl);
    }

    const preset = ASPECT_RATIO_PRESETS[aspectRatioId];
    const grid = preset.grids[difficulty];
    const pieceWidth = preset.worldWidth / grid.cols;
    const pieceHeight = preset.worldHeight / grid.rows;
    const pieceThickness = Math.max(
      0.032,
      Math.min(0.068, Math.min(pieceWidth, pieceHeight) * 0.085)
    );

    const config: PuzzleConfig = {
      id: `puz-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: title.trim() || `${preset.label} Puzzle`,
      aspectRatioId,
      difficulty,
      cutStyle,
      cols: grid.cols,
      rows: grid.rows,
      worldWidth: preset.worldWidth,
      worldHeight: preset.worldHeight,
      pieceWidth,
      pieceHeight,
      pieceThickness,
      seed: randomSeed(),
      rotationEnabled,
      faceDownScramble,
      createdAt: Date.now(),
    };

    const piecesMeta = generatePuzzlePieceMetas(config);
    const clusters = buildInitialPourClusters(config, piecesMeta);
    clusterBodyRegistry.clear();

    set((s) => ({
      view: 'playing',
      config,
      imageBlob,
      imageUrl,
      thumbnailDataUrl,
      piecesMeta,
      clusters,
      isPouring: true,
      pourSessionId: s.pourSessionId + 1,
      draggingClusterId: null,
      snapHintPoint: null,
      snapPulse: null,
      elapsedSeconds: 0,
      completed: false,
      showWinModal: false,
      shareModalOpen: false,
      cloudSyncStatus: 'idle',
      cameraPreset: { id: s.cameraPreset.id + 1, mode: 'default' },
    }));

    await get().persistCurrentState();
    await get().refreshSavedPuzzles();
  },

  startSharedPuzzle: async (payload) => {
    const resp = await fetch(payload.imageUrl);
    if (!resp.ok) throw new Error('Could not download shared puzzle image');
    const imageBlob = await resp.blob();
    const imageUrl = URL.createObjectURL(imageBlob);

    const prevUrl = get().imageUrl;
    if (prevUrl && prevUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prevUrl);
    }

    const preset = ASPECT_RATIO_PRESETS[payload.aspectRatioId];
    const pieceWidth = preset.worldWidth / payload.cols;
    const pieceHeight = preset.worldHeight / payload.rows;
    const pieceThickness = Math.max(
      0.032,
      Math.min(0.068, Math.min(pieceWidth, pieceHeight) * 0.085)
    );

    const config: PuzzleConfig = {
      id: `shared-${payload.cloudPuzzleId}`,
      cloudPuzzleId: payload.cloudPuzzleId,
      shareSlug: payload.shareSlug,
      title: payload.title,
      aspectRatioId: payload.aspectRatioId,
      difficulty: payload.difficulty,
      cutStyle: payload.cutStyle ?? 'classic',
      cols: payload.cols,
      rows: payload.rows,
      worldWidth: preset.worldWidth,
      worldHeight: preset.worldHeight,
      pieceWidth,
      pieceHeight,
      pieceThickness,
      seed: payload.seed,
      rotationEnabled: payload.rotationEnabled,
      faceDownScramble: payload.faceDownScramble,
      createdAt: payload.createdAt,
    };

    const piecesMeta = generatePuzzlePieceMetas(config);
    const clusters = buildInitialPourClusters(config, piecesMeta);
    clusterBodyRegistry.clear();

    set((s) => ({
      view: 'playing',
      config,
      imageBlob,
      imageUrl,
      thumbnailDataUrl: payload.imageUrl,
      piecesMeta,
      clusters,
      isPouring: true,
      pourSessionId: s.pourSessionId + 1,
      draggingClusterId: null,
      snapHintPoint: null,
      snapPulse: null,
      elapsedSeconds: 0,
      completed: false,
      showWinModal: false,
      shareModalOpen: false,
      cloudSyncStatus: 'idle',
      cameraPreset: { id: s.cameraPreset.id + 1, mode: 'default' },
    }));

    await get().persistCurrentState();
    await get().refreshSavedPuzzles();
  },

  resumeSavedPuzzle: async (id: string, cloudPuzzleId?: string) => {
    const localRec = await loadPuzzleLocal(id);
    const user = useAuthStore.getState().user;

    let loadedConfig: PuzzleConfig;
    let loadedBlob: Blob;
    let loadedThumb: string;
    let loadedClusters: ClusterState[];
    let loadedElapsed: number;
    let loadedSurface: TableSurfaceId;
    let loadedCompleted: boolean;

    const targetCloudId = cloudPuzzleId ?? localRec?.config.cloudPuzzleId;

    if (!localRec && user && targetCloudId) {
      const cloud = await loadCloudPuzzleSession(user.id, targetCloudId);
      if (!cloud) return;
      loadedConfig = cloud.config;
      loadedBlob = cloud.imageBlob;
      loadedThumb = cloud.thumbnailDataUrl;
      loadedClusters = cloud.clusters;
      loadedElapsed = cloud.elapsedSeconds;
      loadedSurface = cloud.surface;
      loadedCompleted = cloud.completed;
    } else if (localRec) {
      loadedConfig = localRec.config;
      loadedBlob = localRec.imageBlob;
      loadedThumb = localRec.thumbnailDataUrl;
      loadedClusters = localRec.clusters;
      loadedElapsed = localRec.elapsedSeconds;
      loadedSurface = localRec.surface || 'oak';
      loadedCompleted = localRec.completed;
    } else {
      return;
    }

    const prevUrl = get().imageUrl;
    if (prevUrl && prevUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prevUrl);
    }

    const imageUrl = URL.createObjectURL(loadedBlob);
    const piecesMeta = generatePuzzlePieceMetas(loadedConfig);
    clusterBodyRegistry.clear();

    set((s) => ({
      view: 'playing',
      config: loadedConfig,
      imageBlob: loadedBlob,
      imageUrl,
      thumbnailDataUrl: loadedThumb,
      piecesMeta,
      clusters: loadedClusters,
      isPouring: false,
      pourSessionId: s.pourSessionId + 1,
      draggingClusterId: null,
      snapHintPoint: null,
      snapPulse: null,
      elapsedSeconds: loadedElapsed,
      completed: loadedCompleted,
      showWinModal: false,
      shareModalOpen: false,
      cloudSyncStatus: loadedConfig.cloudPuzzleId ? 'synced' : 'idle',
      surface: loadedSurface,
      cameraPreset: { id: s.cameraPreset.id + 1, mode: 'default' },
    }));

    // Cache locally if resumed from another device via cloud
    if (!localRec) {
      await get().persistCurrentState();
    }
  },

  deleteSavedPuzzle: async (id: string, cloudPuzzleId?: string) => {
    await deletePuzzleLocal(id).catch(() => {});
    const user = useAuthStore.getState().user;
    if (user && cloudPuzzleId) {
      await deleteCloudPuzzleSession(user.id, cloudPuzzleId).catch(() => {});
    }
    await get().refreshSavedPuzzles();
  },

  publishAndGetShareUrl: async () => {
    const state = get();
    const user = useAuthStore.getState().user;
    if (!user) throw new Error('Please sign in first to publish a share link.');
    if (!state.config || !state.imageBlob) {
      throw new Error('No active puzzle to share.');
    }

    const { cloudPuzzleId, shareSlug } = await publishPuzzleToCloud({
      userId: user.id,
      config: state.config,
      imageBlob: state.imageBlob,
    });

    const updatedConfig: PuzzleConfig = {
      ...state.config,
      cloudPuzzleId,
      shareSlug,
    };

    set({ config: updatedConfig, cloudSyncStatus: 'synced' });
    await get().persistCurrentState();
    return buildShareUrl(shareSlug);
  },

  openShareModal: () => set({ shareModalOpen: true }),
  closeShareModal: () => set({ shareModalOpen: false }),

  exitToHome: async () => {
    useCoopStore.getState().leaveRoom();
    await get().persistCurrentState();
    await get().refreshSavedPuzzles();
    clusterBodyRegistry.clear();
    set({
      view: 'home',
      draggingClusterId: null,
      snapHintPoint: null,
      isPouring: false,
      shareModalOpen: false,
    });
  },

  setPouringDone: () => {
    set({ isPouring: false });
    void get().persistCurrentState();
  },

  setDraggingClusterId: (id) => set({ draggingClusterId: id }),

  setSelectedClusterId: (id) => set({ selectedClusterId: id }),

  setSnapHintPoint: (pt) => set({ snapHintPoint: pt }),

  attemptSnapOnDrop: (droppedClusterId, finalPos, finalQuat) => {
    const state = get();
    const { config, piecesMeta } = state;
    if (!config) return;

    const liveClusters = snapshotLiveClusters(state.clusters).map((c) =>
      c.id === droppedClusterId
        ? { ...c, position: finalPos, quaternion: finalQuat }
        : c
    );

    const active = liveClusters.find((c) => c.id === droppedClusterId);
    if (!active) return;

    const snapResult = findAndMergeSnaps(active, liveClusters, piecesMeta, config);

    if (!snapResult) {
      soundEngine.playClack(0.5);
      return;
    }

    const consumedSet = new Set(snapResult.consumedClusterIds);
    const nextClusters = liveClusters
      .filter((c) => !consumedSet.has(c.id) && c.id !== snapResult.mergedCluster.id)
      .concat([snapResult.mergedCluster]);

    const totalPieces = config.rows * config.cols;
    const isNowComplete =
      nextClusters.length === 1 &&
      nextClusters[0].pieceIds.length === totalPieces &&
      isQuaternionFaceUp(nextClusters[0].quaternion);

    if (isNowComplete) {
      nextClusters[0] = {
        ...nextClusters[0],
        position: [0, config.pieceThickness * 0.55, 0],
        quaternion: makeFlatQuaternion(0, true),
      };
      soundEngine.playVictory();
    } else {
      soundEngine.playSnap(snapResult.snappedCount);
    }

    set((s) => ({
      clusters: nextClusters,
      selectedClusterId: isNowComplete ? null : snapResult.mergedCluster.id,
      snapHintPoint: null,
      snapPulse: { id: (s.snapPulse?.id ?? 0) + 1, position: snapResult.snapPoint },
      completed: isNowComplete || s.completed,
      showWinModal: isNowComplete ? true : s.showWinModal,
      cameraPreset: isNowComplete
        ? { id: s.cameraPreset.id + 1, mode: 'celebrate' }
        : s.cameraPreset,
    }));

    useCoopStore.getState().sendSyncClusters({
      clusters: nextClusters,
      snapPoint: snapResult.snapPoint,
      snapCount: snapResult.snappedCount,
      completed: isNowComplete,
    });

    void get().persistCurrentState();
  },

  flipAllFaceDown: () => {
    const state = get();
    if (!state.config) return;
    const live = snapshotLiveClusters(state.clusters);
    let flippedAny = false;
    const updated = live.map((c) => {
      if (isQuaternionFaceUp(c.quaternion)) return c;
      flippedAny = true;
      return {
        ...c,
        position: [
          c.position[0],
          Math.max(c.position[1], state.config!.pieceThickness * 1.4),
          c.position[2],
        ] as Vec3Tuple,
        quaternion: makeFlatQuaternion(0, true),
      };
    });

    if (flippedAny) {
      soundEngine.playFlip();
      clusterBodyRegistry.clear();
      set((s) => ({
        clusters: updated,
        pourSessionId: s.pourSessionId + 1,
      }));
      useCoopStore.getState().sendSyncClusters({
        clusters: updated,
        resetBodies: true,
      });
      void get().persistCurrentState();
    }
  },

  rescrambleLoosePieces: () => {
    const state = get();
    const { config } = state;
    if (!config) return;
    const live = snapshotLiveClusters(state.clusters);
    const rng = createSeededRandom(Date.now());

    const halfW = config.worldWidth * 0.5 + 1.1;
    const halfH = config.worldHeight * 0.5 + 1.0;

    let looseIdx = 0;
    const updated = live.map((c) => {
      if (c.pieceIds.length > 1) return c;
      const side = looseIdx % 4;
      looseIdx++;
      let x = 0;
      let z = 0;
      if (side === 0) {
        x = randRange(rng, -halfW - 2.2, -halfW - 0.2);
        z = randRange(rng, -halfH, halfH);
      } else if (side === 1) {
        x = randRange(rng, halfW + 0.2, halfW + 2.2);
        z = randRange(rng, -halfH, halfH);
      } else if (side === 2) {
        x = randRange(rng, -halfW - 1.5, halfW + 1.5);
        z = randRange(rng, -halfH - 1.6, -halfH - 0.2);
      } else {
        x = randRange(rng, -halfW - 1.5, halfW + 1.5);
        z = randRange(rng, halfH + 0.2, halfH + 1.6);
      }

      return {
        ...c,
        position: [x, 0.35 + randRange(rng, 0, 0.45), z] as Vec3Tuple,
        quaternion: makeFlatQuaternion(
          config.rotationEnabled ? Math.floor(rng() * 4) * (Math.PI / 2) : 0,
          true
        ),
      };
    });

    soundEngine.playClack(0.9);
    clusterBodyRegistry.clear();
    set((s) => ({
      clusters: updated,
      pourSessionId: s.pourSessionId + 1,
    }));
    useCoopStore.getState().sendSyncClusters({
      clusters: updated,
      resetBodies: true,
    });
    void get().persistCurrentState();
  },

  tickTimer: () => {
    const { view, completed, isPouring } = get();
    if (view !== 'playing' || completed || isPouring) return;
    set((s) => ({ elapsedSeconds: s.elapsedSeconds + 1 }));
  },

  setSurface: (surface) => {
    set({ surface });
    void get().persistCurrentState();
  },

  toggleGhost: () => set((s) => ({ showGhost: !s.showGhost })),

  toggleReference: () => set((s) => ({ showReference: !s.showReference })),

  toggleMuted: () =>
    set((s) => {
      const next = !s.muted;
      soundEngine.setMuted(next);
      return { muted: next };
    }),

  triggerCameraPreset: (mode) =>
    set((s) => ({
      cameraPreset: { id: s.cameraPreset.id + 1, mode },
    })),

  dismissWinModal: () => set({ showWinModal: false }),

  persistCurrentState: async () => {
    const state = get();
    if (!state.config || !state.imageBlob || !state.thumbnailDataUrl) return;
    const liveClusters = snapshotLiveClusters(state.clusters);

    const record: SavedPuzzleRecord = {
      id: state.config.id,
      config: state.config,
      imageBlob: state.imageBlob,
      thumbnailDataUrl: state.thumbnailDataUrl,
      clusters: liveClusters,
      elapsedSeconds: state.elapsedSeconds,
      surface: state.surface,
      completed: state.completed,
      updatedAt: Date.now(),
    };

    try {
      await savePuzzleLocal(record);
    } catch {
      // Ignore quota errors gracefully
    }

    // Background cloud sync when signed into Supabase
    const user = useAuthStore.getState().user;
    if (!user || cloudSyncInFlight) return;

    cloudSyncInFlight = true;
    set({ cloudSyncStatus: 'syncing', cloudSyncError: null });
    try {
      const { cloudPuzzleId, shareSlug } = await syncSessionToCloud({
        userId: user.id,
        config: state.config,
        imageBlob: state.imageBlob,
        clusters: liveClusters,
        elapsedSeconds: state.elapsedSeconds,
        surface: state.surface,
        completed: state.completed,
      });

      const current = get();
      if (current.config && current.config.id === state.config.id) {
        if (!current.config.cloudPuzzleId) {
          const updatedConfig: PuzzleConfig = {
            ...current.config,
            cloudPuzzleId,
            shareSlug,
          };
          set({ config: updatedConfig, cloudSyncStatus: 'synced', cloudSyncError: null });
          await savePuzzleLocal({
            ...record,
            config: updatedConfig,
          }).catch(() => {});
        } else {
          set({ cloudSyncStatus: 'synced', cloudSyncError: null });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Puzzle Emon Cloud Sync Error]', msg, err);
      set({ cloudSyncStatus: 'error', cloudSyncError: msg });
    } finally {
      cloudSyncInFlight = false;
    }
  },
}));

export function selectProgressPct(state: PuzzleStore): number {
  if (!state.config) return 0;
  if (state.completed) return 100;
  return computeProgressPct(state.clusters, state.config.rows * state.config.cols);
}

// Register multiplayer co-op bridge handlers so incoming room states & remote merges hydrate seamlessly
coopPuzzleBridge.onJoinedRoomSnapshot = async (snapshot) => {
  const resp = await fetch(snapshot.imageDataUrl);
  const imageBlob = await resp.blob();
  const imageUrl = URL.createObjectURL(imageBlob);

  const prevUrl = usePuzzleStore.getState().imageUrl;
  if (prevUrl && prevUrl.startsWith('blob:')) {
    URL.revokeObjectURL(prevUrl);
  }

  const piecesMeta = generatePuzzlePieceMetas(snapshot.config);
  clusterBodyRegistry.clear();

  usePuzzleStore.setState((s) => ({
    view: 'playing',
    config: snapshot.config,
    imageBlob,
    imageUrl,
    thumbnailDataUrl: snapshot.imageDataUrl,
    piecesMeta,
    clusters: snapshot.clusters,
    isPouring: false,
    pourSessionId: s.pourSessionId + 1,
    draggingClusterId: null,
    snapHintPoint: null,
    snapPulse: null,
    elapsedSeconds: snapshot.elapsedSeconds,
    completed: snapshot.completed,
    showWinModal: false,
    shareModalOpen: false,
    cameraPreset: { id: s.cameraPreset.id + 1, mode: 'default' },
  }));
};

coopPuzzleBridge.onRemoteClustersUpdated = ({
  clusters,
  snapPoint,
  snapCount,
  completed,
  resetBodies,
}) => {
  const state = usePuzzleStore.getState();
  const becameComplete = completed && !state.completed;

  if (becameComplete) {
    soundEngine.playVictory();
  } else if (snapPoint) {
    soundEngine.playSnap(snapCount || 1);
  } else if (resetBodies) {
    soundEngine.playFlip();
  }

  if (resetBodies) {
    clusterBodyRegistry.clear();
  }

  usePuzzleStore.setState((s) => ({
    clusters,
    pourSessionId: resetBodies ? s.pourSessionId + 1 : s.pourSessionId,
    snapPulse: snapPoint
      ? { id: (s.snapPulse?.id ?? 0) + 1, position: snapPoint }
      : s.snapPulse,
    completed: completed || s.completed,
    showWinModal: becameComplete ? true : s.showWinModal,
    cameraPreset: becameComplete
      ? { id: s.cameraPreset.id + 1, mode: 'celebrate' }
      : s.cameraPreset,
  }));
};
