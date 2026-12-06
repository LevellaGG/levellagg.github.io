import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  buildSlices, pickWeighted, secureRandom, targetRotation, sliceAtPointer, easeOutCubic,
} = require('../js/wheel-core.js');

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

const { sliceAlpha } = require('../js/wheel-core.js');
test('sliceAlpha: neighbours differ, including last vs first on an odd count', () => {
  for (const n of [2, 3, 4, 5, 7, 8]) {
    for (let i = 0; i < n; i++) {
      assert.notEqual(sliceAlpha(i, n), sliceAlpha((i + 1) % n, n), `n=${n} i=${i}`);
    }
  }
  assert.equal(sliceAlpha(0, 1), 0.85);
});
