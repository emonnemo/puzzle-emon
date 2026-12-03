export type AspectRatioId = '50:70' | '70:50' | '50:50' | '30:90';

export type DifficultyTier = 'casual' | 'classic' | 'medium' | 'challenge';

export type CutStyle = 'classic' | 'random';

export type TableSurfaceId = 'oak' | 'felt' | 'marble';

export interface AspectRatioPreset {
  id: AspectRatioId;
  label: string;
  dimensionsCm: string;
  /** Width in cm */
  widthCm: number;
  /** Height in cm */
  heightCm: number;
  /** widthCm / heightCm */
  aspect: number;
  /** World-space board width (10cm = 1 unit) */
  worldWidth: number;
  /** World-space board height (10cm = 1 unit) */
  worldHeight: number;
  grids: Record<DifficultyTier, { cols: number; rows: number }>;
}

export const ASPECT_RATIO_PRESETS: Record<AspectRatioId, AspectRatioPreset> = {
  '50:70': {
    id: '50:70',
    label: 'Portrait Classic',
    dimensionsCm: '50 × 70 cm',
    widthCm: 50,
    heightCm: 70,
    aspect: 50 / 70,
    worldWidth: 5.0,
    worldHeight: 7.0,
    grids: {
      casual: { cols: 4, rows: 6 },      // 24
      classic: { cols: 6, rows: 8 },     // 48
      medium: { cols: 8, rows: 12 },     // 96
      challenge: { cols: 13, rows: 19 }, // 247
    },
  },
  '70:50': {
    id: '70:50',
    label: 'Landscape Classic',
    dimensionsCm: '70 × 50 cm',
    widthCm: 70,
    heightCm: 50,
    aspect: 70 / 50,
    worldWidth: 7.0,
    worldHeight: 5.0,
    grids: {
      casual: { cols: 6, rows: 4 },      // 24
      classic: { cols: 8, rows: 6 },     // 48
      medium: { cols: 12, rows: 8 },     // 96
      challenge: { cols: 19, rows: 13 }, // 247
    },
  },
  '50:50': {
    id: '50:50',
    label: 'Square Studio',
    dimensionsCm: '50 × 50 cm',
    widthCm: 50,
    heightCm: 50,
    aspect: 1,
    worldWidth: 5.8,
    worldHeight: 5.8,
    grids: {
      casual: { cols: 5, rows: 5 },      // 25
      classic: { cols: 7, rows: 7 },     // 49
      medium: { cols: 10, rows: 10 },    // 100
      challenge: { cols: 16, rows: 16 }, // 256
    },
  },
  '30:90': {
    id: '30:90',
    label: 'Panoramic Wide',
    dimensionsCm: '90 × 30 cm',
    widthCm: 90,
    heightCm: 30,
    aspect: 90 / 30,
    worldWidth: 9.0,
    worldHeight: 3.0,
    grids: {
      casual: { cols: 9, rows: 3 },      // 27
      classic: { cols: 12, rows: 4 },    // 48
      medium: { cols: 18, rows: 6 },     // 108
      challenge: { cols: 27, rows: 9 },  // 243
    },
  },
};

export const DIFFICULTY_META: Record<
  DifficultyTier,
  { label: string; approx: string; description: string }
> = {
  casual: { label: 'Quick', approx: '~24 pcs', description: 'Relaxing 5-minute session' },
  classic: { label: 'Classic', approx: '~48 pcs', description: 'Balanced tabletop feel' },
  medium: { label: 'Standard', approx: '~100 pcs', description: 'Cozy evening puzzle' },
  challenge: { label: 'Master', approx: '~250 pcs', description: 'True tabletop challenge' },
};

export interface PuzzleConfig {
  id: string;
  title: string;
  aspectRatioId: AspectRatioId;
  difficulty: DifficultyTier;
  cols: number;
  rows: number;
  worldWidth: number;
  worldHeight: number;
  pieceWidth: number;
  pieceHeight: number;
  pieceThickness: number;
  seed: number;
  cutStyle: CutStyle;
  rotationEnabled: boolean;
  faceDownScramble: boolean;
  createdAt: number;
  /** Set once this puzzle is published or synced to Supabase */
  cloudPuzzleId?: string;
  /** Short shareable slug for `/p/:shareSlug` links */
  shareSlug?: string;
}

export interface PieceMeta {
  id: number;
  row: number;
  col: number;
  /** Solved center X in board space */
  solvedX: number;
  /** Solved center Z in board space */
  solvedZ: number;
}

export type Vec3Tuple = [number, number, number];
export type QuatTuple = [number, number, number, number];

export interface ClusterState {
  id: string;
  pieceIds: number[];
  /** Centroid of member pieces in solved board space */
  centroidX: number;
  centroidZ: number;
  position: Vec3Tuple;
  quaternion: QuatTuple;
  /** Incrementing key used to force visual snap shimmer */
  lastSnappedAt?: number;
}

export interface SavedPuzzleRecord {
  id: string;
  config: PuzzleConfig;
  imageBlob: Blob;
  thumbnailDataUrl: string;
  clusters: ClusterState[];
  elapsedSeconds: number;
  surface: TableSurfaceId;
  completed: boolean;
  updatedAt: number;
}

export interface SavedPuzzleSummary {
  id: string;
  cloudPuzzleId?: string;
  shareSlug?: string;
  title: string;
  aspectRatioId: AspectRatioId;
  totalPieces: number;
  progressPct: number;
  elapsedSeconds: number;
  completed: boolean;
  thumbnailDataUrl: string;
  updatedAt: number;
  syncSource?: 'local' | 'cloud' | 'synced';
}

export interface SharedPuzzlePayload {
  cloudPuzzleId: string;
  shareSlug: string;
  title: string;
  aspectRatioId: AspectRatioId;
  difficulty: DifficultyTier;
  cols: number;
  rows: number;
  seed: number;
  cutStyle: CutStyle;
  rotationEnabled: boolean;
  faceDownScramble: boolean;
  imageUrl: string;
  createdAt: number;
}
