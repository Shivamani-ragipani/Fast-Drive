import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateDrive } from '../src/smooth.js';
import { readFileSync } from 'node:fs';

test('smoothness: 10s straight at speed = zero lateral jerk', () => {
  const r = simulateDrive(10, () => 0);
  assert.equal(r.x, 0); assert.equal(r.maxJerk, 0); assert.equal(r.maxSteerRate, 0);
});
test('smoothness: full-lock press/release is ramped, no snap', () => {
  const r = simulateDrive(10, (t) => (t > 1 && t < 3 ? 1 : t >= 3 && t < 5 ? -1 : 0));
  assert.ok(r.maxSteerRate < 11, `steer rate ${r.maxSteerRate}`);
  assert.ok(r.maxJerk < 260, `jerk ${r.maxJerk}`);
  assert.ok(Math.abs(r.finalSteer) < 0.01);
});
test('no idle/near-miss/shoulder shake sources remain; crash-only shake', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.ok(!main.includes('Math.sin(performance.now() / 47)'), 'dash sine shake removed');
  assert.ok(!/nearMiss[\s\S]{0,300}state\.shake = Math\.max/.test(main));
  assert.ok(main.includes('state.crashed ? state.shake : 0'));
  const veh = readFileSync(new URL('../src/vehicles.js', import.meta.url), 'utf8');
  assert.ok(!veh.includes('Subtle A-pillars'), 'cockpit pillars removed');
});
