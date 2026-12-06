import * as THREE from "three";

/** Reflection resolution as a fraction of the canvas; Planar is an opt-in experiment. */
const REFLECTION_SCALE = 0.5;
/** Render every other frame; the water shader distorts the image anyway. */
const FRAME_INTERVAL = 2;

/**
 * Reads the independent `?reflect=planar` experiment flag. The default city
 * never builds a reflection target; the release bundle stays single-pass.
 */
export function planarReflectionEnabled(search: string = window.location.search): boolean {
  const value = new URLSearchParams(search).get("reflect");
  return value === "planar" || value === "1" || value === "true";
}

/**
 * One mirror camera and one half-resolution render target for the river plane.
 * It is deliberately not wired into the default render path: every frame costs
 * a second scene render, so callers must opt in and size the experiment first.
 */
export class PlanarReflection {
  readonly texture: THREE.Texture;
  readonly textureMatrix = new THREE.Matrix4();
  private readonly target: THREE.WebGLRenderTarget;
  private readonly virtualCamera = new THREE.PerspectiveCamera();
  private readonly plane = new THREE.Plane();
  private readonly clipPlane = new THREE.Vector4();
  private readonly q = new THREE.Vector4();
  private readonly forward = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly targetPoint = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly waterY: number;
  private readonly normal = new THREE.Vector3(0, 1, 0);
  private readonly planePoint = new THREE.Vector3();
  private readonly hiddenObjects: THREE.Object3D[] = [];
  private readonly hiddenVisibility: boolean[] = [];
  private frame = 0;
  private ready = false;

  constructor(waterY: number) {
    this.waterY = waterY;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      colorSpace: THREE.SRGBColorSpace,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.texture = this.target.texture;
  }

  get isReady(): boolean {
    return this.ready;
  }

  setSize(width: number, height: number): void {
    const nextWidth = Math.max(1, Math.floor(width * REFLECTION_SCALE));
    const nextHeight = Math.max(1, Math.floor(height * REFLECTION_SCALE));
    if (this.target.width !== nextWidth || this.target.height !== nextHeight) {
      this.target.setSize(nextWidth, nextHeight);
    }
  }

  /** Mirrors the camera across the water plane, clips below it and renders once. */
  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hide: THREE.Object3D | null
  ): void {
    this.frame += 1;
    if (this.frame % FRAME_INTERVAL !== 0) return;
    if (camera.position.y <= this.waterY + 0.05) return;

    camera.getWorldDirection(this.forward);
    camera.getWorldQuaternion(this.quaternion);
    this.up.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();
    this.targetPoint.copy(camera.position).addScaledVector(this.forward, 12);

    this.virtualCamera.position.set(
      camera.position.x,
      this.waterY * 2 - camera.position.y,
      camera.position.z
    );
    this.virtualCamera.up.set(this.up.x, -this.up.y, this.up.z).normalize();
    this.targetPoint.y = this.waterY * 2 - this.targetPoint.y;
    this.virtualCamera.lookAt(this.targetPoint);
    this.virtualCamera.near = camera.near;
    this.virtualCamera.far = camera.far;
    this.virtualCamera.projectionMatrix.copy(camera.projectionMatrix);
    this.virtualCamera.updateMatrixWorld();

    this.planePoint.set(0, this.waterY, 0);
    this.plane.setFromNormalAndCoplanarPoint(this.normal, this.planePoint);
    this.plane.applyMatrix4(this.virtualCamera.matrixWorldInverse);
    const projection = this.virtualCamera.projectionMatrix;
    this.clipPlane.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    this.q.x = (Math.sign(this.clipPlane.x) + projection.elements[8]) / projection.elements[0];
    this.q.y = (Math.sign(this.clipPlane.y) + projection.elements[9]) / projection.elements[5];
    this.q.z = -1;
    this.q.w = (1 + projection.elements[10]) / projection.elements[14];
    this.clipPlane.multiplyScalar(2 / this.clipPlane.dot(this.q));
    projection.elements[2] = this.clipPlane.x;
    projection.elements[6] = this.clipPlane.y;
    projection.elements[10] = this.clipPlane.z + 1 - 0.003;
    projection.elements[14] = this.clipPlane.w;

    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.textureMatrix.multiply(projection);
    this.textureMatrix.multiply(this.virtualCamera.matrixWorldInverse);

    const previousTarget = renderer.getRenderTarget();
    const previousXrEnabled = renderer.xr.enabled;
    const wasVisible = hide?.visible ?? true;
    if (hide) hide.visible = false;
    this.hiddenObjects.length = 0;
    this.hiddenVisibility.length = 0;
    scene.traverse((object) => {
      if (object.userData.reflectOccluder === true) {
        this.hiddenObjects.push(object);
        this.hiddenVisibility.push(object.visible);
        object.visible = false;
      }
    });
    renderer.xr.enabled = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, this.virtualCamera);
    renderer.setRenderTarget(previousTarget);
    renderer.xr.enabled = previousXrEnabled;
    if (hide) hide.visible = wasVisible;
    for (let index = 0; index < this.hiddenObjects.length; index += 1) {
      this.hiddenObjects[index]!.visible = this.hiddenVisibility[index] ?? true;
    }
    this.ready = true;
  }

  dispose(): void {
    this.target.dispose();
  }
}
