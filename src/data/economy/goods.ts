import type { GoodDefinition } from "../../simulation/economy/catalog/goods-types";

/**
 * 44 tradable goods across six historical categories plus services.
 * Every price, weight and shelf life is a SIMULATION PARAMETER tuned for gameplay,
 * not a claim about Northern Song prices. See docs/design/61-goods-catalog.md.
 */
export const GOODS: GoodDefinition[] = [
  // 粮食食品
  { id: "rice", name: "稻米", category: "food", unit: "dou", basePrice: 32, wholesalePrice: 24, weightPerUnit: 1.2, volumePerUnit: 0.9, perishable: false, storageType: "dry", freightType: "grain", storable: true },
  { id: "wheat-flour", name: "麦面", category: "food", unit: "dou", basePrice: 30, wholesalePrice: 22, weightPerUnit: 1.0, volumePerUnit: 0.9, perishable: false, storageType: "dry", freightType: "grain", storable: true },
  { id: "millet", name: "粟米", category: "food", unit: "dou", basePrice: 26, wholesalePrice: 19, weightPerUnit: 1.1, volumePerUnit: 0.9, perishable: false, storageType: "dry", freightType: "grain", storable: true },
  { id: "beans", name: "豆类", category: "food", unit: "dou", basePrice: 24, wholesalePrice: 18, weightPerUnit: 1.1, volumePerUnit: 0.9, perishable: false, storageType: "dry", freightType: "grain", storable: true },
  { id: "cooking-oil", name: "食用油", category: "food", unit: "jin", basePrice: 58, wholesalePrice: 44, weightPerUnit: 1.0, volumePerUnit: 0.8, perishable: false, storageType: "liquid", freightType: "grain", storable: true },
  { id: "pork", name: "猪肉", category: "food", unit: "jin", basePrice: 46, wholesalePrice: 34, weightPerUnit: 1.0, volumePerUnit: 0.6, perishable: true, shelfLifeMinutes: 1440, storageType: "cool", freightType: "fish", storable: true },
  { id: "fish", name: "鲜鱼", category: "food", unit: "jin", basePrice: 38, wholesalePrice: 27, weightPerUnit: 1.0, volumePerUnit: 0.6, perishable: true, shelfLifeMinutes: 720, storageType: "cool", freightType: "fish", storable: true },
  { id: "vegetables", name: "时蔬", category: "food", unit: "jin", basePrice: 14, wholesalePrice: 10, weightPerUnit: 0.8, volumePerUnit: 0.5, perishable: true, shelfLifeMinutes: 720, storageType: "cool", freightType: "fish", storable: true },
  { id: "fruit", name: "果品", category: "food", unit: "jin", basePrice: 20, wholesalePrice: 15, weightPerUnit: 0.8, volumePerUnit: 0.5, perishable: true, shelfLifeMinutes: 1440, storageType: "cool", freightType: "fish", storable: true },
  { id: "salt", name: "盐包", category: "food", unit: "bag", basePrice: 48, wholesalePrice: 36, weightPerUnit: 1.1, volumePerUnit: 0.7, perishable: false, storageType: "dry", freightType: "grain", storable: true },
  { id: "zongzi", name: "粽子", category: "food", unit: "piece", basePrice: 18, wholesalePrice: 13, weightPerUnit: 0.18, volumePerUnit: 0.12, perishable: true, shelfLifeMinutes: 1440, storageType: "cool", freightType: "goods", storable: true },
  { id: "mooncake", name: "月饼", category: "food", unit: "piece", basePrice: 26, wholesalePrice: 19, weightPerUnit: 0.12, volumePerUnit: 0.08, perishable: true, shelfLifeMinutes: 2880, storageType: "dry", freightType: "goods", storable: true },

  // 饮品茶酒
  { id: "tea-leaf", name: "茶叶", category: "drink", unit: "jin", basePrice: 120, wholesalePrice: 92, weightPerUnit: 0.7, volumePerUnit: 0.6, perishable: false, storageType: "dry", freightType: "tea", storable: true },
  { id: "wine", name: "酒", category: "drink", unit: "barrel", basePrice: 85, wholesalePrice: 64, weightPerUnit: 3.0, volumePerUnit: 1.5, perishable: false, storageType: "liquid", freightType: "goods", storable: true },
  { id: "water", name: "甜水", category: "drink", unit: "barrel", basePrice: 6, wholesalePrice: 4, weightPerUnit: 3.0, volumePerUnit: 1.5, perishable: false, storageType: "liquid", freightType: "goods", storable: true },

  // 纺织
  { id: "cloth", name: "布匹", category: "textile", unit: "pi", basePrice: 150, wholesalePrice: 116, weightPerUnit: 1.4, volumePerUnit: 0.8, perishable: false, storageType: "dry", freightType: "cloth", storable: true },
  { id: "silk", name: "丝帛", category: "textile", unit: "pi", basePrice: 430, wholesalePrice: 330, weightPerUnit: 0.9, volumePerUnit: 0.5, perishable: false, storageType: "dry", freightType: "cloth", storable: true },
  { id: "hemp", name: "麻布", category: "textile", unit: "pi", basePrice: 95, wholesalePrice: 72, weightPerUnit: 1.5, volumePerUnit: 0.9, perishable: false, storageType: "dry", freightType: "cloth", storable: true },
  { id: "garment", name: "成衣", category: "textile", unit: "piece", basePrice: 260, wholesalePrice: 198, weightPerUnit: 0.6, volumePerUnit: 0.4, perishable: false, storageType: "dry", freightType: "cloth", storable: true },
  { id: "shoes", name: "鞋履", category: "textile", unit: "piece", basePrice: 130, wholesalePrice: 98, weightPerUnit: 0.4, volumePerUnit: 0.3, perishable: false, storageType: "dry", freightType: "cloth", storable: true },
  { id: "trim", name: "织物辅料", category: "textile", unit: "basket", basePrice: 45, wholesalePrice: 34, weightPerUnit: 0.5, volumePerUnit: 0.4, perishable: false, storageType: "dry", freightType: "cloth", storable: true },
  { id: "yarn", name: "纺织原料", category: "textile", unit: "basket", basePrice: 140, wholesalePrice: 108, weightPerUnit: 0.9, volumePerUnit: 0.6, perishable: false, storageType: "dry", freightType: "cloth", storable: true },

  // 医药
  { id: "herbs", name: "药材", category: "medicine", unit: "jin", basePrice: 92, wholesalePrice: 70, weightPerUnit: 0.6, volumePerUnit: 0.5, perishable: false, storageType: "dry", freightType: "tea", storable: true },
  { id: "medicine", name: "成药", category: "medicine", unit: "portion", basePrice: 65, wholesalePrice: 49, weightPerUnit: 0.2, volumePerUnit: 0.1, perishable: false, storageType: "dry", freightType: "goods", storable: true },
  { id: "ointment", name: "药膏", category: "medicine", unit: "piece", basePrice: 85, wholesalePrice: 64, weightPerUnit: 0.3, volumePerUnit: 0.2, perishable: false, storageType: "cool", freightType: "goods", storable: true },
  { id: "bandage", name: "包扎用料", category: "medicine", unit: "basket", basePrice: 28, wholesalePrice: 21, weightPerUnit: 0.4, volumePerUnit: 0.3, perishable: false, storageType: "dry", freightType: "goods", storable: true },

  // 日用百货
  { id: "pottery", name: "陶器", category: "household", unit: "piece", basePrice: 20, wholesalePrice: 15, weightPerUnit: 1.6, volumePerUnit: 1.1, perishable: false, storageType: "fragile", freightType: "porcelain", storable: true },
  { id: "porcelain", name: "瓷器", category: "household", unit: "piece", basePrice: 68, wholesalePrice: 52, weightPerUnit: 1.1, volumePerUnit: 0.8, perishable: false, storageType: "fragile", freightType: "porcelain", storable: true },
  { id: "wooden-ware", name: "木器", category: "household", unit: "piece", basePrice: 48, wholesalePrice: 36, weightPerUnit: 2.2, volumePerUnit: 1.4, perishable: false, storageType: "dry", freightType: "timber", storable: true },
  { id: "lamp", name: "灯具", category: "household", unit: "piece", basePrice: 72, wholesalePrice: 55, weightPerUnit: 0.9, volumePerUnit: 0.7, perishable: false, storageType: "fragile", freightType: "porcelain", storable: true },
  { id: "festival-lantern", name: "花灯", category: "household", unit: "piece", basePrice: 36, wholesalePrice: 27, weightPerUnit: 0.5, volumePerUnit: 0.6, perishable: false, storageType: "fragile", freightType: "porcelain", storable: true },
  { id: "peach-wood-charm", name: "桃符", category: "household", unit: "piece", basePrice: 22, wholesalePrice: 16, weightPerUnit: 0.35, volumePerUnit: 0.2, perishable: false, storageType: "dry", freightType: "goods", storable: true },
  { id: "mugwort-bundle", name: "艾草", category: "household", unit: "basket", basePrice: 12, wholesalePrice: 8, weightPerUnit: 0.4, volumePerUnit: 0.3, perishable: false, storageType: "dry", freightType: "tea", storable: true },
  { id: "bamboo-ware", name: "竹编器物", category: "household", unit: "basket", basePrice: 26, wholesalePrice: 20, weightPerUnit: 0.7, volumePerUnit: 0.9, perishable: false, storageType: "dry", freightType: "timber", storable: true },
  { id: "tools", name: "日用工具", category: "household", unit: "piece", basePrice: 98, wholesalePrice: 74, weightPerUnit: 1.8, volumePerUnit: 0.6, perishable: false, storageType: "dry", freightType: "timber", storable: true },
  { id: "incense", name: "香料", category: "household", unit: "basket", basePrice: 58, wholesalePrice: 44, weightPerUnit: 0.4, volumePerUnit: 0.3, perishable: false, storageType: "dry", freightType: "porcelain", storable: true },

  // 手工业原料
  { id: "timber", name: "木材", category: "material", unit: "bag", basePrice: 42, wholesalePrice: 32, weightPerUnit: 1.8, volumePerUnit: 1.6, perishable: false, storageType: "bulk", freightType: "timber", storable: true },
  { id: "iron", name: "铁料", category: "material", unit: "jin", basePrice: 72, wholesalePrice: 55, weightPerUnit: 1.0, volumePerUnit: 0.4, perishable: false, storageType: "bulk", freightType: "firewood", storable: true },
  { id: "dye", name: "染料", category: "material", unit: "jin", basePrice: 115, wholesalePrice: 88, weightPerUnit: 0.7, volumePerUnit: 0.5, perishable: false, storageType: "dry", freightType: "firewood", storable: true },
  { id: "cart-part", name: "车具配件", category: "material", unit: "piece", basePrice: 185, wholesalePrice: 141, weightPerUnit: 2.6, volumePerUnit: 1.2, perishable: false, storageType: "bulk", freightType: "timber", storable: true },
  { id: "firewood", name: "柴薪", category: "material", unit: "bag", basePrice: 16, wholesalePrice: 12, weightPerUnit: 1.4, volumePerUnit: 1.5, perishable: false, storageType: "bulk", freightType: "firewood", storable: true },

  // 服务（不计重、不入库、不运输）
  { id: "meal", name: "酒菜一席", category: "service", unit: "portion", basePrice: 42, wholesalePrice: 30, weightPerUnit: 0, volumePerUnit: 0, perishable: true, shelfLifeMinutes: 120, storageType: "cool", storable: false },
  { id: "tea-service", name: "茶饮一席", category: "service", unit: "portion", basePrice: 12, wholesalePrice: 8, weightPerUnit: 0, volumePerUnit: 0, perishable: true, shelfLifeMinutes: 90, storageType: "cool", storable: false },
  { id: "lodging", name: "客房一晚", category: "service", unit: "piece", basePrice: 160, wholesalePrice: 120, weightPerUnit: 0, volumePerUnit: 0, perishable: false, storageType: "dry", storable: false },
];

export const GOODS_BY_ID = new Map(GOODS.map((good) => [good.id, good]));
