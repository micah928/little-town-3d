import { seededRandom } from "../../core/random";

/** Fictional Song-era surnames; the pool is data, not a historical register. */
export const SURNAMES = [
  "赵", "钱", "孙", "李", "周", "吴", "郑", "王", "冯", "陈",
  "褚", "卫", "蒋", "沈", "韩", "杨", "朱", "秦", "尤", "许",
  "何", "吕", "施", "张", "孔", "曹", "严", "华", "金", "魏",
] as const;

export const GIVEN_NAMES_MALE = [
  "守义", "德昌", "文远", "子安", "承宗", "景行", "有福", "仲卿", "伯通", "叔平",
  "季常", "元吉", "仲达", "德昭", "世昌", "伯温", "子澄", "明远", "公度", "正卿",
] as const;

export const GIVEN_NAMES_FEMALE = [
  "婉娘", "月娥", "素娥", "阿巧", "秀姑", "三娘", "玉娘", "巧云", "翠莲", "小满",
  "顺娘", "湘娘", "阿绫", "惜春", "瑞娘", "七娘", "兰姑", "念奴", "青娘", "阿鸾",
] as const;

export const GIVEN_NAMES_NEUTRAL = [
  "阿福", "小二", "阿宝", "大郎", "二郎", "小乙", "阿吉", "五郎", "阿石", "七郎",
] as const;

export interface ResidentName {
  full: string;
  surname: string;
  given: string;
  /** Respectful address used in narrative text, e.g. 李掌柜. */
  address: string;
}

/** Deterministically pick a name; the same seed + index always yields the same person. */
export function generateResidentName(seed: string, index: number, female: boolean): ResidentName {
  const rng = seededRandom(`${seed}:resident-name:${index}`);
  const surname = SURNAMES[Math.floor(rng() * SURNAMES.length)];
  const pool = female ? GIVEN_NAMES_FEMALE : GIVEN_NAMES_MALE;
  const given = rng() < 0.86 ? pool[Math.floor(rng() * pool.length)] : GIVEN_NAMES_NEUTRAL[Math.floor(rng() * GIVEN_NAMES_NEUTRAL.length)];
  return { full: `${surname}${given}`, surname, given, address: `${surname}家` };
}
