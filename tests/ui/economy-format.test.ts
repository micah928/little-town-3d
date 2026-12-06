import { describe, expect, it } from "vitest";
import { describePayload } from "../../src/ui/economy/economy-format";

describe("经济动态文案", () => {
  it("把营业状态翻成开市行话", () => {
    expect(describePayload({ state: "preparing" }, "business-state")).toBe("状态 备货");
    expect(describePayload({ state: "open" }, "business-state")).toBe("状态 营业中");
  });

  it("把货架状态翻成库存行话", () => {
    expect(describePayload({ state: "low" }, "stock-out")).toBe("状态 偏低");
    expect(describePayload({ state: "out_of_stock" }, "stock-out")).toBe("状态 无货");
    expect(describePayload({ state: "out_of_stock" }, "business-state")).toBe("状态 缺货");
  });

  it("只取前两项，且不认识的枚举保持原样", () => {
    expect(describePayload({ state: "normal", quantity: 3, ignored: true }, "stock-out")).toBe("状态 正常 · 数量 3");
    expect(describePayload({ state: "preparing-ish" }, "business-state")).toBe("状态 preparing-ish");
  });
});
