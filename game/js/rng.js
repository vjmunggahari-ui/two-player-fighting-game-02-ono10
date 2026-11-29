// rng.js — seeded randomness for EMBER FIST v2.
// One contract: the same hash rebuilds the same artwork and the same match,
// on any machine, forever. No unseeded draws, no wall clock anywhere
// in this file or in anything that draws or simulates the game.
// The generator is sfc32 (small, fast, integer-only, identical on every JS
// engine). Seeds are folded from any string with FNV-1a plus a golden-ratio
// avalanche, so patterned or short seeds cannot collapse the state. Named
// sub-streams (one per domain: kairo, senka, stage, embers, effects, ai)
// isolate draw order, so a change in one domain never shifts another.

export function hashToWords(hash) {
  // Fold ANY string into 4 words — a 64-hex anchor, a plain match name,
  // anything. FNV-1a over the code units, then a golden-ratio avalanche per
  // word, so a one-character change moves all four words. The old version
  // parsed the string as hex and silently collapsed every non-hex seed
  // ('seed-a' and 'seed-b' hashed identically) — never parse, always fold.
  let h = 0x811c9dc5;
  const s = String(hash);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const w = new Uint32Array(4);
  let x = h >>> 0;
  for (let i = 0; i < 4; i++) {
    x = (Math.imul(x ^ 0x9e3779b9, 0x85ebca6b) ^ (x >>> 13)) >>> 0;
    x = (Math.imul(x, 0xc2b2ae35) ^ (x >>> 16)) >>> 0;
    w[i] = x;
  }
  if (!(w[0] | w[1] | w[2] | w[3])) w[3] = 1; // sfc32 must never start all-zero
  return w;
}

export function fnv1aLabel(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// A seeded stream: call it and get a float in [0, 1). The 12 warm-up draws
// shake off the correlation that raw seeds show on their first draws.
export function makeStream(words) {
  let a = words[0] | 0;
  let b = words[1] | 0;
  let c = words[2] | 0;
  let d = words[3] | 0;
  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return next;
}

// A named sub-stream of a hash: same hash + same label = same draws, always,
// whatever any other stream did in between.
export function streamFor(hash, label) {
  const base = hashToWords(hash);
  const k = fnv1aLabel(label);
  const mixed = [0, 1, 2, 3].map(
    (i) => (base[i] ^ Math.imul((k + i) >>> 0, 0x9e3779b1)) >>> 0,
  );
  if (!(mixed[0] | mixed[1] | mixed[2] | mixed[3])) mixed[3] = 1;
  return makeStream(new Uint32Array(mixed));
}

// Draw helpers. Each consumes a fixed, known number of draws from its stream
// (gaussian consumes two; keep it in its own sub-stream).
export const rollInt = (rnd, lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
export const rollPick = (rnd, xs) => xs[Math.floor(rnd() * xs.length)];
export const rollChance = (rnd, p) => rnd() < p;
export const rollGaussian = (rnd) =>
  Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
export function rollWeighted(rnd, entries) {
  let total = 0;
  for (const [, w] of entries) total += w;
  let x = rnd() * total;
  for (const [v, w] of entries) {
    x -= w;
    if (x < 0) return v;
  }
  return entries[entries.length - 1][0];
}
export function rollShuffle(rnd, xs) {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = xs[i];
    xs[i] = xs[j];
    xs[j] = tmp;
  }
  return xs;
}

// A tiny 32-bit hash of a short string, for naming seeds (match ids, shots).
export function shortHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
