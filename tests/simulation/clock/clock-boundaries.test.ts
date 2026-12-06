import { describe, expect, it } from "vitest";
import {
  ClockController,
  DEFAULT_START_MINUTE_OF_DAY,
  MAX_FRAME_DELTA_MS,
  SimulationClock,
  clampMinuteOfDay,
  formatClockTime,
  toSimulationTime,
} from "../../../src/simulation/clock";

interface Harness {
  clock: SimulationClock;
  controller: ClockController;
  frame: (timestamp: number) => void;
  cancelled: number[];
  advanced: number[];
}

function makeHarness(maxDeltaMs: number): Harness {
  const clock = new SimulationClock();
  const pending: ((timestamp: number) => void)[] = [];
  const cancelled: number[] = [];
  const advanced: number[] = [];
  let handle = 0;
  const controller = new ClockController({
    clock,
    maxDeltaMs,
    requestFrame: (callback) => {
      pending.push(callback);
      handle += 1;
      return handle;
    },
    cancelFrame: (h) => {
      cancelled.push(h);
    },
    onFrame: (minutes) => {
      advanced.push(minutes);
    },
  });
  const frame = (timestamp: number): void => {
    const callback = pending.shift();
    if (!callback) throw new Error("没有待执行的帧回调");
    callback(timestamp);
  };
  return { clock, controller, frame, cancelled, advanced };
}

