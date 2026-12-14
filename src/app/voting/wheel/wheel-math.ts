// Pure wheel math (no DOM).
// Geometry: canvas angles, 0 rad = 3 o'clock, increasing clockwise (canvas y-down).
// Slice i occupies [start, end) in wheel-local angle. The wheel is drawn rotated by
// `rotation`, so a wheel-local angle a appears at screen angle a + rotation.
// The pointer sits at screen angle -PI/2 (top), so the slice under it contains the
// wheel-local angle (-PI/2 - rotation) mod 2PI.

const WHEEL_TAU = 2 * Math.PI;
const WHEEL_POINTER = -Math.PI / 2;

export interface Slice {
  igdb_id: number;
  name: string;
  weight: number;
  start: number;
  end: number;
  // 1-based position in the original tally; kept when the slice is rebuilt
  num: number;
}

export function wheelMod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

// A slice's size is the game's points (byPoints: a round with stakes) or its votes; at least 1
export function buildSlices(
  entries: { igdb_id: number; name: string; vote_count?: number | string; points?: number | string }[], byPoints = false,
): Slice[] {
  return layoutSlices(entries.map((e, i) => ({
    igdb_id: e.igdb_id,
    name: e.name,
    weight: Math.max(1, Number(byPoints ? e.points : e.vote_count) || 0),
    num: i + 1,
  })));
}

// Lays the weighted items around the full circle, in order.
function layoutSlices(items: Omit<Slice, 'start' | 'end'>[]): Slice[] {
  const total = items.reduce((t, s) => t + s.weight, 0);
  let acc = 0;
  return items.map((s, i) => {
    const start = acc;
    acc += s.weight;
    const end = i === items.length - 1 ? WHEEL_TAU : (acc / total) * WHEEL_TAU;
    return { ...s, start: start === 0 ? 0 : (start / total) * WHEEL_TAU, end };
  });
}

// The slices left after knockouts: geometry is rebuilt from the kept ones; weights and numbers stay.
export function remainingSlices(all: Slice[], outIds: number[]): Slice[] {
  const out = new Set(outIds.map(Number));
  return layoutSlices(all.filter(s => !out.has(Number(s.igdb_id))));
}

// The elimination wheel: each slice is sized by 1/weight, so a game with more points (votes) is harder to hit
// (the slice the wheel stops on is knocked out). Numbers and order stay as in the tally.
export function inverseSlices(slices: Slice[]): Slice[] {
  return layoutSlices(slices.map(({ start, end, ...s }) => ({ ...s, weight: 1 / s.weight })));
}

export const NORMAL_SPIN_MS = 11000;
// the slice flash/fade after each elimination stop
export const KNOCKOUT_MS = 900;

// Full turns before the target: about one per second of spin (3 s -> 4, 11 s -> 12).
export function spinTurns(ms: number): number {
  return Math.round(ms / 1000) + 1;
}

export function pickWeighted(slices: Slice[], rand: () => number): number {
  let total = 0;
  for (let i = 0; i < slices.length; i++) total += slices[i].weight;
  const x = rand() * total;
  let acc = 0;
  for (let j = 0; j < slices.length; j++) {
    acc += slices[j].weight;
    if (x < acc) return j;
  }
  return slices.length - 1;
}

export function secureRandom(): number {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}

export function sliceAtPointer(slices: Slice[], rotation: number): number {
  const a = wheelMod(WHEEL_POINTER - rotation, WHEEL_TAU);
  for (let i = 0; i < slices.length; i++) {
    if (a >= slices[i].start && a < slices[i].end) return i;
  }
  return slices.length - 1;
}

export function targetRotation(
  slices: Slice[],
  index: number,
  currentRotation: number,
  opts?: { turns?: number; jitter?: number; rand?: () => number },
): number {
  const o = opts || {};
  const turns = o.turns === undefined ? 6 : o.turns;
  const jitter = o.jitter === undefined ? 0.98 : o.jitter;
  const rand = o.rand || secureRandom;
  const s = slices[index];
  const frac = 0.5 + (rand() - 0.5) * jitter; // 0.5 +/- jitter/2: by default anywhere from 1% to 99% of the slice, so near-misses at the edges happen
  const local = s.start + (s.end - s.start) * frac;
  // Need rotation === WHEEL_POINTER - local (mod 2PI), strictly beyond `turns` full turns.
  const delta = wheelMod(WHEEL_POINTER - local - currentRotation, WHEEL_TAU);
  return currentRotation + turns * WHEEL_TAU + delta + 1e-6;
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function easeOutQuint(t: number): number {
  return 1 - Math.pow(1 - t, 5);
}

// Fill opacity of slice i out of n (the slice color is the neon theme color).
// Neighbours alternate; with an odd count the last slice gets a middle value so
// it doesn't match the first one. The tally cards reuse it for their number badges.
export function sliceAlpha(i: number, n: number): number {
  if (n > 1 && n % 2 === 1 && i === n - 1) return 0.6;
  return i % 2 === 0 ? 0.85 : 0.35;
}
