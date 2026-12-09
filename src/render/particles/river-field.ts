import * as THREE from "three";
import type { RiverSystem } from "../../world/types";
import { riverRings } from "../town/river-ribbon";

/**
 * The river as two lookup textures, so a shader can map river coordinates
 * (arc along the bank, lateral across it) to world position.
 *
 * Foam lives in that parametric space rather than in world space: advection is
 * just `arc += speed`, the flow direction is correct by construction, and a
 * particle can never drift onto a bank. Two one-row textures instead of one
 * two-row texture because a single filter applies to both axes, and vertical
 * interpolation would blend the centre line into the tangent.
 */
export interface RiverField {
  readonly center: THREE.DataTexture;
  readonly tangent: THREE.DataTexture;
  /** Ring count; foam interpolates between neighbouring texels by hand. */
  readonly count: number;
  /** Total arc length in metres; the wrap length for foam. */
  readonly length: number;
  readonly halfWidth: number;
  dispose(): void;
}

export function buildRiverField(river: RiverSystem): RiverField {
  const rings = riverRings(river);
  const count = Math.max(2, rings.length);
  const total = rings.length > 0 ? rings[rings.length - 1].arc : 1;
  const center = new Float32Array(count * 4);
  const tangent = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const ring = rings[Math.min(i, rings.length - 1)];
    const o = i * 4;
    if (!ring) {
      center[o] = 0;
      center[o + 1] = 0;
      center[o + 2] = 0;
      center[o + 3] = 1;
      tangent[o + 2] = i / (count - 1);
      tangent[o + 3] = 1;
      continue;
    }
    center[o] = ring.cx;
    center[o + 1] = ring.cz;
    center[o + 2] = ring.nx;
    center[o + 3] = ring.nz;
    tangent[o] = ring.tx;
    tangent[o + 1] = ring.tz;
    tangent[o + 2] = total > 0 ? ring.arc / total : 0;
    tangent[o + 3] = 1;
  }
  const make = (data: Float32Array) => {
    // Float textures cannot be filtered in WebGL2 without an extension, so the
    // shader lerps between the two neighbouring texels itself.
    const texture = new THREE.DataTexture(data, count, 1, THREE.RGBAFormat, THREE.FloatType);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    return texture;
  };
  return {
    center: make(center),
    tangent: make(tangent),
    count,
    length: total,
    halfWidth: river.width / 2,
    dispose() {
      this.center.dispose();
      this.tangent.dispose();
    },
  };
}