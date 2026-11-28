import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { clusterBodyRegistry, usePuzzleStore } from '../store/usePuzzleStore';
import {
  coopPuzzleBridge,
  remoteClusterTargets,
  useCoopStore,
} from '../store/useCoopStore';
import {
  extractYaw,
  hasSnapCandidate,
  isQuaternionFaceUp,
  makeFlatQuaternion,
  snapYaw,
} from '../engine/snapLogic';
import { soundEngine } from '../engine/audio';
import { TABLE_PLAY_DEPTH, TABLE_PLAY_WIDTH } from './Tabletop';
import { QuatTuple, Vec3Tuple } from '../types/puzzle';

interface DragContextValue {
  startDrag: (
    clusterId: string,
    hitPoint: THREE.Vector3,
    pointerId: number,
    pointerType: string,
    clientX: number,
    clientY: number
  ) => void;
  quickFlipCluster: (clusterId: string) => void;
}

const DragContext = createContext<DragContextValue>({
  startDrag: () => {},
  quickFlipCluster: () => {},
});

export const useDragController = () => useContext(DragContext);

/**
 * Imperative action bridge allowing HUD touch buttons (Rotate / Flip / Ping)
 * to act on either the currently held piece mid-air OR the selected piece on the table.
 */
export const pieceActionBridge: {
  rotate?: (direction: 1 | -1) => void;
  flip?: () => void;
  pingSelected?: () => void;
} = {};

interface ActiveDragState {
  clusterId: string;
  pointerId: number;
  isTouch: boolean;
  startClientX: number;
  startClientY: number;
  movedPixels: number;
  ndc: THREE.Vector2;
  offsetX: number;
  offsetZ: number;
  hoverY: number;
  currentPos: THREE.Vector3;
  currentQuat: THREE.Quaternion;
  targetYaw: number;
  targetFaceUp: boolean;
  flipFromRoll: number;
  flipToRoll: number;
  flipProgress: number;
  lastHintCheckAt: number;
  lastNetSendAt: number;
}

interface QuickTransformAnim {
  clusterId: string;
  originPos: THREE.Vector3;
  fromYaw: number;
  toYaw: number;
  fromRoll: number;
  toRoll: number;
  arcHeight: number;
  progress: number;
  lastNetSendAt: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const HOVER_PLANE = new THREE.Plane(UP, 0);
const TABLE_PLANE = new THREE.Plane(UP, -0.05);
const RAY_HIT = new THREE.Vector3();
const CURSOR_HIT = new THREE.Vector3();
const TMP_Q_YAW = new THREE.Quaternion();
const TMP_Q_ROLL = new THREE.Quaternion();
const TMP_Q_TARGET = new THREE.Quaternion();
const REMOTE_CUR_POS = new THREE.Vector3();
const REMOTE_TGT_POS = new THREE.Vector3();
const REMOTE_CUR_Q = new THREE.Quaternion();
const REMOTE_TGT_Q = new THREE.Quaternion();

export const DragController: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { camera, gl, pointer, raycaster } = useThree();
  const { rapier } = useRapier();

  const dragRef = useRef<ActiveDragState | null>(null);
  const quickAnimRef = useRef<QuickTransformAnim | null>(null);
  const lastTapRef = useRef<{ clusterId: string; time: number; x: number; y: number } | null>(null);
  const lastCursorSendAtRef = useRef(0);
  const remoteKinematicIdsRef = useRef<Set<string>>(new Set());

  const clientToNdc = useCallback(
    (clientX: number, clientY: number, out: THREE.Vector2) => {
      const rect = gl.domElement.getBoundingClientRect();
      out.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
    },
    [gl]
  );

