import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTraffic, checkCollision, isNearMiss, nearMissPoints, chooseGapLane, validatePlayerState, makeRoomCode, isValidRoomCode, sanitizeName, LANES, MAX_SPEED, stepSpeed, makeBots, updateBot, racePosition } from '../src/logic.js';

test('seeded traffic is deterministic (same seed = same traffic for all 12 racers)', () => {
  const a = generateTraffic('race-42', 3000, 0.58);
  const b = generateTraffic('race-42', 3000, 0.58);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, generateTraffic('race-43', 3000, 0.58));
  assert.ok(a.length > 40);
});

test('traffic never blocks all 4 lanes at one row (clean line always exists)', () => {
  const traffic = generateTraffic('walls', 5000, 0.9);
  const rows = new Map();
  for (const v of traffic) {
    const key = Math.round(v.dist / 18);
    if (!rows.has(key)) rows.set(key, new Set());
    rows.get(key).add(v.lane);
  }
  for (const lanes of rows.values()) assert.ok(lanes.size <= 3, 'row blocks all lanes');
  for (const v of traffic) assert.ok(LANES.includes(LANES[v.lane]));
});

test('one touch = crash; clear gap = no crash', () => {
  const player = { x: 0, dist: 100, w: 1.9, l: 4.4 };
  assert.equal(checkCollision(player, { x: 0.4, dist: 102, w: 1.9, l: 4.4 }), true);
  assert.equal(checkCollision(player, { x: 3.6, dist: 100, w: 1.9, l: 4.4 }), false);
  assert.equal(checkCollision(player, { x: 0, dist: 130, w: 2.5, l: 10.5 }), false);
});

test('near miss detection and scoring reward speed and tiny gaps', () => {
  const player = { x: 0, dist: 100, w: 1.9, l: 4.4 };
  assert.equal(isNearMiss(player, { x: 2.2, dist: 101, w: 1.9, l: 4.4 }), true);
  assert.equal(isNearMiss(player, { x: 3.6, dist: 101, w: 1.9, l: 4.4 }), false);
  assert.ok(nearMissPoints(400, 0.2) > nearMissPoints(400, 0.8));
  assert.ok(nearMissPoints(400, 0.8) > nearMissPoints(120, 0.8));
});

test('bot chooses the free gap lane', () => {
  const traffic = [
    { x: -5.4, dist: 160, w: 1.9, l: 4.4 }, { x: -1.8, dist: 162, w: 2.5, l: 8.5 }, { x: 1.8, dist: 161, w: 1.9, l: 4.4 },
  ];
  const gap = chooseGapLane(0, 100, traffic, 130);
  assert.equal(gap.x, 5.4);
});

test('state validation clamps and rejects garbage', () => {
  assert.deepEqual(validatePlayerState({ x: 99, dist: 500, speed: 80 }), { x: 12, dist: 500, speed: 80, crashed: false, finished: false });
  assert.equal(validatePlayerState({ x: 'fast', dist: 1, speed: 1 }), null);
  assert.equal(validatePlayerState(null), null);
});

test('room codes and names', () => {
  const code = makeRoomCode(() => 0.5);
  assert.ok(isValidRoomCode(code));
  assert.equal(isValidRoomCode('nope!'), false);
  assert.equal(sanitizeName('<script>Kabir!!</script>'), 'scriptKabirscrip');
  assert.equal(sanitizeName(''), 'Driver');
});

test('speed model: 0-200 km/h in ~4 s, 400 only after sustained gas, brake bites', () => {
  const run = (input, seconds, v0 = 0) => {
    let v = v0;
    for (let t = 0; t < seconds; t += 1 / 60) v = stepSpeed(v, input, 1 / 60);
    return v * 3.6;
  };
  const at4 = run({ gas: true }, 4);
  assert.ok(at4 > 185 && at4 < 225, `0-200 in ~4s, got ${at4.toFixed(0)} km/h at 4s`);
  assert.ok(run({ gas: true }, 3.2) < 200, 'not at 447 km/h by 3.2 s');
  assert.ok(run({ gas: true }, 8) < 360, 'still building at 8 s');
  const at16 = run({ gas: true }, 16);
  assert.ok(at16 > 390 && at16 <= MAX_SPEED * 3.6 + 1, `top ~400 after sustained gas, got ${at16.toFixed(0)}`);
  assert.ok(run({ brake: true }, 0.8, 200 / 3.6) < 115, 'brake: 200->~100 km/h in 0.8 s');
  assert.ok(run({}, 2, 200 / 3.6) > 150, 'coast-down is gentle, not a brake');
  assert.equal(stepSpeed(0, { brake: true }, 1), 0);
});

