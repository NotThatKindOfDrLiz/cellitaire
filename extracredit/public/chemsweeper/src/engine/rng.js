// Seeded pseudo-random number generator (mulberry32).
// Same seed -> same sequence on every platform. Pure: no Math.random().

function makeRng(initial) {
  let a = initial >>> 0;
  function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function int(n) {
    if (!Number.isInteger(n) || n <= 0) throw new RangeError('rng.int(n) needs a positive integer');
    return Math.floor(next() * n);
  }
  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(i + 1);
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }
  function state() {
    return a >>> 0;
  }
  return { next, int, shuffle, state };
}

/** Create a generator from a uint32 seed. */
export function createRng(seed) {
  return makeRng(Number(seed) >>> 0);
}

/** Resume a generator from a value returned by rng.state(). */
export function rngFromState(s) {
  return makeRng(Number(s) >>> 0);
}

/** Stable uint32 hash of a string (FNV-1a with a final avalanche), for shareable seeds. */
export function hashSeed(string) {
  const str = String(string);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