  const launchQuickTransform = useCallback(
    (clusterId: string, opts: { deltaYaw?: number; flip?: boolean }) => {
      const store = usePuzzleStore.getState();
      if (store.isPouring || dragRef.current || quickAnimRef.current || !store.config) return;

      const coop = useCoopStore.getState();
      if (coop.isClusterLockedByOther(clusterId)) return;

      const body = clusterBodyRegistry.get(clusterId);
      if (!body) return;

      const t = body.translation();
      const r = body.rotation();
      const qTuple: QuatTuple = [r.x, r.y, r.z, r.w];
      const currentlyFaceUp = isQuaternionFaceUp(qTuple);
      const baseYaw = snapYaw(extractYaw(qTuple), store.config.rotationEnabled);

      try {
        body.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
      } catch {
        return;
      }

      const fromRoll = currentlyFaceUp ? 0 : Math.PI;
      const toRoll = opts.flip ? (currentlyFaceUp ? Math.PI : 0) : fromRoll;
      const toYaw = baseYaw + (opts.deltaYaw ?? 0);

      coop.sendGrabCluster(clusterId);
      store.setSelectedClusterId(clusterId);

      quickAnimRef.current = {
        clusterId,
        originPos: new THREE.Vector3(t.x, Math.max(t.y, store.config.pieceThickness * 0.55), t.z),
        fromYaw: baseYaw,
        toYaw,
        fromRoll,
        toRoll,
        arcHeight: opts.flip ? 0.52 : 0.28,
        progress: 0,
        lastNetSendAt: 0,
      };

      if (opts.flip) {
        soundEngine.playFlip();
      } else {
        soundEngine.playPickup();
      }
    },
    [rapier]
  );

  const quickFlipCluster = useCallback(
    (clusterId: string) => {
      launchQuickTransform(clusterId, { flip: true });
    },
    [launchQuickTransform]
  );

