import { describe, expect, it } from "vitest";
import { calendarDateFor } from "../../../src/simulation/calendar/calendar";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({ config: cityConfig("stage6") });
const simulation = initializeTownSimulation(town, { startMinuteOfDay: 5 * 60 });

describe("日历进入模拟快照", () => {
  it("快照里的日期与时钟一致，推进后换日、季节与下一节庆一起走", () => {
    const first = simulation.engine.snapshot();
    const day0 = calendarDateFor(0);
    expect(first.calendar).toBeDefined();
    expect(first.calendar?.date).toEqual(simulation.engine.time.calendar);
    expect(first.calendar?.date.gregorian, "模拟从历书锚点起步").toEqual({ year: 1101, month: 2, day: 4 });
    expect(first.calendar?.date.gregorian).toEqual(day0.gregorian);
    expect(first.calendar?.date.term, "锚点那天就是立春").toBe("立春");
    expect(first.calendar?.dateLabel, "农历还留在庚辰年腊月").toBe("腊月廿七");
    expect(first.calendar?.nextFestival?.id, "05:00 时立春还没开").toBe("start-of-spring");

    simulation.engine.fastForward(20 * 60);
    const next = simulation.engine.snapshot();
    const day1 = calendarDateFor(1);
    expect(next.calendar?.date.gregorian, "20 小时之后已经换日").toEqual(day1.gregorian);
    expect(next.calendar?.date.weekday).toBe(day1.weekday);
    expect(next.calendar?.date.term, "第二天还在这一气之内").toBe(day1.term);
    expect(next.time.calendar).toEqual(next.calendar?.date);
  });
});
