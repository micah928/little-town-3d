import type { RiverSystem, RiverDock, TownProp } from "../types";
import type { TownConfig } from "../config";
import type { RiverConfig, DockType } from "../../data/styles/northern-song/river-config";
import { DOCK_TYPES } from "../../data/styles/northern-song/river-config";
import { riverCenterAtX, riverNormalAtX, riverHalfCorridor } from "./river-geometry";
import { seededRandom } from "../../core/random";

/** Total wooden boats on the Bian river for this stage. */
const BOAT_BUDGET = 6;

/**
 * Place cargo, passenger and small piers along both banks, then scatter the
 * dock furniture that belongs to them (boats, mooring posts, crates, reeds).
 */
export function generateRiverBanks(
  config: TownConfig,
  river: RiverSystem,
  riverConfig: RiverConfig
): { docks: RiverDock[]; props: TownProp[] } {
  const rng = seededRandom(`${config.seed}:northern-song:docks`);
  const docks: RiverDock[] = [];
  const props: TownProp[] = [];
  const minX = -config.width / 2 + 14;
  const maxX = config.width / 2 - 14;
  const half = riverHalfCorridor(river);
  let seq = 0;
  let propSeq = 0;
  let boatCount = 0;

  const pushProp = (
    kind: TownProp["kind"],
    x: number,
    z: number,
    y: number,
    rotation: number,
    scale: number
  ) => {
    props.push({
      id: `hprop-${(propSeq++).toString().padStart(4, "0")}`,
      kind,
      position: { x, y, z },
      rotation,
      scale,
      variant: Math.floor(rng() * 4),
    });
  };

  for (const side of [1, -1] as const) {
    const spacing = riverConfig.dockSpacing;
    for (let x = minX + spacing * 0.5; x <= maxX; x += spacing) {
      if (rng() < 0.18) continue; // natural gap in the bank
      const c = riverCenterAtX(river, x);
      const n = riverNormalAtX(river, x);
      const type: DockType = rng() < 0.45 ? "cargo" : rng() < 0.7 ? "passenger" : "small-pier";
      const rule = DOCK_TYPES[type];
      const offset = half + 1.2;
      const px = c.x + n.x * offset * side;
      const pz = c.z + n.z * offset * side;
      const rotation = Math.atan2(n.z * side, n.x * side);

      docks.push({
        id: `dock-${(seq++).toString().padStart(3, "0")}`,
        position: { x: px, y: 0.35, z: pz },
        rotation,
        width: rule.width,
        type,
        buildingIds: [],
        side: side === 1 ? "south" : "north",
        boatCount: rule.boats,
      });

      // Plank walks down to the water.
      pushProp("plank", px - n.x * side * 1.6, pz - n.z * side * 1.6, 0.18, rotation, 1);

      // Boats moor parallel to the bank, hull-width inside the water edge, and
      // face downstream like the channel itself. The brief asks for a handful
      // of river boats, not a marina, so the whole river shares a budget.
      const boatsHere = Math.min(rule.boats, Math.max(0, BOAT_BUDGET - boatCount));
      const moorLateral = river.width / 2 - 1.4;
      for (let i = 0; i < boatsHere; i++) {
        boatCount++;
        const along = (i - (boatsHere - 1) / 2) * 8.5 + (rng() - 0.5) * 2.2;
        const moorX = c.x + n.z * along;
        const moorCenter = riverCenterAtX(river, moorX);
        const moorNormal = riverNormalAtX(river, moorX);
        const bx = moorCenter.x + moorNormal.x * moorLateral * side;
        const bz = moorCenter.z + moorNormal.z * moorLateral * side;
        const heading = Math.atan2(moorNormal.z, -moorNormal.x);
        pushProp("boat", bx, bz, 0.1, heading + (rng() - 0.5) * 0.1, 0.9 + rng() * 0.25);
      }

      // Cargo heaps and mooring posts.
      const cargoCount = type === "cargo" ? 3 : 1;
      for (let i = 0; i < cargoCount; i++) {
        const kind = rng() < 0.45 ? "crate" : rng() < 0.6 ? "barrel" : "basket";
        pushProp(
          kind,
          px + (rng() - 0.5) * 3.6,
          pz + (rng() - 0.5) * 3.6,
          0,
          rng() * Math.PI * 2,
          0.85 + rng() * 0.35
        );
      }
      pushProp("mooring-post", px - n.x * side * 0.8, pz - n.z * side * 0.8, 0.4, 0, 1);
    }

    // Reeds and bank shrubs, denser where no dock is near.
    for (let i = 0; i < 46; i++) {
      const x = -config.width / 2 + rng() * config.width;
      const c = riverCenterAtX(river, x);
      const n = riverNormalAtX(river, x);
      const off = river.width / 2 + rng() * (river.bankWidth + 1.5);
      const px = c.x + n.x * off * side;
      const pz = c.z + n.z * off * side;
      if (Math.abs(px) > config.width / 2 - 0.8 || Math.abs(pz) > config.depth / 2 - 0.8) continue;
      const roll = rng();
      if (roll < 0.55) pushProp("reed", px, pz, 0, rng() * Math.PI, 0.7 + rng() * 0.5);
      else if (roll < 0.8) pushProp("bush", px, pz, 0, rng() * Math.PI, 0.7 + rng() * 0.4);
      else pushProp("tree", px, pz, 0, rng() * Math.PI * 2, 0.7 + rng() * 0.5);
    }
  }

  // Water-worn stones break the straight kerb line. They sit in the silt just
  // inside the water edge, clear of the piers so nobody trips on them.
  for (const side of [1, -1] as const) {
    for (let i = 0; i < 20; i++) {
      const x = -config.width / 2 + rng() * config.width;
      const c = riverCenterAtX(river, x);
      const n = riverNormalAtX(river, x);
      const off = river.width / 2 - (0.3 + rng() * 1.1);
      const px = c.x + n.x * off * side;
      const pz = c.z + n.z * off * side;
      if (Math.abs(px) > config.width / 2 - 0.8 || Math.abs(pz) > config.depth / 2 - 0.8) continue;
      const nearDock = docks.some((dock) => Math.hypot(px - dock.position.x, pz - dock.position.z) < 4);
      if (nearDock) continue;
      pushProp("river-rock", px, pz, -0.04, rng() * Math.PI * 2, 0.55 + rng() * 0.5);
      // Stones gather in small shoals rather than sitting on an even spacing.
      if (rng() < 0.4) {
        const along = (rng() - 0.5) * 1.6;
        const mateX = c.x + n.z * along;
        const mateCenter = riverCenterAtX(river, mateX);
        const mateNormal = riverNormalAtX(river, mateX);
        const mateOff = off - (rng() - 0.5) * 0.8;
        pushProp(
          "river-rock",
          mateCenter.x + mateNormal.x * mateOff * side,
          mateCenter.z + mateNormal.z * mateOff * side,
          -0.09,
          rng() * Math.PI * 2,
          0.35 + rng() * 0.3,
        );
      }
    }
  }

  return { docks, props };
}
