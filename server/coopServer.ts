import http from 'node:http';
import { createCoopWebSocketServer } from './coopHandler';

const PORT = Number(process.env.COOP_PORT || process.env.PORT || 8787);
const coop = createCoopWebSocketServer();

const server = http.createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, rooms: coop.getActiveRoomCount() }));
});

server.on('upgrade', (req, socket, head) => {
  coop.handleUpgrade(req, socket, head);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Puzzle Emon Co-op] WebSocket room server listening on ws://0.0.0.0:${PORT}`);
});
