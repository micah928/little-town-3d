import * as THREE from "three";
import { seededRandom } from "../../core/random";
import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";

/**
 * 夜间窗光：把每扇真窗背后的室内面读成一枚加法混合的光面。
 *
 * 这里只回答两件事——"这一扇今晚亮不亮"与"这枚光面在世界里的哪个位置、朝哪边"。
 * 前者只由 seed + buildingId + 窗种 + 同栋楼内的稳定序号决定，所以同一份城市数据
 * 每次生成同一组窗光；后者是一次坐标变换，不含任何时间或相机状态。
 * 亮度的时变部分（白天归零、黄昏淡入）属于渲染侧，见 TraditionalBuildingRenderer。
 */

/** 窗种：同一栋楼里哪一扇更容易亮，以及光面朝哪一面。 */
export type WindowGlowKind = "storefront" | "storey" | "side" | "rear" | "door";

interface WindowGlowTier {
  /** 点灯概率（再乘窗种权重）。 */
  readonly lit: number;
  /** 色温区间（K）：2400 是油灯的暖黄，3800 是值夜的白。 */
  readonly kelvin: readonly [number, number];
}

/** 十二类原型的开启率与色温分档。夜里越像做生意的越亮，越像住人的越暖。 */
export const WINDOW_GLOW_TIERS: Readonly<Record<HistoricalArchetype, WindowGlowTier>> = {
  restaurant: { lit: 0.85, kelvin: [2400, 2900] },
  inn: { lit: 0.8, kelvin: [2400, 3000] },
  teahouse: { lit: 0.78, kelvin: [2500, 3100] },
  pharmacy: { lit: 0.55, kelvin: [2600, 3300] },
  storefront: { lit: 0.5, kelvin: [2500, 3100] },
  workshop: { lit: 0.45, kelvin: [2400, 3000] },
  house: { lit: 0.32, kelvin: [2400, 2900] },
  warehouse: { lit: 0.15, kelvin: [2800, 3500] },
  "courtyard-mansion": { lit: 0.25, kelvin: [2600, 3200] },
  yamen: { lit: 0.2, kelvin: [3000, 3700] },
  school: { lit: 0.2, kelvin: [3000, 3800] },
  temple: { lit: 0.2, kelvin: [2900, 3700] },
};

/** 窗种权重：店面与临街楼层是给人看的那一面，侧窗次之，后窗与门背板只是余温。 */
export const WINDOW_GLOW_KIND_WEIGHTS: Readonly<Record<WindowGlowKind, number>> = {
  storefront: 1,
  storey: 1,
  side: 0.75,
  rear: 0.4,
  door: 0.25,
};

/** 值夜长明灯：未点灯的那 88% 里仍有 12% 留一盏暗灯，夜里才有的稀疏感。 */
const NIGHT_WATCH_CHANCE = 0.12;

/**
 * 色温端点表。sRGB 十六进制取自夜景里灯纸与油灯的直觉，
 * 逐段线性插值后再转线性空间——顶点色属性按线性空间被消费。
 */
const GLOW_TINTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [2400, 0xff, 0xbe, 0x7a],
  [3000, 0xff, 0xd6, 0xa4],
  [3400, 0xf3, 0xdd, 0xc2],
  [3800, 0xe8, 0xee, 0xf2],
];

const srgbToLinear = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);

/** 色温 → 线性空间 RGB（未乘亮度）。 */
export function windowGlowTint(kelvin: number): [number, number, number] {
  const first = GLOW_TINTS[0];
  const last = GLOW_TINTS[GLOW_TINTS.length - 1];
  if (kelvin <= first[0]) return [srgbToLinear(first[1] / 255), srgbToLinear(first[2] / 255), srgbToLinear(first[3] / 255)];
  if (kelvin >= last[0]) return [srgbToLinear(last[1] / 255), srgbToLinear(last[2] / 255), srgbToLinear(last[3] / 255)];
  for (let index = 1; index < GLOW_TINTS.length; index += 1) {
    const hi = GLOW_TINTS[index];
    if (kelvin > hi[0]) continue;
    const lo = GLOW_TINTS[index - 1];
    const t = (kelvin - lo[0]) / (hi[0] - lo[0]);
    const mix = (a: number, b: number): number => srgbToLinear((a + (b - a) * t) / 255);
    return [mix(lo[1], hi[1]), mix(lo[2], hi[2]), mix(lo[3], hi[3])];
  }
  return [srgbToLinear(last[1] / 255), srgbToLinear(last[2] / 255), srgbToLinear(last[3] / 255)];
}

