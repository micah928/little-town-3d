import * as THREE from "three";
/**
 * Post-processing owner for the whole town (Lesson 1, selective bloom).
 *
 * Two composers, not one:
 *  - the bloom composer renders ONLY the meshes on BLOOM_LAYER into a black
 *    half-float target, blurs that, and never touches the screen;
 *  - the final composer renders the town and adds the blurred buffer back in
 *    linear HDR space, then hands the sum to OutputPass.
 *
 * Adding the glow BEFORE tone mapping is what makes it look like light rather
 * than like a grey haze pasted on top: the tone mapper shapes both together.
 *
 * Why a multisampled half-float target on the final composer:
 *  - antialias:true on the canvas only smooths the DEFAULT framebuffer, which
 *    the composer never draws into; MSAA has to live on the render target.
 *  - half float keeps values above 1.0 alive, which is the whole precondition
 *    for a threshold-based bloom.
 *
 * Why OutputPass is last: three disables tone mapping whenever it renders into a
 * render target, so the composer images stay linear. OutputPass is the single
 * place that applies renderer.toneMapping and the output colour space.
 *
 * AGENTS.md: no per-frame allocations, no per-frame materials or targets.
 */

import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, DepthTexture, HalfFloatType, ShaderMaterial, Vector2, WebGLRenderTarget } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { LUTPass } from "three/examples/jsm/postprocessing/LUTPass.js";
import { buildGradeLut, readGradePreset } from "./grade-lut";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { BackgroundGuardedPass } from "./background-guard-pass";
import type { Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { BLOOM_LAYER } from "./bloom-layer";
import type { PostSettings } from "./post-settings";
import { defaultBloomScale } from "../quality";
import { useQualityTier } from "../quality-runtime";

const BLACK = new Color(0x000000);


const ADDITIVE_VERTEX = `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

/** Diagnostic: what the blur chain actually hands back, before it is added in. */
const DEBUG_FRAGMENT = `uniform sampler2D baseTexture;
uniform sampler2D bloomTexture;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4( texture2D( bloomTexture, vUv ).rgb * 8.0, 1.0 );
}`;

const ADDITIVE_FRAGMENT = `uniform sampler2D baseTexture;
uniform sampler2D bloomTexture;
varying vec2 vUv;
void main() {
  // Linear HDR sum: the bloom is light added to light, not a layer on top.
  gl_FragColor = texture2D( baseTexture, vUv ) + texture2D( bloomTexture, vUv );
}`;

type ComposerRig = {
  readonly finalComposer: EffectComposer;
  readonly bloomComposer: EffectComposer | null;
  readonly bloomRenderPass: RenderPass | null;
  readonly additiveMaterial: ShaderMaterial | null;
  readonly finalDepth: DepthTexture;
  readonly bloomPass: UnrealBloomPass | null;
  lut: { pass: LUTPass; texture: THREE.Data3DTexture } | null;
  readonly gtaoPass: GTAOPass | null;
  readonly gtaoGuard: Pass | null;
};

/** `?grade=warm|cool|film` applies a generated 3D LUT after tone mapping. */
const GRADE = readGradePreset(typeof window === "undefined" ? "" : window.location.search);

export function BloomComposer({ settings }: { readonly settings: PostSettings }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const tier = useQualityTier();
  const {
    bloom, bloomThreshold, bloomStrength, bloomRadius, bloomDebug, bloomToggle, msaaSamples, antialias, occluders,
    bloomScale, bloomScaleExplicit,
    ao, aoIntensity, aoRadius, aoSamples, aoScale, aoDebug, aoToggle,
  } = settings;
  const debugRaw = bloomDebug === 2;
  // An explicit `?bloomRes=` wins; otherwise the live tier decides, so the mip
  // chain shrinks the moment the governor drops to low.
  const liveBloomScale = bloomScaleExplicit ? bloomScale : defaultBloomScale(tier);

  const rig = useMemo<ComposerRig>(() => {
    // Half float, because the composer sums linear HDR light before tone mapping.
    // MSAA only smooths geometry edges inside the composer target; SMAA does the
    // same job on the tone-mapped image with two full-screen passes instead of 4×
    // samples of fill. They are mutually exclusive: `?aa=smaa` switches.
    const finalTarget = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      samples: antialias === "smaa" ? 0 : msaaSamples,
    });
    // The scene depth is what the glow pass tests against. three resolves the
    // multisampled depth into this texture itself, so MSAA survives.
    const finalDepth = new DepthTexture(1, 1);
    finalTarget.depthTexture = finalDepth;
    const finalComposer = new EffectComposer(gl, finalTarget);
    finalComposer.addPass(new RenderPass(scene, camera));

    // Contact shadows first: AO multiplies the beauty buffer, so it has to land
    // before the bloom halos are added — otherwise it would darken the light.
    const gtaoPass = ao ? new GTAOPass(scene, camera, 1, 1) : null;
    const gtaoGuard = gtaoPass ? new BackgroundGuardedPass(scene, gtaoPass) : null;
    if (gtaoPass && gtaoGuard) {
      gtaoPass.output =
        aoDebug === 1 ? GTAOPass.OUTPUT.AO : aoDebug === 2 ? GTAOPass.OUTPUT.Denoise : GTAOPass.OUTPUT.Default;
      gtaoPass.blendIntensity = aoIntensity;
      gtaoPass.updateGtaoMaterial({ radius: aoRadius, samples: aoSamples });
      finalComposer.addPass(gtaoGuard);
    }

    // Everything that touches the final image is appended in one place so the two
    // branches cannot drift: grade first (it reads tone-mapped LDR), SMAA last (it
    // must be the pass that writes to the screen).
    let lut: { pass: LUTPass; texture: THREE.Data3DTexture } | null = null;
    const finish = (): { lut: typeof lut } => {
      if (GRADE !== "none") {
        const texture = buildGradeLut(GRADE);
        const pass = new LUTPass({ lut: texture, intensity: 1 });
        finalComposer.addPass(pass);
        lut = { pass, texture };
      }
      if (antialias === "smaa") finalComposer.addPass(new SMAAPass());
      return { lut };
    };

    if (!bloom) {
      finalComposer.addPass(new OutputPass());
      const tail = finish();
      return {
        finalComposer, bloomComposer: null, bloomRenderPass: null, additiveMaterial: null,
        finalDepth, bloomPass: null, lut: tail.lut, gtaoPass, gtaoGuard,
      };
    }

    // Its own half-float target: the default composer target is 8-bit, which
    // would clamp every lantern to 1.0 before the threshold could see it.
    const bloomTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    // One depth texture shared by both targets: the glow pass then tests against
    // whatever scene depth the main pass left last frame, and because emitters
    // never write depth it is still there when the main pass runs again.
    bloomTarget.depthTexture = finalDepth;
    const bloomComposer = new EffectComposer(gl, bloomTarget);
    bloomComposer.renderToScreen = false;
    // Black clear: the sky dome is layer 0, and anything left in this buffer
    // would bloom as if it were a light source.
    const bloomRenderPass = new RenderPass(scene, camera, null, BLACK, 0);
    bloomComposer.addPass(bloomRenderPass);
    // debug=2 keeps the bloom chain off so the buffer can be inspected raw.
    // The bloom chain keeps its own reference: renderTarget2 holds the layer
    // image PLUS the halos, and re-adding that raw image would paint the light
    // quads themselves over the town again. renderTargetsHorizontal[0] holds
    // the halos alone, already scaled by strength.
    const bloomPass = debugRaw ? null : new UnrealBloomPass(new Vector2(1, 1), bloomStrength, bloomRadius, bloomThreshold);
    if (bloomPass) bloomComposer.addPass(bloomPass);
    const bloomPassRef = bloomPass;

    const additiveMaterial = new ShaderMaterial({
      uniforms: {
        baseTexture: { value: null },
        bloomTexture: { value: bloomPass ? bloomPass.renderTargetsHorizontal[0].texture : bloomComposer.renderTarget2.texture },
      },
      vertexShader: ADDITIVE_VERTEX,
      fragmentShader: bloomDebug ? DEBUG_FRAGMENT : ADDITIVE_FRAGMENT,
    });
    finalComposer.addPass(new ShaderPass(additiveMaterial, "baseTexture"));
    finalComposer.addPass(new OutputPass());
    const tail = finish();
    return {
      finalComposer, bloomComposer, bloomRenderPass, additiveMaterial, finalDepth,
      bloomPass: bloomPassRef, lut: tail.lut, gtaoPass, gtaoGuard,
    };
  }, [gl, scene, camera, bloom, bloomStrength, bloomRadius, bloomThreshold, bloomDebug, debugRaw, msaaSamples, antialias,
    ao, aoIntensity, aoRadius, aoSamples, aoDebug, bloomScale]);

  useEffect(() => {
    for (const composer of [rig.finalComposer, rig.bloomComposer]) {
      if (!composer) continue;
      composer.setPixelRatio(gl.getPixelRatio());
      composer.setSize(size.width, size.height);
    }
    // AO is low frequency, so its buffers run at a fraction of the screen; the
    // denoise pass hides the resolution loss and the scene pass gets cheaper.
    rig.gtaoPass?.setSize(Math.max(1, Math.round(size.width * aoScale)), Math.max(1, Math.round(size.height * aoScale)));
    // Same argument for the bloom mip chain, and it is ten full-screen passes:
    // the composer just resized it back to full, so shrink it again here.
    rig.bloomPass?.setSize(
      Math.max(1, Math.round(size.width * liveBloomScale)),
      Math.max(1, Math.round(size.height * liveBloomScale))
    );
  }, [rig, gl, size, aoScale, liveBloomScale]);

  useEffect(() => () => {
    rig.finalComposer.dispose();
    rig.bloomComposer?.dispose();
    rig.additiveMaterial?.dispose();
    rig.gtaoPass?.dispose();
    rig.lut?.texture.dispose();
    rig.lut?.pass.dispose();
  }, [rig]);

  // Priority 1 takes over rendering: R3F stops calling gl.render itself.
  useFrame(() => {
    // A/B hook for the AO pass, same shape as the bloom one: only mounted with
    // ?aoToggle=1, so the shipped path never reads it.
    if (aoToggle && rig.gtaoGuard) {
      rig.gtaoGuard.enabled = (window as unknown as { __ltAo?: boolean }).__ltAo !== false;
    }
    const isolated = rig.bloomComposer;
    // A/B hook: only mounted with ?bloomToggle=1, so the shipped path never reads it.
    const live = !bloomToggle || (window as unknown as { __ltBloom?: boolean }).__ltBloom !== false;
    if (isolated && live) {
      const previousMask = camera.layers.mask;
      // Layers gate meshes, not the scene background: three paints that flat
      // colour into every target regardless, which would fill the bloom buffer
      // with sky and veil the whole frame. Both swaps are property writes only.
      const previousBackground = scene.background;
      scene.background = null;

      // The bloom buffer holds ONLY emitters, so a lantern behind a roof would
      // bloom straight through the roof. Instead of re-drawing the buildings
      // (612k triangles, the single biggest geometry block in the frame) the
      // previous frame's scene depth is copied into the bloom target and the
      // glow pass depth-tests against it: one blit, no geometry.
      if (occluders) {
        // Clear colour but keep the scene depth the glow pass tests against.
        gl.autoClearColor = true;
        gl.autoClearDepth = false;
      }
      camera.layers.set(BLOOM_LAYER);
      isolated.render();
      gl.autoClearDepth = true;

      scene.background = previousBackground;
      camera.layers.mask = previousMask;
    }
    rig.finalComposer.render();
  }, 1);

  return null;
}