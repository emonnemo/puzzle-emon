/**
 * Deterministic seeded PRNG (Mulberry32) so puzzles can be cut identically
 * across sessions, cloud saves, and multiplayer rooms from a single integer seed.
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff) + 1;
}

export function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}
