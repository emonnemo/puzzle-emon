import { create } from 'zustand';
import {
  ClientToServerMessage,
  CoopPlayer,
  CoopRoomSnapshot,
  ServerToClientMessage,
  TablePingEvent,
} from '../types/multiplayer';
import { ClusterState, QuatTuple, Vec3Tuple } from '../types/puzzle';
import { soundEngine } from '../engine/audio';

export interface RemoteClusterTarget {
  position: Vec3Tuple;
  quaternion: QuatTuple;
  ownerId: string;
  justDropped?: boolean;
}

/**
 * High-frequency 60fps interpolation buffers kept outside React/Zustand renders.
 */
export const remoteClusterTargets = new Map<string, RemoteClusterTarget>();
export const remoteCursorTargets = new Map<string, Vec3Tuple>();

export type CoopStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

const DEFAULT_NAMES = [
  'Cozy Fox',
  'Warm Owl',
  'Oak Otter',
  'Amber Cat',
  'Pine Bear',
  'Maple Wren',
];

function getInitialDisplayName(): string {
  try {
    const saved = localStorage.getItem('puzzle-emon-player-name');
    if (saved) return saved;
  } catch {
    // ignore
  }
  return DEFAULT_NAMES[Math.floor(Math.random() * DEFAULT_NAMES.length)];
}

