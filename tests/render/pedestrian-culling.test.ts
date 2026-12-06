import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PedestrianBatches } from "../../src/render/people/pedestrian-batches";
import type { PedestrianTransform } from "../../src/simulation/pedestrians/pedestrian-types";

function walker(id: string, x: number, y: number, z: number): PedestrianTransform {
  return {
    residentId: id,
    position: { x, y, z },
    rotation: 0,
    velocity: 1.1,
    walking: true,
    animationPhase: 0,
    movementState: "walking",
    characterPreset: "resident",
  };
}

function cameraAt(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(50, 1.7, 0.5, 2000);
  camera.position.set(0, 14, 34);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

describe("pedestrian frustum culling", () => {
  it("keeps the people in the cone and drops the ones behind the lens or off the side", () => {
    const batches = new PedestrianBatches(16);
    const transforms = [
      walker("in-front", 0, 0, 0),
      walker("behind", 0, 2, 90),
      walker("off-to-the-side", 600, 0, 0),
      walker("near-the-left-edge", -20, 0, 0),
    ];

    batches.update(transforms, cameraAt(), 0, 1 / 60);

    expect(batches.drawnCount).toBe(2);
    expect(batches.personIndexAtSlot(0)).toBe(0);
    expect(batches.personIndexAtSlot(1)).toBe(3);
  });

  it("never culls the resident the camera follows", () => {
    const batches = new PedestrianBatches(16);
    const transforms = [walker("in-front", 0, 0, 0), walker("watched", 0, 2, 120)];

    batches.update(transforms, cameraAt(), 0, 1 / 60, { levels: new Uint8Array([0, 0]), selectedIndex: 1 });

    expect(batches.drawnCount).toBe(2);
  });

  it("leaves culling off for the crowd benchmark, which only passes a position", () => {
    const batches = new PedestrianBatches(16);
    const transforms = [walker("a", 0, 0, 0), walker("b", 0, 2, 90), walker("c", 600, 0, 0)];

    batches.update(transforms, new THREE.Vector3(0, 14, 34), 0, 1 / 60);

    // Two are within the hide distance; the third is simply too far to draw.
    expect(batches.drawnCount).toBe(2);
    expect(batches.personIndexAtSlot(1)).toBe(1);
  });
});
