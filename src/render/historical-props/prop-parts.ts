import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PlantSpecies, PropKind } from "../../world/types";
import { NORTHERN_SONG_MATERIALS as M } from "../../data/styles/northern-song/material-config";

export interface PropPart {
  geometry: THREE.BufferGeometry;
  color: string;
  /** Vertical offset applied on top of the prop position. */
  y?: number;
  emissive?: number;
  /** What the part is for phenology; inferred from kind when omitted. */
  role?: "foliage" | "bloom" | "trunk" | "branch" | "snow";
}

function box(w: number, h: number, d: number, y = 0): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(0, y, 0);
  return geo;
}

function cyl(rTop: number, rBottom: number, h: number, y = 0, segments = 8): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
  geo.translate(0, y, 0);
  return geo;
}

function canopy(radius: number, y: number, x = 0, z = 0): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 0);
  geo.scale(1, 0.82, 1);
  geo.translate(x, y, z);
  return geo;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error("flower geometry merge failed");
  return merged;
}

/** Six stems, two per bloom colour, so a bed keeps a readable spray from every side. */
const FLOWER_STEMS = [
  { x: -0.4, z: 0.16, h: 0.46, color: 0 },
  { x: -0.27, z: -0.22, h: 0.36, color: 1 },
  { x: -0.06, z: 0.28, h: 0.41, color: 2 },
  { x: 0.1, z: -0.18, h: 0.48, color: 0 },
  { x: 0.28, z: 0.24, h: 0.37, color: 1 },
  { x: 0.41, z: -0.1, h: 0.43, color: 2 },
] as const;

const FLOWER_COLORS = ["#C97F7F", "#D8B45F", "#B86F86"] as const;

function flowerStem(x: number, z: number, height: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.013, 0.021, height, 4, 1, true);
  geo.translate(x, 0.2 + height / 2, z);
  return geo;
}

function flowerHead(x: number, z: number, height: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.05, 0);
  geo.scale(1, 0.78, 1);
  geo.translate(x, 0.2 + height + 0.015, z);
  return geo;
}

function flowerStemSpray(): THREE.BufferGeometry {
  return mergeParts(FLOWER_STEMS.map((stem) => flowerStem(stem.x, stem.z, stem.h)));
}

/** Three offset heads per stem read as a small bloom cluster, not a lollipop. */
function flowerHeadSpray(color: number): THREE.BufferGeometry {
  return mergeParts(
    FLOWER_STEMS.filter((stem) => stem.color === color).flatMap((stem) => [
      flowerHead(stem.x, stem.z, stem.h),
      flowerHead(stem.x + 0.045, stem.z + 0.03, stem.h + 0.02),
      flowerHead(stem.x - 0.038, stem.z - 0.032, stem.h + 0.012),
    ])
  );
}

/** One leaning stem, reused by grass tufts and low groundcover. */
function blade(radius: number, height: number, y: number, turn: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 3);
  geo.translate(0, y + height / 2, 0);
  geo.rotateY(turn);
  return geo;
}

function treeBranch(x: number, z: number, tilt: number, turn: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.035, 0.075, 1.15, 4);
  g.translate(0, 0.575, 0);
  g.rotateZ(tilt);
  g.rotateY(turn);
  g.translate(x, 1.95, z);
  return g;
}

/** A flattened white pad; snow sits on the upper surface instead of recolouring the wood. */
function snowPad(radius: number, y: number, x = 0, z = 0): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 0);
  geo.scale(1.35, 0.34, 1.35);
  geo.translate(x, y, z);
  return geo;
}

function snowTier(radius: number, y: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, 0.1, 7);
  geo.translate(0, y, 0);
  return geo;
}

/**
 * Five readable canopy silhouettes. The species id is stable data, never an
 * array index: locust is the street default, maple and ginkgo carry autumn
 * colour, peach blooms before leafing, cypress stays narrow and evergreen.
 */
