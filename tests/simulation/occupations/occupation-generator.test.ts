import { describe, expect, it } from "vitest";
import { buildLocationIndex } from "../../../src/simulation/locations";
import {
  OCCUPATIONS_BY_ID,
  generateBusinesses,
  isOpenAt,
  openingStatus,
  workplaceById,
} from "../../../src/simulation/occupations";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" },
});
const { businesses, workplaces, slots } = generateBusinesses(town);
const workplaceMap = workplaceById(workplaces);
const locations = buildLocationIndex(town);

describe("商业主体与工作点生成", () => {
  it("每个商业主体都挂在真实建筑上", () => {
    const buildingIds = new Set(town.buildings.map((b) => b.id));
    expect(businesses.length, "城内应有营业主体").toBeGreaterThan(0);
    expect(new Set(businesses.map((b) => b.id)).size, "商业主体 ID 必须唯一").toBe(businesses.length);
    for (const business of businesses) {
      expect(buildingIds.has(business.buildingId), `商业 ${business.id} 必须依托真实建筑`).toBe(true);
      expect(business.id, "商业 id 由建筑 id 派生").toBe(`biz-${business.buildingId}`);
      expect(business.name.length, "商业招牌名非空").toBeGreaterThan(0);
      expect(business.capacity, "营业主体至少提供 1 个岗位").toBeGreaterThanOrEqual(1);
      expect(business.openingHours.length, "营业时间至少一段").toBeGreaterThan(0);
    }
  });

  it("工作点与商业主体一一对应且参数同源", () => {
    for (const business of businesses) {
      const workplace = workplaceMap.get(`wp-${business.buildingId}`);
      expect(workplace, `商业 ${business.id} 应有自己的工作点`).toBeDefined();
      expect(workplace!.type, "工作点类型与商业类型一致").toBe(business.type);
      expect(workplace!.capacity, "工作点容量等于岗位数").toBe(business.capacity);
      expect(workplace!.openingHours, "营业时间共享同一份数据").toEqual(business.openingHours);
      expect(workplace!.locationId, "工作点落在自己的建筑里").toBe(business.buildingId);
    }
    const businessBuildings = new Set(businesses.map((business) => business.buildingId));
    const commercialWorkplaces = workplaces.filter(
      (workplace) => workplace.buildingId !== undefined && businessBuildings.has(workplace.buildingId)
    );
    expect(commercialWorkplaces.length, "每个商业恰好一个工作点").toBe(businesses.length);
    const civic = workplaces.filter(
      (workplace) => workplace.type === "yamen" || workplace.type === "school" || workplace.type === "temple"
    );
    expect(civic.map((workplace) => workplace.type).sort(), "衙门、学堂、寺庙各一处").toEqual([
      "school",
      "temple",
      "yamen",
    ]);
    expect(civic.map((workplace) => workplace.capacity).sort(), "衙门三岗、学堂两岗、寺庙两岗").toEqual([2, 2, 3]);
  });

  it("岗位都来自职业定义表，空壳工作点只能是码头", () => {
    expect(slots.length, "应生成可招聘的岗位").toBeGreaterThan(0);
    const slotCount = new Map<string, number>();
    for (const slot of slots) {
      expect(OCCUPATIONS_BY_ID.has(slot.occupationId), `岗位 ${slot.occupationId} 应在定义表里`).toBe(true);
      expect(workplaceMap.has(slot.workplaceId), `岗位应属于真实工作点 ${slot.workplaceId}`).toBe(true);
      slotCount.set(slot.workplaceId, (slotCount.get(slot.workplaceId) ?? 0) + 1);
    }
    for (const workplace of workplaces) {
      const count = slotCount.get(workplace.id) ?? 0;
      if (count === 0) {
        expect(workplace.type, `无岗位的空壳工作点 ${workplace.id} 只能是码头`).toBe("dock");
      } else {
        expect(count, `工作点 ${workplace.id} 的岗位数不应超过容量`).toBeLessThanOrEqual(workplace.capacity);
      }
    }
  });

  it("工作点只落在真实存在的地点", () => {
    const dockIds = new Set((town.docks ?? []).map((d) => d.id));
    const roadIds = new Set(town.roads.edges.map((e) => e.id));
    for (const workplace of workplaces) {
      expect(locations.byId.has(workplace.locationId), `工作点 ${workplace.id} 指向未知地点`).toBe(true);
      if (workplace.type === "dock") {
        expect(workplace.dockId, "码头工作点应记录码头 id").toBeDefined();
        expect(dockIds.has(workplace.dockId!), `码头 ${workplace.dockId} 必须存在`).toBe(true);
      }
      if (workplace.type === "street") {
        expect(workplace.buildingId, "街道摊位不属于任何建筑").toBeUndefined();
        expect(roadIds.has(workplace.locationId), "街道摊位应落在真实道路上").toBe(true);
      }
    }
  });

  it("营业时间合法且开门/打烊边界准确", () => {
    for (const workplace of workplaces) {
      for (const hours of workplace.openingHours) {
        expect(Number.isInteger(hours.openMinute), `${workplace.id} 开门时间应为整数`).toBe(true);
        expect(hours.openMinute, "开门时间不为负").toBeGreaterThanOrEqual(0);
        expect(hours.closeMinute, "打烊时间不超过 24:00").toBeLessThanOrEqual(1440);
        expect(hours.openMinute, "开门早于打烊").toBeLessThan(hours.closeMinute);
        expect(isOpenAt([hours], hours.openMinute), "开门那一刻算营业").toBe(true);
        expect(isOpenAt([hours], hours.closeMinute - 1), "打烊前一分钟仍营业").toBe(true);
        expect(isOpenAt([hours], hours.closeMinute), "打烊那一刻算未营业").toBe(false);
        expect(isOpenAt([hours], hours.openMinute - 1), "开门前一分钟算未营业").toBe(false);
      }
    }
  });

  it("同类型商业共享同一营业时间", () => {
    const hoursByType = new Map<string, string>();
    for (const business of businesses) {
      const key = JSON.stringify(business.openingHours);
      const seen = hoursByType.get(business.type);
      if (seen) {
        expect(key, `同类型 ${business.type} 的营业时间应一致`).toBe(seen);
      } else {
        hoursByType.set(business.type, key);
      }
    }
    expect(hoursByType.size, "城内应有多类商业").toBeGreaterThan(1);
  });

  it("openingStatus 覆盖营业、待开张、打烊与暂停", () => {
    const business = businesses[0];
    expect(business, "至少有一家商业可用于状态检查").toBeDefined();
    const hours = business.openingHours;
    const open = hours[0].openMinute;
    expect(openingStatus(hours, open), "开门时营业中").toBe("open");
    expect(openingStatus(hours, hours[0].closeMinute), "打烊后未开门").toBe("closed");
    expect(openingStatus(hours, open - 10), "开门前 10 分钟应处于待开张").toBe("closing");
    expect(openingStatus(hours, open - 60), "开门前一小时尚未准备").toBe("closed");
    expect(openingStatus(hours, open, true), "暂停标志优先于营业时间").toBe("paused");
  });
});
