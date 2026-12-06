// Pure wheel math (no DOM).
// Geometry: canvas angles, 0 rad = 3 o'clock, increasing clockwise (canvas y-down).
// Slice i occupies [start, end) in wheel-local angle. The wheel is drawn rotated by
// `rotation`, so a wheel-local angle a appears at screen angle a + rotation.
// The pointer sits at screen angle -PI/2 (top), so the slice under it contains the
// wheel-local angle (-PI/2 - rotation) mod 2PI.

var WHEEL_TAU = 2 * Math.PI;
var WHEEL_POINTER = -Math.PI / 2;

function wheelMod(a, m) {
  return ((a % m) + m) % m;
}

function buildSlices(entries) {
  var total = 0;
  var weights = entries.map(function (e) {
    var w = Math.max(1, e.vote_count || 0);
    total += w;
    return w;
  });
  var acc = 0;
  return entries.map(function (e, i) {
    var start = acc;
    acc += weights[i];
    var end = i === entries.length - 1 ? WHEEL_TAU : (acc / total) * WHEEL_TAU;
    return { igdb_id: e.igdb_id, name: e.name, weight: weights[i], start: start === 0 ? 0 : (start / total) * WHEEL_TAU, end: end };
  });
}

function pickWeighted(slices, rand) {
  var total = 0;
  for (var i = 0; i < slices.length; i++) total += slices[i].weight;
  var x = rand() * total;
  var acc = 0;
  for (var j = 0; j < slices.length; j++) {
    acc += slices[j].weight;
    if (x < acc) return j;
  }
  return slices.length - 1;
}

function secureRandom() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}

function sliceAtPointer(slices, rotation) {
  var a = wheelMod(WHEEL_POINTER - rotation, WHEEL_TAU);
  for (var i = 0; i < slices.length; i++) {
    if (a >= slices[i].start && a < slices[i].end) return i;
  }
  return slices.length - 1;
}

function targetRotation(slices, index, currentRotation, opts) {
  opts = opts || {};
  var turns = opts.turns === undefined ? 6 : opts.turns;
  var jitter = opts.jitter === undefined ? 0.5 : opts.jitter;
  var rand = opts.rand || secureRandom;
  var s = slices[index];
  var frac = 0.5 + (rand() - 0.5) * jitter; // 0.5 +/- jitter/2
  var local = s.start + (s.end - s.start) * frac;
  // Need rotation === WHEEL_POINTER - local (mod 2PI), strictly beyond `turns` full turns.
  var delta = wheelMod(WHEEL_POINTER - local - currentRotation, WHEEL_TAU);
  return currentRotation + turns * WHEEL_TAU + delta + 1e-6;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

// Fill opacity of slice i out of n (the slice color is the neon theme color).
// Neighbours alternate; with an odd count the last slice gets a middle value so
// it doesn't match the first one. The tally cards reuse it for their number badges.
function sliceAlpha(i, n) {
  if (n > 1 && n % 2 === 1 && i === n - 1) return 0.6;
  return i % 2 === 0 ? 0.85 : 0.35;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { sliceAlpha: sliceAlpha, buildSlices: buildSlices, pickWeighted: pickWeighted, secureRandom: secureRandom, targetRotation: targetRotation, sliceAtPointer: sliceAtPointer, easeOutCubic: easeOutCubic };
}
