/**
 * Rapier debugRender() as a single LineSegments. The buffers are allocated once at
 * a fixed capacity and thrown away in dispose(): no per-frame geometry churn and no
 * leaked debug resources when the stand is left.
 */

import * as THREE from "three";
import type { World } from "@dimforge/rapier3d-compat";

export class PhysicsDebugLines {
  readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly maxVertices: number;

  constructor(maxVertices = 24000) {
    this.maxVertices = maxVertices;
    this.positions = new Float32Array(maxVertices * 3);
    this.colors = new Float32Array(maxVertices * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 17), 120);
    const material = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: true });
    this.lines = new THREE.LineSegments(geometry, material);
    this.lines.name = "bridgehead-physics-debug";
    this.lines.frustumCulled = false;
    this.lines.visible = false;
  }

  update(world: World): void {
    const buffer = world.debugRender();
    const sourceVertices = buffer.vertices.length / 3;
    const count = Math.min(sourceVertices, this.maxVertices);
    this.positions.set(buffer.vertices.subarray(0, count * 3));
    const colorStride = buffer.colors.length >= sourceVertices * 4 ? 4 : 3;
    for (let index = 0; index < count; index += 1) {
      const source = index * colorStride;
      this.colors[index * 3] = buffer.colors[source];
      this.colors[index * 3 + 1] = buffer.colors[source + 1];
      this.colors[index * 3 + 2] = buffer.colors[source + 2];
    }
    const geometry = this.lines.geometry;
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
    geometry.setDrawRange(0, count);
  }

  dispose(): void {
    this.lines.removeFromParent();
    this.lines.geometry.dispose();
    this.lines.material.dispose();
  }
}
