import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { setAudioListener } from "./audio-listener";

/** Publishes the camera ground position at 4 Hz; no React state, no re-render. */
export function AudioCameraProbe() {
  const last = useRef(0);
  useFrame((state) => {
    const now = performance.now();
    if (now - last.current < 250) return;
    last.current = now;
    const controls = (state as unknown as { controls?: { target?: { x: number; z: number } } }).controls;
    const target = controls?.target;
    if (target) setAudioListener(target.x, target.z);
    else setAudioListener(state.camera.position.x, state.camera.position.z);
  });
  return null;
}