/**
 * Every number the bridgehead test stand uses: layout, masses, friction, damping,
 * buoyancy and environmental defaults. Nothing physics-related may be a literal
 * inside the runtime modules — the acceptance report cites these names.
 *
 * Units: metres, seconds, kilograms, radians. Y is up.
 */

export interface ShopPlot {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface BridgeheadLayout {
  /** Top of the stone quay / land surface. */
  readonly groundTopY: number;
  readonly groundHalfX: number;
  readonly groundMinZ: number;
  readonly groundMaxZ: number;
  /** Calm-water surface height; the wave field oscillates around it. */
  readonly waterLevelY: number;
  readonly riverbedTopY: number;
  readonly riverMaxZ: number;
  readonly pier: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly deckTopY: number;
    readonly deckThickness: number;
  };
  /** Optional stone-bridge proxy. The stand at the Rainbow Bridge leaves it
   *  undefined: that bridge is a timber arch with its own layered geometry. */
  readonly bridge?: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly deckTopY: number;
    readonly deckThickness: number;
    readonly pierZ: readonly number[];
    readonly rampMinZ: number;
    readonly rampMaxZ: number;
  };
  /** Walk waypoints between the bench and the drop point, world XZ. */
  readonly route: readonly { readonly x: number; readonly z: number }[];
  readonly shops: readonly ShopPlot[];
  /** Where the two porters pick the crate up. */
  readonly cargoStart: { readonly x: number; readonly y: number; readonly z: number };
  /** Where the crate is released over the pier deck. */
  readonly dropPoint: { readonly x: number; readonly z: number };
  readonly boatStart: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number };
  /** Top of the quay mooring post the barge is tied to. */
  readonly mooringPost: { readonly x: number; readonly y: number; readonly z: number };
  readonly camera: {
    readonly position: readonly [number, number, number];
    readonly target: readonly [number, number, number];
  };
}

/**
 * Anchored on the generated Bianjing town: quay top y=0 (ground), water surface
 * y=-0.24 (RIVER_WATER_Y), river bed y=-2.84 (water - depth 2.6). The pier starts
 * on the bank at z=6.4 (measured waterline z=6.76 at x=10.6) and reaches 7.2 m out.
 * The two shops are the real buildings bldg-0007 and bldg-0006 on the north street.
 */
export const BRIDGEHEAD_LAYOUT: BridgeheadLayout = {
  groundTopY: 0,
  groundHalfX: 40,
  groundMinZ: -26,
  groundMaxZ: 6.76,
  waterLevelY: -0.24,
  riverbedTopY: -2.84,
  riverMaxZ: 34,
  pier: { minX: 9.5, maxX: 13.7, minZ: 6.4, maxZ: 13.6, deckTopY: 0.3, deckThickness: 0.24 },
  shops: [
    { minX: 9.15, maxX: 19.05, minZ: -19.55, maxZ: -11.65 },
    { minX: -4.05, maxX: 9.05, minZ: -19.55, maxZ: -11.65 },
  ],
  route: [
    { x: 13.8, z: -8.4 },
    { x: 13.2, z: -4.2 },
    { x: 12.6, z: 0.2 },
    { x: 12.2, z: 4.6 },
    { x: 12.0, z: 8.4 },
  ],
  cargoStart: { x: 14, y: 0, z: -9.6 },
  dropPoint: { x: 11.6, z: 11.6 },
  boatStart: { x: 16.0, y: -0.11, z: 9.15, yaw: 0 },
  mooringPost: { x: 13.2, y: 1.2, z: 6.6 },
  camera: { position: [24, 20, 40], target: [12, 1, -3] },
};

export interface WorkerParams {
  readonly radius: number;
  readonly halfHeight: number;
  readonly speed: number;
  /** How far in front of the porter the crate sits, along the travel path. */
  readonly carryForward: number;
  /** Half the gap between the two porters; they walk parallel lines. */
  readonly lateralOffset: number;
  /** Height of the crate centre above the surface the porters stand on. */
  readonly carryHeight: number;
  readonly characterMass: number;
  readonly kccOffset: number;
  readonly autostepMaxHeight: number;
  readonly autostepMinWidth: number;
  readonly snapToGround: number;
  readonly maxSlopeClimbDeg: number;
  readonly minSlopeSlideDeg: number;
  readonly turnRate: number;
}

export interface CrateParams {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly mass: number;
  readonly friction: number;
  readonly restitution: number;
  readonly linearDamping: number;
  readonly angularDamping: number;
}

