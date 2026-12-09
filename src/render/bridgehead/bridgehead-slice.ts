import type { TownWorld } from "../../world/types";

/** The real 虹桥 bridgehead: bridge crown, north-bank shops, docks and river. */
export const BRIDGEHEAD_ANCHOR = { x: 26, z: 6 } as const;
export const BRIDGEHEAD_CAMERA = {
  position: [24, 20, 40] as [number, number, number],
  target: [12, 1, -3] as [number, number, number],
} as const;
export const BRIDGEHEAD_SLICE_RADIUS = 95;

function near(x: number, z: number, radius: number): boolean {
  return Math.hypot(x - BRIDGEHEAD_ANCHOR.x, z - BRIDGEHEAD_ANCHOR.z) <= radius;
}

/**
 * Cuts the generated 汴京 world down to the bridgehead so the stand renders
 * the shipped river, bridge, shops and props through their own renderers.
 */
export function buildBridgeheadSlice(world: TownWorld, radius = BRIDGEHEAD_SLICE_RADIUS): TownWorld {
  const buildings = world.buildings.filter((b) => near(b.position.x, b.position.z, radius));
  const shops = (world.shops ?? []).filter((s) => near(s.entrance.x, s.entrance.z, radius));
  const props = world.props.filter((p) => near(p.position.x, p.position.z, radius));
  const bridges = (world.bridges ?? []).filter((b) => near(b.center.x, b.center.z, radius + b.span));
  const greenSpaces = world.greenSpaces.filter((g) => near(g.center.x, g.center.z, radius));
  return { ...world, buildings, shops, props, bridges, greenSpaces };
}