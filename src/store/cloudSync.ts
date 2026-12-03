import { getSupabaseClient, isSupabaseConfigured, PUZZLE_IMAGES_BUCKET } from '../lib/supabase';
import {
  ASPECT_RATIO_PRESETS,
  AspectRatioId,
  ClusterState,
  CutStyle,
  DifficultyTier,
  PuzzleConfig,
  SavedPuzzleSummary,
  SharedPuzzlePayload,
  TableSurfaceId,
} from '../types/puzzle';
import { computeProgressPct } from '../engine/snapLogic';

function generateShareSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18);
  const rand = Math.random().toString(36).slice(2, 8);
  return base ? `${base}-${rand}` : `puzzle-${rand}`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(blob);
  });
}

function getBasePrefix(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export function buildShareUrl(shareSlug: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}${getBasePrefix()}p/${encodeURIComponent(shareSlug)}`;
}

export function getShareSlugFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const base = getBasePrefix();
  const relPath = window.location.pathname.startsWith(base)
    ? window.location.pathname.slice(base.length)
    : window.location.pathname.replace(/^\//, '');
  const pathMatch = relPath.match(/^p\/([^/?#]+)/);
  if (pathMatch?.[1]) {
    return decodeURIComponent(pathMatch[1]);
  }
  const params = new URLSearchParams(window.location.search);
  const querySlug = params.get('p');
  return querySlug ? querySlug.trim() : null;
}

export function clearShareSlugFromUrl(): void {
  if (typeof window === 'undefined') return;
  const base = getBasePrefix();
  if (window.location.pathname.includes('/p/') || window.location.search.includes('p=')) {
    window.history.replaceState({}, '', base);
  }
}

interface CloudPuzzleRow {
  id: string;
  share_slug: string;
  title: string;
  image_storage_path: string;
  aspect_ratio_id: AspectRatioId;
  difficulty: DifficultyTier;
  cut_style: string;
  cols: number;
  rows: number;
  seed: number;
  rotation_enabled: boolean;
  face_down_scramble: boolean;
  created_at: string;
}

interface CloudSessionJoinedRow {
  id: string;
  puzzle_id: string;
  cluster_state: ClusterState[];
  elapsed_seconds: number;
  progress_pct: number;
  surface: TableSurfaceId;
  completed: boolean;
  updated_at: string;
  puzzles: CloudPuzzleRow | null;
}

function hydrateConfigFromShared(puz: SharedPuzzlePayload): PuzzleConfig {
  const preset = ASPECT_RATIO_PRESETS[puz.aspectRatioId];
  const pieceWidth = preset.worldWidth / puz.cols;
  const pieceHeight = preset.worldHeight / puz.rows;
  const pieceThickness = Math.max(
    0.032,
    Math.min(0.068, Math.min(pieceWidth, pieceHeight) * 0.085)
  );
  return {
    id: `cloud-${puz.cloudPuzzleId}`,
    cloudPuzzleId: puz.cloudPuzzleId,
    shareSlug: puz.shareSlug,
    title: puz.title,
    aspectRatioId: puz.aspectRatioId,
    difficulty: puz.difficulty,
    cutStyle: puz.cutStyle ?? 'classic',
    cols: puz.cols,
    rows: puz.rows,
    worldWidth: preset.worldWidth,
    worldHeight: preset.worldHeight,
    pieceWidth,
    pieceHeight,
    pieceThickness,
    seed: Number(puz.seed),
    rotationEnabled: puz.rotationEnabled,
    faceDownScramble: puz.faceDownScramble,
    createdAt: puz.createdAt,
  };
}

/**
 * Publishes a puzzle (cropped image + deterministic cut config) to either the
 * self-hosted Docker PostgreSQL server OR Supabase, returning cloudPuzzleId + shareSlug.
 */
export async function publishPuzzleToCloud(params: {
  userId: string;
  config: PuzzleConfig;
  imageBlob: Blob;
}): Promise<{ cloudPuzzleId: string; shareSlug: string }> {
  if (params.config.cloudPuzzleId && params.config.shareSlug) {
    return {
      cloudPuzzleId: params.config.cloudPuzzleId,
      shareSlug: params.config.shareSlug,
    };
  }

  // Self-hosted Docker + Postgres backend
  if (!isSupabaseConfigured) {
    const imageDataUrl = await blobToDataUrl(params.imageBlob);
    const res = await fetch('/api/puzzles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        title: params.config.title,
        aspectRatioId: params.config.aspectRatioId,
        difficulty: params.config.difficulty,
        cutStyle: params.config.cutStyle,
        cols: params.config.cols,
        rows: params.config.rows,
        seed: params.config.seed,
        rotationEnabled: params.config.rotationEnabled,
        faceDownScramble: params.config.faceDownScramble,
        imageDataUrl,
      }),
    });
    const data = (await res.json()) as {
      cloudPuzzleId?: string;
      shareSlug?: string;
      error?: string;
    };
    if (!res.ok || !data.cloudPuzzleId || !data.shareSlug) {
      throw new Error(data.error || 'Failed to publish puzzle to server');
    }
    return { cloudPuzzleId: data.cloudPuzzleId, shareSlug: data.shareSlug };
  }

  // Supabase backend
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Backend is not configured');

  const shareSlug = generateShareSlug(params.config.title);
  const ext = params.imageBlob.type === 'image/png' ? 'png' : 'jpg';
  const storagePath = `${params.userId}/${shareSlug}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(PUZZLE_IMAGES_BUCKET)
    .upload(storagePath, params.imageBlob, {
      contentType: params.imageBlob.type || 'image/jpeg',
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`Image upload failed: ${uploadErr.message}`);
  }

  const { data, error: insertErr } = await supabase
    .from('puzzles')
    .insert({
      creator_id: params.userId,
      share_slug: shareSlug,
      title: params.config.title,
      image_storage_path: storagePath,
      aspect_ratio_id: params.config.aspectRatioId,
      difficulty: params.config.difficulty,
      cut_style: params.config.cutStyle,
      cols: params.config.cols,
      rows: params.config.rows,
      seed: params.config.seed,
      rotation_enabled: params.config.rotationEnabled,
      face_down_scramble: params.config.faceDownScramble,
      is_public: true,
    })
    .select('id, share_slug')
    .single();

  if (insertErr || !data) {
    await supabase.storage.from(PUZZLE_IMAGES_BUCKET).remove([storagePath]).catch(() => {});
    throw new Error(insertErr?.message || 'Failed to save puzzle metadata');
  }

  return {
    cloudPuzzleId: data.id as string,
    shareSlug: data.share_slug as string,
  };
}

