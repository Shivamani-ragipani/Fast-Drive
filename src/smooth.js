// Steering model V1.6. Old: ramp 3.2/s (312ms to full) + omega 7.5 spring +
// lateral ~6 m/s => lane change >0.7s, felt slower at speed.
// New: ramp ~105ms, critically damped omega 14 (arcade), lateral speed
// scales UP with road speed => 3.6m lane change 0.35-0.5s at 60-300+ km/h.
import { CONFIG } from './config.js';
export const clampS = (v, a, b) => Math.max(a, Math.min(b, v));
export function rampSteer(cmd, target, dt, preset = CONFIG.handling.arcade) {
  const rate = (Math.abs(target) > Math.abs(cmd) ? preset.rampUp : preset.rampDown) * dt;
  return cmd + clampS(target - cmd, -rate, rate);
}
export function stepSteerSpring(s, dt, omega = CONFIG.handling.arcade.omega) {
  const acc = omega * omega * (s.cmd - s.steer) - 2 * omega * s.vel;
  s.vel += acc * dt; s.steer += s.vel * dt; return s;
}
export function lateralSpeed(speed, preset = CONFIG.handling.arcade, sens = 1) {
  return Math.min(preset.latMax, preset.latBase + Math.max(0, speed) * preset.latPerSpeed) * sens;
}
export function stepSteering(p, inputSteer, speed, dt, preset = CONFIG.handling.arcade, sens = 1) {
  const curved = Math.sign(inputSteer) * Math.pow(Math.abs(inputSteer), preset.curve);
  p._cmd = rampSteer(p._cmd || 0, curved, dt, preset);
  const s = stepSteerSpring({ steer: p.steer || 0, vel: p._steerVel || 0, cmd: p._cmd }, dt, preset.omega);
  p.steer = s.steer; p._steerVel = s.vel;
  return p.steer * lateralSpeed(speed, preset, sens);
}
export function laneChangeTime(speed, presetName = 'arcade', laneWidth = CONFIG.road.laneWidth) {
  const preset = CONFIG.handling[presetName] || CONFIG.handling.arcade;
  const p = { steer: 0, _cmd: 0, _steerVel: 0 }; const dt = 1 / 240; let x = 0;
  for (let t = 0; t < 3; t += dt) { x += stepSteering(p, 1, speed, dt, preset) * dt; if (x >= laneWidth) return t + dt; }
  return Infinity;
}
export function simulateDrive(seconds = 10, steerAt = () => 0, dt = 1 / 120, speed = 80) {
  const p = { steer: 0, _cmd: 0, _steerVel: 0 };
  let x = 0, prevVx = 0, maxJerk = 0, maxSteerRate = 0, prevSteer = 0;
  for (let t = 0; t < seconds; t += dt) {
    const vx = stepSteering(p, steerAt(t), speed, dt);
    x += vx * dt;
    maxJerk = Math.max(maxJerk, Math.abs(vx - prevVx) / dt);
    maxSteerRate = Math.max(maxSteerRate, Math.abs(p.steer - prevSteer) / dt);
    prevVx = vx; prevSteer = p.steer;
  }
  return { x, maxJerk, maxSteerRate, finalSteer: p.steer };
}
