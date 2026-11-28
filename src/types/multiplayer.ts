import { ClusterState, PuzzleConfig, QuatTuple, Vec3Tuple } from './puzzle';

export interface CoopPlayer {
  playerId: string;
  name: string;
  color: string;
  cursor: Vec3Tuple | null;
  heldClusterId: string | null;
}

export interface CoopRoomSnapshot {
  roomId: string;
  hostPlayerId: string;
  selfPlayerId: string;
  config: PuzzleConfig;
  imageDataUrl: string;
  clusters: ClusterState[];
  locks: Record<string, string>;
  players: CoopPlayer[];
  elapsedSeconds: number;
  completed: boolean;
}

export interface TablePingEvent {
  id: number;
  playerId: string;
  name: string;
  color: string;
  position: Vec3Tuple;
}

export type ClientToServerMessage =
  | {
      type: 'create_room';
      roomId: string;
      playerName: string;
      config: PuzzleConfig;
      imageDataUrl: string;
      clusters: ClusterState[];
      elapsedSeconds: number;
    }
  | {
      type: 'join_room';
      roomId: string;
      playerName: string;
    }
  | {
      type: 'cursor_move';
      position: Vec3Tuple;
    }
  | {
      type: 'grab_cluster';
      clusterId: string;
    }
  | {
      type: 'move_cluster';
      clusterId: string;
      position: Vec3Tuple;
      quaternion: QuatTuple;
    }
  | {
      type: 'drop_cluster';
      clusterId: string;
      position: Vec3Tuple;
      quaternion: QuatTuple;
    }
  | {
      type: 'sync_clusters';
      clusters: ClusterState[];
      snapPoint?: Vec3Tuple;
      snapCount?: number;
      completed?: boolean;
      resetBodies?: boolean;
    }
  | {
      type: 'ping_table';
      position: Vec3Tuple;
    };

export type ServerToClientMessage =
  | {
      type: 'room_state';
      snapshot: CoopRoomSnapshot;
    }
  | {
      type: 'player_joined';
      player: CoopPlayer;
    }
  | {
      type: 'player_left';
      playerId: string;
      releasedClusterIds: string[];
    }
  | {
      type: 'cursor_moved';
      playerId: string;
      position: Vec3Tuple;
    }
  | {
      type: 'cluster_locked';
      clusterId: string;
      playerId: string;
    }
  | {
      type: 'cluster_lock_denied';
      clusterId: string;
      ownerId: string;
    }
  | {
      type: 'cluster_moved';
      clusterId: string;
      playerId: string;
      position: Vec3Tuple;
      quaternion: QuatTuple;
    }
  | {
      type: 'cluster_dropped';
      clusterId: string;
      playerId: string;
      position: Vec3Tuple;
      quaternion: QuatTuple;
    }
  | {
      type: 'clusters_updated';
      actorId: string;
      clusters: ClusterState[];
      locks: Record<string, string>;
      snapPoint?: Vec3Tuple;
      snapCount?: number;
      completed: boolean;
      resetBodies?: boolean;
    }
  | {
      type: 'table_ping';
      playerId: string;
      name: string;
      color: string;
      position: Vec3Tuple;
    }
  | {
      type: 'error';
      message: string;
    };
