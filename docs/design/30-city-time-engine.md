# 30 · 城市时间引擎

> 阶段 3 · 代码入口：`src/simulation/clock/`、`src/simulation/runtime/`、`src/render/store/useSimulationStore.ts`
> 验证：`npm run test -- --run` 33 个测试文件 / 242 个用例全过；其中 `tests/simulation` 13 个文件 / 96 个用例
> 截图：`docs/screenshots/stage-3/ui-clock.png`、`ui-speed60.png`、`ui-paused.png`、`ui-bianjing-clock.png`（均 1600×900）

## 1. 为什么时间是一个独立 Core 模块

`SimulationClock` 只 import `src/core/events` 的 `Emitter`（`src/simulation/clock/simulation-clock.ts:1`），不引用 three / React / DOM，可以在 Node 里单独跑测试，满足 AGENTS.md「Core 不依赖 UI / Render / DOM」。

把它独立出来是为了解决三件事：

| 问题 | 做法 | 证据 |
| --- | --- | --- |
| 谁定义"现在几点" | 只有一个整数分钟计数器 `_totalMinutes`，其余字段都是派生的 | `src/simulation/clock/simulation-clock.ts:33-37`、`src/simulation/clock/clock-types.ts:32-42` |
| 谁决定"推进多少" | 时钟只把真实毫秒换成模拟分钟，帧循环由 runner 提供 | `src/simulation/clock/simulation-clock.ts:98-110`、`src/simulation/runtime/simulation-runner.ts:39-51` |
| 快进与实时推进如何一致 | 两者都改写 `_totalMinutes`，事件统一由 `emitTick` 发出 | `src/simulation/clock/simulation-clock.ts:104-108`、`src/simulation/clock/simulation-clock.ts:119-128` |

时钟不知道居民、家庭、日程；这些由 `SimulationEngine` 在构造时挂到 `clock-tick` 上（`src/simulation/runtime/simulation-engine.ts:43-47`）。时钟也不知道渲染：`src/render` 没有 import `src/simulation`。

## 2. 数据契约

### 2.1 `SimulationTime`

| 字段 | 类型 | 含义 | 不变式 |
| --- | --- | --- | --- |
| `day` | `number` | 第几天，1 基 | `floor(totalMinutes / 1440) + 1` |
| `hour` | `number` | 小时 | `0..23` |
| `minute` | `number` | 分钟 | `0..59` |
| `minuteOfDay` | `number` | 当日分钟 | `0..1439` |
| `totalMinutes` | `number` | 第 1 天 00:00 起的绝对分钟 | 单调不减 |

定义在 `src/simulation/clock/clock-types.ts:2-10`；`toSimulationTime` 负责全部换算（`src/simulation/clock/clock-types.ts:32-42`）。

### 2.2 常量

| 常量 | 值 | 位置 | 作用 |
| --- | --- | --- | --- |
| `MINUTES_PER_DAY` | `1440` | `src/simulation/clock/clock-types.ts:12-14` | 跨日取模 |
| `CLOCK_SPEEDS` | `[1, 2, 5, 10, 30, 60]` | `src/simulation/clock/clock-types.ts:17-18` | `ClockSpeed` 由该数组推导，UI 六档与时钟校验同源 |
| `DEFAULT_START_MINUTE_OF_DAY` | `360`（06:00） | `src/simulation/clock/clock-types.ts:21` | 开局时刻 |
| `MAX_FRAME_DELTA_MS` | `250` | `src/simulation/clock/clock-types.ts:24` | 单帧增量上限，只有 `ClockController` 用（见 §6） |

`clampMinuteOfDay` 对非有限数回落到 360，再 `floor` 并夹到 `0..1439`（`src/simulation/clock/clock-types.ts:26-29`）；`toSimulationTime` 对负数夹 0（`src/simulation/clock/clock-types.ts:32-42`）。因此时钟不存在负时间，也不存在半分钟。

## 3. 五条不变式

