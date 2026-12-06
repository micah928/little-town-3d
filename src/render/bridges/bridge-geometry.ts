import * as THREE from "three";
import type { Bridge } from "../../world/types";
import { bridgeBeamSpans, bridgeDeckHeight } from "../../world/bridges/rainbow-bridge-generator";
import { GeoBatch } from "../shared/geo-batch";

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const DECK_SEGMENTS = 30;
const DECK_THICKNESS = 0.24;
/** How far the woven arch hangs below the deck at the crown. */
const ARCH_DROP = 0.42;

/** Deck battens that read as plank seams from close up, one every ~1.2 m. */
const DECK_SEAM_SPACING = 1.2;
const DECK_SEAM_THICKNESS = 0.03;
const DECK_SEAM_WIDTH = 0.12;
/** Batten centre sits 12 mm clear of the deck, so the two never z-fight. */
const DECK_SEAM_LIFT = DECK_SEAM_THICKNESS / 2 + 0.012;
/** Two short longitudinal runners over the crown, where the camber is flattest. */
const DECK_RUNNER_SEGMENTS = 6;
const DECK_RUNNER_THICKNESS = 0.028;
const DECK_RUNNER_WIDTH = 0.12;
const DECK_RUNNER_START = 0.3;
const DECK_RUNNER_END = 0.7;
const DECK_RUNNER_LIFT = DECK_RUNNER_THICKNESS / 2 + 0.016;

/** Flat bridges carry a denser baluster run (~1.1 m) instead of the 虹桥's posts. */
const FLAT_POST_SPACING = 1.1;
/** Three masonry steps at each end of a flat bridge; the lowest tread is the bank. */
const FLAT_STEP_COUNT = 3;
const FLAT_STEP_RUN = 0.7;
const FLAT_STEP_RISE = 0.15;
const FLAT_STEP_GROUND = 0.12;
/** Timber post between the bridgehead plinth and the square lamp box. */
const LANTERN_POST_HEIGHT = 2.2;

export interface BridgeBatches {
  plank: THREE.BufferGeometry | null;
  timber: THREE.BufferGeometry | null;
  /** Warm paper panels inside the bridgehead lanterns, lit by their own material. */
  lamp: THREE.BufferGeometry | null;
  /** Woven arch members, kept in their own batch so they can carry a warmer wood. */
  arch: THREE.BufferGeometry | null;
  stone: THREE.BufferGeometry | null;
}

interface Frame {
  center: THREE.Vector3;
  dir: THREE.Vector3;
  across: THREE.Vector3;
  span: number;
  bridge: Bridge;
}

function frameOf(bridge: Bridge): Frame {
  const dx = bridge.end.x - bridge.start.x;
  const dz = bridge.end.z - bridge.start.z;
  const span = Math.hypot(dx, dz) || bridge.span;
  const dir = new THREE.Vector3(dx / span, 0, dz / span);
  return {
    center: new THREE.Vector3(bridge.center.x, 0, bridge.center.z),
    dir,
    across: new THREE.Vector3(-dir.z, 0, dir.x),
    span,
    bridge,
  };
}

/** Deck surface point at parameter t, offset sideways and lifted along world Y. */
function surface(frame: Frame, t: number, lateral = 0, lift = 0, drop = 0): THREE.Vector3 {
  const point = frame.center
    .clone()
    .addScaledVector(frame.dir, (t - 0.5) * frame.span)
    .addScaledVector(frame.across, lateral);
  // The drop follows the same camber, so the arch dies into the abutments at both ends.
  point.y = bridgeDeckHeight(frame.bridge, t) - drop * 4 * t * (1 - t) + lift;
  return point;
}

/**
 * Matrix that stretches the unit box onto the span a→b: local X follows the
 * span, local Z stays sideways, local Y stays normal to both. Every timber and
 * every deck segment is placed through it, so the arch is a smooth curve
 * instead of a stair of axis-aligned boxes.
 */
function spanMatrix(
  a: THREE.Vector3,
  b: THREE.Vector3,
  across: THREE.Vector3,
  thickness: number,
  width: number
): THREE.Matrix4 {
  const x = new THREE.Vector3().subVectors(b, a);
  const length = x.length() || 1e-3;
  x.normalize();
  const z = across.clone().normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  const zz = new THREE.Vector3().crossVectors(x, y).normalize();
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  return new THREE.Matrix4()
    .makeBasis(x, y, zz)
    .multiply(new THREE.Matrix4().makeScale(length, thickness, width))
    .setPosition(mid);
}

