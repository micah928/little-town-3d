import { describe, expect, it } from "vitest";
import {
  CLOCK_SPEEDS,
  DEFAULT_CLOCK_SETTINGS,
  DEFAULT_START_MINUTE_OF_DAY,
  SimulationClock,
  formatClockTime,
  formatDay,
  totalMinutesForWallClock,
} from "../../../src/simulation/clock";
import { calendarDateFor } from "../../../src/simulation/calendar/calendar";
import { MINUTES_PER_DAY } from "../../../src/simulation/calendar/calendar-types";

describe("SimulationClock 基本推进", () => {
  it("默认从第 1 天 10:00 起步", () => {
    const clock = new SimulationClock();
    const time = clock.time;
    expect(time.day, "默认开始日应为第 1 天").toBe(1);
    expect(time.minuteOfDay, "默认开始时刻应为 10:00").toBe(DEFAULT_START_MINUTE_OF_DAY);
    expect(time.hour, "默认开始小时").toBe(10);
    expect(time.minute, "默认开始分钟").toBe(0);
    expect(formatClockTime(time), "格式化后的时刻文本").toBe("10:00");
    expect(clock.paused, "新时钟默认不暂停").toBe(false);
  });

  it("按真实毫秒推进：x1 下一real秒是一模拟分钟", () => {
    const clock = new SimulationClock();
    expect(clock.advanceRealMs(1000), "1000ms 应推进 1 分钟").toBe(1);
    expect(clock.minuteOfDay, "10:00 加 1 分钟").toBe(601);
    const applied = clock.advanceRealMs(30_000);
    expect(applied, "30 秒应推进 30 分钟").toBe(30);
    expect(clock.time.hour, "10:00 + 31 分钟仍是 10 点").toBe(10);
    expect(clock.time.minute, "分钟数应累计到 31").toBe(31);
    expect(formatClockTime(clock.time)).toBe("10:31");
  });

  it("不足一分钟的真实时间保留为余量而不是丢弃", () => {
    const clock = new SimulationClock();
    expect(clock.advanceRealMs(400), "400ms 不足一分钟").toBe(0);
    expect(clock.totalMinutes, "未满一分钟不推进模拟").toBe(DEFAULT_START_MINUTE_OF_DAY);
    expect(clock.advanceRealMs(600), "补足 1000ms 后应推进 1 分钟").toBe(1);
    expect(clock.totalMinutes).toBe(DEFAULT_START_MINUTE_OF_DAY + 1);
  });

  it("不同 delta 分块得到相同终态", () => {
    const oneShot = new SimulationClock();
    expect(oneShot.advanceRealMs(60_000), "一次性喂 60 秒").toBe(60);

    const chunked = new SimulationClock();
    for (let i = 0; i < 60; i++) chunked.advanceRealMs(1000);
    expect(chunked.totalMinutes, "60 个 1000ms 分块应得到同样的时间").toBe(oneShot.totalMinutes);

    const fineGrained = new SimulationClock();
    for (let i = 0; i < 240; i++) fineGrained.advanceRealMs(250);
    expect(fineGrained.totalMinutes, "240 个 250ms 分块应得到同样的时间").toBe(oneShot.totalMinutes);
    expect(JSON.stringify(fineGrained.time), "分块方式不应影响时间快照").toBe(JSON.stringify(oneShot.time));
  });

  it("23:59 跨午夜后进入第 2 天 00:00", () => {
    const clock = new SimulationClock({ startMinuteOfDay: 23 * 60 + 59 });
    expect(clock.time.day, "起点仍在第 1 天").toBe(1);
    expect(formatClockTime(clock.time)).toBe("23:59");
    clock.stepMinutes(1);
    expect(clock.minuteOfDay, "跨过午夜后回到 00:00").toBe(0);
    expect(clock.time.day, "跨午夜后进入第 2 天").toBe(2);
    expect(formatClockTime(clock.time)).toBe("00:00");
    expect(formatDay(clock.time.day), "日期文本应补零").toBe("02");
    expect(clock.totalMinutes, "累计分钟数继续增长而不是归零").toBe(1440);
  });

  it("暂停期间不推进，恢复后继续使用暂停前的余量", () => {
    const clock = new SimulationClock();
    clock.advanceRealMs(500);
    clock.pause();
    expect(clock.paused).toBe(true);
    expect(clock.advanceRealMs(5000), "暂停时真实时间不换模拟时间").toBe(0);
    expect(clock.totalMinutes, "暂停期间时间冻结").toBe(DEFAULT_START_MINUTE_OF_DAY);
    clock.resume();
    expect(clock.paused).toBe(false);
    expect(clock.advanceRealMs(500), "恢复后暂停前的余量继续生效").toBe(1);
    expect(clock.totalMinutes).toBe(DEFAULT_START_MINUTE_OF_DAY + 1);
  });

  it("六档倍速都按倍数推进", () => {
    expect([...CLOCK_SPEEDS], "时钟只提供六档倍速").toEqual([1, 2, 5, 10, 30, 60]);
    for (const speed of CLOCK_SPEEDS) {
      const clock = new SimulationClock({ speed });
      expect(clock.speed, `x${speed} 应写入速度`).toBe(speed);
      const advanced = clock.advanceRealMs(60_000);
      const expected = 60 * speed;
      expect(advanced, `x${speed} 下 60 秒应推进约 ${expected} 分钟`).toBeGreaterThanOrEqual(expected - 1);
      expect(advanced, `x${speed} 下不应超出 ${expected} 分钟`).toBeLessThanOrEqual(expected);
      expect(clock.totalMinutes, "累计分钟应等于起点加推进量").toBe(DEFAULT_START_MINUTE_OF_DAY + advanced);
    }
  });

  it("setSpeed 只接受合法档位并派发 speed-changed", () => {
    const clock = new SimulationClock();
    const changes: { previous: number; speed: number }[] = [];
    const off = clock.on("speed-changed", (payload) => {
      changes.push({ previous: payload.previous, speed: payload.speed });
    });
    clock.setSpeed(5);
    expect(clock.speed, "合法档位应生效").toBe(5);
    expect(changes, "事件应带上前后速度").toEqual([{ previous: 1, speed: 5 }]);
    clock.setSpeed(5);
    expect(changes, "同档位重复设置不再派发事件").toHaveLength(1);
    clock.setSpeed(7 as unknown as (typeof CLOCK_SPEEDS)[number]);
    expect(clock.speed, "非档位倍速被忽略").toBe(5);
    off();
    clock.setSpeed(10);
    expect(changes, "取消订阅后不再收到事件").toHaveLength(1);
    expect(clock.speed).toBe(10);
  });

  it("realtime 双向跟随墙钟，暂停与速度不冻结它", () => {
    let now = Date.UTC(2026, 0, 1, 16, 30, 0);
    const settings = { ...DEFAULT_CLOCK_SETTINGS, mode: "realtime" as const, timeZone: "bianjing" as const };
    const clock = new SimulationClock({ settings, now: () => now });
    const expected = Math.floor(totalMinutesForWallClock(new Date(now), settings));
    expect(clock.syncToWallClock(), "进入实时模式先对齐当前墙钟").toBe(expected - DEFAULT_START_MINUTE_OF_DAY);
    expect(clock.totalMinutes).toBe(expected);

    const days: number[] = [];
    clock.on("day-changed", ({ time }) => days.push(time.day));
    now -= 60 * 60 * 1000;
    expect(clock.advanceRealMs(1000), "墙钟往回走时返回负增量").toBe(-60);
    expect(clock.totalMinutes, "总分钟也应回退，而不是只前进").toBe(expected - 60);
    expect(days, "跨日回退也应通知日历").toHaveLength(1);

    clock.pause();
    now += 25 * 60 * 1000;
    expect(clock.advanceRealMs(1000), "实时模式暂停不冻结墙钟").toBe(25);
    expect(clock.totalMinutes).toBe(expected - 35);
    clock.setSpeed(60);
    now += 10 * 60 * 1000;
    expect(clock.advanceRealMs(1000), "实时模式不受倍速影响").toBe(10);
  });

  it("startTotalMinutes 直接开在之后的某一天", () => {
    const start = 14 * MINUTES_PER_DAY + 17 * 60 + 30;
    const clock = new SimulationClock({ startTotalMinutes: start });
    const day = calendarDateFor(14);
    expect(clock.totalMinutes, "绝对分钟应原样落位").toBe(start);
    expect(clock.time.day).toBe(15);
    expect(clock.time.calendar?.gregorian, "第 15 天就是历书的第 15 日").toEqual(day.gregorian);
    expect(clock.time.calendar?.term, "第 15 天仍落在立春之内").toBe(day.term);
    clock.fastForward(60);
    expect(clock.time.calendar?.gregorian, "推进一小时还不换日").toEqual(day.gregorian);
    const clamped = new SimulationClock({ startTotalMinutes: -50 });
    expect(clamped.totalMinutes, "负值夹到 0").toBe(0);
  });
});
