import * as THREE from "three";

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/**
 * Accumulates transformed copies of shared primitives so a whole town of
 * parametric buildings still costs one draw call per material.
 */
export class GeoBatch {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];

  get empty(): boolean {
    return this.positions.length === 0;
  }

  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
    const copy = geometry.clone();
    copy.applyMatrix4(matrix);
    const source = copy.index ? copy.toNonIndexed() : copy;
    const position = source.getAttribute("position");
    const normal = source.getAttribute("normal");
    const uv = source.getAttribute("uv");
    for (let i = 0; i < position.count; i++) {
      this.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      if (uv) this.uvs.push(uv.getX(i), uv.getY(i));
      else this.uvs.push(0, 0);
    }
    copy.dispose();
  }

  /** Unit box placed by an arbitrary matrix (local frame of a building). */
  addBox(matrix: THREE.Matrix4): void {
    this.add(UNIT_BOX, matrix);
  }

  /** Axis-aligned box, optionally rotated about Y. */
  box(
    size: [number, number, number],
    at: [number, number, number],
    rotationY = 0
  ): void {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(at[0], at[1], at[2]),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY),
      new THREE.Vector3(size[0], size[1], size[2])
    );
    this.add(UNIT_BOX, matrix);
  }

  build(): THREE.BufferGeometry | null {
    if (this.empty) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** Same geometry, N copies placed by a transform callback. */
export function matrixAt(
  x: number,
  y: number,
  z: number,
  rotationY: number,
  scale: [number, number, number] = [1, 1, 1]
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY),
    new THREE.Vector3(scale[0], scale[1], scale[2])
  );
}
