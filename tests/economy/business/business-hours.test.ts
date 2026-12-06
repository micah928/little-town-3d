import { describe, expect, it } from "vitest";
import { minutesUntilOpen, timeStateFor } from "../../../src/simulation/economy/business/business-hours";
import type { DailyTimeInterval } from "../../../src/simulation/occupations/occupation-types";

const HOURS: DailyTimeInterval[] = [{ openMinute: 450, closeMinute: 1140 }];

describe("business hours", () => {
  it("is open between the opening and closing minute", () => {
    expect(timeStateFor(HOURS, 450)).toBe("open");
    expect(timeStateFor(HOURS, 700)).toBe("open");
    expect(timeStateFor(HOURS, 1139)).toBe("open");
  });

  it("is closed from the closing minute until the next opening", () => {
    expect(timeStateFor(HOURS, 1140)).toBe("closed");
    expect(timeStateFor(HOURS, 1439)).toBe("closed");
    expect(timeStateFor(HOURS, 0)).toBe("closed");
  });

  it("reports closing within thirty minutes of opening", () => {
    expect(timeStateFor(HOURS, 420)).toBe("closing");
    expect(timeStateFor(HOURS, 419)).toBe("closed");
  });

  it("measures minutes until the next opening", () => {
    expect(minutesUntilOpen(HOURS, 420)).toBe(30);
    expect(minutesUntilOpen(HOURS, 1140)).toBe(750);
    expect(minutesUntilOpen(HOURS, 450)).toBe(0);
  });

  it("handles a shop with two service windows", () => {
    const split: DailyTimeInterval[] = [
      { openMinute: 300, closeMinute: 420 },
      { openMinute: 720, closeMinute: 900 },
    ];
    expect(timeStateFor(split, 400)).toBe("open");
    expect(timeStateFor(split, 500)).toBe("closed");
    expect(minutesUntilOpen(split, 500)).toBe(220);
  });
});
