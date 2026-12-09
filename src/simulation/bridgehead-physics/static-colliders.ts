/**
 * Simplified static collision proxies for the bridgehead, the two shopfronts and
 * the pier. Every proxy is a box or a cylinder sized from BRIDGEHEAD_LAYOUT, so the
 * walkable surface and the physics surface cannot drift apart in the layout file.
 *
 * The visual meshes are built from the same layout numbers in render/bridgehead.
 */

import { rapier } from "./physics-runtime";
import type { RigidBody, World } from "@dimforge/rapier3d-compat";
import { BRIDGEHEAD_LAYOUT, type BridgeheadLayout, type ShopPlot } from "./bridgehead-config";

export interface StaticColliderSet {
  readonly body: RigidBody;
  readonly colliderCount: number;
  dispose(): void;
}

interface BoxSpec {
  readonly center: readonly [number, number, number];
  readonly half: readonly [number, number, number];
  readonly rotationX?: number;
}

function box(spec: BoxSpec): { center: readonly [number, number, number]; half: readonly [number, number, number]; rotationX?: number } {
  return spec;
}

/** Which boxes make up the quay, riverbed, pier, bridge and shops. */
export function planStaticBoxes(layout: BridgeheadLayout): readonly BoxSpec[] {
  const boxes: BoxSpec[] = [];
  const groundDepth = (layout.groundMaxZ - layout.groundMinZ) / 2;
  boxes.push(box({
    center: [0, layout.groundTopY - 0.6, (layout.groundMinZ + layout.groundMaxZ) / 2],
    half: [layout.groundHalfX, 0.6, groundDepth],
  }));
  const bankTop = layout.groundTopY;
  const bankBottom = layout.riverbedTopY;
  boxes.push(box({
    center: [0, (bankTop + bankBottom) / 2, layout.groundMaxZ + 0.25],
    half: [layout.groundHalfX, (bankTop - bankBottom) / 2, 0.25],
  }));
  boxes.push(box({
    center: [0, layout.riverbedTopY - 0.4, (layout.groundMaxZ + layout.riverMaxZ) / 2],
    half: [layout.groundHalfX, 0.4, (layout.riverMaxZ - layout.groundMaxZ) / 2],
  }));

  const pier = layout.pier;
  boxes.push(box({
    center: [
      (pier.minX + pier.maxX) / 2,
      pier.deckTopY - pier.deckThickness / 2,
      (pier.minZ + pier.maxZ) / 2,
    ],
    half: [(pier.maxX - pier.minX) / 2, pier.deckThickness / 2, (pier.maxZ - pier.minZ) / 2],
  }));

  const bridge = layout.bridge;
  if (bridge) {
    boxes.push(box({
      center: [
        (bridge.minX + bridge.maxX) / 2,
        bridge.deckTopY - bridge.deckThickness / 2,
        (bridge.minZ + bridge.maxZ) / 2,
      ],
      half: [
        (bridge.maxX - bridge.minX) / 2,
        bridge.deckThickness / 2,
        (bridge.maxZ - bridge.minZ) / 2,
      ],
    }));
    for (const side of [bridge.minX + 0.18, bridge.maxX - 0.18]) {
      boxes.push(box({
        center: [side, bridge.deckTopY + 0.45, (bridge.minZ + bridge.maxZ) / 2],
        half: [0.12, 0.45, (bridge.maxZ - bridge.minZ) / 2],
      }));
    }
    const rise = bridge.deckTopY - layout.groundTopY;
    const run = bridge.rampMaxZ - bridge.rampMinZ;
    const slope = Math.atan2(rise, run);
    const rampLength = Math.hypot(rise, run);
    boxes.push(box({
      center: [
        (bridge.minX + bridge.maxX) / 2,
        (bridge.deckTopY + layout.groundTopY) / 2 - 0.15 * Math.cos(slope),
        (bridge.rampMinZ + bridge.rampMaxZ) / 2 + 0.15 * Math.sin(slope),
      ],
      half: [(bridge.maxX - bridge.minX) / 2, 0.15, rampLength / 2],
      rotationX: -slope,
    }));
  }

  for (const plot of layout.shops) boxes.push(...planShopBoxes(plot, layout.groundTopY));

  // Stone coping along the water's edge, with a gap where the pier meets the quay.
  const kerbTop = layout.groundTopY + 0.34;
  const kerbZ = layout.groundMaxZ + 0.12;
  const spans: readonly [number, number][] = [
    [-layout.groundHalfX, layout.pier.minX - 0.1],
    [layout.pier.maxX + 0.1, layout.groundHalfX],
  ];
  for (const [minX, maxX] of spans) {
    boxes.push(box({
      center: [(minX + maxX) / 2, (layout.groundTopY + kerbTop) / 2, kerbZ],
      half: [(maxX - minX) / 2, (kerbTop - layout.groundTopY) / 2, 0.14],
    }));
  }

  // Loading bench: its top sits exactly at the carry height, so the pickup joint
  // attaches with zero displacement instead of yanking the crate upwards.
  const benchHalf = 0.45;
  boxes.push(box({
    center: [layout.cargoStart.x, layout.groundTopY + 0.25, layout.cargoStart.z],
    half: [benchHalf, 0.25, benchHalf],
  }));
  return boxes;
}