| 不变式 | 实现 | 后果 |
| --- | --- | --- |
| 只以整分钟前进 | `stepMinutes` 先 `Math.floor` 再 `Math.max(0, …)`（`src/simulation/clock/simulation-clock.ts:113-116`） | 内部没有秒，事件粒度就是分钟 |
| 单调不减 | 三条入口都拒绝负增量（`src/simulation/clock/simulation-clock.ts:101`、`:113-116`、`:120`） | 没有回拨 API，"撤销"只能换新实例 |
| 跨日靠取模 | `safe % 1440` 与 `floor / 1440 + 1`（`src/simulation/clock/clock-types.ts:32-42`） | 不单独维护 day 计数器 |
| 每个模拟分钟一次 `clock-tick` | `stepOneMinute` → `emitTick`（`src/simulation/clock/simulation-clock.ts:134-144`） | 除 `fastForward` 的事件坍缩，见 §4.1 |
| 暂停只冻结真实时间推进 | `advanceRealMs` 在 `_paused` 时返回 0（`src/simulation/clock/simulation-clock.ts:99`） | `stepMinutes` / `fastForward` 在暂停中仍推进 |

最后一条是这块最容易误读的边界：**暂停 ≠ 时钟冻结**。暂停只是把"真实毫秒"这条入口关上（`src/simulation/clock/simulation-clock.ts:98-110`），而 `stepMinutes`（`src/simulation/clock/simulation-clock.ts:113-116`）与 `fastForward`（`src/simulation/clock/simulation-clock.ts:119-128`）根本不看 `_paused`。

## 4. 事件模型

事件类型在 `src/simulation/clock/clock-events.ts:3-28`，`on()` 返回退订函数（`src/simulation/clock/simulation-clock.ts:69-72`）。

| 事件 | 载荷 | 触发条件 | 位置 |
| --- | --- | --- | --- |
| `clock-tick` | `{ time }` | 每个模拟分钟 | `src/simulation/clock/simulation-clock.ts:140-144` |
| `hour-changed` | `{ time }` | `minuteOfDay % 60 === 0` | `src/simulation/clock/simulation-clock.ts:142` |
| `day-changed` | `{ time }` | `minuteOfDay === 0` | `src/simulation/clock/simulation-clock.ts:143` |
| `paused` | 无 | `pause()` 且当前未暂停（幂等） | `src/simulation/clock/simulation-clock.ts:74-78` |
| `resumed` | 无 | `resume()` 且当前已暂停 | `src/simulation/clock/simulation-clock.ts:80-84` |
| `speed-changed` | `{ time, previous, speed }` | `setSpeed()` 档位合法且与当前不同 | `src/simulation/clock/simulation-clock.ts:86-92` |

当日事件与跨日事件的差别只落在 `day-changed`：它是唯一带"日期翻页"语义的事件，其余事件只描述到达时刻。`setSpeed` 会先用 `CLOCK_SPEEDS.includes` 校验（`src/simulation/clock/simulation-clock.ts:86-92`），所以非法倍速进不来。

### 4.1 快进的事件坍缩

`fastForward(minutes)` 不是循环调用 `stepMinutes`，而是一次性加满再补发事件（`src/simulation/clock/simulation-clock.ts:119-128`）：

```ts
_totalMinutes += count;                                  // :122
this.events.emit("clock-tick", { time: this.time });     // :124
this.events.emit("hour-changed", { time: this.time });   // :125
if (this.time.minuteOfDay < count % 1440) {              // :126
  this.events.emit("day-changed", { time: this.time });
}
```

| 调用 | `clock-tick` | `hour-changed` | `day-changed` |
| --- | --- | --- | --- |
| `stepMinutes(1)` | 1 次 | 仅整点 | 仅 00:00 |
| `fastForward(90)`，06:00 → 07:30 | 1 次 | 1 次（07:30 不是整点也发） | 不发 |
| `fastForward(1440)`，06:00 → 次日 06:00 | 1 次 | 1 次 | **不发**（`count % 1440 = 0`，`360 < 0` 为假） |
| `fastForward(1500)`，06:00 → 次日 07:00 | 1 次 | 1 次 | **不发**（余数 60，`420 < 60` 为假） |

