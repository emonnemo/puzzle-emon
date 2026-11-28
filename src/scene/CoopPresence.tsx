import React, { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { remoteCursorTargets, useCoopStore } from '../store/useCoopStore';
import { CoopPlayer, TablePingEvent } from '../types/multiplayer';

const RemoteCursor: React.FC<{ player: CoopPlayer }> = ({ player }) => {
  const groupRef = useRef<THREE.Group>(null);
  const currentPos = useRef(new THREE.Vector3(0, -10, 0));

  useFrame((_, delta) => {
    const target = remoteCursorTargets.get(player.playerId);
    const group = groupRef.current;
    if (!group) return;

    if (!target) {
      group.visible = false;
      return;
    }

    group.visible = true;
    const dt = Math.min(delta, 0.05);
    const k = 1 - Math.exp(-18 * dt);
    if (currentPos.current.y < -5) {
      currentPos.current.set(target[0], target[1], target[2]);
    } else {
      currentPos.current.lerp(new THREE.Vector3(target[0], target[1], target[2]), k);
    }

    group.position.set(currentPos.current.x, currentPos.current.y + 0.14, currentPos.current.z);
  });

  return (
    <group ref={groupRef} visible={false}>
      {/* Ground target ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.09, 0]}>
        <ringGeometry args={[0.14, 0.21, 24]} />
        <meshBasicMaterial color={player.color} transparent opacity={0.85} depthWrite={false} />
      </mesh>
      {/* Floating glowing pointer dot */}
      <mesh position={[0, 0.16, 0]}>
        <sphereGeometry args={[0.09, 16, 16]} />
        <meshStandardMaterial
          color={player.color}
          emissive={player.color}
          emissiveIntensity={0.6}
          roughness={0.3}
        />
      </mesh>
      {/* Floating nametag */}
      <Html position={[0, 0.48, 0]} center distanceFactor={11} style={{ pointerEvents: 'none' }}>
        <div
          className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-stone-950 whitespace-nowrap shadow-lg border border-white/30"
          style={{ backgroundColor: player.color }}
        >
          {player.name}
          {player.heldClusterId ? ' ✋' : ''}
        </div>
      </Html>
    </group>
  );
};

const PingBeacon: React.FC<{ ping: TablePingEvent }> = ({ ping }) => {
  const ringRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const ageRef = useRef(0);

  useFrame((_, delta) => {
    ageRef.current += Math.min(delta, 0.05);
    const t = Math.min(1, ageRef.current / 2.6);
    if (ringRef.current && matRef.current) {
      const pulse = 0.4 + ((ageRef.current * 1.4) % 1) * 1.6;
      ringRef.current.scale.set(pulse, pulse, 1);
      matRef.current.opacity = (1 - t) * 0.85;
    }
  });

  return (
    <group position={[ping.position[0], 0.08, ping.position[2]]}>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.25, 0.38, 32]} />
        <meshBasicMaterial ref={matRef} color={ping.color} transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <Html position={[0, 0.55, 0]} center distanceFactor={11} style={{ pointerEvents: 'none' }}>
        <div
          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold text-stone-950 whitespace-nowrap shadow-xl"
          style={{ backgroundColor: ping.color }}
        >
          📍 {ping.name}
        </div>
      </Html>
    </group>
  );
};

/**
 * Renders 3D multiplayer cursors, floating nametags, and table ping beacons
 * for teammates sharing the same puzzle table.
 */
export const CoopPresence: React.FC = () => {
  const status = useCoopStore((s) => s.status);
  const selfPlayerId = useCoopStore((s) => s.selfPlayerId);
  const players = useCoopStore((s) => s.players);
  const pings = useCoopStore((s) => s.pings);

  if (status !== 'connected') return null;

  const teammates = players.filter((p) => p.playerId !== selfPlayerId);

  return (
    <group>
      {teammates.map((p) => (
        <RemoteCursor key={p.playerId} player={p} />
      ))}
      {pings.map((ping) => (
        <PingBeacon key={ping.id} ping={ping} />
      ))}
    </group>
  );
};
