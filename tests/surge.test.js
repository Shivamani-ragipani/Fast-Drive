import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateSurge, ThrottleGate, stepSpeedSmooth } from '../src/surge.js';

for (const hz of [30, 60, 90, 120]) {
  test(`surge ${hz}Hz jitter+spikes+flicker: zero backward, zero speed drops`, () => {
    const r = simulateSurge({ hz, mode: 'new', jitter: 0.5, spikeMs: 100 });
    assert.equal(r.backward, 0, JSON.stringify(r));
    assert.equal(r.speedDrops, 0, JSON.stringify(r));
    assert.ok(r.speed > 100);
  });
  test(`surge ${hz}Hz OLD logic reproduced drops (before evidence)`, () => {
    const r = simulateSurge({ hz, mode: 'old', jitter: 0.5, spikeMs: 100 });
    assert.ok(r.speedDrops > 50, JSON.stringify(r));
  });
}
test('throttle gate: cancel/leave ignored, debounce, multi-touch', () => {
  const g = new ThrottleGate(60);
  g.press(1); g.press(2); g.cancel(1);
  assert.ok(g.held(1000));
  g.release(1, 1000); assert.ok(g.held(1000)); // second finger
  g.release(2, 1000); assert.ok(g.held(1030)); // debounce
  assert.ok(!g.held(1100));
});
test('speed monotonic held throttle to soft limit', () => {
  let v = 0, prev = 0;
  for (let i = 0; i < 60 * 30; i++) { v = stepSpeedSmooth(v, 1, false, 1 / 60); assert.ok(v >= prev); prev = v; }
  assert.ok(v <= 112 && v > 105);
});
