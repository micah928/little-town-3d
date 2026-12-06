import * as THREE from "three";
import type { PedestrianTransform } from "../../simulation/pedestrians/pedestrian-types";
import { PEDESTRIAN_COLORS, PEDESTRIAN_RIG } from "./pedestrian-parts";
import { PEDESTRIAN_PRESETS } from "./pedestrian-presets";

const UP = new THREE.Vector3(0, 1, 0);
/** L2 redraws its matrices 15 times a second, L3 8 times; both keep moving. */
const SILHOUETTE_INTERVAL = 1 / 15;
const CARD_INTERVAL = 1 / 8;
/** levels[] stores 255 for "not drawn"; only 2 and 3 reach this module. */
const SILHOUETTE_LEVEL = 2;
const CARD_LEVEL = 3;

function mergePositions(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const sources = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  let total = 0;
  for (const source of sources) total += source.getAttribute("position").count;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  let offset = 0;
  sources.forEach((source, index) => {
    const position = source.getAttribute("position") as THREE.BufferAttribute;
    const normal = source.getAttribute("normal") as THREE.BufferAttribute;
    positions.set(position.array as Float32Array, offset);
    normals.set(normal.array as Float32Array, offset);
    offset += position.count * 3;
    if (source !== parts[index]) source.dispose();
    parts[index].dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * L2 silhouette: one robe, one head, one cap. Sixty-odd triangles instead of
 * five hundred and sixty, but it still bobs and sways with the same stride
 * phase, so a mid-distance crowd is never a field of statues.
 */
export function silhouetteGeometry(): THREE.BufferGeometry {
  const robe = new THREE.CylinderGeometry(0.18, 0.3, 1.44, 6, 1);
  robe.translate(0, 0.72, 0);
  const head = new THREE.SphereGeometry(0.12, 6, 4);
  head.translate(0, PEDESTRIAN_RIG.headY + 0.06, 0);
  const cap = new THREE.CylinderGeometry(0.09, 0.1, 0.09, 6);
  cap.translate(0, PEDESTRIAN_RIG.headwearY + 0.09, 0);
  return mergePositions([robe, head, cap]);
}

const SILHOUETTE_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#ffffff",
  roughness: 0.92,
  metalness: 0,
});

/** Four corners, two triangles, billboarded in the vertex shader. */
export function cardGeometry(): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = 0;
  return geometry;
}

const CARD_VERTEX_SHADER = `
  attribute vec3 aPos;
  attribute vec3 aColor;
  attribute float aStride;
  attribute vec2 aBody;
  varying vec3 vColor;
  varying vec2 vUv;
  varying float vStride;
  void main() {
    vColor = aColor;
    vUv = position.xy;
    vStride = aStride;
    vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
    mv.xy += vec2(position.x * aBody.y * 0.72, position.y * aBody.x * 1.85);
    gl_Position = projectionMatrix * mv;
  }
`;

const CARD_FRAGMENT_SHADER = `
  varying vec3 vColor;
  varying vec2 vUv;
  varying float vStride;
  void main() {
    float y = vUv.y;
    float x = abs(vUv.x - 0.5) * 2.0;
    if (y > 0.86) {
      float headX = x * 2.6;
      float headY = (y - 0.93) * 5.0;
      if (headX * headX + headY * headY > 1.0) discard;
      gl_FragColor = vec4(vec3(0.84, 0.68, 0.55), 1.0);
      return;
    }
    float halfWidth = 0.34 + (1.0 - y / 0.86) * 0.16;
    if (y < 0.34 && vStride > 0.2) {
      float gap = 0.07 + vStride * 0.06;
      if (x < gap) discard;
    }
    if (x > halfWidth * 2.0) discard;
    float shade = 0.78 + 0.22 * (1.0 - y / 0.86);
    gl_FragColor = vec4(vColor * shade, 1.0);
  }
`;

function cardMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: CARD_VERTEX_SHADER,
    fragmentShader: CARD_FRAGMENT_SHADER,
  });
}

export interface PedestrianFarCounts {
  silhouette: number;
  card: number;
}

/**
 * L2 and L3 batches. Both compact their live instances to the front of the
 * buffer on each write, so a far crowd costs one draw call per level and only
 * the instances that actually exist. Neither is clickable: picking stays on the
 * L0 rig, and both keep the preset colour so identity survives the switch.
 */
export class PedestrianFarBatches {
  readonly capacity: number;
  readonly silhouette: THREE.InstancedMesh;
  readonly card: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  private readonly cardGeometryValue: THREE.InstancedBufferGeometry;
  private readonly posAttribute: THREE.InstancedBufferAttribute;
  private readonly colorAttribute: THREE.InstancedBufferAttribute;
  private readonly strideAttribute: THREE.InstancedBufferAttribute;
  private readonly bodyAttribute: THREE.InstancedBufferAttribute;
  private readonly root = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private silhouetteTimer = 0;
  private cardTimer = 0;
  private silhouetteWritten = 0;
  private cardWritten = 0;
  private disposeTimer: ReturnType<typeof setTimeout> | null = null;
  private retainCount = 0;

