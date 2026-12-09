import { Pass } from "three/examples/jsm/postprocessing/Pass.js";
import type { Scene, WebGLRenderer, WebGLRenderTarget } from "three";

/**
 * Runs an inner pass with the scene background hidden.
 *
 * GTAOPass rebuilds a normal/depth buffer by re-rendering the scene. three paints
 * scene.background into every render, so the sky colour would end up as a giant
 * flat surface in that buffer and the horizon would pick up a false occlusion
 * band. One property write, no allocation.
 */
export class BackgroundGuardedPass extends Pass {
  constructor(
    private readonly scene: Scene,
    private readonly inner: Pass
  ) {
    super();
    this.needsSwap = inner.needsSwap;
  }

  render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget,
    deltaTime: number,
    maskActive: boolean
  ): void {
    const previous = this.scene.background;
    this.scene.background = null;
    this.inner.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    this.scene.background = previous;
    // The composer reads needsSwap after render, so mirror the inner pass here.
    this.needsSwap = this.inner.needsSwap;
  }

  setSize(width: number, height: number): void {
    this.inner.setSize(width, height);
  }

  dispose(): void {
    this.inner.dispose();
  }
}