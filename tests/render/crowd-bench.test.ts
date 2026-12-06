import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildWalkerGeometry } from "../../src/render/crowd-bench/crowd-bench-geometry";
import { readCrowdBenchParams } from "../../src/render/crowd-bench/crowd-bench-params";
import { createCrowdBenchState } from "../../src/render/crowd-bench/crowd-bench-state";
import { PEDESTRIAN_PARTS, PEDESTRIAN_RIG } from "../../src/render/people/pedestrian-parts";

function partVertices(geometry: THREE.BufferGeometry): number {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = source.getAttribute("position").count;
  if (source !== geometry) source.dispose();
  return count;
}

const CAMERA = new THREE.Vector3(0, 44, 132);

describe("crowd bench params", () => {
  it("only starts from an explicit bench flag", () => {
    expect(readCrowdBenchParams("")).toBeNull();
    expect(readCrowdBenchParams("?seed=little-town-001&style=bianjing")).toBeNull();
    expect(readCrowdBenchParams("?bench=crowd")).toEqual({ mode: "gpu", count: 1000, dist: 132 });
  });

  it("keeps the three known modes and clamps the count", () => {
    expect(readCrowdBenchParams("?bench=crowd&mode=parts&count=500")).toEqual({ mode: "parts", count: 500, dist: 132 });
    expect(readCrowdBenchParams("?bench=crowd&dist=16")!.dist).toBe(16);
    expect(readCrowdBenchParams("?bench=crowd&dist=1")!.dist).toBe(6);
    expect(readCrowdBenchParams("?bench=crowd&mode=impostor")!.mode).toBe("impostor");
    expect(readCrowdBenchParams("?bench=crowd&mode=magic")!.mode).toBe("gpu");
    expect(readCrowdBenchParams("?bench=crowd&count=0")!.count).toBe(1);
    expect(readCrowdBenchParams("?bench=crowd&count=9000")!.count).toBe(4000);
    expect(readCrowdBenchParams("?bench=crowd&count=1000.7")!.count).toBe(1000);
    expect(readCrowdBenchParams("?bench=crowd&count=abc")!.count).toBe(1000);
  });
});

describe("crowd bench walker geometry", () => {
  it("bakes every part of one person into one buffer", () => {
    const { geometry, stats } = buildWalkerGeometry();
    let expected = 0;
    for (const spec of PEDESTRIAN_PARTS) {
      // The merged body carries no per-preset accessory (the porter's pole).
      if (spec.id === "burden") continue;
      expected += partVertices(spec.geometry) * spec.instancesPerPerson;
    }
    const position = geometry.getAttribute("position") as THREE.BufferAttribute;
    expect(position.count).toBe(expected);
    expect((geometry.getAttribute("normal") as THREE.BufferAttribute).count).toBe(expected);
    expect((geometry.getAttribute("aPartColor") as THREE.BufferAttribute).count).toBe(expected);
    expect((geometry.getAttribute("aPivot") as THREE.BufferAttribute).count).toBe(expected);
    expect((geometry.getAttribute("aAngle") as THREE.BufferAttribute).count).toBe(expected);
    expect(stats.parts).toBe(PEDESTRIAN_PARTS.length - 1);
    expect(stats.vertices).toBe(expected);
    expect(stats.triangles).toBe(expected / 3);
    geometry.dispose();
  });

  it("pivots the paired limbs and leaves the body upright", () => {
    const { geometry } = buildWalkerGeometry();
    const pivot = geometry.getAttribute("aPivot") as THREE.BufferAttribute;
    const angle = geometry.getAttribute("aAngle") as THREE.BufferAttribute;
    let limbs = 0;
    let body = 0;
    for (let i = 0; i < angle.count; i++) {
      const a = angle.getX(i);
      const px = pivot.getX(i);
      const py = pivot.getY(i);
      if (a === 0) {
        // Body, sash and collar sit in rig space; head and cap only get lifted.
        expect(px).toBe(0);
        expect([0, PEDESTRIAN_RIG.headY, PEDESTRIAN_RIG.headwearY]).toContain(Number(py.toFixed(6)));
        body += 1;
        continue;
      }
      expect(Math.abs(a)).toBeCloseTo(Math.abs(a) > 0.5 ? 0.55 : 0.45, 6);
      if (Math.abs(a) > 0.5) {
        expect(Math.abs(px)).toBeCloseTo(PEDESTRIAN_RIG.hipX, 6);
        expect(py).toBeCloseTo(PEDESTRIAN_RIG.hipY, 6);
      } else {
        expect(Math.abs(px)).toBeCloseTo(PEDESTRIAN_RIG.shoulderX, 6);
        expect(py).toBeCloseTo(PEDESTRIAN_RIG.shoulderY, 6);
      }
      limbs += 1;
    }
    const paired = PEDESTRIAN_PARTS.filter(
      (spec) => spec.instancesPerPerson === 2 && spec.id !== "burden"
    );
    let limbVertices = 0;
    let bodyVertices = 0;
    for (const spec of PEDESTRIAN_PARTS) {
      if (spec.id === "burden") continue;
      const count = partVertices(spec.geometry);
      if (spec.instancesPerPerson === 2) limbVertices += count * 2;
      else bodyVertices += count;
    }
    expect(limbs).toBe(limbVertices);
    expect(body).toBe(bodyVertices);
    expect(paired.length).toBeGreaterThan(0);
    geometry.dispose();
  });

  it("returns the same buffer for the same input", () => {
    const first = buildWalkerGeometry();
    const second = buildWalkerGeometry();
    const a = first.geometry.getAttribute("position") as THREE.BufferAttribute;
    const b = second.geometry.getAttribute("position") as THREE.BufferAttribute;
    expect(a.count).toBe(b.count);
    expect(Array.from(a.array as Float32Array).slice(0, 300)).toEqual(
      Array.from(b.array as Float32Array).slice(0, 300)
    );
    first.geometry.dispose();
    second.geometry.dispose();
  });
});

