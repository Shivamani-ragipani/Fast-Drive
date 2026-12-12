import test from 'node:test';
import assert from 'node:assert/strict';
import { visualSpinRate, stepWheelAngle, blurAmount, simulateWheels, WHEEL_VISUAL_CAP } from '../src/wheel.js';

test('wheel spin: capped, monotonic, never reverses at race speed', () => {
  let prev = -1;
  for (const v of [0, 5, 10, 20, 40, 80, 112]) {
    const r = visualSpinRate(v);
    assert.ok(r > prev, `monotonic at ${v}`);
    assert.ok(r <= WHEEL_VISUAL_CAP, `capped at ${v}: ${r}`);
    prev = r;
  }
  // Before: 112/0.38 = 295 rad/s -> 4.9 rad/frame aliasing. After: <=0.44.
  assert.ok(visualSpinRate(112) / 60 < 0.45);
});
test('wheel angle wrapped + continuous under variable dt', () => {
  let a = 0;
  for (let i = 0; i < 5000; i++) {
    const dt = 1 / 60 + (i % 7) * 0.0004;
    const n = stepWheelAngle(a, 90, dt);
    assert.ok(n >= 0 && n < Math.PI * 2);
    let d = Math.abs(n - a); if (d > Math.PI) d = Math.PI * 2 - d;
    assert.ok(d < 0.6, `step ${d}`);
    a = n;
  }
});
test('blur crossfade only above cap', () => {
  assert.equal(blurAmount(5), 0);
  assert.ok(blurAmount(112) > 0.9);
});
test('10s sim: no rate jumps, bounded per-frame step', () => {
  const r = simulateWheels(10, (t) => Math.min(112, t * 18));
  assert.ok(r.maxStep < 0.45, JSON.stringify(r));
  assert.ok(r.maxRateJump < 2.5, JSON.stringify(r));
});
