import type { OccupationDefinition } from "./occupation-types";

const def = (
  id: string,
  name: string,
  category: OccupationDefinition["category"],
  workHours: [number, number],
  workplaceTypes: string[],
  dailyScheduleTemplateId: string,
  age: [number, number] = [18, 59]
): OccupationDefinition => ({
  id,
  name,
  category,
  suitableAge: { min: age[0], max: age[1] },
  workHours: { openMinute: workHours[0], closeMinute: workHours[1] },
  workplaceTypes,
  dailyScheduleTemplateId,
});

const at = (hour: number, minute = 0): number => hour * 60 + minute;

/**
 * Fictional occupation list for the Bianjing preset. It follows what the Stage
 * 2.5 town actually contains (shops, teahouses, restaurants, workshops, docks)
 * and does not claim to be a complete Song-era labour register.
 */
export const OCCUPATION_DEFINITIONS: OccupationDefinition[] = [
  def("restaurant-owner", "酒楼掌柜", "business", [at(7), at(21, 30)], ["restaurant"], "restaurant-owner"),
  def("restaurant-cook", "酒楼厨役", "service", [at(6, 30), at(21)], ["restaurant"], "shop-assistant"),
  def("restaurant-waiter", "酒楼伙计", "service", [at(7, 30), at(21)], ["restaurant"], "shop-assistant"),
  def("teahouse-owner", "茶坊掌柜", "business", [at(6, 30), at(21)], ["teahouse"], "teahouse-owner"),
  def("teahouse-attendant", "茶坊伙计", "service", [at(7), at(20, 30)], ["teahouse"], "shop-assistant"),
  def("shop-owner", "店铺掌柜", "business", [at(7, 30), at(19)], ["storefront", "pharmacy"], "restaurant-owner"),
  def("shop-assistant", "店铺伙计", "service", [at(7, 30), at(19)], ["storefront"], "shop-assistant"),
  def("cloth-shop-owner", "布庄掌柜", "business", [at(7, 30), at(19)], ["storefront"], "restaurant-owner"),
  def("pharmacy-owner", "药铺掌柜", "business", [at(7, 30), at(18, 30)], ["pharmacy"], "restaurant-owner"),
  def("pharmacist", "药师", "service", [at(8), at(18)], ["pharmacy"], "shop-assistant"),
  def("physician", "医者", "civic", [at(8), at(18)], ["pharmacy"], "shop-assistant", [24, 65]),
  def("yamen-official", "知县", "civic", [at(8), at(17, 30)], ["yamen"], "yamen-official", [24, 65]),
  def("yamen-clerk", "书吏", "civic", [at(7, 30), at(17, 30)], ["yamen"], "yamen-official", [18, 60]),
  def("yamen-runner", "差役", "civic", [at(7), at(18)], ["yamen"], "yamen-official", [18, 55]),
  def("teacher", "学堂先生", "civic", [at(7, 30), at(16, 30)], ["school"], "teacher", [22, 70]),
  def("monk", "僧人", "civic", [at(5, 30), at(19)], ["temple"], "monk", [18, 70]),
  def("inn-keeper", "客店经营者", "business", [at(6), at(23)], ["inn"], "restaurant-owner"),
  def("inn-attendant", "客店伙计", "service", [at(6), at(22, 30)], ["inn"], "shop-assistant"),
  def("carpenter", "木匠", "craft", [at(7, 30), at(18)], ["workshop"], "carpenter"),
  def("cartwright", "车匠", "craft", [at(7, 30), at(18)], ["workshop"], "carpenter"),
  def("craftsman", "工匠", "craft", [at(7, 30), at(18)], ["workshop"], "carpenter"),
  def("apprentice", "作坊学徒", "craft", [at(7), at(17, 30)], ["workshop"], "carpenter", [14, 30]),
  def("boatman", "船夫", "water", [at(5, 30), at(18)], ["dock"], "boatman"),
  def("boat-owner", "船主", "water", [at(6), at(18)], ["dock"], "boatman"),
  def("dock-porter", "码头搬运工", "water", [at(5, 30), at(17, 30)], ["dock"], "boatman"),
  def("carrier", "挑夫", "water", [at(6), at(17)], ["warehouse", "dock"], "boatman"),
  def("warehouse-keeper", "货栈伙计", "service", [at(6, 30), at(18, 30)], ["warehouse"], "shop-assistant"),
  def("peddler", "货郎", "civic", [at(7), at(17)], ["street"], "peddler"),
  def("street-vendor", "流动商贩", "civic", [at(7), at(16, 30)], ["street"], "peddler"),
  def("estate-steward", "管家", "service", [at(6, 30), at(20)], ["estate"], "shop-assistant", [25, 60]),
  def("servant", "仆役", "service", [at(6, 30), at(20)], ["estate"], "shop-assistant", [16, 55]),
  def("child", "孩童", "none", [at(0), at(0)], [], "child", [0, 17]),
  def("elder", "老年居民", "none", [at(0), at(0)], [], "child-elder", [60, 120]),
  def("homemaker", "家庭照料者", "none", [at(0), at(0)], [], "ordinary"),
  def("unemployed", "暂无固定职业", "none", [at(0), at(0)], [], "ordinary"),
];

export const OCCUPATIONS_BY_ID = new Map(OCCUPATION_DEFINITIONS.map((o) => [o.id, o] as const));

export function occupationName(id: string | undefined): string {
  if (!id) return "无固定职业";
  return OCCUPATIONS_BY_ID.get(id)?.name ?? id;
}