后两行是按 `src/simulation/clock/simulation-clock.ts:126` 的判定式推出来的真实缺口：判定只用 `count` 对 1440 的余数，整天部分被丢掉，所以"跨了整天"的快进不会产生 `day-changed`，跨多日最多也只报一次。`hour-changed` 同理不代表整点，只代表"到达时补一次"。

## 5. 调用面

| 方法 | 签名 | 返回 | 暂停中 | 事件 | 位置 |
| --- | --- | --- | --- | --- | --- |
| `advanceRealMs` | `(elapsedMs: number): number` | 本次推进的整分钟数 | 返回 `0` | 每推进一分钟一次 | `src/simulation/clock/simulation-clock.ts:98-110` |
| `stepMinutes` | `(minutes: number): void` | — | 仍推进 | 每分钟一次 | `src/simulation/clock/simulation-clock.ts:113-116` |
| `fastForward` | `(minutes: number): SimulationTime` | 到达时刻 | 仍推进 | 最多 3 次，见 §4.1 | `src/simulation/clock/simulation-clock.ts:119-128` |

同一动作在引擎层换了返回类型，这是刻意的：

| 层 | 方法 | 返回 | 位置 | 原因 |
| --- | --- | --- | --- | --- |
| `SimulationClock` | `fastForward` | `SimulationTime` | `src/simulation/clock/simulation-clock.ts:119-128` | 时钟的调用者要的是"到了几点" |
| `SimulationEngine` | `fastForward` | `number`（推进分钟数） | `src/simulation/runtime/simulation-engine.ts:80-85` | 引擎要在跳跃后 `syncAll`，并把"跳了多久"交给调用方；内部先记 `before = clock.totalMinutes` 再相减 |
| `SimulationEngine` | `advanceRealMs` | `number` | `src/simulation/runtime/simulation-engine.ts:74-78` | runner 丢弃返回值（`src/simulation/runtime/simulation-runner.ts:47`），只有测试读它 |
| `useSimulationStore` | `fastForward` | `void` | `src/render/store/useSimulationStore.ts:62-67` | 调引擎后只做 `refresh()`，UI 不展示推进量 |

### 5.1 已接与未接的按钮

| 能力 | 时钟 | 引擎 | Store | UI |
| --- | --- | --- | --- | --- |
| 暂停 / 继续 | `pause` / `resume`（`src/simulation/clock/simulation-clock.ts:74-84`） | `pause` / `resume`（`src/simulation/runtime/simulation-engine.ts:62-68`） | `setPaused` / `togglePause` | `src/ui/panels/SimulationClockPanel.tsx:32-38` 按钮 |
| 倍速 | `setSpeed`（`src/simulation/clock/simulation-clock.ts:86-92`） | `setSpeed`（`src/simulation/runtime/simulation-engine.ts:70-72`） | `setSpeed` | `src/ui/panels/SimulationClockPanel.tsx:39-50` 六档 |
| 快进 | `fastForward`（`src/simulation/clock/simulation-clock.ts:119-128`） | `fastForward`（`src/simulation/runtime/simulation-engine.ts:80-85`） | `fastForward`（`src/render/store/useSimulationStore.ts:62-67`） | 无组件调用（grep 仅 store 内定义） |
| 单步 | `stepMinutes`（`src/simulation/clock/simulation-clock.ts:113-116`） | 无转发 | 无 | 无 |

也就是说：**单步**只存在于时钟层，**快进**存在到 Store 层但没有按钮，UI 只有暂停与倍速。`ClockController`（封装 rAF 与 `MAX_FRAME_DELTA_MS`）同样没有被应用接线，`src` 内只有定义与测试，运行路径走的是 `SimulationRunner`。

## 6. 渲染层如何消费时间

