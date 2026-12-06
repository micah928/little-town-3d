import type { EconomyBusinessRow } from "../../simulation/economy/economy-types";

export type BusinessStateFilter = "all" | "open" | "short";

export const BUSINESS_STATE_FILTERS: { key: BusinessStateFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "open", label: "营业中" },
  { key: "short", label: "缺货" },
];

/** Search by shop name or trade, then by operating state. Order is preserved. */
export function filterBusinesses(
  rows: readonly EconomyBusinessRow[],
  query: string,
  filter: BusinessStateFilter,
): EconomyBusinessRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter === "open" && row.operatingState !== "open") return false;
    if (filter === "short" && row.operatingState !== "out_of_stock") return false;
    if (!needle) return true;
    return row.name.toLowerCase().includes(needle) || row.tradeLabel.toLowerCase().includes(needle);
  });
}

/** One bucket per trade, in the order the rows arrive (they come pre-sorted). */
export function groupBusinesses(rows: readonly EconomyBusinessRow[]): [string, EconomyBusinessRow[]][] {
  const groups = new Map<string, EconomyBusinessRow[]>();
  for (const row of rows) {
    const bucket = groups.get(row.tradeLabel);
    if (bucket) bucket.push(row);
    else groups.set(row.tradeLabel, [row]);
  }
  return [...groups.entries()];
}
