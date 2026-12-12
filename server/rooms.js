import { makeRoomCode, isValidRoomCode, sanitizeName, validatePlayerState } from '../src/logic.js';
import { CONFIG } from '../src/config.js';

export const MAX_PLAYERS = CONFIG.race.maxOnlinePlayers; // 12 humans max; bots fill field to 12
let nextId = 1;

export class RoomManager {
  constructor() { this.rooms = new Map(); }
  createRoom({ name, isPublic = false, environment = 'desert' } = {}) {
    let code = makeRoomCode();
    while (this.rooms.has(code)) code = makeRoomCode();
    const room = {
      code, isPublic: !!isPublic, environment: Object.keys(CONFIG.environments).includes(environment) ? environment : 'desert',
      players: new Map(), state: 'lobby', seed: null, raceLength: CONFIG.race.length, createdAt: Date.now(), hostId: null,
    };
    this.rooms.set(code, room);
    const player = this.#addPlayer(room, name);
    room.hostId = player.id;
    return { room, player };
  }
  #addPlayer(room, name) {
    const player = {
      id: `p${nextId++}`, name: sanitizeName(name), token: `t${nextId}${Math.random().toString(36).slice(2, 10)}`,
      x: 0, dist: 0, speed: 0, crashed: false, finished: false, connected: true,
      lastStateAt: 0, disconnectedAt: null, finishTime: null,
    };
    room.players.set(player.id, player);
    return player;
  }
  joinRoom(code, name) {
    code = String(code || '').toUpperCase();
    if (!isValidRoomCode(code)) return { error: 'Invalid room code' };
    const room = this.rooms.get(code);
    if (!room) return { error: 'Room not found' };
    if (room.state !== 'lobby') return { error: 'Race already started' };
    if ([...room.players.values()].filter((p) => p.connected).length >= MAX_PLAYERS) return { error: 'Room full (12)' };
    return { room, player: this.#addPlayer(room, name) };
  }
  /** Public matchmaking: join an open public lobby with space, else create one. */
  matchmake(name, environment) {
    for (const room of this.rooms.values()) {
      if (room.isPublic && room.state === 'lobby' && room.players.size < MAX_PLAYERS) {
        return { room, player: this.#addPlayer(room, name), created: false };
      }
    }
    const r = this.createRoom({ name, isPublic: true, environment });
    return { ...r, created: true };
  }
  startRace(code, playerId, seed) {
    const room = this.rooms.get(code);
    if (!room) return { error: 'Room not found' };
    if (room.hostId !== playerId) return { error: 'Only host can start' };
    if (room.players.size < 1) return { error: 'No players' };
    room.state = 'racing';
    room.seed = String(seed || `${code}-${Date.now()}`).slice(0, 64);
    room.startedAt = Date.now();
    for (const p of room.players.values()) Object.assign(p, { x: 0, dist: 0, speed: 0, crashed: false, finished: false, finishTime: null });
    return { room };
  }
  /** Authoritative-ish: validate + clamp + rate-limit state updates. */
  updateState(code, playerId, raw, now = Date.now()) {
    const room = this.rooms.get(code);
    if (!room || room.state !== 'racing') return { error: 'Not racing' };
    const player = room.players.get(playerId);
    if (!player) return { error: 'Unknown player' };
    if (now - player.lastStateAt < 45) return { error: 'rate-limited', player, room }; // max ~22 Hz
    const clean = validatePlayerState(raw);
    if (!clean) return { error: 'Invalid state' };
    // Anti-teleport: distance cannot jump implausibly between ticks.
    const dt = Math.max(0.05, (now - (player.lastStateAt || now)) / 1000);
    if (clean.dist - player.dist > 170 * dt + 30) return { error: 'Implausible movement' };
    Object.assign(player, clean);
    player.lastStateAt = now;
    if (clean.finished && !player.finishTime) player.finishTime = (now - room.startedAt) / 1000;
    return { room, player };
  }
  disconnect(code, playerId, now = Date.now()) {
    const room = this.rooms.get(code);
    const player = room?.players.get(playerId);
    if (!player) return;
    player.connected = false;
    player.disconnectedAt = now;
  }
  /** Reconnect within grace window using token. */
  reconnect(code, token, now = Date.now(), graceMs = 30000) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) return { error: 'Room not found' };
    for (const p of room.players.values()) {
      if (p.token === token) {
        if (p.disconnectedAt && now - p.disconnectedAt > graceMs) return { error: 'Reconnect window expired' };
        p.connected = true; p.disconnectedAt = null;
        return { room, player: p };
      }
    }
    return { error: 'Invalid reconnect token' };
  }
  cleanup(now = Date.now()) {
    for (const [code, room] of this.rooms) {
      const anyConnected = [...room.players.values()].some((p) => p.connected);
      if (!anyConnected && now - room.createdAt > 60000) this.rooms.delete(code);
    }
  }
  snapshot(room) {
    return {
      code: room.code, isPublic: room.isPublic, environment: room.environment, state: room.state,
      seed: room.seed, raceLength: room.raceLength, hostId: room.hostId,
      players: [...room.players.values()].map(({ token, ...p }) => p),
    };
  }
}
