import * as THREE from "three";

/**
 * 匾额文字只用一张图集：每块匾是一枚带切片 UV 的四边形，
 * 所以一条街几十块匾仍然只增加一次 draw call，也不会每块匾各建一份材质。
 */
const ATLAS_SIZE = 1024;
const CELL_COLS = 2;
const CELL_ROWS = 8;
const CELL_W = ATLAS_SIZE / CELL_COLS;
const CELL_H = ATLAS_SIZE / CELL_ROWS;
/** 木底与字金：宋式匾额是深漆底、退金字，远看先读到「一块匾」再读到字。 */
const CELL_GROUND = "#463225";
const CELL_INK = "#EBD5A4";
const CELL_SHADE = "rgba(18, 11, 6, 0.62)";
const FONT_STACK =
  '"Songti SC", "SimSun", "STSong", "Noto Serif CJK SC", serif';

/** 每格的宽高比，匾上的字按这个比例排，竖向不会被拉长。 */
export const PLAQUE_CELL_ASPECT = CELL_W / CELL_H;
export const PLAQUE_CELL_COUNT = CELL_COLS * CELL_ROWS;
/** 切片内缩 3 px，避免 mip 采样把隔壁匾的字掺进来。 */
const UV_INSET = 3 / ATLAS_SIZE;

export interface PlaqueUv {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** 第 index 格在图集里的 UV 切片（行序自上而下，纹理 v 轴向上）。 */
export function plaqueUv(index: number): PlaqueUv {
  const col = ((index % CELL_COLS) + CELL_COLS) % CELL_COLS;
  const row = Math.floor(index / CELL_COLS) % CELL_ROWS;
  return {
    u0: col / CELL_COLS + UV_INSET,
    u1: (col + 1) / CELL_COLS - UV_INSET,
    v0: 1 - (row + 1) / CELL_ROWS + UV_INSET,
    v1: 1 - row / CELL_ROWS - UV_INSET,
  };
}

export interface PlaqueAtlas {
  texture: THREE.CanvasTexture;
  /** 这块匾的文字切片；同名匾共用一格。 */
  uvOf(board: string): PlaqueUv | null;
}

const cache = new Map<string, PlaqueAtlas | null>();

function drawCell(
  ctx: CanvasRenderingContext2D,
  board: string,
  index: number
): void {
  const x = (index % CELL_COLS) * CELL_W;
  const y = Math.floor(index / CELL_COLS) * CELL_H;
  ctx.fillStyle = CELL_GROUND;
  ctx.fillRect(x, y, CELL_W, CELL_H);
  // 漆面：上下各一道受光的边，中间压暗，木板不再是一块纯色。
  const grain = ctx.createLinearGradient(0, y, 0, y + CELL_H);
  grain.addColorStop(0, "rgba(255, 236, 198, 0.12)");
  grain.addColorStop(0.5, "rgba(0, 0, 0, 0.12)");
  grain.addColorStop(1, "rgba(255, 236, 198, 0.07)");
  ctx.fillStyle = grain;
  ctx.fillRect(x, y, CELL_W, CELL_H);

  const chars = Array.from(board);
  if (chars.length === 0) return;
  const size = CELL_H * 0.58;
  const advance = Math.min(CELL_H * 0.76, (CELL_W * 0.86) / chars.length);
  ctx.font = size.toFixed(1) + "px " + FONT_STACK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const startX = x + CELL_W / 2 - ((chars.length - 1) * advance) / 2;
  const midY = y + CELL_H / 2;
  for (let i = 0; i < chars.length; i++) {
    const cx = startX + i * advance;
    // 先落一层阴影字，金字的边才立得住。
    ctx.fillStyle = CELL_SHADE;
    ctx.fillText(chars[i], cx + 2, midY + 3);
    ctx.fillStyle = CELL_INK;
    ctx.fillText(chars[i], cx, midY);
  }
}

/**
 * 把街上的匾额文字排进一张图集。没有 DOM（测试、预渲染）时返回 null，
 * 招牌退回纯木色板面，其余几何不受影响。
 */
export function createPlaqueAtlas(boards: string[]): PlaqueAtlas | null {
  if (typeof document === "undefined") return null;
  const unique: string[] = [];
  for (const board of boards) {
    const text = board.trim();
    if (text.length === 0) continue;
    if (!unique.includes(text)) unique.push(text);
    if (unique.length === PLAQUE_CELL_COUNT) break;
  }
  if (unique.length === 0) return null;

  const key = unique.join("|");
  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    cache.set(key, null);
    return null;
  }
  for (let i = 0; i < unique.length; i++) drawCell(ctx, unique[i], i);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;

  const slotOf = new Map<string, number>();
  unique.forEach((text, index) => slotOf.set(text, index));
  const atlas: PlaqueAtlas = {
    texture,
    uvOf: (board: string) => {
      const slot = slotOf.get(board.trim());
      return slot === undefined ? null : plaqueUv(slot);
    },
  };
  cache.set(key, atlas);
  return atlas;
}