  const finishDrag = useCallback(
    (skipNetworkDrop = false) => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;

      const store = usePuzzleStore.getState();
      store.setDraggingClusterId(null);
      store.setSnapHintPoint(null);
      gl.domElement.style.cursor = 'auto';

      const body = clusterBodyRegistry.get(drag.clusterId);
      if (!body) return;

      const finalYaw = snapYaw(drag.targetYaw, store.config?.rotationEnabled ?? true);
      const finalQuat: QuatTuple = makeFlatQuaternion(finalYaw, drag.targetFaceUp);
      const pieceThickness = store.config?.pieceThickness ?? 0.05;
      const dropY = Math.max(pieceThickness * 0.65, drag.currentPos.y * 0.55);
      const finalPos: Vec3Tuple = [drag.currentPos.x, dropY, drag.currentPos.z];

      try {
        body.setBodyType(rapier.RigidBodyType.Dynamic, true);
        body.setTranslation({ x: finalPos[0], y: finalPos[1], z: finalPos[2] }, true);
        body.setRotation(
          { x: finalQuat[0], y: finalQuat[1], z: finalQuat[2], w: finalQuat[3] },
          true
        );
        body.setLinvel({ x: 0, y: -0.5, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } catch {
        // Body may have unmounted
      }

      if (!skipNetworkDrop) {
        useCoopStore.getState().sendDropCluster(drag.clusterId, finalPos, finalQuat);
        store.attemptSnapOnDrop(drag.clusterId, finalPos, finalQuat);
      }

      // Detect crisp touch double-tap on the same piece to flip in place
      if (drag.isTouch && drag.movedPixels < 18 && !skipNetworkDrop) {
        const now = performance.now();
        const prev = lastTapRef.current;
        if (
          prev &&
          prev.clusterId === drag.clusterId &&
          now - prev.time < 340 &&
          Math.hypot(prev.x - drag.startClientX, prev.y - drag.startClientY) < 42
        ) {
          lastTapRef.current = null;
          quickFlipCluster(drag.clusterId);
        } else {
          lastTapRef.current = {
            clusterId: drag.clusterId,
            time: now,
            x: drag.startClientX,
            y: drag.startClientY,
          };
        }
      }
    },
    [gl, quickFlipCluster, rapier]
  );

  // Register HUD touch action bridge (works both while actively dragging AND on selected piece)
  useEffect(() => {
    pieceActionBridge.rotate = (dir) => {
      const store = usePuzzleStore.getState();
      if (!store.config?.rotationEnabled) return;

      const drag = dragRef.current;
      if (drag) {
        drag.targetYaw += dir * (Math.PI / 2);
        soundEngine.playPickup();
        return;
      }
      if (store.selectedClusterId) {
        launchQuickTransform(store.selectedClusterId, { deltaYaw: dir * (Math.PI / 2) });
      }
    };

    pieceActionBridge.flip = () => {
      const drag = dragRef.current;
      if (drag) {
        const curRoll = THREE.MathUtils.lerp(drag.flipFromRoll, drag.flipToRoll, drag.flipProgress);
        drag.targetFaceUp = !drag.targetFaceUp;
        drag.flipFromRoll = curRoll;
        drag.flipToRoll = drag.targetFaceUp ? 0 : Math.PI;
        drag.flipProgress = 0;
        soundEngine.playFlip();
        return;
      }
      const selectedId = usePuzzleStore.getState().selectedClusterId;
      if (selectedId) {
        launchQuickTransform(selectedId, { flip: true });
      }
    };

    pieceActionBridge.pingSelected = () => {
      const coop = useCoopStore.getState();
      if (coop.status !== 'connected') return;
      const targetId = dragRef.current?.clusterId ?? usePuzzleStore.getState().selectedClusterId;
      if (targetId) {
        const body = clusterBodyRegistry.get(targetId);
        if (body) {
          const t = body.translation();
          coop.sendPingTable([t.x, 0.08, t.z]);
          return;
        }
      }
      coop.sendPingTable([0, 0.08, 0]);
    };

    return () => {
      pieceActionBridge.rotate = undefined;
      pieceActionBridge.flip = undefined;
      pieceActionBridge.pingSelected = undefined;
    };
  }, [launchQuickTransform]);

  // If server denies a lock due to a 1ms race with a teammate, cleanly cancel local drag
  useEffect(() => {
    coopPuzzleBridge.onLockDenied = (deniedClusterId: string) => {
      if (dragRef.current?.clusterId === deniedClusterId) {
        finishDrag(true);
      }
    };
    return () => {
      coopPuzzleBridge.onLockDenied = undefined;
    };
  }, [finishDrag]);

  const startDrag = useCallback(
    (
      clusterId: string,
      hitPoint: THREE.Vector3,
      pointerId: number,
      pointerType: string,
      clientX: number,
      clientY: number
    ) => {
      const store = usePuzzleStore.getState();
      if (store.isPouring || !store.config) return;
      if (dragRef.current) return; // Already dragging with another finger
      if (quickAnimRef.current?.clusterId === clusterId) return;

      const coop = useCoopStore.getState();
      if (coop.isClusterLockedByOther(clusterId)) return;

      const body = clusterBodyRegistry.get(clusterId);
      if (!body) return;

      const t = body.translation();
      const r = body.rotation();
      const qTuple: QuatTuple = [r.x, r.y, r.z, r.w];
      const faceUp = isQuaternionFaceUp(qTuple);
      const rawYaw = extractYaw(qTuple);
      const targetYaw = snapYaw(rawYaw, store.config.rotationEnabled);
      const isTouch = pointerType === 'touch';
      const hoverY = Math.max(isTouch ? 0.52 : 0.42, store.config.pieceThickness * (isTouch ? 7.5 : 6.5));

      try {
        body.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } catch {
        return;
      }

      const ndc = new THREE.Vector2();
      clientToNdc(clientX, clientY, ndc);

      const roll = faceUp ? 0 : Math.PI;
      dragRef.current = {
        clusterId,
        pointerId,
        isTouch,
        startClientX: clientX,
        startClientY: clientY,
        movedPixels: 0,
        ndc,
        offsetX: t.x - hitPoint.x,
        offsetZ: t.z - hitPoint.z,
        hoverY,
        currentPos: new THREE.Vector3(t.x, Math.max(t.y, store.config.pieceThickness * 0.5), t.z),
        currentQuat: new THREE.Quaternion(r.x, r.y, r.z, r.w),
        targetYaw,
        targetFaceUp: faceUp,
        flipFromRoll: roll,
        flipToRoll: roll,
        flipProgress: 1,
        lastHintCheckAt: 0,
        lastNetSendAt: 0,
      };

      coop.sendGrabCluster(clusterId);
      store.setDraggingClusterId(clusterId);
      store.setSelectedClusterId(clusterId);
      soundEngine.playPickup();
      if (!isTouch) {
        gl.domElement.style.cursor = 'grabbing';
      }
    },
    [clientToNdc, gl, rapier]
  );

  // Per-pointer-ID global move/up/cancel + keyboard controls
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      clientToNdc(e.clientX, e.clientY, drag.ndc);
      const dist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
      if (dist > drag.movedPixels) {
        drag.movedPixels = dist;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      finishDrag();
    };

    const onPointerCancel = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      finishDrag();
    };