| 层 | 位置 | 行为 |
| --- | --- | --- |
| 装配 | `src/simulation/initialize-town-simulation.ts:19-26` | `buildPopulationWorld` → `createSimulationContext` → `new SimulationEngine(startMinuteOfDay)` → `new SimulationRunner` |
| 时钟 → 模拟 | `src/simulation/runtime/simulation-engine.ts:43-47` | 构造时 `clock.on("clock-tick", applyMinute)`；`applyMinute` 只刷新分钟边界上换活动的居民（`src/simulation/runtime/simulation-engine.ts:97-105`） |
| 帧循环 | `src/simulation/runtime/simulation-runner.ts:39-51` | rAF 自递归；`elapsed = Math.max(0, now - prev)`（`src/simulation/runtime/simulation-runner.ts:46`）；`engine.advanceRealMs(elapsed)`（`src/simulation/runtime/simulation-runner.ts:47`） |
| 节流 | `src/simulation/runtime/simulation-runner.ts:72-77` | 距上次推送不足 `snapshotIntervalMs`（默认 250，`src/simulation/runtime/simulation-runner.ts:8-9`、`:32`）直接返回 |
| 订阅 | `src/simulation/runtime/simulation-runner.ts:66-70` | 注册时立刻回调一次当前快照，返回退订函数 |
| 状态镜像 | `src/render/store/useSimulationStore.ts:81-117` | `attach(world)`：先停旧 runner、`dispose` 引擎，再 `initializeTownSimulation`（`src/render/store/useSimulationStore.ts:90`）、`subscribe` 写 `snapshot/rows/paused/speed`（`src/render/store/useSimulationStore.ts:92-99`）、`start`（`src/render/store/useSimulationStore.ts:100`） |
| 面板 | `src/ui/panels/SimulationClockPanel.tsx:11-57` | 读快照与 `paused/speed/error`（`src/ui/panels/SimulationClockPanel.tsx:12-17`）；未启动时显示"模拟未启动"（`src/ui/panels/SimulationClockPanel.tsx:19-21`）；`DAY` + `HH:MM`（`src/ui/panels/SimulationClockPanel.tsx:28-31`）；暂停键（`src/ui/panels/SimulationClockPanel.tsx:32-38`）；六档倍速（`src/ui/panels/SimulationClockPanel.tsx:39-50`）；进度条 `minuteOfDay / 1440 * 100`（`src/ui/panels/SimulationClockPanel.tsx:23-24`、`:51-54`） |

一帧的实际路径只有五步：rAF 回调 → 算 `elapsed` → `engine.advanceRealMs` → 时钟按累加器补足整分钟并逐分钟发 `clock-tick` → 引擎刷新边界居民；快照在 250ms 节流内最多推一次。

`SimulationRunner` 没有对单帧 delta 设上限（`src/simulation/runtime/simulation-runner.ts:46`），`MAX_FRAME_DELTA_MS` 的保护只存在于未被接线的 `ClockController`（`src/simulation/clock/clock-controller.ts:68`）。标签页挂起后恢复的首帧 delta 可以很大，`advanceRealMs` 会一次性补足对应分钟（`src/simulation/clock/simulation-clock.ts:100-108`）——时间不会算错，但会集中补播一批 `clock-tick`。

## 7. 实测

| 观测 | 值 | 来源 |
| --- | --- | --- |
| 起始时刻 | 06:00（`DEFAULT_START_MINUTE_OF_DAY = 360`） | `src/simulation/clock/clock-types.ts:21` |
| 倍速档位 | 1 / 2 / 5 / 10 / 30 / 60，可暂停 | `src/simulation/clock/clock-types.ts:17-18`、`ui-speed60.png`、`ui-paused.png` |
| 06:10 活动分布 | 睡眠 43 / 当值 35 / 起居 17 / 用餐 5（合计 100）；另记待出行 28 | 阶段 3 验收实测 |
| 暂停表现 | 时钟停在原分钟，按钮切为"继续" | `ui-paused.png`、`src/ui/panels/SimulationClockPanel.tsx:32-38` |

## 8. 未实现 / 留待阶段 4