const WALL = 0.16;
const WALL_HEIGHT = 3.4;

function planShopBoxes(plot: ShopPlot, groundTopY: number): BoxSpec[] {
  const centerX = (plot.minX + plot.maxX) / 2;
  const centerZ = (plot.minZ + plot.maxZ) / 2;
  const halfX = (plot.maxX - plot.minX) / 2;
  const halfZ = (plot.maxZ - plot.minZ) / 2;
  const wallY = groundTopY + WALL_HEIGHT / 2;
  const boxes: BoxSpec[] = [];
  // Back and side walls.
  boxes.push(box({ center: [centerX, wallY, plot.minZ + WALL], half: [halfX, WALL_HEIGHT / 2, WALL] }));
  boxes.push(box({ center: [plot.minX + WALL, wallY, centerZ], half: [WALL, WALL_HEIGHT / 2, halfZ] }));
  boxes.push(box({ center: [plot.maxX - WALL, wallY, centerZ], half: [WALL, WALL_HEIGHT / 2, halfZ] }));
  // Front wall, split around a 2.2 m door so the yard is walkable.
  const doorHalf = 1.1;
  const frontZ = plot.maxZ - WALL;
  const sideWidth = halfX - doorHalf;
  if (sideWidth > 0.05) {
    for (const sign of [-1, 1]) {
      const segmentCenter = centerX + sign * (doorHalf + sideWidth / 2);
      boxes.push(box({ center: [segmentCenter, wallY, frontZ], half: [sideWidth / 2, WALL_HEIGHT / 2, WALL] }));
    }
  }
  boxes.push(box({
    center: [centerX, groundTopY + WALL_HEIGHT - 0.4, frontZ],
    half: [doorHalf, 0.4, WALL],
  }));
  // Roof slab and counter.
  boxes.push(box({
    center: [centerX, groundTopY + WALL_HEIGHT + 0.12, centerZ],
    half: [halfX + 0.4, 0.12, halfZ + 0.45],
  }));
  boxes.push(box({
    center: [centerX, groundTopY + 0.5, plot.maxZ - 1.6],
    half: [1.2, 0.5, 0.34],
  }));
  return boxes;
}

export function buildStaticColliders(world: World, layout: BridgeheadLayout = BRIDGEHEAD_LAYOUT): StaticColliderSet {
  const body = world.createRigidBody(rapier().RigidBodyDesc.fixed());
  let count = 0;
  for (const spec of planStaticBoxes(layout)) {
    const desc = rapier().ColliderDesc.cuboid(spec.half[0], spec.half[1], spec.half[2])
      .setTranslation(spec.center[0], spec.center[1], spec.center[2])
      .setFriction(0.9)
      .setRestitution(0);
    if (spec.rotationX !== undefined) {
      const halfAngle = spec.rotationX / 2;
      desc.setRotation({ x: Math.sin(halfAngle), y: 0, z: 0, w: Math.cos(halfAngle) });
    }
    world.createCollider(desc, body);
    count += 1;
  }
  // Bridge piers and the pier piles are cylinders: cheap, and round in plan view.
  if (layout.bridge) {
    const bridge = layout.bridge;
    for (const z of bridge.pierZ) {
      const halfHeight = (bridge.deckTopY - bridge.deckThickness - layout.riverbedTopY) / 2;
      const desc = rapier().ColliderDesc.cylinder(halfHeight, 0.9)
        .setTranslation((bridge.minX + bridge.maxX) / 2, layout.riverbedTopY + halfHeight, z)
        .setFriction(0.9);
      world.createCollider(desc, body);
      count += 1;
    }
  }
  const pier = layout.pier;
  const pileHalfHeight = (pier.deckTopY - pier.deckThickness - layout.riverbedTopY) / 2;
  const pileY = layout.riverbedTopY + pileHalfHeight;
  for (const x of [pier.minX + 0.5, pier.maxX - 0.5]) {
    for (const z of [pier.minZ + 0.6, pier.maxZ - 0.6]) {
      const desc = rapier().ColliderDesc.cylinder(pileHalfHeight, 0.16)
        .setTranslation(x, pileY, z)
        .setFriction(0.8);
      world.createCollider(desc, body);
      count += 1;
    }
  }
  // Two mooring posts on the pier deck: small obstacles, still real colliders.
  for (const [x, z] of [[pier.maxX - 0.7, pier.maxZ - 1.2], [pier.minX + 0.7, pier.maxZ - 1.2]] as const) {
    const desc = rapier().ColliderDesc.cylinder(0.28, 0.12)
      .setTranslation(x, pier.deckTopY + 0.28, z)
      .setFriction(0.8);
    world.createCollider(desc, body);
    count += 1;
  }
  let disposed = false;
  return {
    body,
    colliderCount: count,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      world.removeRigidBody(body);
    },
  };
}