function treeParts(species: PlantSpecies): PropPart[] {
  switch (species) {
    case "maple":
      return [
        { geometry: cyl(0.14, 0.28, 2.3, 1.15, 6), color: M.timberDark, role: "trunk" },
        { geometry: canopy(1.6, 3.0, 0, 0), color: "#8FAE68", role: "foliage" },
        { geometry: canopy(1.05, 3.65, 0.5, 0.16), color: "#9BB874", role: "foliage" },
        { geometry: treeBranch(0.18, 0.08, 0.65, 0), color: "#6B5D4A", role: "branch" },
        { geometry: snowPad(0.22, 2.33), color: "#EAF1F2", role: "snow" },
        { geometry: snowPad(0.19, 2.82, 0.38, 0.2), color: "#EAF1F2", role: "snow" },
        { geometry: snowPad(0.15, 2.53, 0.36, 0.12), color: "#EAF1F2", role: "snow" },
      ];
    case "ginkgo":
      return [
        { geometry: cyl(0.13, 0.26, 2.6, 1.3, 6), color: M.timberDark, role: "trunk" },
        { geometry: canopy(1.05, 2.9, 0, 0), color: "#9CBB6D", role: "foliage" },
        { geometry: canopy(0.76, 3.9, 0.08, 0.04), color: "#B4D083", role: "foliage" },
        { geometry: treeBranch(0.16, 0.1, 0.72, 0), color: "#6B5D4A", role: "branch" },
        { geometry: snowPad(0.22, 2.62), color: "#EAF1F2", role: "snow" },
        { geometry: snowPad(0.18, 3.04, 0.3, 0.18), color: "#EAF1F2", role: "snow" },
        { geometry: snowPad(0.15, 2.82, 0.3, 0.12), color: "#EAF1F2", role: "snow" },
      ];
    case "peach":
      return [
        { geometry: cyl(0.1, 0.2, 1.55, 0.78, 6), color: M.timberDark, role: "trunk" },
        { geometry: canopy(0.95, 1.95, 0, 0), color: "#8FB06A", role: "foliage" },
        { geometry: canopy(0.7, 2.45, 0.48, 0.12), color: "#9BBC74", role: "foliage" },
        { geometry: canopy(0.42, 2.2, 0.7, 0.32), color: "#EDAEB4", role: "bloom" },
        { geometry: canopy(0.34, 2.55, -0.6, -0.2), color: "#F4C0C4", role: "bloom" },
        { geometry: treeBranch(0.12, 0.08, 0.6, 0), color: "#6B5D4A", role: "branch" },
        { geometry: snowPad(0.2, 1.57), color: "#EAF1F2", role: "snow" },
        { geometry: snowPad(0.17, 2.06, 0.3, 0.16), color: "#EAF1F2", role: "snow" },
        { geometry: snowPad(0.14, 1.82, 0.26, 0.14), color: "#EAF1F2", role: "snow" },
      ];
    case "cypress": {
      const tier = (radius: number, height: number, y: number): THREE.BufferGeometry => {
        const geo = new THREE.ConeGeometry(radius, height, 7);
        geo.translate(0, y, 0);
        return geo;
      };
      return [
        { geometry: cyl(0.13, 0.24, 2.2, 1.1, 6), color: "#5E4632", role: "trunk" },
        { geometry: tier(0.62, 2.2, 2.7), color: "#3F5B3E", role: "foliage" },
        { geometry: tier(0.48, 1.9, 3.65), color: "#486446", role: "foliage" },
        { geometry: tier(0.33, 1.5, 4.45), color: "#506E4C", role: "foliage" },
        { geometry: snowTier(0.5, 3.82), color: "#EAF1F2", role: "snow" },
        { geometry: snowTier(0.37, 4.63), color: "#EAF1F2", role: "snow" },
        { geometry: snowTier(0.25, 5.22), color: "#EAF1F2", role: "snow" },
      ];
    }
    default:
      return [
        { geometry: cyl(0.12, 0.24, 2.0, 1.0, 6), color: M.timberDark, role: "trunk" },
        { geometry: canopy(1.4, 2.9), color: M.foliage, role: "foliage" },
        { geometry: canopy(0.92, 3.6, 0.16, 0.08), color: M.foliage, role: "foliage" },
        { geometry: treeBranch(0.14, 0.1, 0.58, 0), color: "#6B5D4A", role: "branch" },
        { geometry: snowPad(0.23, 2.02), color: "#EAF1F2", role: "snow" },
        { geometry: snowPad(0.18, 2.55, 0.6, 0.2), color: "#EAF1F2", role: "snow" },
        { geometry: snowPad(0.15, 2.25, 0.42, 0.15), color: "#EAF1F2", role: "snow" },
      ];
  }
}

