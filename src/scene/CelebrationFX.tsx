import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { usePuzzleStore } from '../store/usePuzzleStore';

/**
 * Visual tactile feedback:
 *  - Golden pulse ring on magnetic snap
 *  - Subtle breathing hover target ring when dragged piece is in snap range
 *  - Warm golden floating shimmer particles on puzzle completion
 */
export const CelebrationFX: React.FC = () => {
  const snapPulse = usePuzzleStore((s) => s.snapPulse);
  const snapHintPoint = usePuzzleStore((s) => s.snapHintPoint);
  const completed = usePuzzleStore((s) => s.completed);

  const pulseMeshRef = useRef<THREE.Mesh>(null);
  const pulseMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const pulseTimeRef = useRef(1);

  const hintRingRef = useRef<THREE.Mesh>(null);
  const confettiRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    if (snapPulse) {
      pulseTimeRef.current = 0;
    }
  }, [snapPulse]);

  const confettiSeeds = useMemo(() => {
    return Array.from({ length: 70 }, (_, i) => ({
      x: (((i * 73) % 100) / 100 - 0.5) * 9,
      y: 0.8 + ((i * 41) % 100) / 22,
      z: (((i * 119) % 100) / 100 - 0.5) * 8,
      speed: 0.55 + (i % 5) * 0.16,
      rotSpeed: 1.2 + (i % 4) * 0.6,
      phase: i * 0.7,
      color: ['#fbbf24', '#34d399', '#f472b6', '#60a5fa', '#fef08a'][i % 5],
    }));
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (!confettiRef.current) return;
    const c = new THREE.Color();
    confettiSeeds.forEach((s, i) => {
      c.set(s.color);
      confettiRef.current!.setColorAt(i, c);
    });
    if (confettiRef.current.instanceColor) {
      confettiRef.current.instanceColor.needsUpdate = true;
    }
  }, [confettiSeeds, completed]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);

    // Snap burst ring animation
    if (pulseMeshRef.current && pulseMatRef.current && pulseTimeRef.current < 1) {
      pulseTimeRef.current = Math.min(1, pulseTimeRef.current + dt * 2.6);
      const t = pulseTimeRef.current;
      const scale = 0.35 + t * 1.45;
      pulseMeshRef.current.scale.set(scale, scale, 1);
      pulseMatRef.current.opacity = (1 - t) * 0.85;
    }

    // Hover snap target ring breathing
    if (hintRingRef.current && snapHintPoint) {
      const s = 0.92 + Math.sin(state.clock.elapsedTime * 7) * 0.12;
      hintRingRef.current.scale.set(s, s, 1);
    }

    // Gentle celebratory confetti drift
    if (completed && confettiRef.current) {
      const elapsed = state.clock.elapsedTime;
      confettiSeeds.forEach((p, i) => {
        const y = ((p.y - elapsed * p.speed) % 5.2 + 5.2) % 5.2 + 0.25;
        const x = p.x + Math.sin(elapsed * 1.3 + p.phase) * 0.35;
        const z = p.z + Math.cos(elapsed * 1.1 + p.phase) * 0.35;
        dummy.position.set(x, y, z);
        dummy.rotation.set(elapsed * p.rotSpeed, elapsed * p.rotSpeed * 0.7, p.phase);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        confettiRef.current!.setMatrixAt(i, dummy.matrix);
      });
      confettiRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Magnetic Snap Burst Ring */}
      {snapPulse && (
        <mesh
          ref={pulseMeshRef}
          position={[snapPulse.position[0], snapPulse.position[1] + 0.06, snapPulse.position[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[0.25, 0.42, 32]} />
          <meshBasicMaterial
            ref={pulseMatRef}
            color="#fbbf24"
            transparent
            opacity={0}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Subtle Magnetic Proximity Indicator while dragging */}
      {snapHintPoint && (
        <mesh
          ref={hintRingRef}
          position={[snapHintPoint[0], 0.04, snapHintPoint[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[0.22, 0.32, 28]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.65} depthWrite={false} />
        </mesh>
      )}

      {/* Completion Confetti */}
      {completed && (
        <instancedMesh ref={confettiRef} args={[undefined, undefined, confettiSeeds.length]}>
          <planeGeometry args={[0.14, 0.09]} />
          <meshBasicMaterial side={THREE.DoubleSide} transparent opacity={0.9} />
        </instancedMesh>
      )}
    </group>
  );
};
