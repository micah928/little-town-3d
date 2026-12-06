/**
 * Deterministic random number generator.
 *
 * Uses a string seed → FNV-1a hash → mulberry32 PRNG chain so that
 * the same seed always produces the same sequence, regardless of
 * Math.random or call order.
 */

/** FNV-1a 32-bit hash of a string. */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0; // unsigned
}

/** mulberry32 PRNG — fast, seedable, good enough for game simulation. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Returns a generator function that yields floats in [0, 1). */
export function seededRandom(seed: string): () => number {
  const numeric = hashString(seed);
  return mulberry32(numeric);
}

/** Returns a float in [min, max). */
export function seededFloat(seed: string, min = 0, max = 1): number {
  const rng = seededRandom(seed);
  return min + rng() * (max - min);
}

/** Returns an integer in [min, max] inclusive. */
export function seededInt(seed: string, min: number, max: number): number {
  const rng = seededRandom(seed);
  return Math.floor(min + rng() * (max - min + 1));
}