function getBasePrefix(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export function buildRoomUrl(roomId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}${getBasePrefix()}room/${encodeURIComponent(roomId)}`;
}

export function getRoomIdFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const base = getBasePrefix();
  const relPath = window.location.pathname.startsWith(base)
    ? window.location.pathname.slice(base.length)
    : window.location.pathname.replace(/^\//, '');
  const match = relPath.match(/^room\/([^/?#]+)/);
  if (match?.[1]) return decodeURIComponent(match[1]);
  const params = new URLSearchParams(window.location.search);
  const q = params.get('room');
  return q ? q.trim() : null;
}

export function clearRoomIdFromUrl(): void {
  if (typeof window === 'undefined') return;
  const base = getBasePrefix();
  if (window.location.pathname.includes('/room/') || window.location.search.includes('room=')) {
    window.history.replaceState({}, '', base);
  }
}

function getCoopWsUrl(): string {
  const envUrl = import.meta.env.VITE_COOP_WS_URL;
  if (envUrl) return envUrl;
  const { protocol, hostname, host } = window.location;
  if (import.meta.env.DEV) {
    return `ws://${hostname || 'localhost'}:8787`;
  }
  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${host}/ws-coop`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(blob);
  });
}

let activeSocket: WebSocket | null = null;
let pingSeq = 0;

/**
 * Callback hooks registered by usePuzzleStore to apply incoming room snapshots
 * and remote cluster merges without circular module initialization issues.
 */
interface CoopPuzzleBridge {
  onJoinedRoomSnapshot?: (snapshot: CoopRoomSnapshot) => Promise<void>;
  onRemoteClustersUpdated?: (params: {
    clusters: ClusterState[];
    snapPoint?: Vec3Tuple;
    snapCount?: number;
    completed: boolean;
    resetBodies?: boolean;
  }) => void;
  onLockDenied?: (clusterId: string) => void;
}

export const coopPuzzleBridge: CoopPuzzleBridge = {};

interface CoopStore {
  status: CoopStatus;
  roomId: string | null;
  selfPlayerId: string | null;
  hostPlayerId: string | null;
  displayName: string;
  players: CoopPlayer[];
  locks: Record<string, string>; // clusterId -> playerId
  pings: TablePingEvent[];
  error: string | null;
  coopModalOpen: boolean;

  setDisplayName: (name: string) => void;
  openCoopModal: () => void;
  closeCoopModal: () => void;
  createRoomFromActivePuzzle: (params: {
    config: CoopRoomSnapshot['config'];
    imageBlob: Blob;
    clusters: ClusterState[];
    elapsedSeconds: number;
  }) => Promise<string>;
  joinRoom: (roomId: string, playerName?: string) => Promise<CoopRoomSnapshot>;
  leaveRoom: () => void;

  sendCursorMove: (position: Vec3Tuple) => void;
  sendGrabCluster: (clusterId: string) => void;
  sendMoveCluster: (clusterId: string, position: Vec3Tuple, quaternion: QuatTuple) => void;
  sendDropCluster: (clusterId: string, position: Vec3Tuple, quaternion: QuatTuple) => void;
  sendSyncClusters: (params: {
    clusters: ClusterState[];
    snapPoint?: Vec3Tuple;
    snapCount?: number;
    completed?: boolean;
    resetBodies?: boolean;
  }) => void;
  sendPingTable: (position: Vec3Tuple) => void;
  isClusterLockedByOther: (clusterId: string) => CoopPlayer | null;
}

function sendWs(msg: ClientToServerMessage) {
  if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
    activeSocket.send(JSON.stringify(msg));
  }
}

export const useCoopStore = create<CoopStore>((set, get) => {
  const handleServerMessage = (
    msg: ServerToClientMessage,
    pendingResolver?: {
      resolve: (snap: CoopRoomSnapshot) => void;
      reject: (err: Error) => void;
    }
  ) => {
    switch (msg.type) {
      case 'room_state': {
        const snap = msg.snapshot;
        remoteClusterTargets.clear();
        remoteCursorTargets.clear();
        for (const p of snap.players) {
          if (p.playerId !== snap.selfPlayerId && p.cursor) {
            remoteCursorTargets.set(p.playerId, p.cursor);
          }
        }
        set({
          status: 'connected',
          roomId: snap.roomId,
          selfPlayerId: snap.selfPlayerId,
          hostPlayerId: snap.hostPlayerId,
          players: snap.players,
          locks: snap.locks,
          error: null,
        });
        pendingResolver?.resolve(snap);
        break;
      }

      case 'player_joined': {
        soundEngine.playPickup();
        set((s) => ({
          players: s.players.some((p) => p.playerId === msg.player.playerId)
            ? s.players
            : [...s.players, msg.player],
        }));
        break;
      }

      case 'player_left': {
        remoteCursorTargets.delete(msg.playerId);
        for (const cid of msg.releasedClusterIds) {
          const prev = remoteClusterTargets.get(cid);
          if (prev) {
            remoteClusterTargets.set(cid, { ...prev, justDropped: true });
          }
        }
        set((s) => {
          const nextLocks = { ...s.locks };
          for (const cid of msg.releasedClusterIds) {
            delete nextLocks[cid];
          }
          return {
            players: s.players.filter((p) => p.playerId !== msg.playerId),
            locks: nextLocks,
          };
        });
        break;
      }

      case 'cursor_moved': {
        if (msg.playerId !== get().selfPlayerId) {
          remoteCursorTargets.set(msg.playerId, msg.position);
        }
        break;
      }

      case 'cluster_locked': {
        set((s) => ({
          locks: { ...s.locks, [msg.clusterId]: msg.playerId },
          players: s.players.map((p) =>
            p.playerId === msg.playerId ? { ...p, heldClusterId: msg.clusterId } : p
          ),
        }));
        break;
      }

      case 'cluster_lock_denied': {
        coopPuzzleBridge.onLockDenied?.(msg.clusterId);
        set((s) => ({
          locks: { ...s.locks, [msg.clusterId]: msg.ownerId },
        }));
        break;
      }

      case 'cluster_moved': {
        if (msg.playerId === get().selfPlayerId) return;
        remoteClusterTargets.set(msg.clusterId, {
          position: msg.position,
          quaternion: msg.quaternion,
          ownerId: msg.playerId,
          justDropped: false,
        });
        break;
      }

      case 'cluster_dropped': {
        if (msg.playerId !== get().selfPlayerId) {
          remoteClusterTargets.set(msg.clusterId, {
            position: msg.position,
            quaternion: msg.quaternion,
            ownerId: msg.playerId,
            justDropped: true,
          });
        }
        set((s) => {
          const nextLocks = { ...s.locks };
          delete nextLocks[msg.clusterId];
          return {
            locks: nextLocks,
            players: s.players.map((p) =>
              p.playerId === msg.playerId ? { ...p, heldClusterId: null } : p
            ),
          };
        });
        break;
      }

      case 'clusters_updated': {
        remoteClusterTargets.clear();
        set({
          locks: msg.locks,
        });
        coopPuzzleBridge.onRemoteClustersUpdated?.({
          clusters: msg.clusters,
          snapPoint: msg.snapPoint,
          snapCount: msg.snapCount,
          completed: msg.completed,
          resetBodies: msg.resetBodies,
        });
        break;
      }

      case 'table_ping': {
        const id = ++pingSeq;
        soundEngine.playPickup();
        const evt: TablePingEvent = {
          id,
          playerId: msg.playerId,
          name: msg.name,
          color: msg.color,
          position: msg.position,
        };
        set((s) => ({ pings: [...s.pings.slice(-4), evt] }));
        window.setTimeout(() => {
          set((s) => ({ pings: s.pings.filter((p) => p.id !== id) }));
        }, 2800);
        break;
      }

      case 'error': {
        set({ error: msg.message, status: get().roomId ? get().status : 'error' });
        pendingResolver?.reject(new Error(msg.message));
        break;
      }
    }
  };

  const connectAndSend = (initialMessage: ClientToServerMessage): Promise<CoopRoomSnapshot> => {
    return new Promise((resolve, reject) => {
      if (activeSocket) {
        try {
          activeSocket.close();
        } catch {
          // ignore
        }
        activeSocket = null;
      }

      set({ status: 'connecting', error: null });

      let settled = false;
      const resolver = {
        resolve: (snap: CoopRoomSnapshot) => {
          if (!settled) {
            settled = true;
            resolve(snap);
          }
        },
        reject: (err: Error) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        },
      };

      const wsUrl = getCoopWsUrl();
      const ws = new WebSocket(wsUrl);
      activeSocket = ws;

      // Allow extra time for Cloud Run / Render cold starts
      const timeoutMs = import.meta.env.VITE_COOP_WS_URL
        ? 45_000
        : import.meta.env.DEV
        ? 8_000
        : 20_000;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          ws.close();
          const err = new Error(
            import.meta.env.DEV
              ? 'Could not reach the Co-op server. Make sure `npm run dev:coop` is running.'
              : 'Co-op server took too long to respond. Try again in a few seconds.'
          );
          set({ status: 'error', error: err.message });
          resolver.reject(err);
        }
      }, timeoutMs);

      ws.onopen = () => {
        ws.send(JSON.stringify(initialMessage));
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as ServerToClientMessage;
          if (parsed.type === 'room_state' || parsed.type === 'error') {
            window.clearTimeout(timeout);
          }
          handleServerMessage(parsed, resolver);
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        window.clearTimeout(timeout);
        const err = new Error(
          'Co-op server connection failed. Start the room server with `npm run dev:coop`.'
        );
        set({ status: 'error', error: err.message });
        resolver.reject(err);
      };

      ws.onclose = () => {
        window.clearTimeout(timeout);
        if (activeSocket === ws) {
          activeSocket = null;
          remoteClusterTargets.clear();
          remoteCursorTargets.clear();
          set((s) => ({
            status: s.status === 'error' ? 'error' : 'disconnected',
            roomId: null,
            selfPlayerId: null,
            hostPlayerId: null,
            players: [],
            locks: {},
          }));
        }
      };
    });
  };

  return {
    status: 'disconnected',
    roomId: null,
    selfPlayerId: null,
    hostPlayerId: null,
    displayName: getInitialDisplayName(),
    players: [],
    locks: {},
    pings: [],
    error: null,
    coopModalOpen: false,

    setDisplayName: (name) => {
      const clean = name.slice(0, 24);
      set({ displayName: clean });
      try {
        localStorage.setItem('puzzle-emon-player-name', clean);
      } catch {
        // ignore
      }
    },

    openCoopModal: () => set({ coopModalOpen: true, error: null }),
    closeCoopModal: () => set({ coopModalOpen: false }),

    createRoomFromActivePuzzle: async ({ config, imageBlob, clusters, elapsedSeconds }) => {
      const roomId = `${Math.random().toString(36).slice(2, 6)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      const imageDataUrl = await blobToDataUrl(imageBlob);
      const snap = await connectAndSend({
        type: 'create_room',
        roomId,
        playerName: get().displayName || 'Host',
        config,
        imageDataUrl,
        clusters,
        elapsedSeconds,
      });
      return snap.roomId;
    },

    joinRoom: async (roomId, playerName) => {
      const name = (playerName ?? get().displayName).trim() || 'Guest';
      get().setDisplayName(name);
      const snap = await connectAndSend({
        type: 'join_room',
        roomId: roomId.trim(),
        playerName: name,
      });
      if (coopPuzzleBridge.onJoinedRoomSnapshot) {
        await coopPuzzleBridge.onJoinedRoomSnapshot(snap);
      }
      return snap;
    },

    leaveRoom: () => {
      if (activeSocket) {
        try {
          activeSocket.close();
        } catch {
          // ignore
        }
        activeSocket = null;
      }
      remoteClusterTargets.clear();
      remoteCursorTargets.clear();
      set({
        status: 'disconnected',
        roomId: null,
        selfPlayerId: null,
        hostPlayerId: null,
        players: [],
        locks: {},
        pings: [],
        error: null,
      });
    },

    sendCursorMove: (position) => {
      if (get().status !== 'connected') return;
      sendWs({ type: 'cursor_move', position });
    },

    sendGrabCluster: (clusterId) => {
      if (get().status !== 'connected') return;
      sendWs({ type: 'grab_cluster', clusterId });
    },

    sendMoveCluster: (clusterId, position, quaternion) => {
      if (get().status !== 'connected') return;
      sendWs({ type: 'move_cluster', clusterId, position, quaternion });
    },

    sendDropCluster: (clusterId, position, quaternion) => {
      if (get().status !== 'connected') return;
      sendWs({ type: 'drop_cluster', clusterId, position, quaternion });
    },

    sendSyncClusters: (params) => {
      if (get().status !== 'connected') return;
      sendWs({ type: 'sync_clusters', ...params });
    },

    sendPingTable: (position) => {
      if (get().status !== 'connected') return;
      sendWs({ type: 'ping_table', position });
    },

    isClusterLockedByOther: (clusterId) => {
      const { locks, selfPlayerId, players } = get();
      const ownerId = locks[clusterId];
      if (!ownerId || ownerId === selfPlayerId) return null;
      return players.find((p) => p.playerId === ownerId) ?? {
        playerId: ownerId,
        name: 'Teammate',
        color: '#38bdf8',
        cursor: null,
        heldClusterId: clusterId,
      };
    },
  };
});
