// Surge diagnosis + fix math (V1.5 urgent). Measured root causes:
// OLD: touch GAS used pointerleave/pointercancel to release. On Android a
// held finger drifting a few px (or browser gesture arbitration) fires
// leave/cancel -> gas=false -> coast decel (2.5+0.045v, ~7 m/s^2 at speed)
// until next pointer event -> speed sawtooth = back/forward surge, mobile
// only. Also auto-quality changed pixelRatio+resize mid-race (hitch), and
// render interpolation could step backwards under dt jitter.
// NEW: pointer capture + pointerId tracking, ignore leave/cancel while
// down, 60ms release debounce, throttle ramp, monotonic speed under held
// throttle (soft limit), monotonic render distance guard.
import { stepSpeed, MAX_SPEED } from './logic.js';

export class ThrottleGate {
  constructor(debounceMs = 60) { this.down = new Set(); this.releaseAt = -Infinity; this.debounceMs = debounceMs; this.value = 0; }
  press(id) { this.down.add(id); this.releaseAt = Infinity; }
  release(id, nowMs) { this.down.delete(id); if (!this.down.size) this.releaseAt = nowMs + this.debounceMs; }
  // leave/cancel while captured: ignored by design (finger drift)
  cancel() {}
  held(nowMs) { return this.down.size > 0 || nowMs < this.releaseAt; }
  step(nowMs, dt) { // ramp 0->1 in ~120ms, decay slower
    const target = this.held(nowMs) ? 1 : 0;
    const rate = target > this.value ? dt / 0.12 : dt / 0.25;
    this.value += Math.max(-rate, Math.min(rate, target - this.value));
    return this.value;
  }
}
export function stepSpeedSmooth(speed, throttle, brake, dt) {
  if (brake) return stepSpeed(speed, { brake: true }, dt);
  if (throttle > 0.02) {
    // continuous engine falloff + drag; soft limit, never decreases held
    const engine = 16.5 * Math.max(0, 1 - Math.pow(speed / 118, 1.6)) * throttle;
    const drag = (0.35 + speed * 0.004) * (1 - throttle * 0.85);
    const next = speed + Math.max(0, engine - drag) * dt;
    return Math.min(MAX_SPEED, Math.max(speed, next)); // monotonic held
  }
  return stepSpeed(speed, { gas: false }, dt);
}
// Simulate held-throttle drive under a frame-time pattern.
// mode 'old': touch flicker releases gas 120ms every 700ms (drift/cancel),
// raw stepSpeed, render dist = interpolated with jittery alpha.
// mode 'new': ThrottleGate ignores flicker, smooth speed, monotonic guard.
export function simulateSurge({ hz = 60, jitter = 0, spikeMs = 0, seconds = 20, mode = 'new', cpuSlow = 1 } = {}) {
  const step = 1 / 60;
  let speed = 0, dist = 0, prevDist = 0, acc = 0, renderDist = 0, lastRender = 0;
  let backward = 0, speedDrops = 0, prevSpeed = 0, reversals = 0, prevDelta = 0;
  const gate = new ThrottleGate(); gate.press(1);
  let seed = 42; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const frames = Math.floor(seconds * hz);
  for (let f = 0; f < frames; f++) {
    let dt = (1 / hz) * cpuSlow;
    if (jitter) dt *= 1 + (rnd() * 2 - 1) * jitter;
    if (spikeMs && f % Math.floor(hz * 2) === 0 && f > 0) dt += spikeMs / 1000;
    dt = Math.min(dt, 0.12);
    const tMs = f * (1000 / hz);
    const flicker = (tMs % 700) < 120; // finger drift cancel window
    acc += dt;
    let guard = 0;
    while (acc >= step && guard++ < 40) {
      prevDist = dist;
      if (mode === 'old') {
        speed = stepSpeed(speed, { gas: !flicker }, step);
      } else {
        if (flicker) gate.cancel(); // ignored
        speed = stepSpeedSmooth(speed, gate.step(tMs, step), false, step);
      }
      if (speed < prevSpeed - 1e-9 && tMs > 500) speedDrops++;
      prevSpeed = speed;
      dist += speed * step;
      acc -= step;
    }
    const alpha = Math.max(0, Math.min(1, acc / step));
    let rd = prevDist + (dist - prevDist) * alpha;
    // V1.6: NO monotonic guard — it froze render dist then leapt (stick-slip surge)
    if (rd < lastRender - 1e-9) backward++;
    const delta = rd - lastRender;
    if (prevDelta > 0 && delta < prevDelta * 0.35 && speed > 30) reversals++;
    prevDelta = delta; lastRender = rd; renderDist = rd;
  }
  return { dist, renderDist, speed, backward, speedDrops, reversals };
}

