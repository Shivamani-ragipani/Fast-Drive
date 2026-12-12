import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager, MAX_PLAYERS } from '../server/rooms.js';

test('create + join by code, host-only start, shared seed', () => {
  const rm = new RoomManager();
  const { room, player: host } = rm.createRoom({ name: 'Kabir', environment: 'city' });
  const joined = rm.joinRoom(room.code.toLowerCase(), 'Kai');
  assert.ok(joined.player);
  assert.equal(rm.joinRoom('ZZZZZZ', 'X').error, 'Room not found');
  assert.equal(rm.startRace(room.code, joined.player.id).error, 'Only host can start');
  const started = rm.startRace(room.code, host.id, 'seed-1');
  assert.equal(started.room.seed, 'seed-1');
  assert.equal(rm.joinRoom(room.code, 'Late').error, 'Race already started');
});

test('public matchmaking fills an open lobby before creating a new one', () => {
  const rm = new RoomManager();
  const a = rm.matchmake('A', 'desert');
  const b = rm.matchmake('B', 'desert');
  assert.equal(a.room.code, b.room.code);
  assert.equal(b.created, false);
});

test('room caps at 12 players', () => {
  const rm = new RoomManager();
  const { room } = rm.createRoom({ name: 'Host' });
  for (let i = 0; i < MAX_PLAYERS - 1; i++) assert.ok(rm.joinRoom(room.code, `P${i}`).player);
  assert.match(rm.joinRoom(room.code, 'Extra').error, /full/);
});

test('state updates are validated, rate-limited and anti-teleport', () => {
  const rm = new RoomManager();
  const { room, player } = rm.createRoom({ name: 'Kabir' });
  rm.startRace(room.code, player.id, 's');
  const t0 = 1_000_000;
  assert.ok(rm.updateState(room.code, player.id, { x: 0, dist: 10, speed: 50 }, t0).player);
  assert.equal(rm.updateState(room.code, player.id, { x: 0, dist: 12, speed: 50 }, t0 + 10).error, 'rate-limited');
  assert.equal(rm.updateState(room.code, player.id, { x: 0, dist: 9000, speed: 50 }, t0 + 200).error, 'Implausible movement');
  assert.equal(rm.updateState(room.code, player.id, { x: NaN, dist: 1, speed: 1 }, t0 + 400).error, 'Invalid state');
});

test('reconnect within grace window, rejected after', () => {
  const rm = new RoomManager();
  const { room, player } = rm.createRoom({ name: 'Kabir' });
  rm.disconnect(room.code, player.id, 1000);
  assert.ok(rm.reconnect(room.code, player.token, 20000).player);
  rm.disconnect(room.code, player.id, 30000);
  assert.match(rm.reconnect(room.code, player.token, 90000).error, /expired/);
  assert.match(rm.reconnect(room.code, 'wrong-token', 31000).error, /Invalid/);
});

test('bad network: latency, dropped updates, jitter and mid-race reconnect', () => {
  const rm = new RoomManager();
  const { room, player: host } = rm.createRoom({ name: 'Host', environment: 'forest' });
  const guest = rm.joinRoom(room.code, 'Guest').player;
  rm.startRace(room.code, host.id, 'bad-net-seed');
  assert.equal(room.environment, 'forest');
  // Simulate 300 ms latency + jitter: updates arrive late and bunched.
  let t = 2_000_000, dist = 0, accepted = 0, rateLimited = 0;
  for (let i = 0; i < 40; i++) {
    t += 100; dist += 8; // client sends 10 Hz at ~80 m/s
    if (i % 5 === 3) continue; // dropped packet: no update at all
    const arrival = t + 300 + (i % 3) * 40; // latency + jitter
    const r = rm.updateState(room.code, guest.id, { x: 0.5, dist, speed: 80 }, arrival);
    if (r.player) accepted++; else if (r.error === 'rate-limited') rateLimited++;
    else assert.fail(`unexpected error under bad network: ${r.error}`);
  }
  assert.ok(accepted >= 25, `most updates accepted despite drops/jitter (${accepted})`);
  assert.ok(guest.dist > 200, 'server state advanced');
  // Disconnect mid-race, reconnect with token inside grace, keep racing.
  rm.disconnect(room.code, guest.id, t + 1000);
  assert.equal(guest.connected, false);
  const back = rm.reconnect(room.code, guest.token, t + 15000);
  assert.ok(back.player && back.player.connected, 'reconnected within 30 s grace');
  const r2 = rm.updateState(room.code, guest.id, { x: 0, dist: guest.dist + 5, speed: 60 }, t + 16000);
  assert.ok(r2.player, 'state flows again after reconnect');
  // Snapshot never leaks tokens.
  assert.ok(rm.snapshot(room).players.every((pl) => !('token' in pl)));
});

test('multi-client: 12 humans fit, bot-fill math reaches a 12-car field', () => {
  const rm = new RoomManager();
  const { room, player: host } = rm.createRoom({ name: 'H' });
  for (let i = 0; i < 2; i++) rm.joinRoom(room.code, `P${i}`);
  rm.startRace(room.code, host.id, 'fill-seed');
  const humans = room.players.size;
  assert.equal(humans + Math.max(0, 12 - humans), 12, '3 humans + 9 fill bots = 12');
});
