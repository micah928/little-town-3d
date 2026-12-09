import * as THREE from "three";

/**
 * A 32³ colour lookup table, generated at startup from a handful of parameters.
 * The point is to have one place where the final look is described (contrast,
 * saturation, warmth, lift) instead of scattering tweaks across materials — and a
 * 3D LUT is the standard way to do that without touching any material shader.
 */
export type GradePreset = "none" | "warm" | "cool" | "film";

export const GRADE_SIZE = 32;

type GradeParams = {
  readonly contrast: number;
  readonly saturation: number;
  readonly gain: readonly [number, number, number];
  readonly lift: number;
};

const PRESETS: Record<Exclude<GradePreset, "none">, GradeParams> = {
  // A touch of warmth and contrast: what the dusk lanterns want. Kept mild so it
  // does not fight the sky, which is authored in its own shader.
  warm: { contrast: 1.06, saturation: 1.04, gain: [1.03, 1.0, 0.96], lift: 0.004 },
  cool: { contrast: 1.04, saturation: 0.98, gain: [0.97, 1.0, 1.04], lift: 0.002 },
  // Faded shadows, held highlights: the look the diorama reads best in.
  film: { contrast: 1.12, saturation: 0.94, gain: [1.01, 1.0, 1.02], lift: 0.018 },
};

export function readGradePreset(search: string): GradePreset {
  const value = new URLSearchParams(search).get("grade");
  return value === "warm" || value === "cool" || value === "film" ? value : "none";
}

function applyGrade(params: GradeParams | null, r: number, g: number, b: number): [number, number, number] {
  if (!params) return [r, g, b];
  let out: [number, number, number] = [r, g, b];
  // Contrast around mid grey, then lift, then channel gain, then saturation.
  const curve = (v: number) => {
    const c = (v - 0.5) * params.contrast + 0.5;
    return Math.min(1, Math.max(0, c + params.lift * (1 - c)));
  };
  out = [curve(r) * params.gain[0], curve(g) * params.gain[1], curve(b) * params.gain[2]];
  const luma = 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2];
  out = out.map((v) => Math.min(1, Math.max(0, luma + (v - luma) * params.saturation))) as [number, number, number];
  return out;
}

/** Builds the table (or the identity table for `none`, which is never uploaded). */
export function buildGradeLut(preset: GradePreset): THREE.Data3DTexture {
  const size = GRADE_SIZE;
  const data = new Uint8Array(size * size * size * 4);
  const params = preset === "none" ? null : PRESETS[preset];
  let offset = 0;
  for (let b = 0; b < size; b += 1) {
    for (let g = 0; g < size; g += 1) {
      for (let r = 0; r < size; r += 1) {
        const [cr, cg, cb] = applyGrade(params, r / (size - 1), g / (size - 1), b / (size - 1));
        data[offset] = Math.round(cr * 255);
        data[offset + 1] = Math.round(cg * 255);
        data[offset + 2] = Math.round(cb * 255);
        data[offset + 3] = 255;
        offset += 4;
      }
    }
  }
  const texture = new THREE.Data3DTexture(data, size, size, size);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.wrapR = THREE.ClampToEdgeWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}