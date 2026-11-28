import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { PuzzleConfig } from '../types/puzzle';
import { soundEngine } from '../engine/audio';

interface PuzzleBoxPourProps {
  config: PuzzleConfig;
  photoTexture: THREE.Texture | null;
  active: boolean;
  onFinished: () => void;
}

/**
 * Animated 3D puzzle box that hovers above the table, tilts smoothly to pour
 * out the pieces under gravity, and glides out of frame.
 */
export const PuzzleBoxPour: React.FC<PuzzleBoxPourProps> = ({
  config,
  photoTexture,
  active,
  onFinished,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const progressRef = useRef(0);
  const finishedRef = useRef(false);
  const lastSoundRef = useRef(0);

  useEffect(() => {
    if (active) {
      progressRef.current = 0;
      finishedRef.current = false;
      lastSoundRef.current = 0;
    }
  }, [active, config.id]);

  useFrame((_, delta) => {
    if (!active || !groupRef.current) return;

    const dt = Math.min(delta, 0.05);
    progressRef.current += dt;
    const t = progressRef.current;

    // 0.0 -> 0.45s: tilt box over table; 0.45 -> 1.55s: shake gently while pouring;
    // 1.55 -> 2.35s: lift and sweep away
    if (t < 0.45) {
      const k = t / 0.45;
      const ease = 1 - Math.pow(1 - k, 3);
      groupRef.current.position.set(-2.6, 5.4 - ease * 0.5, -0.7);
      groupRef.current.rotation.set(0.25 * ease, 0.2, -1.95 * ease);
    } else if (t < 1.55) {
      const shake = Math.sin(t * 28) * 0.09;
      groupRef.current.position.set(-2.6 + shake * 0.4, 4.9 + Math.cos(t * 22) * 0.08, -0.7);
      groupRef.current.rotation.set(0.25 + shake * 0.5, 0.2, -2.05 + shake);

      if (t - lastSoundRef.current > 0.11) {
        lastSoundRef.current = t;
        soundEngine.playClack(0.45);
      }
    } else if (t < 2.35) {
      const k = (t - 1.55) / 0.8;
      const ease = k * k;
      groupRef.current.position.set(-2.6 - ease * 10, 4.9 + ease * 5.5, -0.7 - ease * 4);
      groupRef.current.rotation.set(0.25 * (1 - ease), 0.2, -2.05 * (1 - ease));
    } else if (!finishedRef.current) {
      finishedRef.current = true;
      onFinished();
    }
  });

  if (!active) return null;

  const boxScale = 2.6 / Math.max(config.worldWidth, config.worldHeight);
  const boxW = config.worldWidth * boxScale;
  const boxH = config.worldHeight * boxScale;

  return (
    <group ref={groupRef} position={[-2.6, 5.4, -0.7]}>
      <mesh castShadow>
        <boxGeometry args={[boxW, 0.45, boxH]} />
        <meshStandardMaterial attach="material-0" color="#f5efe6" roughness={0.65} />
        <meshStandardMaterial attach="material-1" color="#f5efe6" roughness={0.65} />
        <meshStandardMaterial
          attach="material-2"
          map={photoTexture ?? undefined}
          color={photoTexture ? '#ffffff' : '#d6cfc2'}
          roughness={0.45}
        />
        <meshStandardMaterial attach="material-3" color="#3b2f28" roughness={0.9} />
        <meshStandardMaterial attach="material-4" color="#efe7da" roughness={0.65} />
        <meshStandardMaterial attach="material-5" color="#efe7da" roughness={0.65} />
      </mesh>
    </group>
  );
};