// V1.6 REAL surge cause (code inspection): cockpit camera + traffic meshes
// used RAW 60Hz physics dist, while player mesh/road used interpolated dist.
// On 90/120Hz phones half the frames had no physics step: camera froze,
// road slid forward, then camera jumped 2x — world surging back/forward.
// Monotonic guard added stick-slip. Fix: EVERYTHING (camera, cockpit,
// traffic, rivals, road) renders from the same interpolated state; rigid
// camera offset; FOV rate-limited speed-only; no accel pitch/pullback.
// This sim measures camera-to-world relative offset oscillation old vs new.
export function simulateRenderSurge({ hz = 120, jitter = 0, spikeMs = 0, seconds = 20, mode = 'new', cpuSlow = 1, latencyMs = 0 } = {}) {
  const step = 1 / 60;
  let speed = 0, dist = 0, prevDist = 0, acc = 0, fov = 78;
  let backward = 0, speedDrops = 0, prevSpeed = 0, lastRender = 0;
  let offsetVar = 0, offsetMean = 0, n = 0, reversals = 0, prevOffDelta = 0, prevOffset = null;
  let fovReversals = 0, prevFovDelta = 0;
  const gate = new ThrottleGate(); gate.press(1);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const frames = Math.floor(seconds * hz);
  for (let f = 0; f < frames; f++) {
    let dt = (1 / hz) * cpuSlow;
    if (jitter) dt *= 1 + (rnd() * 2 - 1) * jitter;
    if (spikeMs && f % Math.floor(hz * 2) === 0 && f > 0) dt += spikeMs / 1000;
    dt = Math.min(dt, 0.12);
    acc += dt; let guard = 0;
    while (acc >= step && guard++ < 8) {
      prevDist = dist;
      speed = stepSpeedSmooth(speed, gate.step(f * 1000 / hz, step), false, step);
      if (speed < prevSpeed - 1e-9 && f > hz / 2) speedDrops++;
      prevSpeed = speed; dist += speed * step; acc -= step;
    }
    if (guard >= 8) acc = Math.min(acc, step); // drop debt, no spiral
    const alpha = Math.max(0, Math.min(1, acc / step));
    const worldDist = prevDist + (dist - prevDist) * alpha; // road/player interpolated
    let camDist;
    if (mode === 'old') {
      camDist = dist; // RAW physics (the bug) + monotonic guard on world
    } else {
      camDist = worldDist; // rigid lock to interpolated car
    }
    const renderDist = mode === 'old' ? Math.max(lastRender, worldDist) : worldDist;
    if (renderDist < lastRender - 1e-9) backward++;
    lastRender = renderDist;
    const offset = camDist - renderDist; // should be constant 0
    if (f > hz * 2) {
      n++; const d = offset - offsetMean; offsetMean += d / n; offsetVar += d * (offset - offsetMean);
      if (prevOffset !== null) {
        const od = offset - prevOffset;
        if (Math.abs(od) > 0.01 && prevOffDelta !== 0 && Math.sign(od) !== Math.sign(prevOffDelta)) reversals++;
        if (Math.abs(od) > 0.01) prevOffDelta = od;
      }
      prevOffset = offset;
    }
    // FOV: old exponential chase of speed+accel noise; new rate-limited speed-only
    const target = 78 + Math.min(1, speed / 112) * 10;
    const nf = mode === 'old' ? fov + (target - fov) * (1 - Math.exp(-1.6 * dt))
      : fov + Math.max(-6 * dt, Math.min(6 * dt, target - fov));
    const fd = nf - fov;
    if (Math.abs(fd) > 1e-4 && prevFovDelta !== 0 && Math.sign(fd) !== Math.sign(prevFovDelta)) fovReversals++;
    if (Math.abs(fd) > 1e-4) prevFovDelta = fd;
    fov = nf;
  }
  return { backward, speedDrops, speed, offsetStd: Math.sqrt(offsetVar / Math.max(1, n)), offsetMean, reversals, fovReversals, latencyMs };
}
