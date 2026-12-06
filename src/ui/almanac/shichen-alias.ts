/**
 * 十二时辰双名 — the board's own naming for the twelve watches:
 * 子时 枕月·念念 … 亥时 眠梦·予安. One table, so the component and its test
 * read the same twelve lines instead of spelling them out twice.
 *
 * The historical 别称 in `shichen.ts` (夜半 / 鸡鸣 …) still owns the technical
 * reading; this pair is what the fold under the scene puts on show.
 */
import { shichenForMinute, type ShichenId } from "../time/shichen";

export interface ShichenAlias {
  /** The watch this pair belongs to. */
  id: ShichenId;
  /** 「枕月·念念」 — the pair as one readable line. */
  alias: string;
  /** The two names apart, for a two-line chip. */
  pair: readonly [string, string];
}

export const SHICHEN_ALIASES: Record<ShichenId, ShichenAlias> = {
  zi: { id: "zi", alias: "枕月·念念", pair: ["枕月", "念念"] },
  chou: { id: "chou", alias: "辞忧·眠眠", pair: ["辞忧", "眠眠"] },
  yin: { id: "yin", alias: "寻安·晓棠", pair: ["寻安", "晓棠"] },
  mao: { id: "mao", alias: "清宁·沐晞", pair: ["清宁", "沐晞"] },
  chen: { id: "chen", alias: "向光·朝露", pair: ["向光", "朝露"] },
  si: { id: "si", alias: "舒晴·隅中", pair: ["舒晴", "隅中"] },
  wu: { id: "wu", alias: "安暖·亭午", pair: ["安暖", "亭午"] },
  wei: { id: "wei", alias: "安禾·未央", pair: ["安禾", "未央"] },
  shen: { id: "shen", alias: "云悠·夕照", pair: ["云悠", "夕照"] },
  you: { id: "you", alias: "暮安·听晚", pair: ["暮安", "听晚"] },
  xu: { id: "xu", alias: "星念·云深", pair: ["星念", "云深"] },
  hai: { id: "hai", alias: "眠梦·予安", pair: ["眠梦", "予安"] },
};

export function shichenAliasOf(id: ShichenId): ShichenAlias {
  return SHICHEN_ALIASES[id];
}

/** 「酉时 暮安·听晚」 — watch and pair on one line, no clock digits. */
export function shichenFullName(minuteOfDay: number): string {
  const definition = shichenForMinute(minuteOfDay).definition;
  return `${definition.label} ${SHICHEN_ALIASES[definition.id].alias}`;
}