import * as THREE from 'three';
import { ClusterState, PieceMeta, PuzzleConfig, QuatTuple, Vec3Tuple } from '../types/puzzle';

const UP = new THREE.Vector3(0, 1, 0);
const tmpVec = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Returns true if the quaternion's local +Y axis points mostly upward (piece is face-up).
 */
export function isQuaternionFaceUp(qTuple: QuatTuple): boolean {
  tmpQuat.set(qTuple[0], qTuple[1], qTuple[2], qTuple[3]);
  tmpVec.set(0, 1, 0).applyQuaternion(tmpQuat);
  return tmpVec.y > 0.65;
}

/**
 * Extracts yaw angle (rotation around world Y axis) from a quaternion.
 */
export function extractYaw(qTuple: QuatTuple): number {
  tmpQuat.set(qTuple[0], qTuple[1], qTuple[2], qTuple[3]);
  tmpEuler.setFromQuaternion(tmpQuat, 'YXZ');
  return tmpEuler.y;
}

/**
 * Creates a clean flat quaternion (level with table) at a given yaw and face-up state.
 */
export function makeFlatQuaternion(yaw: number, faceUp: boolean): QuatTuple {
  const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  if (faceUp) {
    return [qYaw.x, qYaw.y, qYaw.z, qYaw.w];
  }
  const qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
  qYaw.multiply(qFlip);
  return [qYaw.x, qYaw.y, qYaw.z, qYaw.w];
}

/**
 * Snaps an arbitrary yaw angle to the nearest 90-degree step (or 0 if rotation disabled).
 */
export function snapYaw(yaw: number, rotationEnabled: boolean): number {
  if (!rotationEnabled) return 0;
  const step = Math.PI / 2;
  return Math.round(yaw / step) * step;
}

/**
 * Shortest signed angular difference in [-PI, PI].
 */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

export function rotateXZ(dx: number, dz: number, yaw: number): [number, number] {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  // Three.js rotation around +Y by yaw: x' = x*cos + z*sin, z' = -x*sin + z*cos
  return [dx * cos + dz * sin, -dx * sin + dz * cos];
}

export function computeCentroid(pieceIds: number[], metas: PieceMeta[]): { cx: number; cz: number } {
  let sumX = 0;
  let sumZ = 0;
  for (const id of pieceIds) {
    sumX += metas[id].solvedX;
    sumZ += metas[id].solvedZ;
  }
  const n = pieceIds.length || 1;
  return { cx: sumX / n, cz: sumZ / n };
}

export function getPieceWorldPosition(
  cluster: ClusterState,
  pieceMeta: PieceMeta
): THREE.Vector3 {
  const localX = pieceMeta.solvedX - cluster.centroidX;
  const localZ = pieceMeta.solvedZ - cluster.centroidZ;
  const q = new THREE.Quaternion(...cluster.quaternion);
  const offset = new THREE.Vector3(localX, 0, localZ).applyQuaternion(q);
  return new THREE.Vector3(
    cluster.position[0] + offset.x,
    cluster.position[1] + offset.y,
    cluster.position[2] + offset.z
  );
}

/**
 * Returns grid neighbor piece IDs (top, bottom, left, right) for a given piece.
 */
export function getGridNeighbors(pieceId: number, cols: number, rows: number): number[] {
  const r = Math.floor(pieceId / cols);
  const c = pieceId % cols;
  const out: number[] = [];
  if (r > 0) out.push((r - 1) * cols + c);
  if (r < rows - 1) out.push((r + 1) * cols + c);
  if (c > 0) out.push(r * cols + (c - 1));
  if (c < cols - 1) out.push(r * cols + (c + 1));
  return out;
}

export interface SnapMatchResult {
  mergedCluster: ClusterState;
  consumedClusterIds: string[];
  snappedCount: number;
  snapPoint: Vec3Tuple;
}

/**
 * Evaluates whether `activeCluster` can magnetically snap to one or more
 * neighboring clusters. If matches are found, merges ALL matching neighbors
 * atomically into a single compound cluster anchored cleanly to the largest
 * stationary partner so nothing jumps unexpectedly.
 */
