// Wheel spin math (V1.5). Root causes of tyre shake found by measurement:
// 1) brake caliper was INSIDE the spinning group -> orbited the hub each rev.
// 2) spin advanced by raw speed/radius with variable frame dt: at 400 km/h
//    that is ~290 rad/s, so spokes alias (wagon-wheel) and appear to jitter
//    backwards/forwards frame to frame.
// 3) angle accumulated unbounded -> float precision loss over a race.
// 4) menu/garage wheels spun while the car was stationary (sway orbit),
//    reading as vibration against the static body.
// Fix: continuous spin from distance/radius, visual rate capped with a
// blurred-disc crossfade above the cap, angle wrapped to [0, 2PI).
export const WHEEL_VISUAL_CAP = 26; // rad/s ~ readable spokes at 60fps
export function visualSpinRate(speed, radius = 0.38) {
  const raw = speed / Math.max(0.1, radius);
  // Soft cap: approaches cap asymptotically, never reverses, monotonic.
  return WHEEL_VISUAL_CAP * Math.tanh(raw / WHEEL_VISUAL_CAP);
}
export function blurAmount(speed, radius = 0.38) {
  const raw = Math.abs(speed) / Math.max(0.1, radius);
  return Math.min(1, Math.max(0, (raw - WHEEL_VISUAL_CAP) / 60));
}
export function stepWheelAngle(angle, speed, dt, radius = 0.38) {
  const next = angle - visualSpinRate(speed, radius) * dt;
  const twoPi = Math.PI * 2;
  return ((next % twoPi) + twoPi) % twoPi;
}
// Apply to a vehicle group built by vehicles.js / GLB loader:
// userData.wheels = spin nodes, userData.wheelBlur = blur discs (optional)
export function spinWheels(mesh, speed, dt) {
  const wheels = mesh?.userData?.wheels || [];
  for (const w of wheels) {
    w.rotation.x = stepWheelAngle(w.rotation.x, speed, dt, w.userData.radius || 0.38);
  }
  const blur = blurAmount(speed);
  for (const d of mesh?.userData?.wheelBlur || []) {
    d.visible = blur > 0.02;
    if (d.material) d.material.opacity = blur * 0.55;
  }
}
export function simulateWheels(seconds = 10, speedAt = () => 80, dt = 1 / 60) {
  let angle = 0, prevRate = 0, maxRateJump = 0, maxStep = 0;
  for (let t = 0; t < seconds; t += dt) {
    const rate = visualSpinRate(speedAt(t));
    maxRateJump = Math.max(maxRateJump, Math.abs(rate - prevRate));
    const next = stepWheelAngle(angle, speedAt(t), dt);
    let d = Math.abs(next - angle); if (d > Math.PI) d = Math.PI * 2 - d;
    maxStep = Math.max(maxStep, d);
    angle = next; prevRate = rate;
  }
  return { angle, maxRateJump, maxStep, cappedRate: visualSpinRate(112) };
}
