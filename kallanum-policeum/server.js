import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { randomInt, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Room } from './shared/engine.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOMS = 500;
// Helps players' browsers find each other for voice chat. Add a TURN relay through the
// ICE_SERVERS environment variable so strict mobile networks work too (see README).
let ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
if (process.env.ICE_SERVERS) {
  try {
    const parsed = JSON.parse(process.env.ICE_SERVERS);
    if (!Array.isArray(parsed)) throw new Error('it must be a list');
    ICE = parsed;
  } catch (e) { console.error(`ICE_SERVERS ignored: ${e.message}`); }
}
const EMPTY_ROOM_MS = 3 * 60_000;

// ---------- static files ----------
const MOUNTS = [
  ['/vendor/three/', 'node_modules/three/build/'],
  ['/vendor/fonts/', 'node_modules/@fontsource/'],
  ['/shared/', 'shared/'],
  ['/', 'public/'],
];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json',
};

const server = http.createServer(async (req, res) => {
  const reply = (status, type, body, cache = 'no-cache') => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  try {
    if (!['GET', 'HEAD'].includes(req.method)) return reply(405, 'text/plain', 'Method not allowed');
    const url = new URL(req.url, 'http://x');
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === '/healthz') return reply(200, 'text/plain', 'ok');
    if (pathname === '/qr.svg') {
      const code = url.searchParams.get('room') ?? '';
      if (!/^\d{4}$/.test(code)) return reply(400, 'text/plain', 'Bad room code');
      const proto = String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0];
      const svg = await QRCode.toString(`${proto}://${req.headers.host}/?room=${code}`, { type: 'svg', margin: 1 });
      return reply(200, TYPES['.svg'], svg);
    }
    const [prefix, dir] = MOUNTS.find(([p]) => pathname.startsWith(p));
    const base = path.join(ROOT, dir);
    const file = path.join(base, pathname === '/' ? 'index.html' : pathname.slice(prefix.length));
    const type = TYPES[path.extname(file)];
    if (!file.startsWith(base) || !type) return reply(404, 'text/plain', 'Not found');
    const body = await readFile(file);
    reply(200, type, body, prefix.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache');
  } catch (e) {
    if (e instanceof URIError || ['ENOENT', 'EISDIR', 'ERR_INVALID_ARG_VALUE', 'ERR_INVALID_URL'].includes(e.code)) return reply(404, 'text/plain', 'Not found');
    console.error(e);
    reply(500, 'text/plain', 'Server error');
  }
});

// ---------- rooms ----------
const rooms = new Map(); // code -> { room, sockets: Map<playerId, ws>, emptySince }

function createRoom() {
  if (rooms.size >= MAX_ROOMS) return null;
  let code;
  do code = String(randomInt(1000, 10000)); while (rooms.has(code));
  const sockets = new Map();
  const room = new Room({
    code,
    send: (id, msg) => {
      const ws = sockets.get(id);
      if (!ws || ws.readyState !== ws.OPEN) return;
      if (msg.t === 'h' && ws.bufferedAmount > 30_000) return; // slow connection: skip a frame, never pile up
      ws.send(JSON.stringify(msg));
      if (msg.t === 'kicked') { ws.seat = null; sockets.delete(id); voiceOff(entry, id); }
    },
  });
  const entry = { room, sockets, voice: new Map(), emptySince: 0 };
  rooms.set(code, entry);
  return entry;
}

setInterval(() => {
  for (const [code, e] of rooms) {
    if (e.room.humansOnline()) e.emptySince = 0;
    else if (!e.emptySince) e.emptySince = Date.now();
    else if (Date.now() - e.emptySince > EMPTY_ROOM_MS) { rooms.delete(code); continue; }
    try { e.room.tick(); } catch (err) { console.error(`room ${code}`, err); }
  }
}, 100);

// ---------- voice chat ----------
// The server only keeps the list of who is in voice and passes connection details along. No audio comes here.
let voiceSid = 0;
const tell = (ws, msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };
const voiceList = (entry) => ({ t: 'voice', peers: [...entry.voice].map(([id, v]) => ({ id, ...v })) });
function voiceSync(entry) { const m = voiceList(entry); for (const ws of entry.sockets.values()) tell(ws, m); }
function voiceOff(entry, id) { if (entry.voice.delete(id)) voiceSync(entry); }
function onVoice({ entry, id }, m) {
  if (m.t === 'voice') {
    if (m.on !== true) return voiceOff(entry, id);
    entry.voice.set(id, { sid: ++voiceSid, mic: m.mic === true });
    voiceSync(entry);
  } else if (m.t === 'mic') {
    const v = entry.voice.get(id);
    if (v) { v.mic = m.on === true; voiceSync(entry); }
  } else if (entry.voice.has(id) && entry.voice.get(m.to)?.sid === m.sid) {
    tell(entry.sockets.get(m.to), { t: 'rtc', from: id, data: m.data });
  }
}

