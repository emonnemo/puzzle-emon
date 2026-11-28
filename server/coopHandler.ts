import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ClientToServerMessage,
  CoopPlayer,
  ServerToClientMessage,
} from '../src/types/multiplayer';
import type { ClusterState, PuzzleConfig } from '../src/types/puzzle';

const PLAYER_COLORS = [
  '#f59e0b',
  '#38bdf8',
  '#f472b6',
  '#34d399',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
  '#facc15',
];

interface ClientSession {
  ws: WebSocket;
  playerId: string;
  roomId: string | null;
}

interface RoomData {
  roomId: string;
  hostPlayerId: string;
  config: PuzzleConfig;
  imageDataUrl: string;
  clusters: ClusterState[];
  locks: Map<string, string>;
  players: Map<string, { info: CoopPlayer; ws: WebSocket }>;
  elapsedSeconds: number;
  completed: boolean;
  startedAt: number;
  lastActivityAt: number;
}

/**
 * Creates a reusable WebSocketServer (`noServer: true`) that can be attached
 * either to an HTTP server path (`/ws-coop`) or a standalone port.
 */
export function createCoopWebSocketServer() {
  const rooms = new Map<string, RoomData>();

  function send(ws: WebSocket, msg: ServerToClientMessage) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  function broadcast(room: RoomData, msg: ServerToClientMessage, excludePlayerId?: string) {
    const encoded = JSON.stringify(msg);
    for (const [pid, entry] of room.players) {
      if (excludePlayerId && pid === excludePlayerId) continue;
      if (entry.ws.readyState === WebSocket.OPEN) {
        entry.ws.send(encoded);
      }
    }
  }

  function pickColor(room: RoomData): string {
    const used = new Set(Array.from(room.players.values()).map((p) => p.info.color));
    for (const c of PLAYER_COLORS) {
      if (!used.has(c)) return c;
    }
    return PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
  }

  function computeRoomElapsed(room: RoomData): number {
    if (room.completed) return room.elapsedSeconds;
    return room.elapsedSeconds + Math.floor((Date.now() - room.startedAt) / 1000);
  }

  function detachFromRoom(session: ClientSession) {
    if (!session.roomId) return;
    const room = rooms.get(session.roomId);
    session.roomId = null;
    if (!room) return;

    room.players.delete(session.playerId);

    const releasedClusterIds: string[] = [];
    for (const [cid, owner] of room.locks) {
      if (owner === session.playerId) {
        room.locks.delete(cid);
        releasedClusterIds.push(cid);
      }
    }

    broadcast(room, {
      type: 'player_left',
      playerId: session.playerId,
      releasedClusterIds,
    });

    if (room.players.size === 0) {
      room.lastActivityAt = Date.now();
    } else if (room.hostPlayerId === session.playerId) {
      const nextHost = room.players.keys().next().value;
      if (nextHost) room.hostPlayerId = nextHost;
    }
  }

  const cleanupInterval = setInterval(() => {
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [rid, room] of rooms) {
      if (room.players.size === 0 && room.lastActivityAt < cutoff) {
        rooms.delete(rid);
      }
    }
  }, 60 * 1000);
  cleanupInterval.unref?.();

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 10 * 1024 * 1024,
  });

  // Periodic WebSocket ping keeps connections alive through Render / proxy idle timeouts
  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, 25_000);
  heartbeatInterval.unref?.();

  wss.on('connection', (ws) => {
    const session: ClientSession = {
      ws,
      playerId: `p-${Math.random().toString(36).slice(2, 10)}`,
      roomId: null,
    };

    ws.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      } catch {
        send(ws, { type: 'error', message: 'Malformed message payload' });
        return;
      }

      if (msg.type === 'create_room') {
        detachFromRoom(session);
        const roomId = msg.roomId.trim().slice(0, 32);
        if (!roomId) {
          send(ws, { type: 'error', message: 'Invalid room ID' });
          return;
        }

        const player: CoopPlayer = {
          playerId: session.playerId,
          name: msg.playerName.trim().slice(0, 24) || 'Host',
          color: PLAYER_COLORS[0],
          cursor: null,
          heldClusterId: null,
        };

        const room: RoomData = {
          roomId,
          hostPlayerId: session.playerId,
          config: msg.config,
          imageDataUrl: msg.imageDataUrl,
          clusters: msg.clusters,
          locks: new Map(),
          players: new Map([[session.playerId, { info: player, ws }]]),
          elapsedSeconds: msg.elapsedSeconds || 0,
          completed: false,
          startedAt: Date.now(),
          lastActivityAt: Date.now(),
        };

        rooms.set(roomId, room);
        session.roomId = roomId;

        send(ws, {
          type: 'room_state',
          snapshot: {
            roomId,
            hostPlayerId: room.hostPlayerId,
            selfPlayerId: session.playerId,
            config: room.config,
            imageDataUrl: room.imageDataUrl,
            clusters: room.clusters,
            locks: Object.fromEntries(room.locks),
            players: Array.from(room.players.values()).map((p) => p.info),
            elapsedSeconds: computeRoomElapsed(room),
            completed: room.completed,
          },
        });
        return;
      }

      if (msg.type === 'join_room') {
        detachFromRoom(session);
        const room = rooms.get(msg.roomId.trim());
        if (!room) {
          send(ws, {
            type: 'error',
            message: 'Room not found or has expired. Ask the host for a fresh co-op link.',
          });
          return;
        }

        const player: CoopPlayer = {
          playerId: session.playerId,
          name: msg.playerName.trim().slice(0, 24) || `Player ${room.players.size + 1}`,
          color: pickColor(room),
          cursor: null,
          heldClusterId: null,
        };

        room.players.set(session.playerId, { info: player, ws });
        room.lastActivityAt = Date.now();
        session.roomId = room.roomId;

        send(ws, {
          type: 'room_state',
          snapshot: {
            roomId: room.roomId,
            hostPlayerId: room.hostPlayerId,
            selfPlayerId: session.playerId,
            config: room.config,
            imageDataUrl: room.imageDataUrl,
            clusters: room.clusters,
            locks: Object.fromEntries(room.locks),
            players: Array.from(room.players.values()).map((p) => p.info),
            elapsedSeconds: computeRoomElapsed(room),
            completed: room.completed,
          },
        });

        broadcast(room, { type: 'player_joined', player }, session.playerId);
        return;
      }

      if (!session.roomId) return;
      const room = rooms.get(session.roomId);
      if (!room) return;
      room.lastActivityAt = Date.now();

      const playerEntry = room.players.get(session.playerId);
      if (!playerEntry) return;

      switch (msg.type) {
        case 'cursor_move': {
          playerEntry.info.cursor = msg.position;
          broadcast(
            room,
            { type: 'cursor_moved', playerId: session.playerId, position: msg.position },
            session.playerId
          );
          break;
        }

        case 'grab_cluster': {
          const existingOwner = room.locks.get(msg.clusterId);
          if (existingOwner && existingOwner !== session.playerId) {
            send(ws, {
              type: 'cluster_lock_denied',
              clusterId: msg.clusterId,
              ownerId: existingOwner,
            });
            return;
          }

          for (const [cid, owner] of room.locks) {
            if (owner === session.playerId && cid !== msg.clusterId) {
              room.locks.delete(cid);
            }
          }

          room.locks.set(msg.clusterId, session.playerId);
          playerEntry.info.heldClusterId = msg.clusterId;

          broadcast(room, {
            type: 'cluster_locked',
            clusterId: msg.clusterId,
            playerId: session.playerId,
          });
          break;
        }

        case 'move_cluster': {
          const owner = room.locks.get(msg.clusterId);
          if (owner && owner !== session.playerId) return;

          const target = room.clusters.find((c) => c.id === msg.clusterId);
          if (target) {
            target.position = msg.position;
            target.quaternion = msg.quaternion;
          }

          broadcast(
            room,
            {
              type: 'cluster_moved',
              clusterId: msg.clusterId,
              playerId: session.playerId,
              position: msg.position,
              quaternion: msg.quaternion,
            },
            session.playerId
          );
          break;
        }

        case 'drop_cluster': {
          const owner = room.locks.get(msg.clusterId);
          if (owner === session.playerId) {
            room.locks.delete(msg.clusterId);
          }
          if (playerEntry.info.heldClusterId === msg.clusterId) {
            playerEntry.info.heldClusterId = null;
          }

          const target = room.clusters.find((c) => c.id === msg.clusterId);
          if (target) {
            target.position = msg.position;
            target.quaternion = msg.quaternion;
          }

          broadcast(
            room,
            {
              type: 'cluster_dropped',
              clusterId: msg.clusterId,
              playerId: session.playerId,
              position: msg.position,
              quaternion: msg.quaternion,
            },
            session.playerId
          );
          break;
        }

        case 'sync_clusters': {
          room.clusters = msg.clusters;
          const validIds = new Set(msg.clusters.map((c) => c.id));
          for (const [cid, owner] of room.locks) {
            if (!validIds.has(cid) || owner === session.playerId) {
              room.locks.delete(cid);
            }
          }
          playerEntry.info.heldClusterId = null;

          if (msg.completed && !room.completed) {
            room.elapsedSeconds = computeRoomElapsed(room);
            room.completed = true;
          }

          broadcast(
            room,
            {
              type: 'clusters_updated',
              actorId: session.playerId,
              clusters: room.clusters,
              locks: Object.fromEntries(room.locks),
              snapPoint: msg.snapPoint,
              snapCount: msg.snapCount,
              completed: room.completed,
              resetBodies: msg.resetBodies,
            },
            session.playerId
          );
          break;
        }

        case 'ping_table': {
          broadcast(room, {
            type: 'table_ping',
            playerId: session.playerId,
            name: playerEntry.info.name,
            color: playerEntry.info.color,
            position: msg.position,
          });
          break;
        }
      }
    });

    ws.on('close', () => detachFromRoom(session));
    ws.on('error', () => detachFromRoom(session));
  });

  function handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  }

  return { wss, handleUpgrade, getActiveRoomCount: () => rooms.size };
}
