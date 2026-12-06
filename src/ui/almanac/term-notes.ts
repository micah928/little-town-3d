/**
 * 二十四节气 · one line each — the phenology or custom a 汴京 household would
 * actually have said out loud. Kept under twenty-four characters so the detail
 * card stays a card and not a page: the game calendar is an artistic
 * simplification, so these are season words, not astronomical claims.
 */
import type { SolarTerm } from "../../simulation/calendar/calendar-types";

export const TERM_NOTES: Record<SolarTerm, string> = {
  立春: "东风解冻，柳眼初开，剪彩为胜。",
  雨水: "獭祭鱼，鸿雁来，河冰散作春水。",
  惊蛰: "桃始华，仓庚鸣，蛰虫惊而出走。",
  春分: "昼夜均分，玄鸟至，城中放纸鸢。",
  清明: "桐始华，田鼠化鴽，扫墓踏青。",
  谷雨: "萍始生，戴胜降桑，牡丹开时种瓜。",
  立夏: "蝼蝈鸣，蚯蚓出，王瓜生，秤人祈安。",
  小满: "苦菜秀，靡草死，麦粒渐满未熟。",
  芒种: "螳螂生，鵙始鸣，麦收而黍种。",
  夏至: "鹿角解，蜩始鸣，日影短至，食冷淘。",
  小暑: "温风至，蟋蟀居壁，晒书曝衣。",
  大暑: "腐草为萤，土润溽暑，浮瓜沉李。",
  立秋: "凉风至，白露降，寒蝉鸣于树。",
  处暑: "鹰乃祭鸟，天地始肃，暑气至此止。",
  白露: "鸿雁来，玄鸟归，草木凝露为白。",
  秋分: "雷始收声，蛰虫坯户，昼夜再均。",
  寒露: "鸿雁来宾，菊有黄华，露气渐寒。",
  霜降: "豺乃祭兽，草木黄落，霜始降于瓦。",
  立冬: "水始冰，地始冻，藏蔬于窖。",
  小雪: "虹藏不见，天气上腾，腌菜备冬。",
  大雪: "冰坚水冻，虎始交，荔挺出，围炉。",
  冬至: "蚯蚓结，麋角解，水泉动，数九始。",
  小寒: "雁北乡，鹊始巢，腊味悬于檐。",
  大寒: "鸡始乳，征鸟厉疾，冰坚，岁将尽。",
};

export function termNote(term: SolarTerm): string {
  return TERM_NOTES[term];
}