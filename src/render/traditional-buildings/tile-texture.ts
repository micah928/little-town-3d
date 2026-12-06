import * as THREE from "three";

const cache = new Map<string, THREE.Texture>();

/**
 * Procedural 筒瓦 texture: one dark seam and a soft crown per tile row, so the
 * roofs read as tiled at a distance without any image asset.
 */
export function tileTexture(baseColor: string): THREE.Texture {
  const cached = cache.get(baseColor);
  if (cached) return cached;

  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  const shade = ctx.createLinearGradient(0, 0, size, 0);
  shade.addColorStop(0, "rgba(0,0,0,0.32)");
  shade.addColorStop(0.18, "rgba(255,255,255,0.10)");
  shade.addColorStop(0.55, "rgba(255,255,255,0.05)");
  shade.addColorStop(1, "rgba(0,0,0,0.30)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = "rgba(0,0,0,0.30)";
  ctx.fillRect(0, 0, 3, size);
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(0, 0, size, 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  cache.set(baseColor, texture);
  return texture;
}
