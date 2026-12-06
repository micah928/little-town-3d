import type { TownWorld } from "./types";
import { boundsContain } from "./coordinates/bounds";

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const EPSILON = 0.01;

function isFiniteNumber(n: number): boolean {
  return Number.isFinite(n);
}

function polygonFinite(pts: { x: number; z: number }[]): boolean {
  return pts.every((p) => isFiniteNumber(p.x) && isFiniteNumber(p.z));
}

/** Validate referential integrity, bounds, finiteness and basic invariants. */
export function validateWorld(world: TownWorld): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!world.id || !world.seed) errors.push("missing world id or seed");
  if (!polygonFinite(world.bounds ? [{ x: world.bounds.minX, z: world.bounds.minZ }, { x: world.bounds.maxX, z: world.bounds.maxZ }] : [])) {
    errors.push("bounds contain non-finite values");
  }

  // Roads
  const nodeIds = new Set(world.roads.nodes.map((n) => n.id));
  for (const n of world.roads.nodes) {
    if (!nodeIds.has(n.id)) errors.push(`dangling node ${n.id}`);
    if (!isFiniteNumber(n.position.x) || !isFiniteNumber(n.position.z)) {
      errors.push(`node ${n.id} non-finite position`);
    }
    if (!boundsContain(world.bounds, n.position.x, n.position.z, -EPSILON)) {
      errors.push(`node ${n.id} outside bounds`);
    }
  }
  const edgeIds = new Set(world.roads.edges.map((e) => e.id));
  if (edgeIds.size !== world.roads.edges.length) errors.push("duplicate edge ids");
  for (const e of world.roads.edges) {
    if (!nodeIds.has(e.fromNodeId)) errors.push(`edge ${e.id} references unknown from ${e.fromNodeId}`);
    if (!nodeIds.has(e.toNodeId)) errors.push(`edge ${e.id} references unknown to ${e.toNodeId}`);
    if (!isFiniteNumber(e.width) || e.width <= 0) errors.push(`edge ${e.id} invalid width`);
  }

  // Blocks
  const blockIds = new Set<string>();
  for (const b of world.blocks) {
    if (blockIds.has(b.id)) errors.push(`duplicate block id ${b.id}`);
    blockIds.add(b.id);
    if (b.polygon.length < 3) errors.push(`block ${b.id} degenerate polygon`);
    if (!polygonFinite(b.polygon)) errors.push(`block ${b.id} non-finite polygon`);
    if (!isFiniteNumber(b.area) || b.area <= 0) errors.push(`block ${b.id} invalid area`);
  }

  // Parcels
  const parcelIds = new Set<string>();
  for (const p of world.parcels) {
    if (parcelIds.has(p.id)) errors.push(`duplicate parcel id ${p.id}`);
    parcelIds.add(p.id);
    if (!blockIds.has(p.blockId)) errors.push(`parcel ${p.id} references unknown block ${p.blockId}`);
    if (p.polygon.length < 3) errors.push(`parcel ${p.id} degenerate polygon`);
    if (!polygonFinite(p.polygon)) errors.push(`parcel ${p.id} non-finite polygon`);
    if (!isFiniteNumber(p.area) || p.area <= 0) errors.push(`parcel ${p.id} invalid area`);
  }

  // Buildings
  const buildingIds = new Set<string>();
  for (const b of world.buildings) {
    if (buildingIds.has(b.id)) errors.push(`duplicate building id ${b.id}`);
    buildingIds.add(b.id);
    if (!parcelIds.has(b.parcelId)) errors.push(`building ${b.id} references unknown parcel ${b.parcelId}`);
    if (!blockIds.has(b.blockId)) errors.push(`building ${b.id} references unknown block ${b.blockId}`);
    for (const k of ["x", "y", "z"] as const) {
      if (!isFiniteNumber(b.position[k])) errors.push(`building ${b.id} non-finite position.${k}`);
      if (!isFiniteNumber(b.entrance[k])) errors.push(`building ${b.id} non-finite entrance.${k}`);
    }
    if (!isFiniteNumber(b.height) || b.height <= 0) {
      errors.push(`building ${b.id} non-positive height`);
    }
    if (b.height > world.config.maxBuildingHeight + EPSILON) {
      warnings.push(`building ${b.id} height exceeds max (allowed overshoot for small parcels)`);
    }
  }

  // Building ↔ parcel back-reference consistency.
  for (const p of world.parcels) {
    if (p.buildingId && !buildingIds.has(p.buildingId)) {
      errors.push(`parcel ${p.id} references missing building ${p.buildingId}`);
    }
  }

  // Props
  for (const pr of world.props) {
    if (!isFiniteNumber(pr.position.x) || !isFiniteNumber(pr.position.z)) {
      errors.push(`prop ${pr.id} non-finite position`);
    }
    if (!boundsContain(world.bounds, pr.position.x, pr.position.z, -1)) {
      warnings.push(`prop ${pr.id} far outside bounds`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}
