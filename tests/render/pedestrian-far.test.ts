import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { PedestrianFarBatches, cardGeometry, silhouetteGeometry } from "../../src/render/people/pedestrian-far";
import { PEDESTRIAN_COLORS, PEDESTRIAN_PARTS } from "../../src/render/people/pedestrian-parts";
import type { CharacterPreset, PedestrianTransform } from "../../src/simulation/pedestrians/pedestrian-types";

function person(index: number, x: number, preset: CharacterPreset = "resident"): PedestrianTransform {
  return {
    residentId: "res-" + index.toString().padStart(4, "0"),
    position: { x, y: 0, z: 0 },
    rotation: 0,
    velocity: 1.1,
    walking: true,
    animationPhase: index * 1.3,
    movementState: "walking",
    characterPreset: preset,
  };
}

function trianglesOf(geometry: THREE.BufferGeometry): number {
  const index = geometry.getIndex();
  if (index) return index.count / 3;
  return geometry.getAttribute("position").count / 3;
}

describe("pedestrian far batches", () => {
  it("draws a mid-distance resident with a fraction of the full rig", () => {
    const full = PEDESTRIAN_PARTS.reduce((sum, part) => sum + trianglesOf(part.geometry), 0);
    const silhouette = trianglesOf(silhouetteGeometry());
    expect(full).toBeGreaterThan(400);
    expect(silhouette).toBeLessThan(full / 5);
    expect(trianglesOf(cardGeometry())).toBe(2);
  });

  it("compacts only the residents that belong to each level", () => {
    const batches = new PedestrianFarBatches(8);
    const transforms = [person(0, 0), person(1, 10), person(2, 20), person(3, 30), person(4, 40)];
    const levels = new Uint8Array([0, 2, 3, 2, 255]);
    batches.update(transforms, levels, 1, 0.2);
    expect(batches.counts()).toEqual({ silhouette: 2, card: 1 });
    expect(batches.silhouette.count).toBe(2);
    expect(batches.card.geometry.instanceCount).toBe(1);
    batches.dispose();
  });

  it("keeps each resident's palette at both far levels", () => {
    const batches = new PedestrianFarBatches(4);
    const transforms = [person(0, 0, "monk"), person(1, 10, "merchant")];
    batches.update(transforms, new Uint8Array([2, 3]), 1, 0.2);
    const monkRobe = PEDESTRIAN_COLORS.monk.robe;
    const merchantRobe = PEDESTRIAN_COLORS.merchant.robe;
    const silhouetteColor = new THREE.Color();
    batches.silhouette.getColorAt(0, silhouetteColor);
    expect(silhouetteColor.getHex()).toBe(monkRobe.getHex());
    const cardColors = batches.card.geometry.getAttribute("aColor") as THREE.InstancedBufferAttribute;
    expect(new THREE.Color(cardColors.getX(0), cardColors.getY(0), cardColors.getZ(0)).getHex()).toBe(
      merchantRobe.getHex()
    );
    batches.dispose();
  });

  it("animates the silhouette instead of parking a static model", () => {
    const batches = new PedestrianFarBatches(2);
    const transforms = [person(0, 0)];
    const levels = new Uint8Array([2]);
    batches.update(transforms, levels, 0.5, 0.2);
    const first = new THREE.Matrix4();
    batches.silhouette.getMatrixAt(0, first);
    transforms[0].animationPhase = 2.4;
    batches.update(transforms, levels, 0.9, 0.2);
    const second = new THREE.Matrix4();
    batches.silhouette.getMatrixAt(0, second);
    expect(second.equals(first)).toBe(false);
    batches.dispose();
  });

  it("updates the impostor cards on a slower clock than the frames", () => {
    const batches = new PedestrianFarBatches(2);
    const transforms = [person(0, 0)];
    const levels = new Uint8Array([3]);
    batches.update(transforms, levels, 0.5, 0.2);
    const positions = batches.card.geometry.getAttribute("aPos") as THREE.InstancedBufferAttribute;
    const firstX = positions.getX(0);
    transforms[0].position.x = 25;
    batches.update(transforms, levels, 0.51, 0.01);
    expect(positions.getX(0)).toBe(firstX);
    batches.update(transforms, levels, 0.7, 0.2);
    expect(positions.getX(0)).toBeCloseTo(25, 5);
    batches.dispose();
  });
});