export interface BoatParams {
  readonly length: number;
  readonly width: number;
  readonly hullHeight: number;
  readonly mass: number;
  readonly friction: number;
  readonly restitution: number;
  readonly linearDamping: number;
  readonly angularDamping: number;
  /** Draft the four point forces hold the hull at when still. */
  readonly targetDraft: number;
  /** Submersion cap per sample point, so a wave never launches the hull. */
  readonly maxSubmersion: number;
  /** Extra vertical damping per sample point (N per m/s); kills bobbing. */
  readonly verticalDamping: number;
  /** Horizontal drag against the local current, N per (m/s). */
  readonly currentDrag: number;
  /** Newtons along the wind direction at full wind strength (1.0). */
  readonly windForce: number;
  /** Wind is applied this far above the hull centre, so it heels the boat. */
  readonly windLeverY: number;
  readonly waterDensity: number;
}

export interface MooringParams {
  /** Slack length of the rope from the post down to the bow cleat. */
  readonly ropeLength: number;
  /** Spring constant, newtons per metre of stretch. */
  readonly stiffness: number;
  /** Along-rope damping, N per m/s. A rope pulls, it never pushes. */
  readonly damping: number;
  readonly maxTension: number;
}

export interface CarryParams {
  /** Two fixed joints over-constrain 6 DOF; the fallback keeps one and says so. */
  readonly jointMode: "dual" | "single";
  /** Seconds the porters stand still at the crate before the joints grab it. */
  readonly attachDelay: number;
  /** Seconds of quiet before a released crate counts as settled. */
  readonly settleWindow: number;
  /** Metres before the drop point at which the porters let go: the crate keeps
   *  its walking speed, so releasing earlier is what lands it on target. */
  readonly releaseAhead: number;
  /** Half-width of the painted drop zone the landed crate must rest inside. */
  readonly dropTolerance: number;
}

export interface BridgeheadPhysicsParams {
  readonly gravityY: number;
  readonly fixedStep: number;
  readonly maxSubSteps: number;
  readonly maxFrameDelta: number;
  readonly worker: WorkerParams;
  readonly crate: CrateParams;
  readonly boat: BoatParams;
  readonly mooring: MooringParams;
  readonly carry: CarryParams;
}

export const BRIDGEHEAD_PHYSICS: BridgeheadPhysicsParams = {
  gravityY: -9.81,
  fixedStep: 1 / 60,
  maxSubSteps: 5,
  maxFrameDelta: 0.25,
  worker: {
    radius: 0.28,
    halfHeight: 0.5,
    speed: 2.5,
    carryForward: 0.15,
    lateralOffset: 0.78,
    carryHeight: 0.85,
    characterMass: 72,
    kccOffset: 0.02,
    autostepMaxHeight: 0.36,
    autostepMinWidth: 0.18,
    snapToGround: 0.28,
    maxSlopeClimbDeg: 32,
    minSlopeSlideDeg: 42,
    turnRate: 7,
  },
  crate: {
    width: 0.9,
    height: 0.7,
    depth: 0.9,
    mass: 24,
    friction: 0.78,
    restitution: 0.02,
    linearDamping: 0.15,
    angularDamping: 0.6,
  },
  boat: {
    length: 4.6,
    width: 1.8,
    hullHeight: 0.62,
    // Displacement at targetDraft: 1000 kg/m3 * 4.6 m * 1.8 m * 0.18 m.
    mass: 1490,
    friction: 0.4,
    restitution: 0.05,
    linearDamping: 0.35,
    angularDamping: 0.9,
    targetDraft: 0.18,
    maxSubmersion: 0.5,
    verticalDamping: 900,
    currentDrag: 220,
    windForce: 520,
    windLeverY: 0.35,
    waterDensity: 1000,
  },
  mooring: { ropeLength: 2.8, stiffness: 2000, damping: 1800, maxTension: 4000 },
  carry: { jointMode: "dual", attachDelay: 0.6, settleWindow: 0.5, releaseAhead: 0.65, dropTolerance: 0.8 },
};

/** Environmental defaults cited by the acceptance report. */
export const BRIDGEHEAD_ENVIRONMENT = {
  flowDirX: 1,
  flowDirZ: 0,
  flowSpeed: 0.42,
  windDirX: 0.72,
  windDirZ: 0.69,
  windStrength: 0.25,
  windEnabled: true,
};
