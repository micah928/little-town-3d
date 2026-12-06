import { describe, expect, it } from "vitest";
import { formatClockTime, formatMinuteOfDay, minuteOfDayOf } from "../../../src/simulation/clock/clock-types";

describe("formatMinuteOfDay", () => {
  it("pads a plain minute of day", () => {
    expect(formatMinuteOfDay(0)).toBe("00:00");
    expect(formatMinuteOfDay(299)).toBe("04:59");
    expect(formatMinuteOfDay(420)).toBe("07:00");
  });

  it("floors a fractional minute instead of rounding its minute field", () => {
    expect(formatMinuteOfDay(299.6)).toBe("04:59");
    expect(formatMinuteOfDay(299.4)).toBe("04:59");
    expect(formatMinuteOfDay(59.9)).toBe("00:59");
  });

  it("wraps days and negative counts into the day", () => {
    expect(formatMinuteOfDay(1440)).toBe("00:00");
    expect(formatMinuteOfDay(1440 + 61)).toBe("01:01");
    expect(formatMinuteOfDay(-30)).toBe("23:30");
    expect(minuteOfDayOf(-30)).toBe(1410);
  });

  it("reads a non-finite count as midnight", () => {
    expect(formatMinuteOfDay(Number.NaN)).toBe("00:00");
    expect(formatMinuteOfDay(Number.POSITIVE_INFINITY)).toBe("00:00");
  });

  it("formats a simulation time through the same formatter", () => {
    expect(formatClockTime({ day: 3, hour: 18, minute: 5, minuteOfDay: 1085, totalMinutes: 2 * 1440 + 1085 })).toBe("18:05");
  });
});