// ---------- sockets ----------
const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 16384,
  verifyClient: ({ origin, req }) => {
    if (!origin) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  },
});

function sit(ws, entry, player) {
  entry.voice.delete(player.id); // a returning player joins voice again from a clean start
  const old = entry.sockets.get(player.id);
  if (old && old !== ws) { old.seat = null; old.close(4000, 'replaced'); }
  entry.sockets.set(player.id, ws);
  ws.seat = { entry, id: player.id };
  ws.send(JSON.stringify({ t: 'joined', code: entry.room.code, token: player.token, id: player.id, ice: ICE }));
  entry.room.setConnected(player.id, true);
  voiceSync(entry);
}

function leave(ws) {
  if (!ws.seat) return;
  const { entry, id } = ws.seat;
  ws.seat = null;
  entry.sockets.delete(id);
  voiceOff(entry, id);
  entry.room.removePlayer(id);
}

wss.on('connection', (ws) => {
  ws.alive = true;
  ws.budget = 30;
  ws.rtcBudget = 800;
  ws.moveBudget = 40;
  ws.badCodes = 0;
  const fail = (error) => ws.send(JSON.stringify({ t: 'error', error }));
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (data) => {
    if (ws.budget <= 0 && ws.rtcBudget <= 0 && ws.moveBudget <= 0) return;
    let m;
    try { m = JSON.parse(data); } catch { ws.budget--; return; }
    if (!m || typeof m !== 'object') return;
    // Connecting 14 voices takes a burst of small messages, so they have their own allowance.
    if (m.t === 'rtc') { if (--ws.rtcBudget >= 0 && ws.seat) onVoice(ws.seat, m); return; }
    if (m.t === 'mv') { if (--ws.moveBudget >= 0 && ws.seat) ws.seat.entry.room.handle(ws.seat.id, m); return; }
    if (--ws.budget < 0) return;
    if (m.t === 'voice' || m.t === 'mic') { if (ws.seat) onVoice(ws.seat, m); return; }
    if (m.t === 'create') {
      leave(ws);
      const entry = createRoom();
      if (!entry) return fail('busy');
      sit(ws, entry, entry.room.addPlayer({ name: m.name, token: randomUUID() }).player);
    } else if (m.t === 'join' || m.t === 'rejoin') {
      const entry = rooms.get(String(m.code));
      if (!entry) {
        if (++ws.badCodes > 15) return ws.close(4001, 'too many attempts'); // slows down code guessing
        return fail(m.t === 'join' ? 'noroom' : 'expired');
      }
      if (m.t === 'rejoin') {
        const p = entry.room.players.find((x) => x.token && x.token === m.token && !x.left);
        return p ? sit(ws, entry, p) : fail('expired');
      }
      leave(ws);
      const { player, error } = entry.room.addPlayer({ name: m.name, token: randomUUID() });
      if (error) return fail(error);
      sit(ws, entry, player);
    } else if (m.t === 'leave') leave(ws);
    else if (ws.seat) ws.seat.entry.room.handle(ws.seat.id, m);
  });
  ws.on('close', () => {
    if (!ws.seat) return;
    const { entry, id } = ws.seat;
    entry.sockets.delete(id);
    voiceOff(entry, id);
    entry.room.setConnected(id, false);
  });
});

setInterval(() => { for (const ws of wss.clients) { ws.budget = Math.min(30, ws.budget + 10); ws.rtcBudget = Math.min(800, ws.rtcBudget + 60); ws.moveBudget = Math.min(40, ws.moveBudget + 20); } }, 1000);
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 20_000);

server.listen(PORT, () => {
  console.log(`Game running at http://localhost:${PORT}`);
  for (const list of Object.values(networkInterfaces())) for (const i of list)
    if (i.family === 'IPv4' && !i.internal) console.log(`Phones on the same Wi-Fi: http://${i.address}:${PORT}`);
});
