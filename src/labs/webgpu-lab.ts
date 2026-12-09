/**
 * Lesson 8 lab. Deliberately outside `src/render`: nothing here ships in the app,
 * and `webgpu-lab.html` is not a Vite entry, so `npm run build` ignores it.
 */
import * as THREE from "three/webgpu";
import {
  cameraPosition,
  clamp,
  dot,
  float,
  mix,
  mx_noise_float,
  normalize,
  positionWorld,
  pow,
  time,
  vec3,
} from "three/tsl";

const hud = document.getElementById("hud") as HTMLDivElement;

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#101820");

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 400);
camera.position.set(11, 7.5, 13);
camera.lookAt(0, 0.4, 0);

scene.add(new THREE.HemisphereLight("#cfe6ff", "#2a2f26", 1.6));
const sun = new THREE.DirectionalLight("#fff2d8", 2.4);
sun.position.set(8, 12, 6);
scene.add(sun);

const ground = new THREE.Mesh(new THREE.BoxGeometry(40, 0.4, 40), new THREE.MeshStandardNodeMaterial({ color: "#3a4238" }));
ground.position.y = -0.2;
scene.add(ground);

for (let i = 0; i < 6; i += 1) {
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 1 + (i % 3) * 0.8, 1.2),
    new THREE.MeshStandardNodeMaterial({ color: new THREE.Color().setHSL(0.08 + i * 0.05, 0.45, 0.55) })
  );
  box.position.set(Math.cos(i * 1.1) * 6, 0.6 + (i % 3) * 0.4, Math.sin(i * 1.1) * 6);
  scene.add(box);
}

/**
 * The TSL half of the lesson: the same ripple idea as the shipped GLSL water,
 * but written as node composition — no shader string, and it would compile to
 * WGSL or GLSL depending on the backend.
 */
type FloatNode = ReturnType<typeof float>;

const rippleHeight = (x: FloatNode, z: FloatNode) => {
  const t = time.mul(0.35);
  const octave = (freq: number, speed: number) =>
    mx_noise_float(vec3(x.mul(freq), z.mul(freq), t.mul(speed)));
  return octave(0.55, 1)
    .add(octave(1.4, 1.4).mul(0.5))
    .add(octave(3.1, 1.9).mul(0.25));
};

const waterMaterial = new THREE.MeshStandardNodeMaterial({ color: "#ffffff", roughness: 0.18, metalness: 0.0 });
const height = rippleHeight(positionWorld.x, positionWorld.z);
const level = clamp(height.mul(0.6).add(0.5), 0, 1);
const glint = pow(level, 6);
const viewDir = normalize(cameraPosition.sub(positionWorld));
const fresnel = pow(float(1).sub(clamp(dot(normalize(positionWorld.sub(cameraPosition)), viewDir), 0, 1)), 1);
waterMaterial.colorNode = mix(
  vec3(0.10, 0.24, 0.28).toVar(),
  vec3(0.34, 0.52, 0.56),
  level
).add(vec3(0.85, 0.93, 1.0).mul(glint.mul(0.5)));
waterMaterial.emissiveNode = vec3(0.06, 0.12, 0.14).mul(fresnel.mul(0.0).add(0.12));

const water = new THREE.Mesh(new THREE.PlaneGeometry(26, 26, 1, 1), waterMaterial);
water.rotation.x = -Math.PI / 2;
water.position.y = 0.02;
scene.add(water);

let dragging = false;
let yaw = 0.72;
let pitch = 0.42;
let radius = 17;
const applyCamera = () => {
  camera.position.set(Math.cos(yaw) * Math.cos(pitch) * radius, Math.sin(pitch) * radius + 2.4, Math.sin(yaw) * Math.cos(pitch) * radius);
  camera.lookAt(0, 0.4, 0);
};
applyCamera();

renderer.domElement.addEventListener("pointerdown", (event) => {
  dragging = true;
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener("pointerup", (event) => {
  dragging = false;
  renderer.domElement.releasePointerCapture(event.pointerId);
});
renderer.domElement.addEventListener("pointermove", (event) => {
  if (!dragging) return;
  yaw -= event.movementX * 0.005;
  pitch = Math.min(1.2, Math.max(0.12, pitch + event.movementY * 0.004));
  applyCamera();
});
addEventListener("wheel", (event) => {
  radius = Math.min(38, Math.max(8, radius + Math.sign(event.deltaY) * 1.2));
  applyCamera();
});
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const started = performance.now();
let frames = 0;

await renderer.init();

const backend = (renderer as unknown as { backend?: { isWebGPUBackend?: boolean } }).backend;
const backendName = backend?.isWebGPUBackend ? "WebGPU" : "WebGL2（回退）";

renderer.setAnimationLoop(() => {
  renderer.render(scene, camera);
  frames += 1;
  if (frames % 30 === 0) {
    const seconds = (performance.now() - started) / 1000;
    hud.textContent = [`后端  ${backendName}`, `帧率  ${(frames / seconds).toFixed(1)} fps`, `节点  3 octave mx_noise_float + fresnel`, `拖动旋转 / 滚轮缩放`].join("\n");
  }
});