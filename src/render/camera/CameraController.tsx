import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { useTownStore } from "../store/useTownStore";
import { useSimulationStore } from "../store/useSimulationStore";
import { usePedestrianUiStore } from "../../ui/stores/pedestrian-ui-store";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";
import { cameraTransitionSeconds, easeInOutCubic, resolveCameraShot, resolveWelcomeShot, welcomeFov } from "./camera-presets";

interface OrbitLike {
  target: THREE.Vector3;
  update: () => void;
}

const FOLLOW_DISTANCE = 11;
const FOLLOW_HEIGHT = 6;
const FOLLOW_TARGET_HEIGHT = 1.05;
const FOLLOW_CANDIDATES = 8;
const OVERHEAD_SIDE = 1.2;
const OVERHEAD_HEIGHT = 13;
const followGoal = new THREE.Vector3();
const followWanted = new THREE.Vector3();
const followProbe = new THREE.Vector3();
const followRay = new THREE.Raycaster();
const followAim = new THREE.Vector3();
const angleGap = (a: number, b: number): number => {
  if (!Number.isFinite(b)) return Math.PI;
  const diff = Math.atan2(Math.sin(a - b), Math.cos(a - b));
  return diff;
};
const followDir = new THREE.Vector3();

const FOLLOWED_RIGS = ["pedestrians", "vehicles", "boats"];

function inPedestrianRig(object: THREE.Object3D): boolean {
  for (let node: THREE.Object3D | null = object; node; node = node.parent) {
    if (FOLLOWED_RIGS.includes(node.name)) return true;
  }
  return false;
}

/** True when a wall, roof or prop sits between the resident and the camera. */
function isOccluded(scene: THREE.Scene, from: THREE.Vector3, to: THREE.Vector3): boolean {
  followDir.copy(to).sub(from);
  const distance = followDir.length();
  if (distance < 0.01) return false;
  followDir.divideScalar(distance);
  followRay.set(from, followDir);
  followRay.far = distance;
  for (const hit of followRay.intersectObjects(scene.children, true)) {
    const object = hit.object as THREE.Mesh;
    if ((object as unknown as { isLine?: boolean }).isLine) continue;
    if (inPedestrianRig(object)) continue;
    return true;
  }
  return false;
}

/**
 * Picks the first surrounding direction whose sight line to the resident is
 * clear, starting behind the walker. A doorway-facing resident has a wall
 * behind them, so a fixed offset alone reads as a roof filling the screen.
 */
function pickFollowOffset(
  scene: THREE.Scene,
  target: THREE.Vector3,
  heading: number,
  distance = FOLLOW_DISTANCE,
  height = FOLLOW_HEIGHT,
): THREE.Vector3 {
  for (let step = 0; step < FOLLOW_CANDIDATES; step += 1) {
    const turn = step === 0 ? 0 : (step % 2 === 1 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 4);
    const angle = heading + Math.PI + turn;
    const offset = new THREE.Vector3(
      Math.sin(angle) * distance,
      height,
      Math.cos(angle) * distance,
    );
    followProbe.copy(target).add(offset);
    if (!isOccluded(scene, target, followProbe)) return offset;
  }
  return new THREE.Vector3(OVERHEAD_SIDE, OVERHEAD_HEIGHT, OVERHEAD_SIDE);
}

/**
 * One preset-to-preset ride. The buffers live in a ref so a frame never
 * allocates: the tween only writes existing vectors.
 */
interface CameraTween {
  active: boolean;
  elapsed: number;
  duration: number;
  fromPosition: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toPosition: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromFov: number;
  toFov: number;
}

function createTween(): CameraTween {
  return {
    active: false,
    elapsed: 0,
    duration: 1,
    fromPosition: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toPosition: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
    fromFov: 45,
    toFov: 45,
  };
}

/** Where the camera is currently aiming, even when OrbitControls is unavailable. */
function currentAim(orbit: OrbitLike | null, camera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
  if (orbit?.target) return out.copy(orbit.target);
  camera.getWorldDirection(out);
  return out.multiplyScalar(30).add(camera.position);
}