/**
 * Upserts the signed-in user's puzzle session (clusters, timer, progress)
 * into either the self-hosted PostgreSQL server or Supabase.
 */
export async function syncSessionToCloud(params: {
  userId: string;
  config: PuzzleConfig;
  imageBlob: Blob;
  clusters: ClusterState[];
  elapsedSeconds: number;
  surface: TableSurfaceId;
  completed: boolean;
}): Promise<{ cloudPuzzleId: string; shareSlug: string }> {
  const { cloudPuzzleId, shareSlug } = await publishPuzzleToCloud({
    userId: params.userId,
    config: params.config,
    imageBlob: params.imageBlob,
  });

  const totalPieces = params.config.rows * params.config.cols;
  const progressPct = params.completed
    ? 100
    : computeProgressPct(params.clusters, totalPieces);

  if (!isSupabaseConfigured) {
    const res = await fetch(`/api/sessions/${encodeURIComponent(cloudPuzzleId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        clusters: params.clusters,
        elapsedSeconds: params.elapsedSeconds,
        progressPct,
        surface: params.surface,
        completed: params.completed,
      }),
    });
    if (!res.ok) throw new Error('Failed to sync puzzle session to server');
    return { cloudPuzzleId, shareSlug };
  }

  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Backend is not configured');

  const { error } = await supabase.from('puzzle_sessions').upsert(
    {
      puzzle_id: cloudPuzzleId,
      user_id: params.userId,
      cluster_state: params.clusters,
      elapsed_seconds: params.elapsedSeconds,
      progress_pct: progressPct,
      surface: params.surface,
      completed: params.completed,
      completed_at: params.completed ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'puzzle_id,user_id' }
  );

  if (error) {
    throw new Error(`Cloud save failed: ${error.message}`);
  }

  return { cloudPuzzleId, shareSlug };
}

export async function listCloudSavedPuzzles(userId: string): Promise<SavedPuzzleSummary[]> {
  if (!isSupabaseConfigured) {
    try {
      const res = await fetch('/api/sessions', { credentials: 'include' });
      if (!res.ok) return [];
      const data = (await res.json()) as { sessions?: SavedPuzzleSummary[] };
      return data.sessions ?? [];
    } catch {
      return [];
    }
  }

  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('puzzle_sessions')
    .select(
      `
      id,
      puzzle_id,
      elapsed_seconds,
      progress_pct,
      surface,
      completed,
      updated_at,
      puzzles (
        id,
        share_slug,
        title,
        image_storage_path,
        aspect_ratio_id,
        difficulty,
        cut_style,
        cols,
        rows,
        seed,
        rotation_enabled,
        face_down_scramble,
        created_at
      )
    `
    )
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (error || !data) return [];

  const rows = data as unknown as CloudSessionJoinedRow[];
  const summaries: SavedPuzzleSummary[] = [];

  for (const row of rows) {
    const puz = row.puzzles;
    if (!puz) continue;

    const { data: pub } = supabase.storage
      .from(PUZZLE_IMAGES_BUCKET)
      .getPublicUrl(puz.image_storage_path);

    summaries.push({
      id: `cloud-${puz.id}`,
      cloudPuzzleId: puz.id,
      shareSlug: puz.share_slug,
      title: puz.title,
      aspectRatioId: puz.aspect_ratio_id,
      totalPieces: puz.cols * puz.rows,
      progressPct: row.completed ? 100 : row.progress_pct,
      elapsedSeconds: row.elapsed_seconds,
      completed: row.completed,
      thumbnailDataUrl: pub.publicUrl,
      updatedAt: new Date(row.updated_at).getTime(),
      syncSource: 'cloud',
    });
  }

  return summaries;
}

export async function loadCloudPuzzleSession(
  userId: string,
  cloudPuzzleId: string
): Promise<{
  config: PuzzleConfig;
  imageBlob: Blob;
  thumbnailDataUrl: string;
  clusters: ClusterState[];
  elapsedSeconds: number;
  surface: TableSurfaceId;
  completed: boolean;
} | null> {
  if (!isSupabaseConfigured) {
    const res = await fetch(`/api/sessions/${encodeURIComponent(cloudPuzzleId)}`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      puzzle: SharedPuzzlePayload;
      clusters: ClusterState[];
      elapsedSeconds: number;
      surface: TableSurfaceId;
      completed: boolean;
    };
    const imgRes = await fetch(data.puzzle.imageUrl);
    if (!imgRes.ok) throw new Error('Could not download puzzle image from server');
    const imageBlob = await imgRes.blob();
    return {
      config: hydrateConfigFromShared(data.puzzle),
      imageBlob,
      thumbnailDataUrl: data.puzzle.imageUrl,
      clusters: data.clusters,
      elapsedSeconds: data.elapsedSeconds,
      surface: data.surface || 'oak',
      completed: data.completed,
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('puzzle_sessions')
    .select(
      `
      id,
      puzzle_id,
      cluster_state,
      elapsed_seconds,
      progress_pct,
      surface,
      completed,
      updated_at,
      puzzles (
        id,
        share_slug,
        title,
        image_storage_path,
        aspect_ratio_id,
        difficulty,
        cut_style,
        cols,
        rows,
        seed,
        rotation_enabled,
        face_down_scramble,
        created_at
      )
    `
    )
    .eq('user_id', userId)
    .eq('puzzle_id', cloudPuzzleId)
    .single();

  if (error || !data) return null;

  const row = data as unknown as CloudSessionJoinedRow;
  const puz = row.puzzles;
  if (!puz) return null;

  const { data: pub } = supabase.storage
    .from(PUZZLE_IMAGES_BUCKET)
    .getPublicUrl(puz.image_storage_path);

  const resp = await fetch(pub.publicUrl);
  if (!resp.ok) throw new Error('Could not download puzzle image from cloud storage');
  const imageBlob = await resp.blob();

  return {
    config: hydrateConfigFromShared({
      cloudPuzzleId: puz.id,
      shareSlug: puz.share_slug,
      title: puz.title,
      aspectRatioId: puz.aspect_ratio_id,
      difficulty: puz.difficulty,
      cutStyle: (puz.cut_style as CutStyle) ?? 'classic',
      cols: puz.cols,
      rows: puz.rows,
      seed: Number(puz.seed),
      rotationEnabled: puz.rotation_enabled,
      faceDownScramble: puz.face_down_scramble,
      imageUrl: pub.publicUrl,
      createdAt: new Date(puz.created_at).getTime(),
    }),
    imageBlob,
    thumbnailDataUrl: pub.publicUrl,
    clusters: row.cluster_state,
    elapsedSeconds: row.elapsed_seconds,
    surface: row.surface || 'oak',
    completed: row.completed,
  };
}

export async function deleteCloudPuzzleSession(
  userId: string,
  cloudPuzzleId: string
): Promise<void> {
  if (!isSupabaseConfigured) {
    await fetch(`/api/sessions/${encodeURIComponent(cloudPuzzleId)}`, {
      method: 'DELETE',
      credentials: 'include',
    }).catch(() => {});
    return;
  }

  const supabase = getSupabaseClient();
  if (!supabase) return;
  await supabase
    .from('puzzle_sessions')
    .delete()
    .eq('user_id', userId)
    .eq('puzzle_id', cloudPuzzleId);
}

export async function fetchSharedPuzzleBySlug(
  shareSlug: string
): Promise<SharedPuzzlePayload | null> {
  if (!isSupabaseConfigured) {
    try {
      const res = await fetch(`/api/puzzles/${encodeURIComponent(shareSlug)}`);
      if (!res.ok) return null;
      return (await res.json()) as SharedPuzzlePayload;
    } catch {
      return null;
    }
  }

  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('puzzles')
    .select(
      'id, share_slug, title, image_storage_path, aspect_ratio_id, difficulty, cut_style, cols, rows, seed, rotation_enabled, face_down_scramble, created_at'
    )
    .eq('share_slug', shareSlug)
    .single();

  if (error || !data) return null;

  const puz = data as unknown as CloudPuzzleRow;
  const { data: pub } = supabase.storage
    .from(PUZZLE_IMAGES_BUCKET)
    .getPublicUrl(puz.image_storage_path);

  return {
    cloudPuzzleId: puz.id,
    shareSlug: puz.share_slug,
    title: puz.title,
    aspectRatioId: puz.aspect_ratio_id,
    difficulty: puz.difficulty,
    cutStyle: (puz.cut_style as CutStyle) ?? 'classic',
    cols: puz.cols,
    rows: puz.rows,
    seed: Number(puz.seed),
    rotationEnabled: puz.rotation_enabled,
    faceDownScramble: puz.face_down_scramble,
    imageUrl: pub.publicUrl,
    createdAt: new Date(puz.created_at).getTime(),
  };
}
