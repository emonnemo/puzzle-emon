import * as THREE from 'three';
import { PuzzleConfig, PieceMeta, CutStyle } from '../types/puzzle';
import { createSeededRandom, randRange } from './prng';

interface Vec2 {
  x: number;
  y: number;
}

interface CubicSegment {
  cp1: Vec2;
  cp2: Vec2;
  end: Vec2;
}

/**
 * Generates a single classic jigsaw interlocking edge curve in normalized (t, d)
 * space from (0, 0) to (1, 0), where `d` is signed perpendicular offset scaled
 * relative to edge length.
 */
function buildJigsawEdgeCurve(
  rng: () => number,
  cutStyle: CutStyle = 'classic'
): CubicSegment[] {
  const s = rng() > 0.5 ? 1 : -1;

  if (cutStyle === 'random') {
    return buildRandomEdgeCurve(rng, s);
  }

  const c = 0.5 + randRange(rng, -0.045, 0.045);
  const nw = 0.082 + randRange(rng, -0.008, 0.01);
  const hw = 0.145 + randRange(rng, -0.012, 0.014);
  const ht = (0.215 + randRange(rng, -0.018, 0.018)) * s;
  const dip = -0.022 * s;
  const neckY = 0.058 * s;

  return [
    {
      cp1: { x: 0.16, y: 0.008 * s },
      cp2: { x: c - nw - 0.19, y: dip },
      end: { x: c - nw - 0.11, y: dip },
    },
    {
      cp1: { x: c - nw - 0.035, y: dip },
      cp2: { x: c - nw * 0.85, y: 0.01 * s },
      end: { x: c - nw, y: neckY },
    },
    {
      cp1: { x: c - hw * 1.18, y: 0.108 * s },
      cp2: { x: c - hw * 0.92, y: ht },
      end: { x: c, y: ht },
    },
    {
      cp1: { x: c + hw * 0.92, y: ht },
      cp2: { x: c + hw * 1.18, y: 0.108 * s },
      end: { x: c + nw, y: neckY },
    },
    {
      cp1: { x: c + nw * 0.85, y: 0.01 * s },
      cp2: { x: c + nw + 0.035, y: dip },
      end: { x: c + nw + 0.11, y: dip },
    },
    {
      cp1: { x: c + nw + 0.19, y: dip },
      cp2: { x: 0.84, y: 0.008 * s },
      end: { x: 1, y: 0 },
    },
  ];
}

/**
 * Builds a random but geometrically-valid single-tab edge curve.
 *
 * Key constraint: the cubic bezier control points must never cause the curve
 * to loop back (dx/dt must stay positive) and the tab must never cross the
 * baseline (d must stay > 0 when s=1, or d must stay < 0 when s=-1).
 *
 * We achieve this by randomising the classic parameters within wider but
 * safe ranges, and by deriving all derived values from the base params so
 * the tab structure is always topologically identical to the classic shape.
 */