    const onBlur = () => finishDrag();

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const key = e.key.toLowerCase();

      if (key === 'p' && useCoopStore.getState().status === 'connected') {
        raycaster.setFromCamera(pointer, camera);
        if (raycaster.ray.intersectPlane(TABLE_PLANE, CURSOR_HIT)) {
          useCoopStore.getState().sendPingTable([CURSOR_HIT.x, 0.08, CURSOR_HIT.z]);
        }
        return;
      }

      const store = usePuzzleStore.getState();
      const rotEnabled = store.config?.rotationEnabled ?? true;

      if ((key === 'r' || key === 'e') && rotEnabled) {
        e.preventDefault();
        pieceActionBridge.rotate?.(-1);
      } else if (key === 'q' && rotEnabled) {
        e.preventDefault();
        pieceActionBridge.rotate?.(1);
      } else if (key === 'f' || key === ' ') {
        if (dragRef.current || store.selectedClusterId) {
          e.preventDefault();
          pieceActionBridge.flip?.();
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [camera, clientToNdc, finishDrag, pointer, raycaster]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = performance.now();
    const coop = useCoopStore.getState();

    // 0. Stream local 3D cursor onto table for teammates (~20Hz)
    if (coop.status === 'connected' && now - lastCursorSendAtRef.current > 50) {
      lastCursorSendAtRef.current = now;
      const cursorNdc = dragRef.current ? dragRef.current.ndc : pointer;
      raycaster.setFromCamera(cursorNdc, camera);
      if (raycaster.ray.intersectPlane(TABLE_PLANE, CURSOR_HIT)) {
        const clampedX = THREE.MathUtils.clamp(
          CURSOR_HIT.x,
          -TABLE_PLAY_WIDTH * 0.5,
          TABLE_PLAY_WIDTH * 0.5
        );
        const clampedZ = THREE.MathUtils.clamp(
          CURSOR_HIT.z,
          -TABLE_PLAY_DEPTH * 0.5,
          TABLE_PLAY_DEPTH * 0.5
        );
        coop.sendCursorMove([clampedX, 0.2, clampedZ]);
      }
    }

    // 1. Smoothly interpolate remotely-held clusters
    if (remoteClusterTargets.size > 0) {
      for (const [cid, target] of Array.from(remoteClusterTargets.entries())) {
        if (dragRef.current?.clusterId === cid) continue;
        const body = clusterBodyRegistry.get(cid);
        if (!body) continue;

        try {
          if (target.justDropped) {
            body.setBodyType(rapier.RigidBodyType.Dynamic, true);
            body.setTranslation(
              { x: target.position[0], y: target.position[1], z: target.position[2] },
              true
            );
            body.setRotation(
              {
                x: target.quaternion[0],
                y: target.quaternion[1],
                z: target.quaternion[2],
                w: target.quaternion[3],
              },
              true
            );
            body.setLinvel({ x: 0, y: -0.35, z: 0 }, true);
            body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            remoteKinematicIdsRef.current.delete(cid);
            remoteClusterTargets.delete(cid);
            soundEngine.playClack(0.35);
          } else {
            if (!remoteKinematicIdsRef.current.has(cid)) {
              body.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
              remoteKinematicIdsRef.current.add(cid);
            }
            const curT = body.translation();
            const curR = body.rotation();
            REMOTE_CUR_POS.set(curT.x, curT.y, curT.z);
            REMOTE_TGT_POS.set(target.position[0], target.position[1], target.position[2]);
            REMOTE_CUR_POS.lerp(REMOTE_TGT_POS, 1 - Math.exp(-20 * dt));

            REMOTE_CUR_Q.set(curR.x, curR.y, curR.z, curR.w);
            REMOTE_TGT_Q.set(
              target.quaternion[0],
              target.quaternion[1],
              target.quaternion[2],
              target.quaternion[3]
            );
            REMOTE_CUR_Q.slerp(REMOTE_TGT_Q, 1 - Math.exp(-20 * dt));

            body.setNextKinematicTranslation({
              x: REMOTE_CUR_POS.x,
              y: REMOTE_CUR_POS.y,
              z: REMOTE_CUR_POS.z,
            });
            body.setNextKinematicRotation({
              x: REMOTE_CUR_Q.x,
              y: REMOTE_CUR_Q.y,
              z: REMOTE_CUR_Q.z,
              w: REMOTE_CUR_Q.w,
            });
          }
        } catch {
          remoteKinematicIdsRef.current.delete(cid);
          remoteClusterTargets.delete(cid);
        }
      }
    }

    // 2. Handle active quick flip/rotate animation (double-tap or HUD touch button)
    const qa = quickAnimRef.current;
    if (qa) {
      const body = clusterBodyRegistry.get(qa.clusterId);
      if (!body) {
        quickAnimRef.current = null;
      } else {
        qa.progress = Math.min(1, qa.progress + dt * 4.8);
        const ease =
          qa.progress < 0.5
            ? 2 * qa.progress * qa.progress
            : 1 - Math.pow(-2 * qa.progress + 2, 2) / 2;
        const arcY = qa.originPos.y + Math.sin(qa.progress * Math.PI) * qa.arcHeight;
        const yaw = THREE.MathUtils.lerp(qa.fromYaw, qa.toYaw, ease);
        const roll = THREE.MathUtils.lerp(qa.fromRoll, qa.toRoll, ease);

        TMP_Q_YAW.setFromAxisAngle(UP, yaw);
        TMP_Q_ROLL.setFromAxisAngle(Z_AXIS, roll);
        TMP_Q_TARGET.copy(TMP_Q_YAW).multiply(TMP_Q_ROLL);

        try {
          body.setNextKinematicTranslation({ x: qa.originPos.x, y: arcY, z: qa.originPos.z });
          body.setNextKinematicRotation({
            x: TMP_Q_TARGET.x,
            y: TMP_Q_TARGET.y,
            z: TMP_Q_TARGET.z,
            w: TMP_Q_TARGET.w,
          });
        } catch {
          quickAnimRef.current = null;
        }

        if (now - qa.lastNetSendAt > 40) {
          qa.lastNetSendAt = now;
          coop.sendMoveCluster(
            qa.clusterId,
            [qa.originPos.x, arcY, qa.originPos.z],
            [TMP_Q_TARGET.x, TMP_Q_TARGET.y, TMP_Q_TARGET.z, TMP_Q_TARGET.w]
          );
        }

        if (qa.progress >= 1) {
          quickAnimRef.current = null;
          const finalFaceUp = qa.toRoll === 0;
          const finalQuat = makeFlatQuaternion(qa.toYaw, finalFaceUp);
          const finalPos: Vec3Tuple = [qa.originPos.x, qa.originPos.y + 0.04, qa.originPos.z];
          try {
            body.setBodyType(rapier.RigidBodyType.Dynamic, true);
            body.setLinvel({ x: 0, y: -0.25, z: 0 }, true);
            body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          } catch {
            // ignore
          }
          coop.sendDropCluster(qa.clusterId, finalPos, finalQuat);
          usePuzzleStore.getState().attemptSnapOnDrop(qa.clusterId, finalPos, finalQuat);
        }
      }
    }

    // 3. Handle active kinematic hover drag using the owning pointer's exact NDC
    const drag = dragRef.current;
    if (!drag) return;

    const body = clusterBodyRegistry.get(drag.clusterId);
    if (!body) {
      finishDrag();
      return;
    }

    HOVER_PLANE.constant = -drag.hoverY;
    raycaster.setFromCamera(drag.ndc, camera);
    const hit = raycaster.ray.intersectPlane(HOVER_PLANE, RAY_HIT);

    if (hit) {
      const marginX = TABLE_PLAY_WIDTH * 0.5 - 0.55;
      const marginZ = TABLE_PLAY_DEPTH * 0.5 - 0.55;
      const targetX = THREE.MathUtils.clamp(hit.x + drag.offsetX, -marginX, marginX);
      const targetZ = THREE.MathUtils.clamp(hit.z + drag.offsetZ, -marginZ, marginZ);

      const lerpFactor = 1 - Math.exp(-22 * dt);
      drag.currentPos.x = THREE.MathUtils.lerp(drag.currentPos.x, targetX, lerpFactor);
      drag.currentPos.z = THREE.MathUtils.lerp(drag.currentPos.z, targetZ, lerpFactor);
    }

    if (drag.flipProgress < 1) {
      drag.flipProgress = Math.min(1, drag.flipProgress + dt * 5.2);
    }
    const flipEase =
      drag.flipProgress < 0.5
        ? 2 * drag.flipProgress * drag.flipProgress
        : 1 - Math.pow(-2 * drag.flipProgress + 2, 2) / 2;
    const flipArcBoost = drag.flipProgress < 1 ? Math.sin(drag.flipProgress * Math.PI) * 0.45 : 0;

    const targetY = drag.hoverY + flipArcBoost;
    drag.currentPos.y = THREE.MathUtils.lerp(drag.currentPos.y, targetY, 1 - Math.exp(-16 * dt));

    const curRoll = THREE.MathUtils.lerp(drag.flipFromRoll, drag.flipToRoll, flipEase);
    TMP_Q_YAW.setFromAxisAngle(UP, drag.targetYaw);
    TMP_Q_ROLL.setFromAxisAngle(Z_AXIS, curRoll);
    TMP_Q_TARGET.copy(TMP_Q_YAW).multiply(TMP_Q_ROLL);
    drag.currentQuat.slerp(TMP_Q_TARGET, 1 - Math.exp(-18 * dt));

    try {
      body.setNextKinematicTranslation({
        x: drag.currentPos.x,
        y: drag.currentPos.y,
        z: drag.currentPos.z,
      });
      body.setNextKinematicRotation({
        x: drag.currentQuat.x,
        y: drag.currentQuat.y,
        z: drag.currentQuat.z,
        w: drag.currentQuat.w,
      });
    } catch {
      finishDrag();
      return;
    }

    if (coop.status === 'connected' && now - drag.lastNetSendAt > 38) {
      drag.lastNetSendAt = now;
      coop.sendMoveCluster(
        drag.clusterId,
        [drag.currentPos.x, drag.currentPos.y, drag.currentPos.z],
        [drag.currentQuat.x, drag.currentQuat.y, drag.currentQuat.z, drag.currentQuat.w]
      );
    }

    if (now - drag.lastHintCheckAt > 95) {
      drag.lastHintCheckAt = now;
      const store = usePuzzleStore.getState();
      if (store.config && drag.targetFaceUp) {
        const liveAll = store.clusters.map((c) => {
          if (c.id === drag.clusterId) {
            return {
              ...c,
              position: [drag.currentPos.x, drag.currentPos.y, drag.currentPos.z] as Vec3Tuple,
              quaternion: makeFlatQuaternion(drag.targetYaw, true),
            };
          }
          const b = clusterBodyRegistry.get(c.id);
          if (!b) return c;
          try {
            const bt = b.translation();
            const br = b.rotation();
            return {
              ...c,
              position: [bt.x, bt.y, bt.z] as Vec3Tuple,
              quaternion: [br.x, br.y, br.z, br.w] as QuatTuple,
            };
          } catch {
            return c;
          }
        });
        const active = liveAll.find((c) => c.id === drag.clusterId);
        const hint = active
          ? hasSnapCandidate(active, liveAll, store.piecesMeta, store.config)
          : null;
        const prev = store.snapHintPoint;
        if (hint && (!prev || Math.hypot(hint[0] - prev[0], hint[2] - prev[2]) > 0.05)) {
          store.setSnapHintPoint(hint);
        } else if (!hint && prev) {
          store.setSnapHintPoint(null);
        }
      }
    }
  });

  return (
    <DragContext.Provider value={{ startDrag, quickFlipCluster }}>
      {children}
    </DragContext.Provider>
  );
};