test('first traffic is visible ahead early (first row within ~130 m)', () => {
  for (const density of [0.28, 0.58, 0.74]) {
    const traffic = generateTraffic('early-check', 3000, density);
    assert.ok(traffic[0].dist < 135, `density ${density}: first vehicle at ${traffic[0].dist.toFixed(0)} m`);
    assert.ok(traffic[0].dist > 55, 'but not on top of the start line');
  }
});

test('bots: deterministic field, drive forward, seek gaps, can finish', () => {
  const a = makeBots(11, 'normal', 'race-7');
  const b = makeBots(11, 'normal', 'race-7');
  assert.deepEqual(a.map((x) => [x.name, x.dist, x.skill]), b.map((x) => [x.name, x.dist, x.skill]));
  assert.ok(a.every((x) => x.dist >= 16), 'rivals staggered ahead, visible early');
  // Empty road: bot accelerates and covers ground; hard bots faster than easy
  const runBot = (diff) => {
    const bot = makeBots(1, diff, 'solo')[0];
    for (let t = 0; t < 20; t += 1 / 30) updateBot(bot, 1 / 30, [], 3000, t);
    return bot;
  };
  assert.ok(runBot('normal').dist > 900, 'bot actually races');
  assert.ok(runBot('hard').speed > runBot('easy').speed, 'difficulty changes pace');
  // Wall of traffic in bot lane, free lane beside: bot steers toward the gap
  const bot = makeBots(1, 'hard', 'gap')[0];
  bot.x = 0; bot.dist = 0; bot.speed = 40;
  const traffic = [{ x: 0, dist: 90, w: 2.5, l: 8.5, speed: 15 }, { x: -3.6, dist: 92, w: 2.5, l: 8.5, speed: 15 }];
  for (let t = 0; t < 1.2; t += 1 / 30) updateBot(bot, 1 / 30, traffic, 3000, t);
  assert.ok(bot.x > 1.2, `bot steered to free lane, x=${bot.x.toFixed(2)}`);
});

test('bot crash = elimination (stops racing, position logic ignores crashed)', () => {
  const bot = makeBots(1, 'easy', 'crash')[0];
  bot.x = 0; bot.dist = 100; bot.speed = 60; bot.thinkT = 99; bot.targetX = 0; bot.clearance = 999;
  const ev = updateBot(bot, 1 / 30, [{ x: 0.2, dist: 101, w: 2.5, l: 10.5, speed: 10 }], 3000, 5);
  assert.equal(ev, 'crashed');
  assert.equal(bot.crashed, true);
  const d0 = bot.dist;
  for (let t = 0; t < 60; t++) updateBot(bot, 1 / 30, [], 3000, t);
  assert.ok(bot.speed === 0 && bot.dist - d0 < 30, 'crashed bot rolls to a stop');
  assert.equal(racePosition(500, [{ dist: 900, crashed: true }, { dist: 600, crashed: false }]), 2);
});

test('easy traffic is genuinely sparse: single-lane rows, big gaps', () => {
  const easy = generateTraffic('diff-check', 3000, 0.24);
  const hard = generateTraffic('diff-check', 3000, 0.74);
  assert.ok(easy.length < hard.length * 0.62, `easy ${easy.length} vs hard ${hard.length}`);
  for (let i = 1; i < easy.length; i++) {
    assert.ok(easy[i].dist - easy[i - 1].dist > 30, 'easy rows keep reaction gaps');
  }
  const avgGap = (t) => t[t.length - 1].dist / t.length;
  assert.ok(avgGap(easy) > avgGap(hard) * 1.7);
});

test('easy bots are slower than hard bots', () => {
  const run = (diff) => {
    const bots = makeBots(11, diff, 'pace');
    const traffic = generateTraffic('pace', 3000, 0.24); // same road: pace cap is what differs
    for (let t = 0; t < 30; t += 1 / 30) for (const b of bots) updateBot(b, 1 / 30, traffic, 3000, t);
    return bots.reduce((a, b) => a + b.dist, 0) / bots.length;
  };
  assert.ok(run('easy') < run('hard') * 0.88, 'easy field must be beatable');
});