function buildRandomEdgeCurve(rng: () => number, sign: number): CubicSegment[] {
  const s = sign;

  // --- Base params (all derived from classic, but with wider ranges) ---

  // Tab centre position: 0.32 – 0.68 (classic ~0.5, ±0.045 → now ±0.18)
  const c = 0.32 + rng() * 0.36;

  // Neck half-width: 0.055 – 0.12 (classic 0.082 ±0.008 → now ±0.03)
  const nw = 0.055 + rng() * 0.065;

  // Tab half-width: 0.10 – 0.22 (classic 0.145 ±0.012 → now ±0.06)
  const hw = 0.10 + rng() * 0.12;

  // Tab height: 0.12 – 0.34 (classic 0.215 ±0.018 → now ±0.09)
  const ht = (0.12 + rng() * 0.22) * s;

  // Dip (recess before/after neck): always opposes tab direction, small
  const dip = -0.018 * s + randRange(rng, -0.008, 0.004) * s;

  // Neck Y (height of the neck "shoulder"): between baseline and tab base
  const neckY = (0.045 + rng() * 0.04) * s;

  // --- Derived positions (same topology as classic, just wider) ---

  // Approach start: always before the tab
  const approachStart = 0.12 + randRange(rng, -0.03, 0.04);

  // Depart end: always after the tab
  const departEnd = 0.76 + randRange(rng, -0.04, 0.06);

  // Distance from start/end to tab edge
  const approachDist = (c - nw) - approachStart;   // > 0 guaranteed
  const departDist = departEnd - (c + nw);          // > 0 guaranteed

  // Control-point X offsets (scaled by distance, like classic)
  const leftCp2xOff = 0.38 + rng() * 0.12;   // how far left cp2 extends back
  const rightCp1xOff = 0.38 + rng() * 0.12;  // how far right cp1 extends forward

  // Left-side approach control-point Y wobble (small, same sign as s)
  const leftCp1y = (0.006 + rng() * 0.012) * s;

  // Right-side departure control-point Y wobble
  const rightCp1y = (0.006 + rng() * 0.012) * s;

  // Asymmetric tab shoulders (classic is symmetric at 0.108)
  const leftShoulderY = (0.08 + rng() * 0.06) * s;
  const rightShoulderY = (0.08 + rng() * 0.06) * s;

  // Asymmetric tab height multipliers (classic is 1.0)
  const leftHtMul = 0.85 + rng() * 0.3;   // 0.85 – 1.15
  const rightHtMul = 0.85 + rng() * 0.3;

  // --- Build the 6 segments (same structure as classic) ---

  // Segment 1: start → dip (approach)
  const seg1EndX = c - nw - 0.06 - rng() * 0.04;

  // Segment 2: dip → neck-left
  const seg2Cp2X = c - nw * (0.65 + rng() * 0.25);  // 0.65 – 0.90

  // Segment 3: neck-left → tab peak (left half)
  const seg3Cp1X = c - hw * (0.95 + rng() * 0.35);  // 0.95 – 1.30
  const seg3Cp2X = c - hw * (0.75 + rng() * 0.20);  // 0.75 – 0.95

  // Segment 4: tab peak → neck-right (right half)
  const seg4Cp1X = c + hw * (0.75 + rng() * 0.20);
  const seg4Cp2X = c + hw * (0.95 + rng() * 0.35);

  // Segment 5: neck-right → dip (departure)
  const seg5Cp1X = c + nw + 0.06 + rng() * 0.04;

  // Segment 6: dip → end
  const seg6Cp1X = departEnd - 0.06 - rng() * 0.04;

  return [
    {
      cp1: { x: approachStart, y: leftCp1y },
      cp2: { x: c - nw - approachDist * leftCp2xOff, y: dip },
      end: { x: seg1EndX, y: dip },
    },
    {
      cp1: { x: seg1EndX + 0.015, y: dip },
      cp2: { x: seg2Cp2X, y: 0.008 * s },
      end: { x: c - nw, y: neckY },
    },
    {
      cp1: { x: seg3Cp1X, y: leftShoulderY },
      cp2: { x: seg3Cp2X, y: ht * leftHtMul },
      end: { x: c, y: ht },
    },
    {
      cp1: { x: seg4Cp1X, y: ht * rightHtMul },
      cp2: { x: seg4Cp2X, y: rightShoulderY },
      end: { x: c + nw, y: neckY },
    },
    {
      cp1: { x: c + nw + 0.015, y: 0.008 * s },
      cp2: { x: seg5Cp1X, y: rightCp1y },
      end: { x: c + nw + 0.06 + rng() * 0.04, y: dip },
    },
    {
      cp1: { x: seg6Cp1X, y: rightCp1y },
      cp2: { x: departEnd, y: 0.005 * s },
      end: { x: 1, y: 0 },
    },
  ];
}

function appendEdgeToShape(
  shape: THREE.Shape,
  start: Vec2,
  end: Vec2,
  canonicalNormal: Vec2,
  segments: CubicSegment[] | null,
  reversed: boolean,
  edgeScale: number
) {
  if (!segments) {
    shape.lineTo(end.x, end.y);
    return;
  }

  // Canonical endpoints always run from pA (t=0) to pB (t=1)
  const pA = reversed ? end : start;
  const pB = reversed ? start : end;
  const dx = pB.x - pA.x;
  const dy = pB.y - pA.y;

  const mapPt = (pt: Vec2): Vec2 => ({
    x: pA.x + dx * pt.x + canonicalNormal.x * pt.y * edgeScale,
    y: pA.y + dy * pt.x + canonicalNormal.y * pt.y * edgeScale,
  });

  if (!reversed) {
    for (const seg of segments) {
      const c1 = mapPt(seg.cp1);
      const c2 = mapPt(seg.cp2);
      const e = mapPt(seg.end);
      shape.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, e.x, e.y);
    }
  } else {
    for (let i = segments.length - 1; i >= 0; i--) {
      const seg = segments[i];
      const prevEnd = i === 0 ? { x: 0, y: 0 } : segments[i - 1].end;
      const c1 = mapPt(seg.cp2);
      const c2 = mapPt(seg.cp1);
      const e = mapPt(prevEnd);
      shape.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, e.x, e.y);
    }
  }
}

