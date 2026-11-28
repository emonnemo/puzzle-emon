import React, { useMemo } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { PuzzleConfig, TableSurfaceId } from '../types/puzzle';
import { getTableSurfaceTexture } from './textures';
import { usePuzzleStore } from '../store/usePuzzleStore';

export const TABLE_PLAY_WIDTH = 18;
export const TABLE_PLAY_DEPTH = 13.5;
export const TABLE_RIM_THICKNESS = 0.55;
export const TABLE_RIM_HEIGHT = 0.36;

interface TabletopProps {
  config: PuzzleConfig;
  surface: TableSurfaceId;
  photoTexture: THREE.Texture | null;
  showGhost: boolean;
  showBoxProp: boolean;
}

export const Tabletop: React.FC<TabletopProps> = ({
  config,
  surface,
  photoTexture,
  showGhost,
  showBoxProp,
}) => {
  const surfaceTex = useMemo(() => getTableSurfaceTexture(surface), [surface]);

  const matOutlineGeo = useMemo(() => {
    const plane = new THREE.PlaneGeometry(config.worldWidth, config.worldHeight);
    const edges = new THREE.EdgesGeometry(plane);
    plane.dispose();
    return edges;
  }, [config.worldWidth, config.worldHeight]);

  React.useEffect(() => {
    return () => {
      matOutlineGeo.dispose();
    };
  }, [matOutlineGeo]);

  const surfaceMaterialProps = useMemo(() => {
    if (surface === 'felt') {
      return { roughness: 0.94, metalness: 0.0 };
    }
    if (surface === 'marble') {
      return { roughness: 0.28, metalness: 0.04 };
    }
    return { roughness: 0.62, metalness: 0.03 };
  }, [surface]);

  const halfW = TABLE_PLAY_WIDTH * 0.5;
  const halfD = TABLE_PLAY_DEPTH * 0.5;
  const rimT = TABLE_RIM_THICKNESS;

  // Box lid prop dimensions proportional to the puzzle aspect ratio
  const boxScale = 2.0 / Math.max(config.worldWidth, config.worldHeight);
  const boxW = config.worldWidth * boxScale;
  const boxH = config.worldHeight * boxScale;

  return (
    <group>
      {/* Static physics floor + tall invisible guard walls so pieces never escape */}
      <RigidBody type="fixed" colliders={false} friction={0.85} restitution={0.1}>
        {/* Floor top strictly at y = 0 */}
        <CuboidCollider
          args={[halfW + rimT, 0.5, halfD + rimT]}
          position={[0, -0.5, 0]}
        />
        {/* Left & Right guard walls */}
        <CuboidCollider
          args={[0.5, 7, halfD + rimT]}
          position={[-(halfW + 0.5), 6.5, 0]}
        />
        <CuboidCollider
          args={[0.5, 7, halfD + rimT]}
          position={[halfW + 0.5, 6.5, 0]}
        />
        {/* Top & Bottom guard walls */}
        <CuboidCollider
          args={[halfW + rimT, 7, 0.5]}
          position={[0, 6.5, -(halfD + 0.5)]}
        />
        <CuboidCollider
          args={[halfW + rimT, 7, 0.5]}
          position={[0, 6.5, halfD + 0.5]}
        />
      </RigidBody>

      {/* Main tabletop surface */}
      <mesh
        receiveShadow
        position={[0, -0.25, 0]}
        onClick={() => usePuzzleStore.getState().setSelectedClusterId(null)}
      >
        <boxGeometry args={[TABLE_PLAY_WIDTH, 0.5, TABLE_PLAY_DEPTH]} />
        <meshStandardMaterial
          map={surfaceTex}
          roughness={surfaceMaterialProps.roughness}
          metalness={surfaceMaterialProps.metalness}
        />
      </mesh>

      {/* Raised warm walnut wooden perimeter frame */}
      <group>
        {/* Top & Bottom rails */}
        <mesh castShadow receiveShadow position={[0, TABLE_RIM_HEIGHT * 0.5 - 0.12, -(halfD + rimT * 0.5)]}>
          <boxGeometry args={[TABLE_PLAY_WIDTH + rimT * 2, TABLE_RIM_HEIGHT + 0.24, rimT]} />
          <meshStandardMaterial color="#4a2e1b" roughness={0.55} metalness={0.05} />
        </mesh>
        <mesh castShadow receiveShadow position={[0, TABLE_RIM_HEIGHT * 0.5 - 0.12, halfD + rimT * 0.5]}>
          <boxGeometry args={[TABLE_PLAY_WIDTH + rimT * 2, TABLE_RIM_HEIGHT + 0.24, rimT]} />
          <meshStandardMaterial color="#4a2e1b" roughness={0.55} metalness={0.05} />
        </mesh>
        {/* Left & Right rails */}
        <mesh castShadow receiveShadow position={[-(halfW + rimT * 0.5), TABLE_RIM_HEIGHT * 0.5 - 0.12, 0]}>
          <boxGeometry args={[rimT, TABLE_RIM_HEIGHT + 0.24, TABLE_PLAY_DEPTH]} />
          <meshStandardMaterial color="#4a2e1b" roughness={0.55} metalness={0.05} />
        </mesh>
        <mesh castShadow receiveShadow position={[halfW + rimT * 0.5, TABLE_RIM_HEIGHT * 0.5 - 0.12, 0]}>
          <boxGeometry args={[rimT, TABLE_RIM_HEIGHT + 0.24, TABLE_PLAY_DEPTH]} />
          <meshStandardMaterial color="#4a2e1b" roughness={0.55} metalness={0.05} />
        </mesh>
      </group>

      {/* Assembly board guide outline on the table */}
      <group position={[0, 0.003, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[config.worldWidth + 0.14, config.worldHeight + 0.14]} />
          <meshStandardMaterial
            color={surface === 'marble' ? '#cbd5e1' : '#0c0a09'}
            transparent
            opacity={surface === 'marble' ? 0.35 : 0.22}
            roughness={0.9}
          />
        </mesh>

        {/* Crisp corner brackets / border */}
        <lineSegments geometry={matOutlineGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
          <lineBasicMaterial
            color={surface === 'marble' ? '#64748b' : '#f59e0b'}
            transparent
            opacity={0.45}
          />
        </lineSegments>

        {/* Optional Ghost Reference Guide projected onto the table mat */}
        {showGhost && photoTexture && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
            <planeGeometry args={[config.worldWidth, config.worldHeight]} />
            <meshBasicMaterial
              map={photoTexture}
              transparent
              opacity={0.28}
              depthWrite={false}
            />
          </mesh>
        )}
      </group>

      {/* Resting 3D Puzzle Box Lid prop at the top-right corner of the table */}
      {showBoxProp && photoTexture && (
        <group position={[halfW - 1.55, 0.14, -(halfD - 1.4)]} rotation={[0, -0.35, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[boxW, 0.26, boxH]} />
            <meshStandardMaterial attach="material-0" color="#f5efe6" roughness={0.7} />
            <meshStandardMaterial attach="material-1" color="#f5efe6" roughness={0.7} />
            <meshStandardMaterial attach="material-2" map={photoTexture} roughness={0.5} />
            <meshStandardMaterial attach="material-3" color="#d6cfc2" roughness={0.8} />
            <meshStandardMaterial attach="material-4" color="#efe7da" roughness={0.7} />
            <meshStandardMaterial attach="material-5" color="#efe7da" roughness={0.7} />
          </mesh>
        </group>
      )}
    </group>
  );
};
