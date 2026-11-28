import React, { Suspense, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { usePuzzleStore } from '../store/usePuzzleStore';
import { buildAllPieceGeometries } from '../engine/jigsawCut';
import { getCardboardBackingTexture } from './textures';
import { Tabletop } from './Tabletop';
import { PuzzleBoxPour } from './PuzzleBoxPour';
import { ClusterBody } from './ClusterBody';
import { DragController } from './DragController';
import { CameraController } from './CameraController';
import { CelebrationFX } from './CelebrationFX';
import { CoopPresence } from './CoopPresence';

const PuzzleWorld: React.FC = () => {
  const config = usePuzzleStore((s) => s.config);
  const imageUrl = usePuzzleStore((s) => s.imageUrl);
  const clusters = usePuzzleStore((s) => s.clusters);
  const piecesMeta = usePuzzleStore((s) => s.piecesMeta);
  const isPouring = usePuzzleStore((s) => s.isPouring);
  const pourSessionId = usePuzzleStore((s) => s.pourSessionId);
  const surface = usePuzzleStore((s) => s.surface);
  const showGhost = usePuzzleStore((s) => s.showGhost);
  const setPouringDone = usePuzzleStore((s) => s.setPouringDone);

  const [photoTexture, setPhotoTexture] = useState<THREE.Texture | null>(null);

  // Load cropped puzzle photo into an anisotropic sRGB Three.js texture
  useEffect(() => {
    if (!imageUrl) {
      setPhotoTexture(null);
      return;
    }
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    loader.load(imageUrl, (tex) => {
      if (cancelled) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      setPhotoTexture(tex);
    });

    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  // Dispose texture when replaced
  useEffect(() => {
    return () => {
      photoTexture?.dispose();
    };
  }, [photoTexture]);

  // Deterministically generate all 3D extruded jigsaw piece geometries once per puzzle
  const geometries = useMemo(() => {
    if (!config) return [];
    const { geometries: geos } = buildAllPieceGeometries(config);
    return geos;
  }, [config]);

  useEffect(() => {
    return () => {
      geometries.forEach((g) => g.dispose());
    };
  }, [geometries]);

  // Shared 3-material cardboard stack: [0: Top Photo, 1: Backing, 2: Kraft Edge]
  const materials = useMemo(() => {
    const backingTex = getCardboardBackingTexture();
    const topMat = new THREE.MeshStandardMaterial({
      color: '#d6d3d1',
      roughness: 0.48,
      metalness: 0.02,
    });
    const bottomMat = new THREE.MeshStandardMaterial({
      map: backingTex,
      roughness: 0.85,
      metalness: 0.0,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: '#c8b69e',
      roughness: 0.88,
      metalness: 0.0,
    });
    return [topMat, bottomMat, edgeMat];
  }, []);

  useEffect(() => {
    const topMat = materials[0] as THREE.MeshStandardMaterial;
    topMat.map = photoTexture;
    topMat.color.set(photoTexture ? '#ffffff' : '#d6d3d1');
    topMat.needsUpdate = true;
  }, [materials, photoTexture]);

  useEffect(() => {
    return () => {
      materials.forEach((m) => m.dispose());
    };
  }, [materials]);

  const isMobileGpu = useMemo(
    () => typeof window !== 'undefined' && (window.innerWidth < 768 || navigator.maxTouchPoints > 0),
    []
  );
  const shadowSize = isMobileGpu ? 1024 : 2048;

  if (!config || geometries.length === 0) return null;

  return (
    <>
      <color attach="background" args={['#171311']} />

      {/* Warm sunlit studio lighting */}
      <hemisphereLight args={['#fff7ed', '#3f2e22', 0.85]} />
      <directionalLight
        position={[7.5, 14, 6.5]}
        intensity={1.55}
        color="#fff4e0"
        castShadow
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={11}
        shadow-camera-bottom={-11}
        shadow-camera-near={1}
        shadow-camera-far={34}
        shadow-bias={-0.00035}
        shadow-normalBias={0.02}
      />
      {/* Gentle cool-warm fill light from opposite side */}
      <directionalLight position={[-8, 9, -6]} intensity={0.42} color="#dbeafe" />

      <CameraController />

      <Physics
        key={`phys-${config.id}-${pourSessionId}`}
        gravity={[0, -20, 0]}
        timeStep="vary"
      >
        <DragController>
          <Tabletop
            config={config}
            surface={surface}
            photoTexture={photoTexture}
            showGhost={showGhost}
            showBoxProp={!isPouring}
          />

          <PuzzleBoxPour
            config={config}
            photoTexture={photoTexture}
            active={isPouring}
            onFinished={setPouringDone}
          />

          {clusters.map((cluster) => (
            <ClusterBody
              key={`${cluster.id}-${cluster.pieceIds.length}`}
              cluster={cluster}
              config={config}
              piecesMeta={piecesMeta}
              geometries={geometries}
              materials={materials}
            />
          ))}

          <CelebrationFX />
          <CoopPresence />
        </DragController>
      </Physics>
    </>
  );
};

export const PuzzleCanvas: React.FC = () => {
  const isTouchScreen =
    typeof window !== 'undefined' && (window.innerWidth < 768 || navigator.maxTouchPoints > 0);

  return (
    <div
      className="w-full h-full relative bg-stone-950 touch-canvas"
      onContextMenu={(e) => e.preventDefault()}
    >
      <Canvas
        shadows
        dpr={isTouchScreen ? [1, 1.5] : [1, 2]}
        camera={{ position: [0, 10.2, 7.4], fov: isTouchScreen ? 48 : 42, near: 0.1, far: 100 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <Suspense fallback={null}>
          <PuzzleWorld />
        </Suspense>
      </Canvas>
    </div>
  );
};
