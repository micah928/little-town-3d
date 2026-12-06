import type { Building, RoadNetwork, Storefront, TownProp } from "../types";
import type { TownConfig } from "../config";
import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";
import { SIGNAGE_ENTRIES, COMMERCE_CONFIG } from "../../data/styles/northern-song/commerce-config";
import { NORTHERN_SONG_STREETS } from "../../data/styles/northern-song/street-config";
import { seededRandom } from "../../core/random";

/**
 * Dress every shopfront-facing building with the trade it would actually keep:
 * a board over the door, a banner on a pole, and the stalls that spill onto the
 * street. Nothing here is geometry — it is all placeable data.
 */
/** Signboards hang above the shop door, not at the top of the building. */
const SIGNAGE_BOARD_Y = 2.55;
/** The banner pole stands on the pavement; its cloth hangs beside the door. */
const BANNER_BASE_Y = 1.35;

export function generateStorefronts(
  config: TownConfig,
  buildings: Building[],
  network: RoadNetwork
): { shops: Storefront[]; props: TownProp[] } {
  const rng = seededRandom(`${config.seed}:northern-song:commerce`);
  const shops: Storefront[] = [];
  const props: TownProp[] = [];
  const usedBoards = new Set<string>();
  let seq = 0;
  let propSeq = 0;

  for (const building of buildings) {
    const historical = building.historical;
    if (!historical || !historical.facade.storefrontEnabled) continue;

    const entry = pickSignage(historical.archetype, rng, usedBoards);
    const facing = building.rotation;
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    const rx = Math.cos(facing);
    const rz = -Math.sin(facing);
    const halfWidth = building.width / 2;

    const streetClass = streetClassOf(building.historical?.frontageRoadId ?? null, network);
    const stallDensity = streetClass ? NORTHERN_SONG_STREETS[streetClass].stallDensity : 0.3;
    const rolled = building.width * COMMERCE_CONFIG.stallPerMetre * stallDensity * (0.7 + rng() * 0.7);
    // A busy street never leaves a shopfront without its awning.
    const stallCount = stallDensity >= 0.5 ? Math.min(3, Math.max(1, Math.round(rolled))) : Math.min(2, Math.round(rolled));

    const signboardOn = rng() < COMMERCE_CONFIG.boardChance;
    const bannerOn = rng() < COMMERCE_CONFIG.bannerChance;

    const entrance = building.entrance;
    const shop: Storefront = {
      id: `shop-${(seq++).toString().padStart(3, "0")}`,
      buildingId: building.id,
      kind: entry.kind,
      mark: entry.mark,
      board: entry.board,
      roadId: historical.frontageRoadId ?? "",
      entrance: { x: entrance.x, y: 0, z: entrance.z },
      facing,
      frontageWidth: round(building.width, 3),
      signboard: signboardOn
        ? {
            x: round(entrance.x + fx * 0.45, 3),
            y: round(Math.min(SIGNAGE_BOARD_Y, building.height - 0.55), 3),
            z: round(entrance.z + fz * 0.45, 3),
          }
        : null,
      banner: bannerOn
        ? {
            x: round(entrance.x + rx * (halfWidth - 0.7) + fx * 0.5, 3),
            y: BANNER_BASE_Y,
            z: round(entrance.z + rz * (halfWidth - 0.7) + fz * 0.5, 3),
          }
        : null,
      stallCount,
    };
    shops.push(shop);

    for (let i = 0; i < stallCount; i++) {
      const along = (i - (stallCount - 1) / 2) * 2.1;
      const out = COMMERCE_CONFIG.walkwayClearance * 0.55 + 0.9;
      props.push({
        id: `cprop-${(propSeq++).toString().padStart(4, "0")}`,
        kind: "awning-stall",
        position: {
          x: round(entrance.x + rx * along + fx * out, 3),
          y: 0,
          z: round(entrance.z + rz * along + fz * out, 3),
        },
        rotation: facing,
        scale: 0.9 + rng() * 0.2,
        variant: Math.floor(rng() * 3),
      });

      if (rng() < 0.55) {
        props.push({
          id: `cprop-${(propSeq++).toString().padStart(4, "0")}`,
          kind: rng() < 0.5 ? "table" : "basket",
          position: {
            x: round(entrance.x + rx * (along + 0.9) + fx * (out + 0.9), 3),
            y: 0,
            z: round(entrance.z + rz * (along + 0.9) + fz * (out + 0.9), 3),
          },
          rotation: facing + (rng() - 0.5) * 0.6,
          scale: 0.85 + rng() * 0.3,
          variant: Math.floor(rng() * 3),
        });
      }
    }

    // Goods waiting outside the door.
    const yardGoods = entry.kind === "medicine" || entry.kind === "grocery" ? 2 : 1;
    for (let i = 0; i < yardGoods; i++) {
      props.push({
        id: `cprop-${(propSeq++).toString().padStart(4, "0")}`,
        kind: rng() < 0.5 ? "jar" : "crate",
        position: {
          x: round(entrance.x + rx * (-halfWidth + 0.9 + rng() * 1.2) + fx * 0.85, 3),
          y: 0,
          z: round(entrance.z + rz * (-halfWidth + 0.9 + rng() * 1.2) + fz * 0.85, 3),
        },
        rotation: rng() * Math.PI * 2,
        scale: 0.85 + rng() * 0.3,
        variant: Math.floor(rng() * 3),
      });
    }
  }

  return { shops, props };
}

function pickSignage(archetype: HistoricalArchetype, rng: () => number, used: Set<string>) {
  const matches = SIGNAGE_ENTRIES.filter((e) => e.archetypes.includes(archetype));
  const pool = matches.length > 0 ? matches : SIGNAGE_ENTRIES;
  const fresh = pool.filter((e) => !used.has(e.board));
  const list = fresh.length > 0 ? fresh : pool;
  const chosen = list[Math.floor(rng() * list.length)];
  used.add(chosen.board);
  return chosen;
}

function streetClassOf(roadId: string | null, network: RoadNetwork) {
  if (!roadId) return null;
  const edge = network.edges.find((e) => e.id === roadId);
  return edge?.streetClass ?? null;
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
