import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { usePuzzleStore } from '../store/usePuzzleStore';

export const CameraController: React.FC = () => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const draggingClusterId = usePuzzleStore((s) => s.draggingClusterId);
  const cameraPreset = usePuzzleStore((s) => s.cameraPreset);
  const config = usePuzzleStore((s) => s.config);

  const animRef = useRef<{
    active: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
    celebrate: boolean;
    angle: number;
  }>({
    active: false,
    targetPos: new THREE.Vector3(0, 10.5, 7.5),
    targetLook: new THREE.Vector3(0, 0, 0),
    celebrate: false,
    angle: 0,
  });

  useEffect(() => {
    const boardSpan = config ? Math.max(config.worldWidth, config.worldHeight) : 7;
    const distScale = Math.max(1, boardSpan / 6.5);

    if (cameraPreset.mode === 'top') {
      animRef.current = {
        active: true,
        targetPos: new THREE.Vector3(0, 12.2 * distScale, 0.01),
        targetLook: new THREE.Vector3(0, 0, 0),
        celebrate: false,
        angle: 0,
      };
    } else if (cameraPreset.mode === 'celebrate') {
      animRef.current = {
        active: true,
        targetPos: new THREE.Vector3(0, 7.2 * distScale, 6.8 * distScale),
        targetLook: new THREE.Vector3(0, 0, 0),
        celebrate: true,
        angle: 0,
      };
    } else {
      animRef.current = {
        active: true,
        targetPos: new THREE.Vector3(0, 10.2 * distScale, 7.4 * distScale),
        targetLook: new THREE.Vector3(0, 0, 0.3),
        celebrate: false,
        angle: 0,
      };
    }
  }, [cameraPreset, config]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const anim = animRef.current;
    if (anim.celebrate) {
      anim.angle += Math.min(delta, 0.05) * 0.42;
      const radius = 8.4;
      const desiredX = Math.sin(anim.angle) * radius;
      const desiredZ = Math.cos(anim.angle) * radius;
      camera.position.lerp(new THREE.Vector3(desiredX, 6.8, desiredZ), 0.04);
      controls.target.lerp(anim.targetLook, 0.08);
      controls.update();
      return;
    }

    if (anim.active) {
      camera.position.lerp(anim.targetPos, 0.1);
      controls.target.lerp(anim.targetLook, 0.1);
      controls.update();
      if (
        camera.position.distanceTo(anim.targetPos) < 0.08 &&
        controls.target.distanceTo(anim.targetLook) < 0.05
      ) {
        anim.active = false;
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!draggingClusterId}
      enableDamping
      dampingFactor={0.09}
      minDistance={3.2}
      maxDistance={22}
      maxPolarAngle={Math.PI * 0.44}
      minPolarAngle={0.01}
      panSpeed={0.95}
      rotateSpeed={0.68}
      zoomSpeed={1.0}
      mouseButtons={{
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      }}
      touches={{
        ONE: THREE.TOUCH.PAN,
        TWO: THREE.TOUCH.DOLLY_ROTATE,
      }}
      onStart={() => {
        animRef.current.active = false;
        animRef.current.celebrate = false;
      }}
    />
  );
};