describe("crowd bench state", () => {
  it("draws the whole crowd in one instanced mesh and only moves positions", () => {
    const state = createCrowdBenchState("gpu", 24);
    const mesh = state.object as THREE.Mesh;
    const geometry = mesh.geometry as THREE.InstancedBufferGeometry;
    expect(geometry).toBeInstanceOf(THREE.InstancedBufferGeometry);
    expect(geometry.instanceCount).toBe(24);
    const positions = geometry.getAttribute("aPos") as THREE.InstancedBufferAttribute;
    const colours = geometry.getAttribute("aTint") as THREE.InstancedBufferAttribute;
    const before = Array.from(positions.array as Float32Array).slice(0, 9);
    const tintBefore = Array.from(colours.array as Float32Array);
    state.frame(0.016, CAMERA);
    const after = Array.from(positions.array as Float32Array).slice(0, 9);
    expect(after).not.toEqual(before);
    expect(positions.usage).toBe(THREE.DynamicDrawUsage);
    expect(Array.from(colours.array as Float32Array)).toEqual(tintBefore);
    expect(state.timing().count).toBe(24);
    expect(state.timing().trianglesPerPerson).toBeGreaterThan(0);
    state.dispose();
  });

  it("keeps the nine part meshes for the baseline", () => {
    const state = createCrowdBenchState("parts", 12);
    const group = state.object as THREE.Group;
    expect(group.children).toHaveLength(PEDESTRIAN_PARTS.length);
    for (const child of group.children) expect(child).toBeInstanceOf(THREE.InstancedMesh);
    state.frame(0.016, CAMERA);
    expect(state.timing().mode).toBe("parts");
    state.dispose();
  });

  it("draws the far-field card with two triangles per person", () => {
    const state = createCrowdBenchState("impostor", 1000);
    const mesh = state.object as THREE.Mesh;
    const geometry = mesh.geometry as THREE.InstancedBufferGeometry;
    expect(geometry.instanceCount).toBe(1000);
    expect(geometry.getIndex()!.count / 3).toBe(2);
    expect(state.timing().trianglesPerPerson).toBe(2);
    state.frame(0.016, CAMERA);
    expect(state.timing().mode).toBe("impostor");
    state.dispose();
  });
});
