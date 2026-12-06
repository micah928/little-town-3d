/** Traceability log for stock that moved between two locations. */
export interface StockTransferRecord {
  id: string;
  goodsId: string;
  quantity: number;
  unitCost: number;
  fromInventoryId: string;
  toInventoryId: string;
  atMinute: number;
  taskId?: string;
}

export class StockTransferLog {
  private readonly records: StockTransferRecord[] = [];
  private cursor = 0;

  record(input: Omit<StockTransferRecord, "id">): StockTransferRecord {
    const entry: StockTransferRecord = { ...input, id: "trf-" + String(++this.cursor).padStart(5, "0") };
    this.records.push(entry);
    return { ...entry };
  }

  list(): StockTransferRecord[] {
    return this.records.map((entry) => ({ ...entry }));
  }

  recent(limit: number): StockTransferRecord[] {
    return this.records.slice(-limit).map((entry) => ({ ...entry }));
  }

  count(): number {
    return this.records.length;
  }
}
