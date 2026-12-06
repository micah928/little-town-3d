import type { NavSection } from "../shell/ui-shell-store";
import type { UiMode } from "../shell/ui-shell-store";

export const CITY_BRAND = {
  mark: "汴",
  name: "汴京图志",
  subtitle: "东京梦华 · 汴水千帆",
} as const;

export const NAV_LABELS: Record<NavSection, string> = {
  overview: "东京形胜",
  buildings: "坊巷营造",
  residents: "人物百态",
  economy: "市廛百业",
  transport: "舟楫漕运",
  events: "岁时节令",
  environment: "天时物候",
  venues: "园林景致",
  analysis: "营城图志",
};

export const MODE_LABELS: Record<UiMode, string> = {
  immersive: "游观",
  manage: "经略",
  design: "营造",
};

const DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

const UNITS = ["", "十", "百", "千"];
const BIG_UNITS = ["", "万", "亿", "兆"];

/** One group of at most four digits: 8147 -> 八千一百四十七. */
function hanGroup(value: number): string {
  const digits = String(value).split("").map(Number);
  let out = "";
  let pendingZero = false;
  digits.forEach((digit, index) => {
    const unit = UNITS[digits.length - 1 - index];
    if (digit === 0) {
      pendingZero = out.length > 0;
      return;
    }
    if (pendingZero) out += DIGITS[0];
    pendingZero = false;
    out += DIGITS[digit] + unit;
  });
  return out;
}

/**
 * Chinese numerals for any count. Day indices run into the hundreds of thousands
 * once the clock leaves 1101, so four-digit-only formatting used to print
 * "undefined" for every place above 千.
 */
export function hanNumber(value: number): string {
  const n = Math.max(0, Math.round(value));
  if (n === 0) return DIGITS[0];
  if (n < 10) return DIGITS[n];
  const groups: number[] = [];
  let rest = n;
  while (rest > 0) {
    groups.push(rest % 10000);
    rest = Math.floor(rest / 10000);
  }
  if (groups.length > BIG_UNITS.length) return String(n);
  let out = "";
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group === 0) continue;
    // A group that lost its leading digits needs a 零 to stay readable.
    if (out.length > 0 && group < 1000) out += DIGITS[0];
    out += hanGroup(group) + BIG_UNITS[index];
  }
  return out.replace(/^一十/, "十");
}

export function hanDay(day: number): string {
  return hanNumber(day) + "日";
}

export const UI_TERMS = {
  cityOverview: "东京形胜",
  building: "屋宇",
  resident: "百姓",
  household: "门庭",
  occupation: "营生",
  shop: "铺户",
  tavern: "酒肆",
  teahouse: "茶坊",
  boat: "舟船",
  cargo: "货载",
  stock: "存货",
  trade: "买卖",
  weather: "天候",
  season: "四时",
  pause: "暂歇",
  play: "运行",
  speed: "时行",
  route: "行迹",
  crowd: "人流",
  layers: "舆图",
  details: "详录",
  debug: "校验",
  population: "城中户口",
  present: "城中行人",
  shopping: "市廛交易",
  social: "邻里往来",
  businessState: "开市状态",
  shopStock: "铺中存货",
  purchaseOrder: "采办单",
  procurement: "采办",
  procurementTrade: "行商采办",
  productionOrder: "造作单",
  deals: "成交笔",
  warehouseUsage: "仓容占用",
  stockUnits: "存件",
  warehouseCapacity: "仓容",
  activity: "眼下行止",
  workplace: "营生所在",
  goal: "所赴之处",
  routePath: "行迹",
  logisticsTask: "货运差事",
  orderState: "采办状态",
  attendance: "赴会人数",
  venueCapacity: "场地容额",
  eventProgress: "会期进度",
  eventHistory: "会期纪事",
  crowdDensity: "人流疏密",
  builtArea: "屋宇占地",
  greenRatio: "花木占比",
  decorDensity: "陈设疏密",
} as const;