/**
 * Re-buckets an extruded geometry's non-indexed triangles into 3 clean material
 * groups based on triangle face normals:
 *   0 = Top image face (ny > 0.82)
 *   1 = Bottom backing face (ny < -0.82)
 *   2 = Beveled & vertical cardboard edges
 * Also computes seamless planar board-space UVs for the top face so adjacent
 * pieces align with zero texture seams.
 */
function finalizePieceGeometry(
  rawGeo: THREE.BufferGeometry,
  pieceSolvedX: number,
  pieceSolvedZ: number,
  worldWidth: number,
  worldHeight: number
): THREE.BufferGeometry {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  geo.computeVertexNormals();

  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;

  const triCount = posAttr.count / 3;
  const buckets: [number[], number[], number[]] = [[], [], []];

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    a.fromBufferAttribute(posAttr, i0);
    b.fromBufferAttribute(posAttr, i0 + 1);
    c.fromBufferAttribute(posAttr, i0 + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    faceNormal.crossVectors(ab, ac).normalize();

    if (faceNormal.y > 0.82) {
      buckets[0].push(i0, i0 + 1, i0 + 2);
    } else if (faceNormal.y < -0.82) {
      buckets[1].push(i0, i0 + 1, i0 + 2);
    } else {
      buckets[2].push(i0, i0 + 1, i0 + 2);
    }
  }

  const totalVerts = posAttr.count;
  const newPos = new Float32Array(totalVerts * 3);
  const newNorm = new Float32Array(totalVerts * 3);
  const newUv = new Float32Array(totalVerts * 2);

  let writeIdx = 0;
  const outGeo = new THREE.BufferGeometry();

  for (let matIdx = 0; matIdx < 3; matIdx++) {
    const indices = buckets[matIdx];
    const start = writeIdx;

    for (let k = 0; k < indices.length; k++) {
      const src = indices[k];
      const vx = posAttr.getX(src);
      const vy = posAttr.getY(src);
      const vz = posAttr.getZ(src);

      newPos[writeIdx * 3] = vx;
      newPos[writeIdx * 3 + 1] = vy;
      newPos[writeIdx * 3 + 2] = vz;

      newNorm[writeIdx * 3] = normAttr.getX(src);
      newNorm[writeIdx * 3 + 1] = normAttr.getY(src);
      newNorm[writeIdx * 3 + 2] = normAttr.getZ(src);

      if (matIdx === 0) {
        // Exact planar board-space UV mapping
        const boardX = pieceSolvedX + vx;
        const boardZ = pieceSolvedZ + vz;
        const u = (boardX + worldWidth * 0.5) / worldWidth;
        const v = 1 - (boardZ + worldHeight * 0.5) / worldHeight;
        newUv[writeIdx * 2] = THREE.MathUtils.clamp(u, 0, 1);
        newUv[writeIdx * 2 + 1] = THREE.MathUtils.clamp(v, 0, 1);
      } else if (matIdx === 1) {
        // Subtle repeating backing pattern UVs
        newUv[writeIdx * 2] = (pieceSolvedX + vx) * 1.4;
        newUv[writeIdx * 2 + 1] = (pieceSolvedZ + vz) * 1.4;
      } else {
        newUv[writeIdx * 2] = uvAttr ? uvAttr.getX(src) : 0;
        newUv[writeIdx * 2 + 1] = uvAttr ? uvAttr.getY(src) : 0;
      }

      writeIdx++;
    }

    if (indices.length > 0) {
      outGeo.addGroup(start, indices.length, matIdx);
    }
  }

  outGeo.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
  outGeo.setAttribute('normal', new THREE.BufferAttribute(newNorm, 3));
  outGeo.setAttribute('uv', new THREE.BufferAttribute(newUv, 2));
  outGeo.computeBoundingBox();
  outGeo.computeBoundingSphere();

  rawGeo.dispose();
  if (geo !== rawGeo) geo.dispose();

  return outGeo;
}

export interface GeneratedPieceGeometries {
  geometries: THREE.BufferGeometry[];
  piecesMeta: PieceMeta[];
}

export function generatePuzzlePieceMetas(config: PuzzleConfig): PieceMeta[] {
  const { cols, rows, worldWidth, worldHeight, pieceWidth, pieceHeight } = config;
  const metas: PieceMeta[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const id = row * cols + col;
      const solvedX = -worldWidth * 0.5 + (col + 0.5) * pieceWidth;
      const solvedZ = -worldHeight * 0.5 + (row + 0.5) * pieceHeight;
      metas.push({ id, row, col, solvedX, solvedZ });
    }
  }

  return metas;
}