function addSpan(
  batch: GeoBatch,
  a: THREE.Vector3,
  b: THREE.Vector3,
  across: THREE.Vector3,
  thickness: number,
  width: number
): void {
  batch.add(UNIT_BOX, spanMatrix(a, b, across, thickness, width));
}

/**
 * 编木拱桥 looks legible only when three things line up: a continuous arched
 * deck, two lanes of interlocking straight timbers under its edges, and a
 * railing whose posts ride the same arch. Abutments are battered stone blocks
 * with a coping course because the deck has to land somewhere believable.
 */
function buildOne(
  frame: Frame,
  plank: GeoBatch,
  timber: GeoBatch,
  lamp: GeoBatch,
  arch: GeoBatch,
  stone: GeoBatch
): void {
  const { bridge, dir, across, span } = frame;
  const halfWidth = bridge.deckWidth / 2;
  const thickness = bridge.timberThickness;
  // 东便桥 is a plain beam bridge: no woven arch, and a solid stone parapet look.
  const flat = bridge.type === "flat";
  // Rotation that maps a box's local X onto the bridge axis.
  const yaw = Math.atan2(-dir.z, dir.x);

  // Deck: overlapping segments through the span matrix, each tilted to the arch.
  for (let i = 0; i < DECK_SEGMENTS; i++) {
    const t0 = i / DECK_SEGMENTS;
    const t1 = (i + 1) / DECK_SEGMENTS;
    addSpan(
      plank,
      surface(frame, t0, 0, -DECK_THICKNESS / 2),
      surface(frame, t1, 0, -DECK_THICKNESS / 2),
      across,
      DECK_THICKNESS,
      bridge.deckWidth + (i === 0 || i === DECK_SEGMENTS - 1 ? 0.5 : 0.06)
    );
  }

  // 桥面横向压条: one raised batten per ~1.2 m joint, inset from both abutments.
  const seamCount = Math.floor((span - 2.4) / DECK_SEAM_SPACING);
  const seamWidth = bridge.deckWidth - 0.12;
  for (let i = 1; i <= seamCount; i++) {
    const t = i / (seamCount + 1);
    addSpan(
      plank,
      surface(frame, t, -seamWidth / 2, DECK_SEAM_LIFT),
      surface(frame, t, seamWidth / 2, DECK_SEAM_LIFT),
      dir,
      DECK_SEAM_THICKNESS,
      DECK_SEAM_WIDTH
    );
  }

  // 纵向压条: two runners ride the crown and keep the deck's long sight line.
  const runnerLane = halfWidth * 0.52;
  for (const side of [-1, 1]) {
    for (let i = 0; i < DECK_RUNNER_SEGMENTS; i++) {
      const from =
        DECK_RUNNER_START + ((DECK_RUNNER_END - DECK_RUNNER_START) * i) / DECK_RUNNER_SEGMENTS;
      const to =
        DECK_RUNNER_START +
        ((DECK_RUNNER_END - DECK_RUNNER_START) * (i + 1)) / DECK_RUNNER_SEGMENTS;
      addSpan(
        plank,
        surface(frame, from, side * runnerLane, DECK_RUNNER_LIFT),
        surface(frame, to, side * runnerLane, DECK_RUNNER_LIFT),
        across,
        DECK_RUNNER_THICKNESS,
        DECK_RUNNER_WIDTH
      );
    }
  }

  // 侧纵梁: a thin continuous beam that hides the deck's segmentation without
  // masking the woven arch behind it.
  for (const side of [-1, 1]) {
    const lane = side * (halfWidth - 0.18);
    for (let i = 0; i < DECK_SEGMENTS; i++) {
      addSpan(
        timber,
        surface(frame, i / DECK_SEGMENTS, lane, -0.16),
        surface(frame, (i + 1) / DECK_SEGMENTS, lane, -0.16),
        across,
        0.2,
        0.34
      );
    }
  }

  // 编木拱: two families of straight members, one lane per edge, plus tie beams.
  const archLift = -thickness * 0.5 - 0.04;
  const archLane = halfWidth - 0.8;
  const beams = bridgeBeamSpans(bridge);
  // Each family sits in its own lateral plane: a single shared plane merges the
  // overlapping members into one solid band and the weave disappears.
  const familyShift = (family: 0 | 1) => (family === 0 ? -0.22 : 0.22);
  for (const beam of beams) {
    for (const side of [-1, 1]) {
      const lane = side * archLane + familyShift(beam.family);
      addSpan(
        arch,
        surface(frame, beam.from, lane, archLift, ARCH_DROP),
        surface(frame, beam.to, lane, archLift, ARCH_DROP),
        across,
        thickness,
        thickness
      );
    }
  }
  for (let i = 0; i < beams.length; i += 3) {
    const beam = beams[i];
    const t = (beam.from + beam.to) / 2;
    addSpan(
      arch,
      surface(frame, t, -archLane, archLift, ARCH_DROP),
      surface(frame, t, archLane, archLift, ARCH_DROP),
      dir.clone(),
      thickness * 0.6,
      thickness * 0.6
    );
  }
  if (bridge.beamCount >= 4) {
    // 节点箍: one clamp per interlace joint, covering both family lanes.
    for (let j = 1; j < bridge.beamCount; j++) {
      const t = j / bridge.beamCount;
      for (const side of [-1, 1]) {
        const lane = side * archLane;
        addSpan(
          arch,
          surface(frame, t, lane - 0.31, archLift + 0.02, ARCH_DROP),
          surface(frame, t, lane + 0.31, archLift + 0.02, ARCH_DROP),
          dir,
          0.44,
          0.3
        );
      }
    }
    // 拱下横撑: three braces between the ribs, kept inside the arch band so
    // the navigation envelope stays exactly as computed.
    for (const t of [0.3, 0.5, 0.7]) {
      addSpan(
        arch,
        surface(frame, t, -archLane, archLift - 0.12, ARCH_DROP),
        surface(frame, t, archLane, archLift - 0.12, ARCH_DROP),
        dir,
        0.16,
        0.16
      );
    }
  }

  // 勾栏: posts ride the arch, two rails connect them. The flat bridge trades the
  // 虹桥's 2.4 m posts for a ~1.1 m baluster run so the parapet reads solid.
  const posts = Math.max(8, Math.round(span / (flat ? FLAT_POST_SPACING : 2.4)));
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    for (const side of [-1, 1]) {
      const base = surface(frame, t, side * (halfWidth - 0.16));
      const postSize = flat ? 0.1 : 0.14;
      addSpan(
        timber,
        base,
        new THREE.Vector3(base.x, base.y + bridge.railingHeight, base.z),
        across,
        postSize,
        postSize
      );
      if (!flat) {
        // 柱头方帽与柱脚踢脚: both overlap the post by 1 cm, so neither floats
        // and no pair of faces ends up exactly coplanar.
        timber.box([0.24, 0.08, 0.24], [base.x, base.y + bridge.railingHeight + 0.03, base.z], yaw);
        timber.box([0.26, 0.12, 0.28], [base.x, base.y + 0.04, base.z], yaw);
      }
    }
  }
  // 斜撑: one diagonal every three bays, from a post foot to the next mid-rail.
  // The flat bridge's parapet is a plain rail-and-baluster run, so it gets none.
  if (!flat) {
    for (let i = 0; i < posts; i += 3) {
      for (const side of [-1, 1]) {
        const lane = side * (halfWidth - 0.16);
        addSpan(
          timber,
          surface(frame, i / posts, lane, 0.02),
          surface(frame, (i + 1) / posts, lane, bridge.railingHeight * 0.5),
          across,
          0.09,
          0.12
        );
      }
    }
  }
  // The flat bridge adds a kick rail at deck level, which is what makes its
  // parapet read solid next to the 虹桥's open lattice.
  const railLevels = flat
    ? [bridge.railingHeight * 0.18, bridge.railingHeight * 0.52, bridge.railingHeight * 0.94]
    : [bridge.railingHeight * 0.52, bridge.railingHeight * 0.94];
  for (let i = 0; i < posts; i++) {
    const t0 = i / posts;
    const t1 = (i + 1) / posts;
    for (const side of [-1, 1]) {
      for (const level of railLevels) {
        addSpan(
          timber,
          surface(frame, t0, side * (halfWidth - 0.16), level),
          surface(frame, t1, side * (halfWidth - 0.16), level),
          across,
          0.1,
          0.12
        );
      }
    }
  }

  // 桥台: cut stone block with a coping course, string courses, wing walls and
  // a short ramp onto the bank.
  for (const end of [0, 1]) {
    const out = end === 0 ? -1 : 1;
    const top = bridgeDeckHeight(bridge, end) + 0.02;
    const base = surface(frame, end);
    const shift = base.clone().addScaledVector(dir, out * 1.1);
    stone.box([2.6, top + 0.9, bridge.deckWidth + 2.2], [shift.x, (top - 0.9) / 2, shift.z], yaw);
    // 压顶: thicker than the wall course, with a wider drip on both faces.
    stone.box([3.2, 0.24, bridge.deckWidth + 2.95], [shift.x, top + 0.12, shift.z], yaw);
    // 翼墙: two low walls flare out of the abutment corners and touch the bank.
    for (const side of [-1, 1]) {
      const wing = base
        .clone()
        .addScaledVector(dir, out * 3.3)
        .addScaledVector(across, side * (halfWidth + 1.25));
      stone.box([2.0, 1.0, 0.4], [wing.x, 0.35, wing.z], yaw - side * 0.3);
    }
    // 分层砌石: three shallow string courses step out of the block's faces.
    for (const course of [0.08, 0.26, 0.44]) {
      stone.box([2.75, 0.07, bridge.deckWidth + 2.35], [shift.x, course, shift.z], yaw);
    }
    if (flat) {
      // 桥头踏步: three masonry steps with a 2.1 m run measured from the abutment
      // face, the lowest tread flush with the bank (y = 0.12). Each step is solid
      // down to -0.9 like the rest of the abutment and starts 4 cm inside the
      // block, so no two faces end up exactly coplanar.
      const stepStart = 2.36;
      for (let step = 0; step < FLAT_STEP_COUNT; step++) {
        const tread = FLAT_STEP_GROUND + (FLAT_STEP_COUNT - 1 - step) * FLAT_STEP_RISE;
        const at = base
          .clone()
          .addScaledVector(dir, out * (stepStart + (step + 0.5) * FLAT_STEP_RUN));
        stone.box([FLAT_STEP_RUN, tread + 0.9, bridge.deckWidth], [at.x, (tread - 0.9) / 2, at.z], yaw);
      }
    } else {
      const rampStart = base.clone().addScaledVector(dir, out * 2.4);
      rampStart.y = top;
      const rampEnd = base.clone().addScaledVector(dir, out * 6.2);
      rampEnd.y = 0.12;
      addSpan(plank, rampStart, rampEnd, across, 0.3, bridge.deckWidth + 0.4);
    }
    // 桥头灯笼: stone plinth on the abutment top, timber post, square lamp box
    // (no light source), one on each side of every bridgehead.
    const plinthTop = top + 0.29;
    const postBottom = plinthTop - 0.01;
    const postTop = postBottom + LANTERN_POST_HEIGHT;
    const lampBottom = postTop - 0.02;
    const lampTop = lampBottom + 0.4;
    for (const side of [-1, 1]) {
      const at = base
        .clone()
        .addScaledVector(dir, out * 2)
        .addScaledVector(across, side * (halfWidth + 0.75));
      stone.box([0.34, 0.3, 0.34], [at.x, top + 0.14, at.z], yaw);
      timber.box([0.16, LANTERN_POST_HEIGHT, 0.16], [at.x, (postBottom + postTop) / 2, at.z], yaw);
      // A recessed paper panel framed by four corner stiles: the warm box on its
      // own batch is what reads as a lit lantern instead of a wooden cap.
      timber.box([0.36, 0.05, 0.36], [at.x, lampBottom + 0.025, at.z], yaw);
      lamp.box([0.26, 0.3, 0.26], [at.x, lampBottom + 0.2, at.z], yaw);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const corner = at
            .clone()
            .addScaledVector(across, sx * 0.145)
            .addScaledVector(dir, sz * 0.145);
          timber.box([0.055, 0.4, 0.055], [corner.x, (lampBottom + lampTop) / 2, corner.z], yaw);
        }
      }
      timber.box([0.42, 0.06, 0.42], [at.x, lampTop + 0.02, at.z], yaw);
    }
  }
}

export function buildBridgeBatches(bridges: Bridge[]): BridgeBatches {
  const plank = new GeoBatch();
  const timber = new GeoBatch();
  const lamp = new GeoBatch();
  const arch = new GeoBatch();
  const stone = new GeoBatch();
  for (const bridge of bridges) buildOne(frameOf(bridge), plank, timber, lamp, arch, stone);
  return {
    plank: plank.build(),
    timber: timber.build(),
    lamp: lamp.build(),
    arch: arch.build(),
    stone: stone.build(),
  };
}