| 项 | 现状 | 证据 |
| --- | --- | --- |
| 天空与光照随时间变化 | 太阳 `DirectionalLight` 固定 `position(60, 90, 40)`、`intensity 2.4`，半球光固定，没有时间入参 | `src/render/scene/Lighting.tsx:24-42` |
| 渲染层每帧读时间 | `src` 下 `useFrame` 0 命中；场景组件只读 `world` 与图层 | `src/render/scene/TownScene.tsx:14-15`、`src/render/scene/BianjingScene.tsx:25` |
| `CityClock` 接线 | 阶段 2 占位，标 `@deprecated`，`src` 内无实例化，仅 `src/simulation/clock/index.ts` 导出与测试使用 | `src/simulation/clock/city-clock.ts:3-6`、`src/simulation/clock/city-clock.ts:17-21` |
| `ClockController` 接线 | 有定义与测试，应用未使用 | `src/simulation/clock/clock-controller.ts:63-73` |
| 单步按钮 | `stepMinutes` 只到时钟层 | `src/simulation/clock/simulation-clock.ts:113-116` |
| 快进按钮 | Store 有 `fastForward`，无组件调用 | `src/render/store/useSimulationStore.ts:62-67` |
| 日历 | 只有 `day` 计数，没有月 / 季节 / 节气 / 节假日 / 天气 | `src/simulation/clock/clock-types.ts:2-10` |
| 定时事件队列 | 只有同步 `Emitter`，没有"未来某分钟触发"的注册表 | `src/simulation/clock/clock-events.ts:21-28` |
| 存档 / 回放 / seek | `snapshot` 只读，没有写入或恢复入口 | `src/simulation/clock/simulation-clock.ts:130-132` |

## 9. 验收

| 项 | 结果 |
| --- | --- |
| 测试 | 33 个测试文件 / 242 个用例全过；`tests/simulation` 13 个文件 / 96 个用例 |
| 时间边界用例 | `tests/simulation/clock-boundaries.test.ts:50-147`（暂停 / 继续、倍速、分钟累加、快进事件、跨日取模、非法输入） |
| 类型检查 | `npm run typecheck` 0 错误 |
| 构建 | 4.61s；`dist/assets/index-C_Rr7ZmD.js` 1,123.32 kB（gzip 316.64 kB），CSS 11.23 kB |
| 截图 | 4 张时钟相关，均 1600×900（`docs/screenshots/stage-3/`） |

## 10. 阶段 4 补充：引擎层的时间累积

阶段 4 把行人挂在引擎上之后，「时间」多了一层调用者要求的粒度：行人系统按模拟分钟推进，而时钟只认整分钟。两处实现保证了它们不会各走各的。

- `SimulationClock.fastForward(minutes)`（`src/simulation/clock/simulation-clock.ts:119`）内部先 `Math.floor(minutes)`，请求 0.1 分钟等于请求 0 —— 这是时钟的既有契约，不改。
- `SimulationEngine.fastForward(minutes)`（`src/simulation/runtime/simulation-engine.ts:106`）因此持有 `private clockRemainder = 0;`（`:57-60`）：先 `this.clockRemainder += request`，取出整分钟交给时钟，余数留到下次；同时把**完整**（含小数）跨度累加进 `pedestrianMinute` 并交给 `pedestrianSource.advance(request, pedestrianMinute)`。
- 效果：连续 300 次 `fastForward(0.1)` 与一次 `fastForward(30)` 都让时钟前进 30 分钟、行人前进 30 模拟分钟，HUD、行人、快照三者同步。
- 场景跳转（`src/ui/controls/SceneControl.tsx`）与 `useSimulationStore.seekToMinute` 都走这条路径，所以「跳到 05:50」是真正的 30 分钟推进，而不是把时钟直接赋值。

**残留**：时钟没有 seek/回拨接口，`seekToMinute` 只能向前，因此从 06:00 跳到 345 分钟会落到次日 05:45（截图里出现 DAY 02 即为此）。