function applyAim(orbit: OrbitLike | null, camera: THREE.Camera, target: readonly [number, number, number]): void {
  if (orbit?.target) {
    orbit.target.set(target[0], target[1], target[2]);
    orbit.update();
    return;
  }
  camera.lookAt(target[0], target[1], target[2]);
}

function applyFov(camera: THREE.Camera, fov: number): void {
  if (!(camera instanceof THREE.PerspectiveCamera)) return;
  if (Math.abs(camera.fov - fov) < 1e-4) return;
  camera.fov = fov;
  camera.updateProjectionMatrix();
}

export function CameraController() {
  const { camera, controls, scene, size } = useThree();
  const aspect = size.width / Math.max(size.height, 1);
  const world = useTownStore((s) => s.world);
  const preset = useTownStore((s) => s.cameraPreset);
  const welcomeCamera = useTownStore((s) => s.welcomeCamera);
  const style = world.stylePreset ?? "modern";
  const worldRef = useRef(world);
  worldRef.current = world;
  const appliedRef = useRef<string>("");
  const aimedRef = useRef(false);
  const tweenRef = useRef<CameraTween | null>(null);
  if (!tweenRef.current) tweenRef.current = createTween();
  const focusRequest = useTownStore((s) => s.focusRequest);
  const followResidentId = usePedestrianUiStore((s) => s.followResidentId);
  const followVehicleId = useTransportUiStore((s) => s.followVehicleId);
  const followBoatId = useTransportUiStore((s) => s.followBoatId);
  const followOffset = useRef<THREE.Vector3 | null>(null);
  const followHeading = useRef<number>(Number.NaN);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("perf")) return;
    (window as unknown as { __ltCamera?: THREE.Camera }).__ltCamera = camera;
    (window as unknown as { __ltOrbit?: unknown }).__ltOrbit = controls;
  }, [camera, controls]);

  useEffect(() => {
    if (!controls || aimedRef.current) return;
    const shot = welcomeCamera
      ? resolveWelcomeShot(worldRef.current, aspect)
      : resolveCameraShot(worldRef.current, preset, aspect);
    if (!shot.available) return;
    aimedRef.current = true;
    applyAim(controls as unknown as OrbitLike, camera, shot.target);
  }, [camera, controls, preset, welcomeCamera, aspect]);

  // A preset change rides over 0.8-1.8 s; the very first shot and a resize land
  // instantly, and an unavailable view leaves the camera where the user had it.
  useEffect(() => {
    const shot = welcomeCamera
      ? resolveWelcomeShot(worldRef.current, aspect)
      : resolveCameraShot(worldRef.current, preset, aspect);
    const fov = welcomeCamera ? welcomeFov(shot.fov, aspect) : shot.fov;
    const aspectKey = welcomeCamera
      ? `welcome:${aspect.toFixed(3)}`
      : preset === "J"
        ? `temple:${aspect.toFixed(3)}`
        : "preset";
    const key = `${style}:${preset}:${aspectKey}`;
    const orbit = controls as unknown as OrbitLike | null;
    const tween = tweenRef.current as CameraTween;
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.far = Math.max(600, Math.max(worldRef.current.config.width, worldRef.current.config.depth) * 6);
      camera.updateProjectionMatrix();
    }
    if (!shot.available) {
      tween.active = false;
      appliedRef.current = key;
      return;
    }
    if (key === appliedRef.current) return;
    const first = appliedRef.current === "";
    appliedRef.current = key;
    tween.active = false;
    if (first) {
      camera.position.set(...shot.position);
      applyAim(orbit, camera, shot.target);
      applyFov(camera, fov);
      return;
    }
    const fromFov = camera instanceof THREE.PerspectiveCamera ? camera.fov : fov;
    tween.duration = cameraTransitionSeconds(
      { position: camera.position.toArray(), target: currentAim(orbit, camera, followAim).toArray() },
      { position: shot.position, target: shot.target },
    );
    tween.fromPosition.copy(camera.position);
    tween.fromTarget.copy(currentAim(orbit, camera, followAim));
    tween.toPosition.set(...shot.position);
    tween.toTarget.set(...shot.target);
    tween.fromFov = fromFov;
    tween.toFov = fov;
    tween.elapsed = 0;
    tween.active = true;
  }, [camera, controls, preset, style, welcomeCamera, aspect]);

  // A focus request wins over the preset once, then orbit control returns to the user.
  useEffect(() => {
    if (!focusRequest) return;
    const tween = tweenRef.current as CameraTween;
    tween.active = false;
    camera.position.set(...focusRequest.position);
    applyAim(controls as unknown as OrbitLike | null, camera, focusRequest.target);
  }, [camera, controls, focusRequest]);

  // Camera follow: a smooth chase rig that re-picks its angle only when the
  // resident turns onto a different street, so the shot cannot spin.
  useEffect(() => {
    followOffset.current = null;
    followHeading.current = Number.NaN;
    const tween = tweenRef.current as CameraTween;
    tween.active = false;
  }, [followResidentId, followVehicleId, followBoatId]);

  useFrame((_state, delta) => {
    const tween = tweenRef.current as CameraTween;
    if (!tween.active) return;
    const orbit = controls as unknown as OrbitLike | null;
    tween.elapsed = Math.min(tween.duration, tween.elapsed + Math.min(delta, 0.1));
    const k = easeInOutCubic(tween.duration > 0 ? tween.elapsed / tween.duration : 1);
    camera.position.lerpVectors(tween.fromPosition, tween.toPosition, k);
    if (orbit?.target) orbit.target.lerpVectors(tween.fromTarget, tween.toTarget, k);
    if (camera instanceof THREE.PerspectiveCamera) {
      const fov = tween.fromFov + (tween.toFov - tween.fromFov) * k;
      if (Math.abs(camera.fov - fov) > 1e-4) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
    if (orbit?.update) orbit.update();
    else camera.lookAt(tween.toTarget);
    if (tween.elapsed >= tween.duration) tween.active = false;
  });

  useFrame((_state, delta) => {
    if (!followResidentId && !followVehicleId && !followBoatId) return;
    const engine = useSimulationStore.getState().simulation?.engine;
    const walker = followResidentId ? engine?.pedestrianTransform(followResidentId) : undefined;
    const cart = !walker && followVehicleId ? engine?.vehicleTransform(followVehicleId) : undefined;
    const hull = !walker && !cart && followBoatId ? engine?.boatTransform(followBoatId) : undefined;
    const spot = walker?.position ?? cart?.position ?? hull?.position;
    if (!spot) return;
    const orbit = controls as unknown as OrbitLike | null;
    const target = orbit?.target ?? followGoal;
    const lift = hull ? 1.6 : cart ? 1.4 : FOLLOW_TARGET_HEIGHT;
    followGoal.set(spot.x, spot.y + lift, spot.z);
    const smoothing = 1 - Math.exp(-6 * Math.min(delta, 0.25));
    target.lerp(followGoal, smoothing);

    const heading = walker ? walker.rotation : cart ? cart.rotation : (hull?.heading ?? Number.NaN);
    const turned = Math.abs(angleGap(heading, followHeading.current)) > Math.PI / 3;
    if (!followOffset.current || turned) {
      followHeading.current = heading;
      followOffset.current = pickFollowOffset(
        scene,
        followGoal,
        heading,
        hull ? 30 : cart ? 15 : FOLLOW_DISTANCE,
        hull ? 11 : cart ? 7.5 : FOLLOW_HEIGHT,
      );
    }

    followWanted.copy(target).add(followOffset.current);
    camera.position.lerp(followWanted, smoothing);
    if (orbit?.update) {
      orbit.update();
    } else {
      camera.lookAt(target);
    }
  });

  return (
    <OrbitControls
      makeDefault
      target={[0, 0, 0]}
      maxPolarAngle={Math.PI / 2 - 0.04}
      minDistance={3}
      maxDistance={620}
      enableDamping
      dampingFactor={0.08}
    />
  );
}