export function findAndMergeSnaps(
  activeCluster: ClusterState,
  allClusters: ClusterState[],
  metas: PieceMeta[],
  config: PuzzleConfig
): SnapMatchResult | null {
  if (!isQuaternionFaceUp(activeCluster.quaternion)) return null;

  const { cols, rows, pieceWidth, pieceHeight, pieceThickness, rotationEnabled } = config;
  const pieceToCluster = new Map<number, ClusterState>();
  for (const c of allClusters) {
    for (const pid of c.pieceIds) {
      pieceToCluster.set(pid, c);
    }
  }

  const snapDistThreshold = Math.min(pieceWidth, pieceHeight) * 0.36;
  const snapAngleThreshold = (24 * Math.PI) / 180; // 24 degrees

  const activeYaw = extractYaw(activeCluster.quaternion);
  const matchedPartners = new Map<string, { partner: ClusterState; snapPoint: Vec3Tuple; dist: number }>();

  for (const pid of activeCluster.pieceIds) {
    const pMeta = metas[pid];
    const pWorld = getPieceWorldPosition(activeCluster, pMeta);
    const neighbors = getGridNeighbors(pid, cols, rows);

    for (const nid of neighbors) {
      const partner = pieceToCluster.get(nid);
      if (!partner || partner.id === activeCluster.id) continue;
      if (!isQuaternionFaceUp(partner.quaternion)) continue;

      const partnerYaw = extractYaw(partner.quaternion);
      if (angleDiff(activeYaw, partnerYaw) > snapAngleThreshold) continue;

      const nMeta = metas[nid];
      const nWorld = getPieceWorldPosition(partner, nMeta);

      // Expected position of piece `pid` relative to `nid` in partner's yaw frame
      const boardDx = pMeta.solvedX - nMeta.solvedX;
      const boardDz = pMeta.solvedZ - nMeta.solvedZ;
      const [rx, rz] = rotateXZ(boardDx, boardDz, partnerYaw);

      const expectedX = nWorld.x + rx;
      const expectedZ = nWorld.z + rz;

      const errX = pWorld.x - expectedX;
      const errZ = pWorld.z - expectedZ;
      const dist = Math.hypot(errX, errZ);

      if (dist <= snapDistThreshold) {
        const existing = matchedPartners.get(partner.id);
        if (!existing || dist < existing.dist) {
          matchedPartners.set(partner.id, {
            partner,
            dist,
            snapPoint: [(pWorld.x + nWorld.x) * 0.5, pieceThickness * 0.6, (pWorld.z + nWorld.z) * 0.5],
          });
        }
      }
    }
  }

  if (matchedPartners.size === 0) return null;

  // Choose the largest stationary partner as anchor so big assembled islands stay rock steady
  const partners = Array.from(matchedPartners.values()).sort(
    (a, b) => b.partner.pieceIds.length - a.partner.pieceIds.length
  );
  const anchor = partners[0].partner;
  const anchorYaw = snapYaw(extractYaw(anchor.quaternion), rotationEnabled);

  const combinedPieceIds = new Set<number>(activeCluster.pieceIds);
  const consumedIds: string[] = [];

  for (const entry of partners) {
    consumedIds.push(entry.partner.id);
    for (const pid of entry.partner.pieceIds) {
      combinedPieceIds.add(pid);
    }
  }

  const mergedIds = Array.from(combinedPieceIds).sort((a, b) => a - b);
  const { cx: newCX, cz: newCZ } = computeCentroid(mergedIds, metas);

  // Preserve anchor cluster's exact world position for all its pieces
  const dCX = newCX - anchor.centroidX;
  const dCZ = newCZ - anchor.centroidZ;
  const [shiftX, shiftZ] = rotateXZ(dCX, dCZ, anchorYaw);

  const mergedPos: Vec3Tuple = [
    anchor.position[0] + shiftX,
    Math.max(pieceThickness * 0.52, anchor.position[1]),
    anchor.position[2] + shiftZ,
  ];
  const mergedQuat = makeFlatQuaternion(anchorYaw, true);

  const mergedCluster: ClusterState = {
    id: anchor.id, // Reuse anchor's ID so its identity remains stable
    pieceIds: mergedIds,
    centroidX: newCX,
    centroidZ: newCZ,
    position: mergedPos,
    quaternion: mergedQuat,
    lastSnappedAt: Date.now(),
  };

  return {
    mergedCluster,
    consumedClusterIds: [activeCluster.id, ...consumedIds.filter((id) => id !== anchor.id)],
    snappedCount: partners.length,
    snapPoint: partners[0].snapPoint,
  };
}

/**
 * Checks whether a dragged cluster is currently close enough to snap on release
 * (used for subtle magnetic hover visual feedback).
 */
export function hasSnapCandidate(
  activeCluster: ClusterState,
  allClusters: ClusterState[],
  metas: PieceMeta[],
  config: PuzzleConfig
): Vec3Tuple | null {
  const res = findAndMergeSnaps(activeCluster, allClusters, metas, config);
  return res ? res.snapPoint : null;
}

/**
 * Computes completion percentage based on connected pieces ratio:
 * 0% when all N pieces are separate clusters, 100% when merged into 1 cluster.
 */
export function computeProgressPct(clusters: ClusterState[], totalPieces: number): number {
  if (totalPieces <= 1) return 100;
  const mergesDone = Math.max(0, totalPieces - clusters.length);
  return Math.round((mergesDone / (totalPieces - 1)) * 100);
}
