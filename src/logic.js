// Shared deterministic race logic: traffic, physics, bots, scoring, validation.
// Used by client, server and tests. Same seed => same traffic for every racer.
import { CONFIG } from './config.js';

export const LANE_COUNT = CONFIG.road.laneCount;
export const LANE_WIDTH = CONFIG.road.laneWidth;
export const LANES = Array.from({length:LANE_COUNT},(_,i)=>(i-(LANE_COUNT-1)/2)*LANE_WIDTH);
export const ROAD_HALF = LANE_COUNT*LANE_WIDTH/2; // 7.2
export const MAX_SPEED = CONFIG.speeds.max; // m/s = 403 km/h ceiling (reel shows ~400 only at full chat)

/**
 * Arcade speed model (m/s). Full gas: 0–200 km/h in ~4 s, ~300 in ~7 s,
 * 400 km/h only after ~14 s of sustained gas. Brake is strong but not
 * instant (~200→100 km/h in ~0.8 s); lifting off coasts down on drag.
 */
export function stepSpeed(speed, { gas = false, brake = false } = {}, dt) {
  const S = CONFIG.speeds;
  let v = clamp(speed, 0, MAX_SPEED);
  if (brake) v -= (S.brake + v * S.brakeSpeedTerm) * dt;
  else if (gas) v += S.accel * Math.max(0, 1 - Math.pow(v / S.accelCurveTop, S.accelCurvePow)) * dt;
  else v -= (S.coast + v * S.coastSpeedTerm) * dt; // coast / engine braking
  return clamp(v, 0, MAX_SPEED);
}

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str ?? 'fast-drive');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mulberry32(seed) {
  let a = (typeof seed === 'string' ? hashSeed(seed) : seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TYPES = [
  { type: 'car', w: 1.9, l: 4.4, weight: 0.62 },
  { type: 'truck', w: 2.5, l: 8.5, weight: 0.23 },
  { type: 'bus', w: 2.5, l: 10.5, weight: 0.15 },
];
function pickType(rng) {
  let r = rng();
  for (const t of TYPES) { if (r < t.weight) return t; r -= t.weight; }
  return TYPES[0];
}

/**
 * Generate traffic for a race. density 0..1 (practice low, hard high).
 * Guarantees at least one free lane in every "wall" row so a clean line exists.
 */
export function generateTraffic(seed, raceLength = 3000, density = 0.55) {
  const rng = mulberry32(seed);
  const vehicles = [];
  let d = CONFIG.traffic.firstRowAt; // first row visible right after GO
  let id = 0;
  let freeLane = 1; // clean line is continuous: free lane moves <=1 lane per row
  while (d < raceLength - 80) {
    const T = CONFIG.traffic;
    const gap = T.gapBase - density * T.gapDensityTerm + rng() * T.gapRandom;
    d += Math.max(T.minGap, gap);
    if (d >= raceLength - 80) break;
    freeLane = clamp(freeLane + (rng() < 0.42 ? (rng() < 0.5 ? -1 : 1) : 0), 0, LANE_COUNT - 1);
    // Easy/practice (density<0.35): single-lane rows only, huge reaction gaps.
    const blockedCount = density < 0.35 ? 1 : density < 0.55 ? (rng() < 0.55 ? 2 : 1) : (rng() < 0.38 ? 3 : 2); // never all 4
    const candidates = LANES.map((_,l)=>l).filter((l) => l !== freeLane);
    for (let i = candidates.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [candidates[i], candidates[j]] = [candidates[j], candidates[i]]; }
    for (let k = 0; k < blockedCount; k++) {
      const lane = candidates[k];
      const t = pickType(rng);
      vehicles.push({
        id: id++, lane, x: LANES[lane] + (rng() - 0.5) * 0.3,
        dist: d + (rng() - 0.5) * 8, type: t.type, w: t.w, l: t.l,
        speed: (density < 0.35 ? 19 : CONFIG.traffic.speedMin) + rng() * (density < 0.35 ? 9 : CONFIG.traffic.speedRange),
        color: Math.floor(rng() * 8), passed: false,
      });
    }
  }
  return vehicles.sort((a, b) => a.dist - b.dist);
}

/** Axis-aligned collision in road space (x lateral, dist along road). One touch = crash. */
export function checkCollision(player, vehicle, shrink = 0.82) {
  const dx = Math.abs(player.x - vehicle.x);
  const dz = Math.abs(player.dist - vehicle.dist);
  return dx < ((player.w + vehicle.w) / 2) * shrink && dz < ((player.l + vehicle.l) / 2) * shrink;
}
export function isNearMiss(player, vehicle) {
  const dx = Math.abs(player.x - vehicle.x);
  const dz = Math.abs(player.dist - vehicle.dist);
  return dz < 3.2 && dx >= ((player.w + vehicle.w) / 2) * 0.82 && dx < ((player.w + vehicle.w) / 2) + 0.9;
}
export function nearMissPoints(speedKmh, gap) {
  const base = Math.round(50 + speedKmh * 0.6);
  return gap < 0.35 ? base * 2 : base; // threading a tiny gap pays double
}

/**
 * Bot gap choice: score each lane by clearance to nearest traffic ahead,
 * prefer lanes near current x (smooth, human-like), return target x.
 */
export function chooseGapLane(botX, botDist, traffic, lookAhead = 130) {
  let best = null;
  for (let lane = 0; lane < LANES.length; lane++) {
    let clearance = lookAhead;
    for (const v of traffic) {
      const ahead = v.dist - botDist;
      if (ahead < -6 || ahead > lookAhead) continue;
      if (Math.abs(v.x - LANES[lane]) < (v.w + 1.9) / 2 + 0.55) clearance = Math.min(clearance, Math.max(0, ahead - v.l / 2));
    }
    const travelCost = Math.abs(LANES[lane] - botX) * 3;
    const score = clearance - travelCost;
    if (!best || score > best.score) best = { lane, x: LANES[lane], clearance, score };
  }
  return best;
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60), t = Math.floor((sec % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${t}`;
}
export function racePosition(playerDist, others) {
  return 1 + others.filter((o) => o.dist > playerDist && !o.crashed).length;
}
export function validatePlayerState(s) {
  if (!s || typeof s !== 'object') return null;
  const num = (v, lo, hi) => (Number.isFinite(+v) ? clamp(+v, lo, hi) : null);
  const x = num(s.x, -12, 12), dist = num(s.dist, 0, 20000), speed = num(s.speed, 0, 160);
  if (x === null || dist === null || speed === null) return null;
  return { x, dist, speed, crashed: !!s.crashed, finished: !!s.finished };
}
export function makeRoomCode(rng = Math.random) {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(rng() * chars.length)];
  return code;
}
export function isValidRoomCode(code) { return /^[A-Z0-9]{6}$/.test(String(code || '').toUpperCase()); }
export function sanitizeName(name) {
  const clean = String(name || 'Driver').replace(/[^\w \-]/g, '').trim().slice(0, 16);
  return clean || 'Driver';
}

/**
 * Bot factory. Deterministic per (seed, index): online clients each simulate
 * the same bot-fill field from the shared race seed (documented in README).
 * @returns {Array<object>} bot racers staggered ahead of the player
 */
export function makeBots(count, difficulty = 'normal', seed = 'bots', startIndex = 0) {
  const skillBase = CONFIG.bots.skill[difficulty] ?? CONFIG.bots.skill.normal;
  const rng = mulberry32(`${seed}-bots`);
  const models = Object.keys(CONFIG.carModels);
  return Array.from({ length: count }, (_, k) => {
    const i = startIndex + k;
    return {
      id: `bot${i}`, name: CONFIG.bots.names[i % CONFIG.bots.names.length], isBot: true,
      x: LANES[i % LANE_COUNT], dist: CONFIG.bots.startDist + Math.floor(i / LANE_COUNT) * CONFIG.bots.startRowGap,
      speed: 0, paceCap: { easy: 56, normal: 94, hard: 110 }[difficulty] ?? 94, skill: skillBase * (0.84 + rng() * 0.32), aggression: rng(), laneBias: (rng() - 0.5) * 1.7,
      targetX: LANES[i % LANE_COUNT], thinkT: rng() * 0.4, crashed: false, finished: false,
      color: CONFIG.carColors[i % CONFIG.carColors.length], model: models[i % models.length],
      w: 1.9, l: 4.4, wobble: rng() * 10, rng: mulberry32(`${seed}-bot${i}`),
    };
  });
}

/**
 * One bot tick: gap-seeking steering with skill-based imperfection (believable,
 * not scripted). Mutates bot; returns 'crashed' | 'finished' | null for events.
 */
export function updateBot(bot, dt, traffic, raceLength, time = 0) {
  if (bot.crashed || bot.finished) {
    bot.speed = Math.max(0, bot.speed - 30 * dt); bot.dist += bot.speed * dt; return null;
  }
  bot.thinkT -= dt;
  if (bot.thinkT <= 0) {
    bot.thinkT = 0.10 + (1 - bot.skill) * 0.22;
    const gap = chooseGapLane(bot.x, bot.dist, traffic, 150 + bot.skill * 90);
    bot.targetX = gap.x + (bot.laneBias || 0) * (gap.clearance > 110 ? 0.7 : 0.08) + (bot.rng() - 0.5) * (1 - bot.skill) * 0.7;
    bot.clearance = gap.clearance;
  }
  const B = CONFIG.bots;
  let target = Math.min(bot.paceCap ?? 110, B.maxSpeedBase + bot.skill * B.maxSpeedSkillTerm + bot.aggression * B.maxSpeedAggressionTerm);
  if (bot.clearance !== undefined && bot.clearance < 95) target = Math.min(target, 13 + bot.clearance * 0.92);
  // Pack racing: rubber-band gently toward the field (passed via bot.packDist),
  // plus believable mistakes — brief lifts / late lines scaled by (1-skill).
  if (Number.isFinite(bot.packDist)) {
    const gap = bot.packDist - bot.dist;
    target += clamp(gap * 0.045, -7, 9) * (0.5 + bot.aggression * 0.5);
  }
  bot.mistakeT = (bot.mistakeT ?? 4) - dt;
  if (bot.mistakeT <= 0) {
    bot.mistakeT = 3 + bot.rng() * 7;
    if (bot.rng() < (1 - bot.skill) * 0.85) { bot.liftT = 0.5 + bot.rng() * 0.9; bot.targetX += (bot.rng() - 0.5) * 0.8; }
  }
  if (bot.liftT > 0) { bot.liftT -= dt; target *= 0.78; }
  bot.speed += clamp(target - bot.speed, -B.brake * dt, (B.accelBase + bot.skill * B.accelSkillTerm) * dt);
  const steerRate = 7.5 + bot.skill * 6.5;
  bot.x += clamp(bot.targetX - bot.x, -steerRate * dt, steerRate * dt);
  bot.x += Math.sin(time * 1.7 + bot.wobble) * 0.12 * dt;
  bot.x = clamp(bot.x, -ROAD_HALF, ROAD_HALF);
  bot.dist += bot.speed * dt;
  for (const v of traffic) {
    if (Math.abs(v.dist - bot.dist) > 9) continue;
    if (checkCollision(bot, v, 0.78)) { bot.crashed = true; bot.speed *= 0.25; return 'crashed'; }
  }
  if (bot.dist >= raceLength) { bot.finished = true; bot.finishTime = time; return 'finished'; }
  return null;
}
