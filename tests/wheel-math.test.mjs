import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSlices, pickWeighted, secureRandom, targetRotation, sliceAtPointer, easeOutCubic, easeOutQuint, sliceAlpha,
  remainingSlices, inverseSlices,
} from '../src/app/voting/wheel/wheel-math.ts';

const TAU = 2 * Math.PI;
const mk = (votes) => buildSlices(votes.map((v, i) => ({ igdb_id: i, name: '' + i, vote_count: v })));

test('buildSlices single entry is full circle', () => {
  const [s] = buildSlices([{ igdb_id: 1, name: 'A', vote_count: 4 }]);
  assert.equal(s.start, 0);
  assert.equal(s.end, TAU);
});

test('buildSlices weights by votes, min 1', () => {
  const sl = mk([3, 0, 1]);
  assert.deepEqual(sl.map((s) => s.weight), [3, 1, 1]);
  const w = sl.map((s) => s.end - s.start);
  assert.ok(Math.abs(w[0] / w[1] - 3) < 1e-9);
  assert.ok(Math.abs(w[1] / w[2] - 1) < 1e-9);
  assert.equal(sl[0].start, 0);
  assert.equal(sl[1].start, sl[0].end);
  assert.equal(sl[2].end, TAU);
});

test('buildSlices weights by points when asked (min 1)', () => {
  const sl = buildSlices([
    { igdb_id: 1, name: 'A', vote_count: 3, points: 3000 },
    { igdb_id: 2, name: 'B', vote_count: 1, points: '9000' },
    { igdb_id: 3, name: 'C', vote_count: 2, points: 0 },
  ], true);
  assert.deepEqual(sl.map((s) => s.weight), [3000, 9000, 1]);
  const w = sl.map((s) => s.end - s.start);
  assert.ok(Math.abs(w[1] / w[0] - 3) < 1e-9);
  // without the flag the votes count, as in rounds from before the stakes
  assert.deepEqual(buildSlices([{ igdb_id: 1, name: 'A', vote_count: 3, points: 3000 }]).map((s) => s.weight), [3]);
});

test('pickWeighted follows the points: the 9000 slice wins three times as often as the 3000 one', () => {
  const sl = buildSlices([{ igdb_id: 1, name: 'A', points: 3000 }, { igdb_id: 2, name: 'B', points: 9000 }], true);
  const n = 4000;
  let b = 0;
  for (let i = 0; i < n; i++) if (pickWeighted(sl, () => (i + 0.5) / n) === 1) b++;
  assert.equal(b, 3000);
});

test('pickWeighted respects boundaries', () => {
  const sl = mk([3, 1, 1]);
  assert.equal(pickWeighted(sl, () => 0), 0);
  assert.equal(pickWeighted(sl, () => 0.999), 2);
  assert.equal(pickWeighted(sl, () => 3 / 5), 1);
});

test('secureRandom in [0,1)', () => {
  for (let i = 0; i < 100; i++) {
    const r = secureRandom();
    assert.ok(r >= 0 && r < 1);
  }
});

test('targetRotation lands pointer inside chosen slice', () => {
  const sl = mk([3, 1, 1]);
  for (let i = 0; i < 3; i++) for (const r of [0, 1.3, 40]) {
    const t = targetRotation(sl, i, r, {});
    assert.ok(t > r + 6 * TAU - 1e-9);
    assert.equal(sliceAtPointer(sl, t), i);
  }
});

test('easeOutCubic endpoints', () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
});

test('sliceAlpha: neighbours differ, including last vs first on an odd count', () => {
  for (const n of [2, 3, 4, 5, 7, 8]) {
    for (let i = 0; i < n; i++) {
      assert.notEqual(sliceAlpha(i, n), sliceAlpha((i + 1) % n, n), `n=${n} i=${i}`);
    }
  }
  assert.equal(sliceAlpha(0, 1), 0.85);
});

test('buildSlices numbers slices from 1', () => {
  assert.deepEqual(mk([1, 2, 3]).map(s => s.num), [1, 2, 3]);
});

test('remainingSlices keeps numbers and re-fills the circle', () => {
  const r = remainingSlices(mk([3, 1, 1]), [1]);
  assert.deepEqual(r.map(s => s.num), [1, 3]);
  assert.equal(r[0].start, 0);
  assert.equal(r[1].end, TAU);
  assert.ok(Math.abs((r[0].end - r[0].start) / (r[1].end - r[1].start) - 3) < 1e-9);
});

test('easeOutQuint endpoints', () => {
  assert.equal(easeOutQuint(0), 0);
  assert.equal(easeOutQuint(1), 1);
});

test('targetRotation can land near either edge of the slice, still inside it', () => {
  const sl = mk([1, 1, 1, 1]);
  for (const r of [0.001, 0.999]) {
    const t = targetRotation(sl, 2, 0.7, { rand: () => r });
    assert.equal(sliceAtPointer(sl, t), 2);
    const local = ((-Math.PI / 2 - t) % TAU + TAU) % TAU;
    const frac = (local - sl[2].start) / (sl[2].end - sl[2].start);
    assert.ok(r < 0.5 ? frac < 0.1 : frac > 0.9, `frac=${frac}`);
  }
});

test('inverseSlices: slice size is 1/votes, numbers kept, full circle', () => {
  const inv = inverseSlices(mk([2, 1, 4]));
  const w = inv.map(s => s.end - s.start);
  assert.ok(Math.abs(w[1] / w[0] - 2) < 1e-9);
  assert.ok(Math.abs(w[0] / w[2] - 2) < 1e-9);
  assert.deepEqual(inv.map(s => s.num), [1, 2, 3]);
  assert.equal(inv[0].start, 0);
  assert.equal(inv[2].end, TAU);
  // knockouts keep the inverse sizes for the games left
  const left = remainingSlices(inv, [1]);
  assert.ok(Math.abs((left[0].end - left[0].start) / (left[1].end - left[1].start) - 2) < 1e-9);
});