export function propParts(kind: PropKind, species: PlantSpecies = "locust"): PropPart[] {
  switch (kind) {
    case "tree":
      return treeParts(species);
    case "bush":
      return [{ geometry: canopy(0.7, 0.55), color: M.foliage }];
    case "grass-tuft":
      return [
        { geometry: blade(0.12, 0.62, 0.3, 0), color: "#7E9454", role: "foliage" },
        { geometry: blade(0.1, 0.48, 0.22, 2.1), color: "#93A865", role: "foliage" },
        { geometry: blade(0.09, 0.54, 0.26, 4.2), color: "#6F874C", role: "foliage" },
      ];
    case "reed":
      return [
        { geometry: cyl(0.03, 0.06, 1.3, 0.65, 4), color: "#8C9A72" },
        { geometry: canopy(0.32, 1.2), color: "#9AA87E" },
      ];
    case "lamp":
      return [
        { geometry: cyl(0.07, 0.09, 2.5, 1.25, 6), color: M.timberDark },
        { geometry: box(0.42, 0.5, 0.42, 2.55), color: "#E0B776", emissive: 0.4 },
      ];
    case "bench":
      return [
        { geometry: box(1.5, 0.12, 0.42, 0.45), color: M.deckPlank },
        { geometry: box(0.14, 0.45, 0.36, 0.22), color: M.timberDark },
      ];
    case "crate":
      return [{ geometry: box(0.8, 0.7, 0.8, 0.35), color: M.deckPlank }];
    case "barrel":
      return [{ geometry: cyl(0.36, 0.3, 0.72, 0.36, 10), color: M.timberWarm }];
    case "basket":
      return [{ geometry: cyl(0.32, 0.24, 0.42, 0.21, 8), color: "#A98D5F" }];
    case "jar":
      return [{ geometry: cyl(0.2, 0.28, 0.55, 0.28, 10), color: "#7C6A52" }];
    case "table":
      return [
        { geometry: box(1.2, 0.1, 0.7, 0.72), color: M.deckPlank },
        { geometry: box(0.1, 0.7, 0.6, 0.35), color: M.timberDark },
      ];
    case "counter":
      return [{ geometry: box(2.2, 0.95, 0.5, 0.48), color: M.timberWarm }];
    case "shelf":
      return [
        { geometry: box(1.8, 1.9, 0.35, 0.95), color: M.timberDark },
        { geometry: box(1.6, 0.08, 0.3, 1.3), color: M.deckPlank },
      ];
    case "awning":
    case "awning-stall":
      return [
        { geometry: box(2.6, 0.08, 2.2, 2.35), color: M.canopyCloth },
        { geometry: box(0.1, 2.35, 0.1, 1.17), color: M.timberDark },
      ];
    case "signpost": {
      // 表木: post + cross bar + diagonal brace + hanging cloth, so the bridgehead
      // poles read as a market gate marker instead of a utility pole.
      const brace = new THREE.BoxGeometry(1.0, 0.11, 0.11);
      brace.rotateZ(-Math.PI / 4.6);
      brace.translate(-0.34, 2.3, 0);
      const banner = new THREE.BoxGeometry(0.42, 0.95, 0.06);
      banner.translate(0.48, 2.35, 0);
      return [
        { geometry: cyl(0.09, 0.13, 3.2, 1.6, 6), color: M.timberDark },
        { geometry: brace, color: M.timberDark },
        { geometry: box(1.85, 0.15, 0.15, 2.95), color: M.signboardWood },
        { geometry: banner, color: M.bannerOchre },
      ];
    }
    case "wheelbarrow":
      return [
        { geometry: box(1.1, 0.3, 0.7, 0.7), color: M.deckPlank },
        { geometry: cyl(0.28, 0.28, 0.1, 0.28, 10), color: M.timberDark },
      ];
    case "cart":
      return [
        { geometry: box(2.6, 0.35, 1.4, 0.95), color: M.deckPlank },
        { geometry: box(0.16, 1.0, 0.16, 0.5), color: M.timberDark },
      ];
    case "boat": {
      const hull = new THREE.BoxGeometry(1.9, 0.6, 6.4);
      hull.translate(0, 0.1, 0);
      const bow = new THREE.CylinderGeometry(0.95, 0.95, 0.6, 8, 1, false, 0, Math.PI);
      bow.rotateX(Math.PI / 2);
      bow.scale(1, 1, 1);
      bow.translate(0, 0.1, 3.2);
      return [
        { geometry: hull, color: M.deckPlank },
        { geometry: bow, color: M.deckPlank },
        { geometry: canopy(0.95, 0.95), color: M.timberDark, y: -0.15 },
      ];
    }
    case "mooring-post":
      return [{ geometry: cyl(0.11, 0.13, 1.2, 0.6, 6), color: M.timberDark }];
    case "plank":
      return [{ geometry: box(1.9, 0.1, 0.7, 0.28), color: M.deckPlank }];
    case "willow": {
      // 垂柳: a wide crown with three hanging lobes, so the river bank reads
      // different from the round street trees.
      const droop = canopy(0.72, 1.85, 0.55, 0.15);
      droop.scale(1, 1.6, 1);
      const droop2 = canopy(0.66, 1.75, -0.5, -0.18);
      droop2.scale(1, 1.5, 1);
      return [
        { geometry: cyl(0.13, 0.24, 2.5, 1.25, 6), color: M.timberDark },
        { geometry: canopy(1.15, 3.0), color: "#7D9A5A" },
        { geometry: canopy(0.82, 3.45, 0.55, 0.2), color: "#89A467" },
        { geometry: droop, color: "#6E8A50" },
        { geometry: droop2, color: "#6E8A50" },
      ];
    }
    case "pine": {
      const tier = (radius: number, height: number, y: number) => {
        const geo = new THREE.ConeGeometry(radius, height, 7);
        geo.translate(0, y, 0);
        return geo;
      };
      return [
        { geometry: cyl(0.14, 0.22, 2.0, 1.0, 6), color: "#5E4632" },
        { geometry: tier(1.25, 1.7, 2.1), color: "#4F6B46" },
        { geometry: tier(0.95, 1.4, 3.0), color: "#57744C" },
        { geometry: tier(0.62, 1.1, 3.8), color: "#5F7D53" },
      ];
    }
    case "bamboo": {
      const stalk = (x: number, z: number) => {
        const geo = cyl(0.05, 0.06, 3.4, 1.7, 4);
        geo.translate(x, 0, z);
        return geo;
      };
      return [
        { geometry: stalk(0, 0), color: "#8CA35E" },
        { geometry: stalk(0.22, 0.14), color: "#7E9454" },
        { geometry: stalk(-0.18, 0.2), color: "#94AA66" },
        { geometry: canopy(0.55, 3.1, 0.1, 0.05), color: "#7C9455" },
        { geometry: canopy(0.42, 2.6, -0.3, 0.25), color: "#87A05D" },
      ];
    }
    case "flower-bed":
      return [
        { geometry: box(1.4, 0.2, 0.9, 0.1), color: M.stoneBank },
        { geometry: canopy(0.33, 0.26, 0, 0), color: "#6E8A50" },
        { geometry: flowerStemSpray(), color: "#6E8A50" },
        ...FLOWER_COLORS.map((color, index) => ({
          geometry: flowerHeadSpray(index),
          color,
        })),
      ];
    case "stone-lantern":
      return [
        { geometry: box(0.62, 0.18, 0.62, 0.09), color: M.stoneBank },
        { geometry: cyl(0.09, 0.12, 0.85, 0.6, 6), color: M.stoneBank },
        { geometry: box(0.42, 0.36, 0.42, 1.16), color: "#E0B776", emissive: 0.5 },
        { geometry: box(0.62, 0.12, 0.62, 1.4), color: M.stoneBank },
      ];
    case "planter":
      return [
        { geometry: cyl(0.34, 0.28, 0.46, 0.23, 8), color: "#8A6B4E" },
        { geometry: canopy(0.42, 0.72), color: M.foliage },
      ];
    case "stone-stele":
      return [
        { geometry: box(0.86, 0.18, 0.54, 0.09), color: M.stoneBank },
        { geometry: box(0.62, 1.24, 0.18, 0.78), color: "#8C877C" },
        { geometry: box(0.74, 0.12, 0.28, 1.46), color: M.stoneBank },
      ];
    case "rockery":
      return [
        { geometry: canopy(0.62, 0.5, -0.18, 0.12), color: "#8A8A80" },
        { geometry: canopy(0.46, 0.95, 0.24, -0.2), color: "#76766C" },
        { geometry: canopy(0.3, 1.22, 0.02, 0.3), color: "#9A9A8E" },
        { geometry: box(1.1, 0.18, 0.9, 0.09), color: M.stoneBank },
      ];
    case "river-rock": {
      // Water-worn boulders sit half-buried in the silt; the flat bottom means
      // the same prop can be dropped on the sand without floating.
      const boulder = new THREE.IcosahedronGeometry(0.62, 0);
      boulder.scale(1.15, 0.62, 0.9);
      boulder.translate(0, 0.3, 0);
      const shard = new THREE.IcosahedronGeometry(0.34, 0);
      shard.scale(1.3, 0.6, 1);
      shard.translate(0.52, 0.12, 0.18);
      return [
        { geometry: boulder, color: "#8B887B" },
        { geometry: shard, color: "#75736A" },
      ];
    }
    case "water-stairs":
      // Four slabs step from the coping (y ≈ 0.2) down into the water (y = -0.24).
      // Local +z points at the water, so the venue rotation alone aims them.
      return [
        { geometry: box(2.3, 0.22, 0.52, 0.04).translate(0, 0, 0.3), color: M.stoneBank },
        { geometry: box(2.3, 0.22, 0.52, -0.12).translate(0, 0, 0.78), color: "#9A978C" },
        { geometry: box(2.3, 0.22, 0.52, -0.28).translate(0, 0, 1.26), color: M.stoneBank },
        { geometry: box(2.3, 0.22, 0.52, -0.42).translate(0, 0, 1.74), color: "#9A978C" },
        { geometry: box(0.22, 0.66, 2.2, -0.06).translate(1.24, 0, 1.0), color: M.stoneBank },
        { geometry: box(0.22, 0.66, 2.2, -0.06).translate(-1.24, 0, 1.0), color: M.stoneBank },
      ];
    case "incense-burner":
      return [
        { geometry: cyl(0.52, 0.64, 0.2, 0.1, 8), color: M.stoneBank },
        { geometry: cyl(0.4, 0.28, 0.34, 0.37, 8), color: "#7A5A3A" },
        { geometry: cyl(0.46, 0.4, 0.12, 0.6, 8), color: M.stoneBank },
        { geometry: cyl(0.012, 0.012, 0.52, 0.9, 4), color: "#D9C9A0", emissive: 0.25 },
      ];
    default:
      return [{ geometry: box(0.6, 0.6, 0.6, 0.3), color: M.stoneBank }];
  }
}