import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { ClusterState, PieceMeta, PuzzleConfig } from '../types/puzzle';
import { clusterBodyRegistry, usePuzzleStore } from '../store/usePuzzleStore';
import { useCoopStore } from '../store/useCoopStore';
import { useDragController } from './DragController';
import { soundEngine } from '../engine/audio';

interface ClusterBodyProps {
  cluster: ClusterState;
  config: PuzzleConfig;
  piecesMeta: PieceMeta[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

export const ClusterBody: React.FC<ClusterBodyProps> = React.memo(
  ({ cluster, config, piecesMeta, geometries, materials }) => {
    const bodyRef = useRef<RapierRigidBody>(null);
    const [hovered, setHovered] = useState(false);
    const { startDrag, quickFlipCluster } = useDragController();
    const isDraggingThis = usePuzzleStore((s) => s.draggingClusterId === cluster.id);
    const isSelectedThis = usePuzzleStore((s) => s.selectedClusterId === cluster.id);
    const isPouring = usePuzzleStore((s) => s.isPouring);
    const remoteOwnerColor = useCoopStore((s) => {
      const ownerId = s.locks[cluster.id];
      if (!ownerId || ownerId === s.selfPlayerId) return null;
      return s.players.find((p) => p.playerId === ownerId)?.color ?? '#38bdf8';
    });

    // Freeze initial spawn transform on mount so untouched bodies keep live Rapier state
    const initialTransform = useMemo(
      () => ({
        position: cluster.position,
        quaternion: cluster.quaternion,
      }),
      // Intentionally keyed only when cluster identity or piece count changes
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [cluster.id, cluster.pieceIds.length]
    );

    const initialEuler = useMemo(() => {
      const q = new THREE.Quaternion(...initialTransform.quaternion);
      const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
      return [e.x, e.y, e.z] as [number, number, number];
    }, [initialTransform.quaternion]);

    useEffect(() => {
      const body = bodyRef.current;
      if (body) {
        clusterBodyRegistry.set(cluster.id, body);
      }
      return () => {
        if (clusterBodyRegistry.get(cluster.id) === body) {
          clusterBodyRegistry.delete(cluster.id);
        }
      };
    }, [cluster.id, cluster.pieceIds.length]);

    // Update cursor on hover when not actively dragging
    useEffect(() => {
      if (hovered && !isDraggingThis && !isPouring) {
        document.body.style.cursor = 'grab';
        return () => {
          document.body.style.cursor = 'auto';
        };
      }
    }, [hovered, isDraggingThis, isPouring]);

    const colliderHalfW = config.pieceWidth * 0.43;
    const colliderHalfH = config.pieceThickness * 0.5;
    const colliderHalfD = config.pieceHeight * 0.43;

    const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
      // Allow primary mouse button (0) or touch/pen contact
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (isPouring) return;
      e.stopPropagation();
      startDrag(cluster.id, e.point, e.pointerId, e.pointerType, e.clientX, e.clientY);
    };

    const handleDoubleClick = (e: ThreeEvent<MouseEvent>) => {
      if (isPouring) return;
      e.stopPropagation();
      quickFlipCluster(cluster.id);
    };

    return (
      <RigidBody
        ref={bodyRef}
        type="dynamic"
        colliders={false}
        position={initialTransform.position}
        rotation={initialEuler}
        linearDamping={1.9}
        angularDamping={2.6}
        friction={0.82}
        restitution={0.12}
        canSleep={true}
        ccd={cluster.pieceIds.length === 1}
        onCollisionEnter={() => {
          const body = bodyRef.current;
          if (!body) return;
          try {
            const v = body.linvel();
            const speed = Math.hypot(v.x, v.y, v.z);
            if (speed > 1.35) {
              soundEngine.playClack(Math.min(1, speed / 7));
            }
          } catch {
            // ignore
          }
        }}
      >
        {cluster.pieceIds.map((pid) => {
          const meta = piecesMeta[pid];
          const lx = meta.solvedX - cluster.centroidX;
          const lz = meta.solvedZ - cluster.centroidZ;

          return (
            <React.Fragment key={pid}>
              <CuboidCollider
                args={[colliderHalfW, colliderHalfH, colliderHalfD]}
                position={[lx, 0, lz]}
              />
              <mesh
                geometry={geometries[pid]}
                material={materials}
                position={[lx, 0, lz]}
                castShadow
                receiveShadow
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setHovered(true);
                }}
                onPointerOut={(e) => {
                  e.stopPropagation();
                  setHovered(false);
                }}
                onPointerDown={handlePointerDown}
                onDoubleClick={handleDoubleClick}
              />
            </React.Fragment>
          );
        })}

        {/* Subtle warm hover/selected/drag halo or teammate lock halo beneath the cluster */}
        {(hovered || isDraggingThis || isSelectedThis || remoteOwnerColor) && !isPouring && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -config.pieceThickness * 0.55, 0]}>
            <ringGeometry
              args={[
                Math.min(config.pieceWidth, config.pieceHeight) * 0.35,
                Math.min(config.pieceWidth, config.pieceHeight) * 0.5,
                24,
              ]}
            />
            <meshBasicMaterial
              color={
                remoteOwnerColor ??
                (isDraggingThis ? '#fbbf24' : isSelectedThis ? '#f59e0b' : '#fde68a')
              }
              transparent
              opacity={remoteOwnerColor ? 0.72 : isDraggingThis ? 0.6 : isSelectedThis ? 0.48 : 0.3}
              depthWrite={false}
            />
          </mesh>
        )}
      </RigidBody>
    );
  }
);

ClusterBody.displayName = 'ClusterBody';