describe("时间边界与纯函数", () => {
  it("toSimulationTime 把绝对分钟拆成 1 基天数与 0 基时刻", () => {
    const first = toSimulationTime(0);
    expect(first).toMatchObject({ day: 1, hour: 0, minute: 0, minuteOfDay: 0, totalMinutes: 0 });
    expect(first.calendar, "第 1 分钟即公历 1101 年 2 月 4 日立春").toMatchObject({
      year: 1101,
      month: 12,
      day: 27,
      season: "spring",
      term: "立春",
    });
    expect(first.calendar?.gregorian, "历书锚点落在 1101 年 2 月 4 日").toEqual({ year: 1101, month: 2, day: 4 });
    expect(first.calendar?.lunar, "公历那天还是庚辰年腊月廿七").toMatchObject({
      available: true,
      monthLabel: "腊月",
      dayLabel: "廿七",
    });
    const late = toSimulationTime(23 * 60 + 59);
    expect(late.day, "23:59 仍属第 1 天").toBe(1);
    expect(formatClockTime(late)).toBe("23:59");
    const nextDay = toSimulationTime(1440 + 90);
    expect(nextDay.day, "跨过 1440 分钟进入第 2 天").toBe(2);
    expect(nextDay.hour).toBe(1);
    expect(nextDay.minute).toBe(30);
    expect(toSimulationTime(3 * 1440 + 1439).day, "第 4 天 23:59").toBe(4);
    expect(toSimulationTime(-30).day, "负数被夹到 0").toBe(1);
  });

  it("clampMinuteOfDay 夹住范围并处理非法输入", () => {
    expect(clampMinuteOfDay(-5), "下界夹到 0").toBe(0);
    expect(clampMinuteOfDay(0)).toBe(0);
    expect(clampMinuteOfDay(1439)).toBe(1439);
    expect(clampMinuteOfDay(1440), "上界夹到 1439").toBe(1439);
    expect(clampMinuteOfDay(1439.9), "取整而不是四舍五入越界").toBe(1439);
    expect(clampMinuteOfDay(Number.NaN), "非法输入回落到默认开始时刻").toBe(DEFAULT_START_MINUTE_OF_DAY);
    expect(clampMinuteOfDay(Number.POSITIVE_INFINITY)).toBe(DEFAULT_START_MINUTE_OF_DAY);
  });

  it("快进只在到达时派发一次 tick，而不是逐分钟派发", () => {
    const fast = new SimulationClock();
    let fastTicks = 0;
    fast.on("clock-tick", () => {
      fastTicks += 1;
    });
    const arrived = fast.fastForward(120);
    expect(arrived.minuteOfDay, "10:00 快进 120 分钟到 12:00").toBe(720);
    expect(fastTicks, "快进只派发一次到达 tick").toBe(1);
    expect(fast.totalMinutes).toBe(720);

    const stepped = new SimulationClock();
    let steppedTicks = 0;
    stepped.on("clock-tick", () => {
      steppedTicks += 1;
    });
    stepped.stepMinutes(120);
    expect(steppedTicks, "逐分钟推进派发 120 次 tick").toBe(120);
    expect(stepped.totalMinutes, "两条路径终态一致").toBe(fast.totalMinutes);
    expect(JSON.stringify(stepped.time)).toBe(JSON.stringify(fast.time));
  });

  it("快进接受 0 与负数但不会倒退", () => {
    const clock = new SimulationClock();
    expect(clock.fastForward(0).totalMinutes, "快进 0 分钟不动").toBe(DEFAULT_START_MINUTE_OF_DAY);
    expect(clock.fastForward(-30).totalMinutes, "负数快进被忽略").toBe(DEFAULT_START_MINUTE_OF_DAY);
    expect(clock.fastForward(90).totalMinutes, "正数快进生效").toBe(DEFAULT_START_MINUTE_OF_DAY + 90);
    expect(clock.minuteOfDay).toBe(DEFAULT_START_MINUTE_OF_DAY + 90);
  });

  it("跨午夜逐分钟推进时日报一次、整点报时两次", () => {
    const clock = new SimulationClock({ startMinuteOfDay: 23 * 60 });
    const days: number[] = [];
    const hours: string[] = [];
    clock.on("day-changed", ({ time }) => days.push(time.day));
    clock.on("hour-changed", ({ time }) => hours.push(formatClockTime(time)));
    clock.stepMinutes(120);
    expect(days, "只在 00:00 进入新的一天").toEqual([2]);
    expect(hours, "跨午夜后报告 00:00 与 01:00").toEqual(["00:00", "01:00"]);
    expect(clampMinuteOfDay(clock.minuteOfDay)).toBe(60);
  });

  it("ClockController 用注入帧驱动时钟并限制单帧最大增量", () => {
    const harness = makeHarness(MAX_FRAME_DELTA_MS);
    const { clock, controller, frame, advanced } = harness;
    controller.start();
    expect(controller.isRunning).toBe(true);
    frame(0);
    frame(250);
    frame(500);
    frame(750);
    frame(1000);
    expect(clock.totalMinutes, "四帧 250ms 正好推进 1 分钟").toBe(DEFAULT_START_MINUTE_OF_DAY + 1);
    expect(advanced, "onFrame 只在真正推进时回调").toEqual([1]);

    frame(5000);
    expect(clock.totalMinutes, "单帧增量被夹到 MAX_FRAME_DELTA_MS").toBe(DEFAULT_START_MINUTE_OF_DAY + 1);
    controller.stop();
    expect(controller.isRunning).toBe(false);
    expect(harness.cancelled, "停止时应取消已排队的帧").toHaveLength(1);
    frame(6000);
    expect(clock.totalMinutes, "停止后旧帧回调不再推进").toBe(DEFAULT_START_MINUTE_OF_DAY + 1);
  });

  it("resetTimestamp 丢弃上一帧时间戳，避免回到前台后跳跃", () => {
    const harness = makeHarness(60_000);
    const { clock, controller, frame } = harness;
    controller.start();
    frame(0);
    controller.resetTimestamp();
    frame(60_000);
    expect(clock.totalMinutes, "重置后第一帧只重建基准，不推进").toBe(DEFAULT_START_MINUTE_OF_DAY);
    frame(120_000);
    expect(clock.totalMinutes, "恢复后的第二帧按增量推进 60 分钟").toBe(DEFAULT_START_MINUTE_OF_DAY + 60);
  });
});
