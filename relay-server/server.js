import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';

const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
const token = Buffer.from(process.env.RELAY_TOKEN || '');
const waveTimeoutMs = 1000;
const effectDurationMs = 5000;
const floors = new Map();
let wasWavingTogether = false;
let effectEndsAt = 0;

const server = createServer((request, response) => {
  response.writeHead(request.method === 'GET' && request.url === '/' ? 200 : 404);
  response.end();
});
const sockets = new WebSocketServer({ server, path: '/sync', maxPayload: 512 });

function checkWaves(now) {
  const wavingTogether = ['1', '3'].every((floor) => (floors.get(floor)?.waveUntil ?? 0) > now);
  if (wavingTogether && !wasWavingTogether && now >= effectEndsAt) {
    effectEndsAt = now + effectDurationMs;
    for (const { socket } of floors.values()) {
      if (socket.readyState === WebSocket.OPEN) socket.send('{"type":"winter"}');
    }
  }
  wasWavingTogether = wavingTogether;
}

sockets.on('connection', (socket) => {
  let floor;
  let alive = true;
  const joinTimeout = setTimeout(() => socket.close(1008, 'Join required'), 5000);
  socket.on('error', () => socket.terminate());
  socket.on('pong', () => { alive = true; });
  const heartbeat = setInterval(() => {
    if (!alive) {
      socket.terminate();
      return;
    }
    alive = false;
    if (socket.readyState === WebSocket.OPEN) socket.ping();
  }, 15000);

  socket.on('message', (data, binary) => {
    if (binary) return;
    let message;
    try {
      message = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;

    if (!floor) {
      const supplied = Buffer.from(typeof message.token === 'string' ? message.token : '');
      const authorized = token.length === 0 ||
        (supplied.length === token.length && timingSafeEqual(supplied, token));
      if (!authorized || message.type !== 'join' || !['1', '3'].includes(message.floor)) {
        socket.close(1008, 'Invalid floor or token');
        return;
      }
      if (floors.has(message.floor)) {
        socket.close(1013, 'Floor already connected');
        return;
      }
      floor = message.floor;
      floors.set(floor, { socket, waveUntil: 0 });
      clearTimeout(joinTimeout);
      socket.send('{"type":"joined"}');
      return;
    }

    if (message.type === 'wave' && typeof message.active === 'boolean') {
      const now = performance.now();
      checkWaves(now);
      floors.get(floor).waveUntil = message.active ? now + waveTimeoutMs : 0;
      checkWaves(now);
    }
  });

  socket.on('close', () => {
    clearTimeout(joinTimeout);
    clearInterval(heartbeat);
    if (floor) {
      floors.delete(floor);
      checkWaves(performance.now());
    }
  });
});

server.listen(port, host, () => console.log(`Gesture Plaza relay listening on port ${port}`));
