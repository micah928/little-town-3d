import type { FestivalDefinition } from "./calendar-types";

/**
 * The year's observances. Each one is pinned either to a solar term or to a
 * lunar month and day, and the calendar layer resolves that rule against the
 * lunar calendar the almanac reports for the year (`lunarForDate`).
 *
 * Dates and hours follow 《东京梦华录》卷六至卷十 where it speaks plainly (上元 five
 * nights of lanterns, 端午 dragon boats on the 汴河, 中元 盂兰盆 at the temples) and are
 * plainly marked as stage direction where the book is silent.
 *
 * `preparationMinutes` is the lead time the event scheduler may use to put up
 * lanterns, build stalls and assign roles; `durationMinutes` includes the night
 * the festival runs through when it does.
 */
export const FESTIVALS: readonly FestivalDefinition[] = [
  {
    id: "start-of-spring",
    name: "立春",
    category: "seasonal",
    solarTerm: "立春",
    startMinuteOfDay: 8 * 60,
    durationMinutes: 7 * 60,
    preparationMinutes: 12 * 60,
    description: "打春牛、贴宜春帖，市人争买春盘。",
  },
  {
    id: "new-year",
    name: "元日",
    category: "festival",
    month: 1,
    day: 1,
    startMinuteOfDay: 5 * 60,
    durationMinutes: 16 * 60,
    preparationMinutes: 2 * 24 * 60,
    description: "正月初一。家家拜年、铺户换新幌、街市整日不歇。",
  },
  {
    id: "lantern-festival",
    name: "元宵",
    category: "festival",
    month: 1,
    day: 15,
    startMinuteOfDay: 17 * 60,
    durationMinutes: 8 * 60,
    preparationMinutes: 3 * 24 * 60,
    // 上元张灯五夜: five evening windows sharing the one festival id and venue.
    displayWindows: [
      { dayOffset: 0, startMinuteOfDay: 17 * 60, durationMinutes: 8 * 60 },
      { dayOffset: 1, startMinuteOfDay: 17 * 60, durationMinutes: 8 * 60 },
      { dayOffset: 2, startMinuteOfDay: 17 * 60, durationMinutes: 8 * 60 },
      { dayOffset: 3, startMinuteOfDay: 17 * 60, durationMinutes: 8 * 60 },
      { dayOffset: 4, startMinuteOfDay: 17 * 60, durationMinutes: 8 * 60 },
    ],
    description: "上元张灯五夜，御街灯山、桥头灯棚，游人彻夜不归。",
  },
  {
    id: "qingming",
    name: "清明",
    category: "seasonal",
    solarTerm: "清明",
    startMinuteOfDay: 8 * 60,
    durationMinutes: 12 * 60,
    preparationMinutes: 24 * 60,
    description: "清明踏青，出城寻芳，市卖稠饧、炊饼与纸马。",
  },
  {
    id: "buddha-birthday",
    name: "四月八",
    category: "religious",
    month: 4,
    day: 8,
    startMinuteOfDay: 7 * 60,
    durationMinutes: 10 * 60,
    preparationMinutes: 24 * 60,
    description: "佛生日，寺院浴佛设斋，香客自四门来。",
  },
  {
    id: "dragon-boat",
    name: "端午",
    category: "festival",
    month: 5,
    day: 5,
    startMinuteOfDay: 9 * 60,
    durationMinutes: 9 * 60,
    preparationMinutes: 2 * 24 * 60,
    // The daylight regatta ends at dusk; the river lanterns and fireworks
    // open a second evening window without stretching the race itself.
    displayWindows: [
      { dayOffset: 0, startMinuteOfDay: 9 * 60, durationMinutes: 9 * 60 },
      { dayOffset: 0, startMinuteOfDay: 20 * 60, durationMinutes: 2 * 60 },
    ],
    description: "端午竞渡，汴河列舟，两岸观者如堵；家家插艾、卖粽子五色索。",
  },
  {
    id: "qixi",
    name: "七夕",
    category: "festival",
    month: 7,
    day: 7,
    startMinuteOfDay: 18 * 60,
    durationMinutes: 6 * 60,
    preparationMinutes: 24 * 60,
    description: "七夕乞巧，铺席卖磨喝乐、水上浮，闺中陈瓜花乞巧。",
  },
  {
    id: "ghost-festival",
    name: "中元",
    category: "religious",
    month: 7,
    day: 15,
    // The temple fair starts in the morning, but the lanterns it is known for
    // are released after dark, so the window has to reach the night.
    startMinuteOfDay: 7 * 60,
    durationMinutes: 15 * 60,
    preparationMinutes: 2 * 24 * 60,
    description: "中元盂兰盆，寺观设大会，焚钱山、卖冥器，夜放河灯。",
  },
  {
    id: "mid-autumn",
    name: "中秋",
    category: "festival",
    month: 8,
    day: 15,
    startMinuteOfDay: 17 * 60,
    durationMinutes: 7 * 60,
    preparationMinutes: 2 * 24 * 60,
    description: "中秋夜，酒楼争占月色，临河人家登桥赏月，市卖新酒与螯蟹。",
  },
  {
    id: "double-ninth",
    name: "重阳",
    category: "festival",
    month: 9,
    day: 9,
    // Chrysanthemums are the day's sign; the moon tables only read at dusk,
    // so the observance runs through the early evening.
    startMinuteOfDay: 8 * 60,
    durationMinutes: 12 * 60,
    preparationMinutes: 24 * 60,
    description: "重阳登高，市人出郊、以菊糕相馈，酒肆客满。",
  },
  {
    id: "start-of-winter",
    name: "立冬",
    category: "seasonal",
    solarTerm: "立冬",
    startMinuteOfDay: 7 * 60,
    durationMinutes: 7 * 60,
    preparationMinutes: 12 * 60,
    description: "立冬进补，铺户支锅煮羊，街巷酒气不散。",
  },
  {
    id: "winter-solstice",
    name: "冬至",
    category: "seasonal",
    solarTerm: "冬至",
    startMinuteOfDay: 7 * 60,
    durationMinutes: 9 * 60,
    preparationMinutes: 24 * 60,
    description: "冬至贺节如年，家家吃馄饨，官府往来相贺。",
  },
  {
    id: "new-years-eve",
    name: "除夕",
    category: "festival",
    month: 12,
    day: 30,
    // 腊月 may have 29 days; the eve is the last one, never the 30th blindly.
    lastDayOfMonth: true,
    startMinuteOfDay: 18 * 60,
    durationMinutes: 8 * 60,
    preparationMinutes: 2 * 24 * 60,
    description: "岁除夜，爆竹山呼、守岁围炉，到五更犹有游人。",
  },
];

export function festivalById(id: string): FestivalDefinition | undefined {
  return FESTIVALS.find((festival) => festival.id === id);
}
