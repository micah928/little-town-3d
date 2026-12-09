import { defaultBloomScale, defaultMsaa } from "../quality";

/**
 * How the town is composited, read once from the query string.
 *
 * ?post=0   bypass the composer entirely (the pre-lesson-1 direct render path).
 * ?bloom=0  keep the composer, skip the bloom chain.
 * ?bloomT=  bloom threshold override, for tuning without a rebuild.
 * ?bloomS=  bloom strength override.
 * ?bloomR=  bloom radius override (how far a halo spreads).
 * ?msaa=    MSAA sample count for the final composer target.
 * ?bloomDebug=1  show the bloom buffer itself, amplified, instead of the town.
 * ?occ=0    skip the occluder depth pass (A/B: does the halo respect walls).
 * ?ao=1     enable the GTAO pass (contact shadows in lanes and courtyards).
 * ?aoI= ?aoR= ?aoS= ?aoScale=  GTAO intensity / radius / sample count / resolution scale.
 * ?aoDbg=1|2  show the raw / denoised AO buffer instead of the town.
 * ?aoToggle=1  let window.__ltAo switch the AO pass at runtime, for one-page frame-time A/B.
 * ?tm=agx    tone mapper for the whole frame: aces (default) or agx.
 * ?bloomToggle=1  let window.__ltBloom switch the bloom chain on and off at runtime,
 *                 so a frame-time A/B runs inside one page instead of across reloads.
 */
export type PostSettings = {
  readonly enabled: boolean;
  readonly bloom: boolean;
  readonly bloomThreshold: number;
  readonly bloomStrength: number;
  readonly bloomRadius: number;
  /** 0 off, 1 show the bloom result, 2 show the raw layer buffer before the blur. */
  readonly bloomDebug: number;
  readonly bloomToggle: boolean;
  readonly msaaSamples: number;
  /**
   * `smaa` (default) renders the composer target at 1× and filters the tone-mapped
   * image with two full-screen passes; `msaa` puts 4× samples on the target, which
   * costs every pass that draws into it. Measured 1600×900: 27.1 ms vs 38.0 ms.
   */
  readonly antialias: "msaa" | "smaa";
  /** Fraction of the screen the bloom mip chain runs at (1 = full, 0.5 = half). */
  readonly bloomScale: number;
  /** True when `?bloomRes=` was given, i.e. the tier may not override it. */
  readonly bloomScaleExplicit: boolean;
  /** Occluder depth pass in the bloom target: off lets emitters bloom through walls. */
  readonly occluders: boolean;
  readonly ao: boolean;
  readonly aoIntensity: number;
  readonly aoRadius: number;
  readonly aoSamples: number;
  /** 1 = full resolution AO buffers, 0.5 = half (AO is low frequency; blur hides it). */
  readonly aoScale: number;
  /** 0 off, 1 show the raw AO buffer, 2 show the denoised AO buffer. */
  readonly aoDebug: number;
  readonly aoToggle: boolean;
  /** The single tone mapper for the frame. See ToneMapping owner rule in the notes. */
  readonly toneMapping: "aces" | "agx";
};

/**
 * The composer accumulates additive light in linear HDR space, which reads much
 * stronger than the old sRGB-space blend on dark night surfaces: the same
 * overlay that used to lift a roof by 20 levels now lifts it by 60.
 * Measured against ?post=0 on a close night view (region luma 47.3 vs 38.2);
 * 0.65 is the factor that puts the two paths back on top of each other.
 */
export const LINEAR_ADDITIVE_GAIN = 0.65;

/**
 * The window-glow quads sit flush on the wall plane, so they win depth ties
 * against it; under the composer they also end up painted over roof slopes they
 * used to lose to, and at full strength that reads as a see-through wall.
 * Measured on a close night view at a lit roof pixel: ?post=0 shows 84/74/62,
 * the composer showed 189/165/119 at gain 1 and 87/68/45 at gain 0.3.
 * The bloom does NOT come from here any more — it comes from the layer-1 proxy.
 */
export const WINDOW_GLOW_GAIN = 0.3;

/**
 * Defaults describe a night street: lit windows and lanterns are the only >1.0
 * sources. Strength is high because the composite adds the halos alone — the
 * old raw-layer add did most of the visible work and also painted the light
 * quads back over the town, which is what read as translucent walls.
 */
/**
 * Contact shadows: radius is in world units, so it has to be small enough to
 * stay inside a lane and a courtyard, not so small that only door frames read.
 */
/**
 * The mip chain is five levels of separable blur at full resolution: the single
 * most expensive thing in the frame after the scene itself. Bloom is low
 * frequency, so half resolution costs almost nothing visually and a quarter of
 * the fill. `?bloomRes=1` restores the full-resolution chain for comparison.
 */
// The value now comes from the quality profile; see `render/quality.ts`.
const DEFAULT_AO_INTENSITY = 1.2;
const DEFAULT_AO_RADIUS = 1.5;
const DEFAULT_AO_SAMPLES = 16;
const DEFAULT_AO_SCALE = 0.5;
const DEFAULT_THRESHOLD = 1;
const DEFAULT_STRENGTH = 1.5;
const DEFAULT_RADIUS = 0.4;

function readNumber(params: URLSearchParams, key: string, fallback: number): number {
  const raw = params.get(key);
  if (raw === null || raw === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function readPostSettings(search: string): PostSettings {
  const params = new URLSearchParams(search);
  return {
    enabled: params.get("post") !== "0",
    bloom: params.get("bloom") !== "0",
    bloomThreshold: readNumber(params, "bloomT", DEFAULT_THRESHOLD),
    bloomStrength: readNumber(params, "bloomS", DEFAULT_STRENGTH),
    bloomRadius: readNumber(params, "bloomR", DEFAULT_RADIUS),
    bloomDebug: Number(params.get("bloomDebug") ?? 0) || 0,
    bloomToggle: params.get("bloomToggle") === "1",
    msaaSamples: readNumber(params, "msaa", defaultMsaa()),
    antialias: params.get("aa") === "msaa" ? "msaa" : "smaa",
    bloomScale: readNumber(params, "bloomRes", defaultBloomScale()),
    bloomScaleExplicit: params.has("bloomRes"),
    occluders: params.get("occ") !== "0",
    // Opt-in: three re-renders the whole scene into a normal/depth buffer for
    // GTAO, and that prepass alone costs ~16 ms at 1080p on integrated graphics.
    ao: params.get("ao") === "1",
    aoIntensity: readNumber(params, "aoI", DEFAULT_AO_INTENSITY),
    aoRadius: readNumber(params, "aoR", DEFAULT_AO_RADIUS),
    aoSamples: readNumber(params, "aoS", DEFAULT_AO_SAMPLES),
    aoScale: readNumber(params, "aoScale", DEFAULT_AO_SCALE),
    aoDebug: readNumber(params, "aoDbg", 0),
    aoToggle: params.get("aoToggle") === "1",
    toneMapping: params.get("tm") === "agx" ? "agx" : "aces",
  };
}

/** Read once per module load, after the defaults above are initialised. */
export const MODULE_ADDITIVE_GAIN: number =
  typeof window === "undefined" || !readPostSettings(window.location.search).enabled ? 1 : LINEAR_ADDITIVE_GAIN;