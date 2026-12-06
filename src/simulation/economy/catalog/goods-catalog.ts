import { isGoodsUnit } from "./goods-types";
import type { GoodDefinition, GoodsCategory, GoodsUnit } from "./goods-types";

export interface GoodsCatalogIssue {
  goodsId: string;
  message: string;
}

/** Immutable, order-preserving lookup over the good definitions. */
export class GoodsCatalog {
  private readonly byId: Map<string, GoodDefinition>;
  private readonly ordered: GoodDefinition[];

  constructor(definitions: readonly GoodDefinition[]) {
    this.ordered = [...definitions];
    this.byId = new Map();
    for (const definition of this.ordered) {
      this.byId.set(definition.id, definition);
    }
    const issues = goodsCatalogIssues(this.ordered);
    if (issues.length > 0) {
      throw new Error("goods catalog invalid: " + issues.map((issue) => issue.goodsId + ": " + issue.message).join("; "));
    }
  }

  get(id: string): GoodDefinition | undefined {
    return this.byId.get(id);
  }

  require(id: string): GoodDefinition {
    const definition = this.byId.get(id);
    if (!definition) throw new Error("unknown good: " + id);
    return definition;
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  all(): readonly GoodDefinition[] {
    return this.ordered;
  }

  ids(): string[] {
    return this.ordered.map((definition) => definition.id);
  }

  byCategory(category: GoodsCategory): GoodDefinition[] {
    return this.ordered.filter((definition) => definition.category === category);
  }

  size(): number {
    return this.ordered.length;
  }
}

export function goodsCatalogIssues(definitions: readonly GoodDefinition[]): GoodsCatalogIssue[] {
  const issues: GoodsCatalogIssue[] = [];
  const seen = new Set<string>();
  for (const definition of definitions) {
    const id = definition.id;
    if (!id) {
      issues.push({ goodsId: "(empty)", message: "missing id" });
      continue;
    }
    if (seen.has(id)) issues.push({ goodsId: id, message: "duplicate id" });
    seen.add(id);
    if (!definition.name) issues.push({ goodsId: id, message: "missing name" });
    if (!Number.isInteger(definition.basePrice) || definition.basePrice <= 0) {
      issues.push({ goodsId: id, message: "basePrice must be a positive integer" });
    }
    if (!Number.isInteger(definition.wholesalePrice) || definition.wholesalePrice <= 0) {
      issues.push({ goodsId: id, message: "wholesalePrice must be a positive integer" });
    }
    if (definition.wholesalePrice > definition.basePrice) {
      issues.push({ goodsId: id, message: "wholesalePrice above basePrice" });
    }
    if (!isGoodsUnit(definition.unit)) issues.push({ goodsId: id, message: "unknown unit " + definition.unit });
    if (definition.storable) {
      if (!(definition.weightPerUnit > 0)) issues.push({ goodsId: id, message: "storable goods need weight" });
      if (definition.freightType === undefined) issues.push({ goodsId: id, message: "storable goods need a freightType" });
    } else {
      if (definition.weightPerUnit !== 0) issues.push({ goodsId: id, message: "service goods carry no weight" });
      if (definition.freightType !== undefined) issues.push({ goodsId: id, message: "service goods cannot travel as freight" });
    }
    if (definition.perishable && definition.shelfLifeMinutes === undefined) {
      issues.push({ goodsId: id, message: "perishable goods need shelfLifeMinutes" });
    }
    if (definition.shelfLifeMinutes !== undefined && definition.shelfLifeMinutes <= 0) {
      issues.push({ goodsId: id, message: "shelfLifeMinutes must be positive" });
    }
  }
  return issues;
}

export function unitsForCategory(catalog: GoodsCatalog, category: GoodsCategory): GoodsUnit[] {
  const units = new Set<GoodsUnit>();
  for (const definition of catalog.byCategory(category)) units.add(definition.unit);
  return [...units];
}