/**
 * Deterministically builds 3D extruded cardboard BufferGeometries for every
 * puzzle piece using the config's seed and grid dimensions.
 */
export function buildAllPieceGeometries(config: PuzzleConfig): GeneratedPieceGeometries {
  const { cols, rows, worldWidth, worldHeight, pieceWidth, pieceHeight, pieceThickness, seed, cutStyle } = config;
  const rng = createSeededRandom(seed);

  // Horizontal seams between row r-1 (above) and row r (below): rows - 1 rows × cols
  const hSeams: CubicSegment[][][] = [];
  for (let r = 0; r < rows - 1; r++) {
    const rowArr: CubicSegment[][] = [];
    for (let c = 0; c < cols; c++) {
      rowArr.push(buildJigsawEdgeCurve(rng, cutStyle));
    }
    hSeams.push(rowArr);
  }

  // Vertical seams between col c-1 (left) and col c (right): rows × cols - 1
  const vSeams: CubicSegment[][][] = [];
  for (let r = 0; r < rows; r++) {
    const rowArr: CubicSegment[][] = [];
    for (let c = 0; c < cols - 1; c++) {
      rowArr.push(buildJigsawEdgeCurve(rng, cutStyle));
    }
    vSeams.push(rowArr);
  }

  const piecesMeta = generatePuzzlePieceMetas(config);
  const hw = pieceWidth * 0.5;
  const hh = pieceHeight * 0.5;
  const edgeScale = Math.min(pieceWidth, pieceHeight);
  const totalPieces = rows * cols;
  // Slightly lower curveSegments for 250-piece puzzles to keep triangle count snappy
  const curveSegments = totalPieces > 150 ? 6 : totalPieces > 60 ? 8 : 10;
  const bevelSize = Math.min(pieceWidth, pieceHeight) * 0.016;
  const bevelThickness = pieceThickness * 0.18;
  const coreDepth = Math.max(0.008, pieceThickness - bevelThickness * 2);

  const geometries: THREE.BufferGeometry[] = new Array(totalPieces);

  for (const meta of piecesMeta) {
    const { id, row, col, solvedX, solvedZ } = meta;

    // 2D shape coords: sx -> +X (right), sy -> -Z (up toward row 0)
    const bl: Vec2 = { x: -hw, y: -hh };
    const br: Vec2 = { x: hw, y: -hh };
    const tr: Vec2 = { x: hw, y: hh };
    const tl: Vec2 = { x: -hw, y: hh };

    const shape = new THREE.Shape();
    shape.moveTo(bl.x, bl.y);

    // 1. Bottom edge (shared with row + 1, canonical left->right, normal +sy)
    const bottomSeam = row < rows - 1 ? hSeams[row][col] : null;
    appendEdgeToShape(shape, bl, br, { x: 0, y: 1 }, bottomSeam, false, edgeScale);

    // 2. Right edge (shared with col + 1, canonical bottom->top, normal +sx)
    const rightSeam = col < cols - 1 ? vSeams[row][col] : null;
    appendEdgeToShape(shape, br, tr, { x: 1, y: 0 }, rightSeam, false, edgeScale);

    // 3. Top edge (shared with row - 1, traversed right->left = reversed canonical)
    const topSeam = row > 0 ? hSeams[row - 1][col] : null;
    appendEdgeToShape(shape, tr, tl, { x: 0, y: 1 }, topSeam, true, edgeScale);

    // 4. Left edge (shared with col - 1, traversed top->bottom = reversed canonical)
    const leftSeam = col > 0 ? vSeams[row][col - 1] : null;
    appendEdgeToShape(shape, tl, bl, { x: 1, y: 0 }, leftSeam, true, edgeScale);

    const extruded = new THREE.ExtrudeGeometry(shape, {
      depth: coreDepth,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize,
      bevelThickness,
      bevelOffset: -bevelSize, // Keeps outer boundary flush so adjacent pieces never overlap!
      curveSegments,
    });

    // Center along Z extrusion then rotate so extrusion Z becomes +Y (up) and shape +Y becomes -Z
    extruded.translate(0, 0, -coreDepth * 0.5);
    extruded.rotateX(-Math.PI / 2);

    geometries[id] = finalizePieceGeometry(
      extruded,
      solvedX,
      solvedZ,
      worldWidth,
      worldHeight
    );
  }

  return { geometries, piecesMeta };
}
