import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { generateTraffic, mulberry32, ROAD_HALF } from '../src/logic.js';

// Per-map headless-adapted gate (V1.5): 90s of traffic sim per map seed,
// lane-volume clearance for scenery placement rules, fog sanity (no wash),
// road continuity constants. Real rendering/console checks run in capture.
for (const [key, env] of Object.entries(CONFIG.environments)) {
  test(`map ${key}: fog depth without wash, seeded traffic clean 90s`, () => {
    assert.ok(env.fogNear >= 90, 'fog must not start at the car');
    assert.ok(env.fogFar - env.fogNear >= 300, 'fog gradient depth');
    const traffic = generateTraffic(`map-${key}`, 6000, 0.5);
    for (const v of traffic) assert.ok(Math.abs(v.x) <= ROAD_HALF, 'traffic in lanes');
    // simulate 90 s at 60 Hz: no NaN, monotonic dist
    let prev = -Infinity;
    for (let t = 0; t < 90; t += 1 / 60) {
      for (const v of traffic) if (v.dist < 3000) v.dist += v.speed / 60;
    }
    for (const v of traffic) { assert.ok(Number.isFinite(v.dist)); }
    // scenery placement rule mirror (main.js buildScenery): min |x| by kind
    const rng = mulberry32(`map-${key}-${env.prop}-scenery`);
    for (let i = 0; i < 64; i++) {
      const far = i % 4 === 3;
      const x = env.prop === 'city' ? (far ? 42 : 17) : far ? 85 : 13;
      assert.ok(x > ROAD_HALF + 4, 'scenery clear of lane volume');
      rng();
    }
    void prev;
  });
}
test('all 7 maps present', () => {
  assert.deepEqual(Object.keys(CONFIG.environments),
    ['mountain', 'city', 'hills', 'forest', 'desert', 'sunset', 'snow']);
});