  constructor(capacity: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.silhouette = new THREE.InstancedMesh(silhouetteGeometry(), SILHOUETTE_MATERIAL, this.capacity);
    this.silhouette.count = 0;
    this.silhouette.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.silhouette.frustumCulled = false;
    this.silhouette.castShadow = true;
    this.silhouette.receiveShadow = false;
    this.silhouette.name = "pedestrian-silhouette";

    this.cardGeometryValue = cardGeometry();
    this.posAttribute = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
    this.posAttribute.setUsage(THREE.DynamicDrawUsage);
    this.colorAttribute = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
    this.colorAttribute.setUsage(THREE.DynamicDrawUsage);
    this.strideAttribute = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity), 1);
    this.strideAttribute.setUsage(THREE.DynamicDrawUsage);
    this.bodyAttribute = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 2), 2);
    this.bodyAttribute.setUsage(THREE.DynamicDrawUsage);
    this.cardGeometryValue.setAttribute("aPos", this.posAttribute);
    this.cardGeometryValue.setAttribute("aColor", this.colorAttribute);
    this.cardGeometryValue.setAttribute("aStride", this.strideAttribute);
    this.cardGeometryValue.setAttribute("aBody", this.bodyAttribute);

    this.card = new THREE.Mesh(this.cardGeometryValue, cardMaterial());
    this.card.frustumCulled = false;
    this.card.castShadow = false;
    this.card.receiveShadow = false;
    this.card.name = "pedestrian-card";
  }

  retain(): void {
    this.retainCount += 1;
    if (this.disposeTimer !== null) {
      clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
  }

  release(): void {
    this.retainCount = Math.max(0, this.retainCount - 1);
    if (this.retainCount > 0 || this.disposeTimer !== null) return;
    this.disposeTimer = setTimeout(() => {
      this.disposeTimer = null;
      if (this.retainCount === 0) this.dispose();
    }, 0);
  }

  counts(): PedestrianFarCounts {
    return { silhouette: this.silhouetteWritten, card: this.cardWritten };
  }

  update(
    transforms: readonly PedestrianTransform[],
    levels: Uint8Array,
    seconds: number,
    deltaSeconds: number
  ): void {
    const count = Math.min(transforms.length, this.capacity);
    this.silhouetteTimer += Math.max(deltaSeconds, 0);
    this.cardTimer += Math.max(deltaSeconds, 0);
    const writeSilhouette = this.silhouetteTimer >= SILHOUETTE_INTERVAL || this.silhouette.count === 0;
    const writeCard = this.cardTimer >= CARD_INTERVAL || this.cardGeometryValue.instanceCount === 0;
    if (writeSilhouette) this.silhouetteTimer = 0;
    if (writeCard) this.cardTimer = 0;

    let silhouetteSlot = 0;
    let cardSlot = 0;

    for (let i = 0; i < count; i++) {
      const level = levels[i];
      if (level !== SILHOUETTE_LEVEL && level !== CARD_LEVEL) continue;
      const transform = transforms[i];
      const preset = transform.characterPreset;
      const style = PEDESTRIAN_PRESETS[preset] ?? PEDESTRIAN_PRESETS.resident;
      const phase = transform.animationPhase;
      const amplitude = transform.walking ? Math.min(1, 0.4 + Math.max(0, transform.velocity) * 0.5) : 0;
      const stride = Math.sin(phase) * amplitude;
      const robe = (PEDESTRIAN_COLORS[preset] ?? PEDESTRIAN_COLORS.resident).robe;

      if (level === SILHOUETTE_LEVEL) {
        if (!writeSilhouette) continue;
        const slot = silhouetteSlot++;
        const bob = transform.walking
          ? Math.abs(Math.sin(phase)) * 0.03 * amplitude
          : Math.sin(seconds * 1.7 + i * 2.1) * 0.006;
        this.root.compose(
          this.position.set(transform.position.x, transform.position.y + bob, transform.position.z),
          this.quaternion.setFromAxisAngle(UP, transform.rotation),
          this.scale.set(style.height * style.build, style.height, style.height * style.build)
        );
        this.silhouette.setMatrixAt(slot, this.root);
        this.silhouette.setColorAt(slot, robe);
      } else {
        if (!writeCard) continue;
        const slot = cardSlot++;
        this.posAttribute.setXYZ(slot, transform.position.x, transform.position.y, transform.position.z);
        this.strideAttribute.setX(slot, stride);
        this.bodyAttribute.setXY(slot, style.height, style.height * style.build);
        this.colorAttribute.setXYZ(slot, robe.r, robe.g, robe.b);
      }
    }

    if (writeSilhouette) {
      this.silhouetteWritten = silhouetteSlot;
      this.silhouette.count = silhouetteSlot;
      this.silhouette.visible = silhouetteSlot > 0;
      this.silhouette.instanceMatrix.needsUpdate = true;
      if (this.silhouette.instanceColor) this.silhouette.instanceColor.needsUpdate = true;
    }
    if (writeCard) {
      this.cardWritten = cardSlot;
      this.cardGeometryValue.instanceCount = cardSlot;
      this.card.visible = cardSlot > 0;
      this.posAttribute.needsUpdate = true;
      this.strideAttribute.needsUpdate = true;
      this.bodyAttribute.needsUpdate = true;
      this.colorAttribute.needsUpdate = true;
    }
  }

  /** Drop both levels; used when no one is that far away. */
  hide(): void {
    this.silhouetteWritten = 0;
    this.cardWritten = 0;
    this.silhouette.count = 0;
    this.cardGeometryValue.instanceCount = 0;
  }

  dispose(): void {
    if (this.disposeTimer !== null) {
      clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
    this.silhouette.geometry.dispose();
    this.silhouette.dispose();
    this.cardGeometryValue.dispose();
    this.card.material.dispose();
  }
}