/** 一座建筑（或组团里的一座厅堂）在水平面上的坐标系：原点 + 绕 Y 的旋转。 */
export interface WindowGlowFrame {
  readonly x: number;
  readonly z: number;
  readonly cos: number;
  readonly sin: number;
}

export function createWindowGlowFrame(x: number, z: number, rotationY: number): WindowGlowFrame {
  return { x, z, cos: Math.cos(rotationY), sin: Math.sin(rotationY) };
}

/** 在父坐标系里再套一层平移 + 绕 Y 旋转（组团的一座门屋 / 厢房）。 */
export function childWindowGlowFrame(
  parent: WindowGlowFrame,
  x: number,
  z: number,
  rotationY: number
): WindowGlowFrame {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  return {
    x: parent.x + x * parent.cos + z * parent.sin,
    z: parent.z - x * parent.sin + z * parent.cos,
    cos: parent.cos * cos - parent.sin * sin,
    sin: parent.sin * cos + parent.cos * sin,
  };
}

/** 玻璃面：光面摆在哪一枚面上、朝哪一侧、多大。坐标是所在 frame 的局部坐标。 */
export interface WindowGlowAnchor {
  /** 光面中心（已外移出玻璃面 2…6 mm）。 */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  /** 光面法线所在的轴：侧窗沿 x，前后窗沿 z。 */
  readonly axis: "x" | "z";
  /** 法线朝向：+1 指向 +x / +z，−1 相反。 */
  readonly facing: 1 | -1;
}

