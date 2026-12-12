import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANES, ROAD_HALF, LANE_COUNT, generateTraffic, makeBots } from '../src/logic.js';
import { laneChangeTime } from '../src/smooth.js';
import { simulateRenderSurge } from '../src/surge.js';
import { CONFIG } from '../src/config.js';

test('4-lane road config + geometry', () => {
  assert.equal(CONFIG.road.laneCount, 4);
  assert.deepEqual(LANES, [-5.4, -1.8, 1.8, 5.4]);
  assert.equal(ROAD_HALF, 7.2);
});
test('traffic never blocks all 4 lanes, seeded identical', () => {
  for (const d of [0.24, 0.42, 0.62]) {
    const a = generateTraffic('v16-seed', 3000, d), b = generateTraffic('v16-seed', 3000, d);
    assert.deepEqual(a.map(v=>[v.lane,Math.round(v.dist)]), b.map(v=>[v.lane,Math.round(v.dist)]));
    const rows = new Map();
    for (const v of a) { const k = Math.round(v.dist / 20); rows.set(k, (rows.get(k)||new Set()).add(v.lane)); }
    for (const lanes of rows.values()) assert.ok(lanes.size < 4);
    assert.ok(a.every(v => Math.abs(v.x) < ROAD_HALF));
  }
});
test('bots spread across 4 lanes', () => {
  const bots = makeBots(11, 'normal', 'x');
  assert.ok(new Set(bots.slice(0,4).map(b=>b.x)).size === 4);
});
for (const kmh of [60, 120, 200, 300, 400]) {
  test(`arcade lane change 0.35-0.5s at ${kmh} km/h`, () => {
    const t = laneChangeTime(kmh / 3.6, 'arcade');
    assert.ok(t >= 0.33 && t <= 0.52, `${kmh}: ${t}`);
  });
}
test('sharp faster than smooth, all presets bounded', () => {
  assert.ok(laneChangeTime(300/3.6,'sharp') < laneChangeTime(300/3.6,'smooth'));
  assert.ok(laneChangeTime(300/3.6,'smooth') < 0.6);
});
for (const hz of [30, 60, 90, 120]) {
  test(`render surge ${hz}Hz jitter+spikes: new offset zero, old oscillated`, () => {
    const n = simulateRenderSurge({ hz, mode: 'new', jitter: 0.5, spikeMs: 100 });
    const o = simulateRenderSurge({ hz, mode: 'old', jitter: 0.5, spikeMs: 100 });
    assert.equal(n.backward, 0); assert.equal(n.speedDrops, 0);
    assert.equal(n.offsetStd, 0); assert.equal(n.reversals, 0); assert.equal(n.fovReversals, 0);
    assert.ok(o.offsetStd > 0.3 && o.reversals > 100, JSON.stringify(o));
  });
}
test('render surge 6x cpu slowdown + online latency sim', () => {
  const n = simulateRenderSurge({ hz: 60, mode: 'new', jitter: 0.5, spikeMs: 100, cpuSlow: 6, latencyMs: 150 });
  assert.equal(n.backward, 0); assert.equal(n.offsetStd, 0);
});
test('main: rigid interpolated camera, no accel pitch/pullback/guard', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.ok(main.includes('SAME interpolated state as world'));
  assert.ok(!main.includes('_lastRenderDist'));
  assert.ok(!main.includes('speed01 * 1.6')); // chase pullback gone
  assert.ok(main.includes('no accel pitch'));
  assert.ok(main.includes('ghostStep(mesh, vd - p.dist')); // traffic fades near
  assert.ok(main.includes('Math.min(devicePixelRatio, 2)')); // sharp DPR
});
