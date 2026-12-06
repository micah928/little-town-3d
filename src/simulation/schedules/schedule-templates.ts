import type { ScheduleTemplate } from "./schedule-types";
import type { ActivityType } from "./activity-types";

const at = (hour: number, minute = 0): number => hour * 60 + minute;

type Block = [number, number, ActivityType, ScheduleTemplate["blocks"][number]["entry"]["location"], string];

function build(id: string, label: string, blocks: Block[]): ScheduleTemplate {
  return {
    id,
    label,
    blocks: blocks.map(([startMinute, endMinute, activity, location, description]) => ({
      startMinute,
      endMinute,
      entry: { activity, location, description },
    })),
  };
}

/**
 * Simulated daily rhythms, adapted from the Stage 3 brief. They are plausible
 * game pacing for a Song-era street, not a claim about a documented timetable.
 */
export const SCHEDULE_TEMPLATES: ScheduleTemplate[] = [
  build("ordinary", "寻常居家", [
    [0, at(5, 30), "sleeping", "home", "夜眠"],
    [at(5, 30), at(6), "waking", "home", "起身洗漱"],
    [at(6), at(6, 30), "eating", "home", "晨食"],
    [at(6, 30), at(7, 30), "family_time", "home", "洒扫庭除"],
    [at(7, 30), at(9), "shopping", "market", "上街采买"],
    [at(9), at(11, 30), "eating", "home", "备办午饭"],
    [at(11, 30), at(13), "eating", "home", "午饭"],
    [at(13), at(15), "resting", "home", "午后小憩"],
    [at(15), at(17, 30), "family_time", "home", "家中杂务"],
    [at(17, 30), at(19), "eating", "home", "晚饭"],
    [at(19), at(21), "entertainment", "home", "灯下闲坐"],
    [at(21), at(22), "resting", "home", "铺床"],
    [at(22), 1440, "sleeping", "home", "就寝"],
  ]),
  build("restaurant-owner", "酒楼经营", [
    [0, at(5, 30), "sleeping", "home", "夜眠"],
    [at(5, 30), at(6), "waking", "home", "起身"],
    [at(6), at(7), "working", "workplace", "灶上备办"],
    [at(7), at(8), "eating", "home", "朝食"],
    [at(8), at(14), "working", "workplace", "店里当值"],
    [at(14), at(16), "crafting", "workplace", "清点货物"],
    [at(16), at(21, 30), "working", "workplace", "晚间经营"],
    [at(21, 30), at(22), "resting", "home", "收拾归家"],
    [at(22), 1440, "sleeping", "home", "就寝"],
  ]),
  build("teahouse-owner", "茶坊经营", [
    [0, at(6), "sleeping", "home", "夜眠"],
    [at(6), at(7), "waking", "home", "起身"],
    [at(7), at(8), "working", "workplace", "煎水备茶"],
    [at(8), at(12), "working", "workplace", "茶坊待客"],
    [at(12), at(14), "resting", "home", "午间歇息"],
    [at(14), at(18), "working", "workplace", "下午生意"],
    [at(18), at(21), "working", "workplace", "晚间灯茶"],
    [at(21), at(22), "resting", "home", "闭门"],
    [at(22), 1440, "sleeping", "home", "就寝"],
  ]),
  build("shop-assistant", "店铺伙计", [
    [0, at(6), "sleeping", "home", "夜眠"],
    [at(6), at(7), "waking", "home", "起身"],
    [at(7), at(8), "working", "workplace", "赶早上工"],
    [at(8), at(12), "working", "workplace", "整理货架"],
    [at(12), at(13), "eating", "workplace", "店里午饭"],
    [at(13), at(18), "working", "workplace", "照应顾客"],
    [at(18), at(19), "working", "workplace", "收盘清账"],
    [at(19), at(20), "resting", "home", "归家"],
    [at(20), at(22), "family_time", "home", "家中说话"],
    [at(22), 1440, "sleeping", "home", "就寝"],
  ]),
  build("carpenter", "工匠作息", [
    [0, at(6), "sleeping", "home", "夜眠"],
    [at(6), at(7), "waking", "home", "起身"],
    [at(7), at(8), "eating", "home", "朝食"],
    [at(8), at(8, 30), "working", "workplace", "上工"],
    [at(8, 30), at(12), "crafting", "workplace", "斧凿做工"],
    [at(12), at(13), "eating", "workplace", "午饭"],
    [at(13), at(17, 30), "crafting", "workplace", "续作"],
    [at(17, 30), at(18), "working", "workplace", "收拾工具"],
    [at(18), at(19), "resting", "home", "放工"],
    [at(19), at(20, 30), "eating", "home", "晚饭"],
    [at(20, 30), at(21, 30), "family_time", "home", "灯下闲话"],
    [at(21, 30), 1440, "sleeping", "home", "就寝"],
  ]),
  build("boatman", "舟运作息", [
    [0, at(5), "sleeping", "home", "夜眠"],
    [at(5), at(5, 30), "waking", "home", "起身"],
    [at(5, 30), at(6), "working", "workplace", "赶赴码头"],
    [at(6), at(9), "working", "workplace", "解缆待发"],
    [at(9), at(12), "transporting_goods", "workplace", "装船运货"],
    [at(12), at(13, 30), "eating", "workplace", "船上午饭"],
    [at(13, 30), at(17), "transporting_goods", "workplace", "汴河行船"],
    [at(17), at(18), "working", "workplace", "收缆泊岸"],
    [at(18), at(19), "resting", "home", "归家"],
    [at(19), at(20), "eating", "home", "晚饭"],
    [at(20), 1440, "sleeping", "home", "就寝"],
  ]),
  build("yamen-official", "衙门当值", [
    [0, at(5, 30), "sleeping", "home", "夜眠"],
    [at(5, 30), at(6), "waking", "home", "起身"],
    [at(6), at(7), "eating", "home", "朝食"],
    [at(7), at(7, 30), "working", "workplace", "赴衙"],
    [at(7, 30), at(12), "working", "workplace", "升堂理事"],
    [at(12), at(13), "eating", "workplace", "衙中午饭"],
    [at(13), at(17, 30), "working", "workplace", "批阅公文"],
    [at(17, 30), at(18, 30), "resting", "home", "散衙归家"],
    [at(18, 30), at(20), "eating", "home", "晚饭"],
    [at(20), at(22), "family_time", "home", "灯下闲话"],
    [at(22), 1440, "sleeping", "home", "就寝"],
  ]),
  build("teacher", "学堂授课", [
    [0, at(5, 30), "sleeping", "home", "夜眠"],
    [at(5, 30), at(6, 30), "waking", "home", "起身"],
    [at(6, 30), at(7, 30), "eating", "home", "朝食"],
    [at(7, 30), at(11, 30), "working", "workplace", "讲学授课"],
    [at(11, 30), at(13), "eating", "workplace", "学舍午饭"],
    [at(13), at(16, 30), "working", "workplace", "课读蒙童"],
    [at(16, 30), at(18), "resting", "home", "散学归家"],
    [at(18), at(19, 30), "eating", "home", "晚饭"],
    [at(19, 30), at(21, 30), "family_time", "home", "灯下读书"],
    [at(21, 30), 1440, "sleeping", "home", "就寝"],
  ]),
  build("monk", "寺院作息", [
    [0, at(4, 30), "sleeping", "home", "夜眠"],
    [at(4, 30), at(5, 30), "waking", "home", "晨起"],
    [at(5, 30), at(11, 30), "working", "workplace", "洒扫诵经"],
    [at(11, 30), at(12, 30), "eating", "workplace", "斋饭"],
    [at(12, 30), at(19), "working", "workplace", "香火接待"],
    [at(19), at(20), "eating", "home", "晚斋"],
    [at(20), at(21, 30), "resting", "home", "静坐"],
    [at(21, 30), 1440, "sleeping", "home", "就寝"],
  ]),
  build("peddler", "行商作息", [
    [0, at(5, 30), "sleeping", "home", "夜眠"],
    [at(5, 30), at(6), "waking", "home", "起身"],
    [at(6), at(7), "family_time", "home", "挑拣货物"],
    [at(7), at(8), "working", "workplace", "赴市占位"],
    [at(8), at(11), "selling", "workplace", "街边叫卖"],
    [at(11), at(13), "eating", "market", "市中饭食"],
    [at(13), at(17), "selling", "workplace", "午后生意"],
    [at(17), at(19), "resting", "home", "收摊归家"],
    [at(19), at(21, 30), "family_time", "home", "家中夜话"],
    [at(21, 30), 1440, "sleeping", "home", "就寝"],
  ]),
  build("child", "孩童作息", [
    [0, at(6, 30), "sleeping", "home", "夜眠"],
    [at(6, 30), at(7), "waking", "home", "起身"],
    [at(7), at(7, 30), "eating", "home", "朝食"],
    [at(7, 30), at(9), "family_time", "home", "随长辈"],
    [at(9), at(12), "studying", "school", "学堂读书"],
    [at(12), at(13), "eating", "home", "午饭"],
    [at(13), at(15), "resting", "home", "午睡"],
    [at(15), at(17, 30), "socializing", "riverside", "河岸玩耍"],
    [at(17, 30), at(19), "eating", "home", "晚饭"],
    [at(19), at(21), "family_time", "home", "灯下听讲"],
    [at(21), 1440, "sleeping", "home", "就寝"],
  ]),
  build("child-elder", "长者作息", [
    [0, at(6), "sleeping", "home", "夜眠"],
    [at(6), at(6, 30), "waking", "home", "起身"],
    [at(6, 30), at(7), "eating", "home", "晨食"],
    [at(7), at(8), "family_time", "home", "庭前走动"],
    [at(8), at(10), "visiting", "neighbor", "邻里走动"],
    [at(10), at(11), "socializing", "teahouse", "茶坊闲坐"],
    [at(11), at(12), "eating", "home", "午饭"],
    [at(12), at(14), "resting", "home", "午后歇息"],
    [at(14), at(16), "socializing", "neighbor", "巷口闲谈"],
    [at(16), at(17), "resting", "home", "回屋"],
    [at(17), at(18), "eating", "home", "晚饭"],
    [at(18), at(20), "family_time", "home", "含饴弄孙"],
    [at(20), 1440, "sleeping", "home", "就寝"],
  ]),
];

export const TEMPLATES_BY_ID = new Map(SCHEDULE_TEMPLATES.map((t) => [t.id, t] as const));

export function templateFor(id: string | undefined): ScheduleTemplate {
  const found = id ? TEMPLATES_BY_ID.get(id) : undefined;
  return found ?? SCHEDULE_TEMPLATES[0];
}