/** 一枚世界坐标的光面。r/g/b 是线性空间色，已乘亮度。 */
export interface WindowGlowQuad {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly nx: number;
  readonly nz: number;
  readonly width: number;
  readonly height: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/**
 * 把玻璃面上的一个矩形摆到世界坐标：法线按 frame 的旋转转过去，
 * 宽向取与法线正交的水平轴（(nz, 0, −nx)），高向恒为 +y。
 */
export function glowQuad(
  frame: WindowGlowFrame,
  anchor: WindowGlowAnchor,
  tint: readonly [number, number, number],
  brightness: number
): WindowGlowQuad {
  const localX = anchor.x;
  const localZ = anchor.z;
  return {
    x: frame.x + localX * frame.cos + localZ * frame.sin,
    y: anchor.y,
    z: frame.z - localX * frame.sin + localZ * frame.cos,
    nx: anchor.axis === "x" ? anchor.facing * frame.cos : anchor.facing * frame.sin,
    nz: anchor.axis === "x" ? -anchor.facing * frame.sin : anchor.facing * frame.cos,
    width: anchor.width,
    height: anchor.height,
    r: tint[0] * brightness,
    g: tint[1] * brightness,
    b: tint[2] * brightness,
  };
}

/** 把光面交给谁、用谁的 seed：渲染器把这一栋的清单与城市 seed 一起传进来。 */
export interface WindowGlowTarget {
  readonly seed: string;
  readonly quads: WindowGlowQuad[];
}

/** 一栋楼之内、一种窗的序号：只由几何顺序推进，与全城遍历顺序无关。 */
export interface WindowGlowSink {
  readonly seed: string;
  readonly buildingId: string;
  readonly archetype: HistoricalArchetype;
  readonly quads: WindowGlowQuad[];
  readonly next: Record<WindowGlowKind, number>;
}

export function createWindowGlowSink(
  seed: string,
  buildingId: string,
  archetype: HistoricalArchetype,
  quads: WindowGlowQuad[]
): WindowGlowSink {
  return { seed, buildingId, archetype, quads, next: { storefront: 0, storey: 0, side: 0, rear: 0, door: 0 } };
}

/**
 * 这一扇窗今晚亮不亮。抽签全在同一个 hash 命名空间里，
 * 键是 `${seed}:window-glow:${buildingId}:${kind}:${index}`，同楼同窗永远同一个答案。
 */
export function planWindowGlow(
  seed: string,
  buildingId: string,
  archetype: HistoricalArchetype,
  kind: WindowGlowKind,
  index: number,
  frame: WindowGlowFrame,
  anchor: WindowGlowAnchor
): WindowGlowQuad | null {
  const tier = WINDOW_GLOW_TIERS[archetype];
  const random = seededRandom(`${seed}:window-glow:${buildingId}:${kind}:${index}`);
  const rollLit = random();
  const rollWatch = random();
  const rollShade = random();
  const rollTint = random();
  const rate = tier.lit * WINDOW_GLOW_KIND_WEIGHTS[kind];
  const lit = rollLit < rate;
  if (!lit && rollWatch >= NIGHT_WATCH_CHANCE) return null;
  // 只有长明灯亮着的那一扇最暗；正常点灯的一扇在 0.55…1 之间，颜色也随同一枚抽签偏冷偏暖。
  const brightness = lit ? 0.55 + 0.45 * rollShade : 0.3;
  const kelvin = tier.kelvin[0] + (tier.kelvin[1] - tier.kelvin[0]) * rollTint;
  return glowQuad(frame, anchor, windowGlowTint(kelvin), brightness);
}

/** 把一扇窗交给清单：序号按同一栋楼里同一窗种的先后推进，抽不中就不落。 */
export function addWindowGlow(
  sink: WindowGlowSink | undefined,
  kind: WindowGlowKind,
  frame: WindowGlowFrame,
  anchor: WindowGlowAnchor
): void {
  if (!sink) return;
  const index = sink.next[kind];
  sink.next[kind] = index + 1;
  const quad = planWindowGlow(sink.seed, sink.buildingId, sink.archetype, kind, index, frame, anchor);
  if (quad) sink.quads.push(quad);
}

/** 窗纸格栅的透明度贴图：黑条挡光，白格透光；一次生成，所有窗共用。 */
export function createWindowGlowLattice(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 64, 5);
  ctx.fillRect(0, 59, 64, 5);
  ctx.fillRect(0, 0, 5, 64);
  ctx.fillRect(59, 0, 5, 64);
  ctx.fillRect(20, 0, 4, 64);
  ctx.fillRect(40, 0, 4, 64);
  ctx.fillRect(0, 30, 64, 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/** 所有光面合成一张几何：一枚 quad 两个三角，一次 draw call。 */
export function buildWindowGlowGeometry(quads: readonly WindowGlowQuad[]): THREE.BufferGeometry | null {
  if (quads.length === 0) return null;
  const vertexCount = quads.length * 6;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  let cursor = 0;
  let uvCursor = 0;
  const write = (quad: WindowGlowQuad, du: number, dv: number, u: number, v: number): void => {
    // 宽向是与法线正交的水平轴，高向是 +y，于是四个角只由两个符号决定。
    const halfWidth = (quad.width / 2) * du;
    const halfHeight = (quad.height / 2) * dv;
    positions[cursor] = quad.x + quad.nz * halfWidth;
    positions[cursor + 1] = quad.y + halfHeight;
    positions[cursor + 2] = quad.z - quad.nx * halfWidth;
    normals[cursor] = quad.nx;
    normals[cursor + 1] = 0;
    normals[cursor + 2] = quad.nz;
    colors[cursor] = quad.r;
    colors[cursor + 1] = quad.g;
    colors[cursor + 2] = quad.b;
    cursor += 3;
    uvs[uvCursor] = u;
    uvs[uvCursor + 1] = v;
    uvCursor += 2;
  };
  for (const quad of quads) {
    write(quad, -1, -1, 0, 0);
    write(quad, 1, -1, 1, 0);
    write(quad, 1, 1, 1, 1);
    write(quad, -1, -1, 0, 0);
    write(quad, 1, 1, 1, 1);
    write(quad, -1, 1, 0, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}
