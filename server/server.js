import express from 'express';
import { WebSocketServer } from 'ws';
import http from 'node:http';
import { RoomManager } from './rooms.js';

const PORT = process.env.PORT || 8787;
const app = express();
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  next();
});
const rooms = new RoomManager();
app.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.rooms.size, uptime: process.uptime() }));
app.get('/', (req, res) => res.json({ service: 'quick-drive-server', health: '/health', ws: 'connect via WebSocket' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 4096 });
const clients = new Map(); // ws -> {code, playerId}

function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(room, obj, exceptWs = null) {
  for (const [ws, meta] of clients) if (meta.code === room.code && ws !== exceptWs) send(ws, obj);
}
function lobbyUpdate(room) { broadcast(room, { type: 'lobby', room: rooms.snapshot(room) }); }

setInterval(() => rooms.cleanup(), 30000).unref?.();

wss.on('connection', (ws) => {
  let msgCount = 0, windowStart = Date.now();
  ws.on('message', (data) => {
    const now = Date.now();
    if (now - windowStart > 1000) { windowStart = now; msgCount = 0; }
    if (++msgCount > 40) { send(ws, { type: 'error', message: 'Rate limit exceeded' }); return; }
    let msg;
    try { msg = JSON.parse(String(data)); } catch { send(ws, { type: 'error', message: 'Bad JSON' }); return; }
    const meta = clients.get(ws) || {};

    const joinOk = (room, player) => {
      clients.set(ws, { code: room.code, playerId: player.id });
      send(ws, { type: 'joined', code: room.code, playerId: player.id, token: player.token, isHost: room.hostId === player.id, room: rooms.snapshot(room) });
      lobbyUpdate(room);
    };

    switch (msg.type) {
      case 'create': { const { room, player } = rooms.createRoom(msg); joinOk(room, player); break; }
      case 'join': { const r = rooms.joinRoom(msg.code, msg.name); r.error ? send(ws, { type: 'error', message: r.error }) : joinOk(r.room, r.player); break; }
      case 'matchmake': { const r = rooms.matchmake(msg.name, msg.environment); joinOk(r.room, r.player); break; }
      case 'reconnect': { const r = rooms.reconnect(msg.code, msg.token); r.error ? send(ws, { type: 'error', message: r.error }) : joinOk(r.room, r.player); break; }
      case 'start': {
        const r = rooms.startRace(meta.code, meta.playerId, msg.seed);
        if (r.error) send(ws, { type: 'error', message: r.error });
        else broadcast(r.room, { type: 'race-start', seed: r.room.seed, environment: r.room.environment, raceLength: r.room.raceLength, room: rooms.snapshot(r.room) });
        break;
      }
      case 'state': {
        const r = rooms.updateState(meta.code, meta.playerId, msg.state);
        if (!r.error && r.room) broadcast(r.room, { type: 'player-state', playerId: meta.playerId, state: { x: r.player.x, dist: r.player.dist, speed: r.player.speed, crashed: r.player.crashed, finished: r.player.finished, name: r.player.name } }, ws);
        break;
      }
      case 'ping': send(ws, { type: 'pong', t: msg.t }); break;
      default: send(ws, { type: 'error', message: 'Unknown message type' });
    }
  });
  ws.on('close', () => {
    const meta = clients.get(ws);
    if (meta) {
      rooms.disconnect(meta.code, meta.playerId);
      const room = rooms.rooms.get(meta.code);
      if (room) lobbyUpdate(room);
      clients.delete(ws);
    }
  });
});

server.listen(PORT, () => console.log(`[quick-drive] server on :${PORT} health=/health`));
