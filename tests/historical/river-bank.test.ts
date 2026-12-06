import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { BIANJING_RIVER } from "../../src/data/styles/northern-song/river-config";
import { generateRiver } from "../../src/world/river/river-generator";
import { generateRiverBanks } from "../../src/world/river/river-bank-generator";
import { riverNormalAtX, riverDistance } from "../../src/world/river/river-geometry";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const };
const river = generateRiver(CONFIG, BIANJING_RIVER);
const banks = generateRiverBanks(CONFIG, river, BIANJING_RIVER);

describe("汴河码头与河岸", () => {
  it("两岸都有码头，类型与宽度合法", () => {
    expect(banks.docks.length).toBeGreaterThanOrEqual(5);
    expect(banks.docks.some((d) => d.side === "north")).toBe(true);
    expect(banks.docks.some((d) => d.side === "south")).toBe(true);
    for (const dock of banks.docks) {
      expect(dock.width).toBeGreaterThan(0);
      expect(dock.boatCount).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(dock.position.x)).toBe(true);
      expect(Number.isFinite(dock.position.z)).toBe(true);
      expect(Number.isFinite(dock.rotation)).toBe(true);
    }
  });

  it("码头紧贴河岸而不是漂在水里", () => {
    for (const dock of banks.docks) {
      const d = riverDistance(river, { x: dock.position.x, z: dock.position.z });
      expect(d).toBeGreaterThan(river.width / 2);
      expect(d).toBeLessThan(river.width / 2 + river.bankWidth + 4);
    }
  });

  it("全河木船数量控制在 3–6 艘", () => {
    const boats = banks.props.filter((p) => p.kind === "boat");
    expect(boats.length).toBeGreaterThanOrEqual(3);
    expect(boats.length).toBeLessThanOrEqual(6);
  });

  it("木船沿河道切线停泊，船心留在水面内", () => {
    const boats = banks.props.filter((p) => p.kind === "boat");
    expect(boats.length).toBeGreaterThan(0);
    for (const boat of boats) {
      const lateral = riverDistance(river, { x: boat.position.x, z: boat.position.z });
      expect(lateral, boat.id + " in water").toBeLessThan(river.width / 2);
      expect(river.width / 2 - lateral, boat.id + " shore clearance").toBeGreaterThanOrEqual(1.2);

      const normal = riverNormalAtX(river, boat.position.x);
      const dot = Math.sin(boat.rotation) * normal.z + Math.cos(boat.rotation) * -normal.x;
      expect(dot, boat.id + " heading").toBeGreaterThan(0.9);
    }
  });

  it("河岸包含栈板、系船桩与货物", () => {
    const kinds = new Set(banks.props.map((p) => p.kind));
    expect(kinds.has("plank")).toBe(true);
    expect(kinds.has("mooring-post")).toBe(true);
    expect(kinds.has("reed") || kinds.has("bush")).toBe(true);
  });

  it("道具 id 唯一且坐标有限", () => {
    const ids = banks.props.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const prop of banks.props) {
      expect(Number.isFinite(prop.position.x)).toBe(true);
      expect(Number.isFinite(prop.position.y)).toBe(true);
      expect(Number.isFinite(prop.position.z)).toBe(true);
      expect(prop.scale).toBeGreaterThan(0);
    }
  });

  it("河石散落在水线内侧的淤泥里", () => {
    const rocks = banks.props.filter((p) => p.kind === "river-rock");
    expect(rocks.length).toBeGreaterThanOrEqual(8);
    for (const rock of rocks) {
      const d = riverDistance(river, { x: rock.position.x, z: rock.position.z });
      expect(d, rock.id).toBeGreaterThan(river.width / 2 - 1.6);
      expect(d, rock.id).toBeLessThan(river.width / 2);
    }
  });

  it("除船与河石以外没有道具落在水面里", () => {
    for (const prop of banks.props) {
      if (prop.kind === "boat" || prop.kind === "river-rock") continue;
      const d = riverDistance(river, { x: prop.position.x, z: prop.position.z });
      expect(d, prop.kind).toBeGreaterThan(river.width / 2 - 0.6);
    }
  });

  it("同配置两次生成一致，不同种子会重新布点", () => {
    const again = generateRiverBanks(CONFIG, river, BIANJING_RIVER);
    expect(again.docks).toEqual(banks.docks);
    expect(again.props).toEqual(banks.props);

    const other = generateRiverBanks({ ...CONFIG, seed: "bianjing-002" }, river, BIANJING_RIVER);
    expect(JSON.stringify(other.docks)).not.toBe(JSON.stringify(banks.docks));
  });
});
