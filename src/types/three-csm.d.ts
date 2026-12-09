declare module "three/examples/jsm/csm/CSM.js" {
  import type { Camera, DirectionalLight, Object3D, Vector3 } from "three";

  export type CsmMode = "uniform" | "logarithmic" | "practical" | "custom";

  export interface CsmData {
    maxFar?: number;
    cascades?: number;
    mode?: CsmMode;
    parent?: Object3D;
    shadowMapSize?: number;
    lightDirection?: Vector3;
    camera?: Camera;
    lightIntensity?: number;
    lightNear?: number;
    lightFar?: number;
    lightMargin?: number;
    customSplitsCallback?: (cascades: number, near: number, far: number, breaks: number[]) => void;
  }

  export class CSM {
    constructor(data: CsmData);
    readonly camera: Camera;
    readonly parent: Object3D;
    readonly cascades: number;
    readonly lights: DirectionalLight[];
    readonly shadowMapSize: number;
    readonly maxFar: number;
    readonly breaks: number[];
    fade: boolean;
    lightDirection: Vector3;
    lightMargin: number;
    update(): void;
    updateFrustums(): void;
    setupMaterial(material: unknown): void;
    remove(): void;
    dispose(): void;
  }
}