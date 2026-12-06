# 34 · 模拟运行时（Simulation Runtime）

> 数据来源：`src/simulation/clock/`、`src/simulation/runtime/`、`src/simulation/simulation-context.ts`、`src/simulation/initialize-town-simulation.ts`、`src/simulation/population-world.ts`、`src/render/store/useSimulationStore.ts`。行号为当前工作区实测。
>
> 范围：阶段 3 的单线程运行时、快照契约与装配生命周期。Worker、增量调度、时间跳跃下的行为追赶均未实现，见第 6 节。

## 1. 分层与职责

| 模块 | 行数 | 职责 | 由谁驱动 |
| --- | --- | --- | --- |
| `src/simulation/clock/simulation-clock.ts` | 145 | 时间的唯一来源：真实毫秒 → 模拟分钟；发出 `clock-tick` | `SimulationEngine.advanceRealMs` |
| `src/simulation/runtime/resident-scheduler.ts` | 83 | 日程 → 分钟索引，回答「这一分钟谁有段起点」 | 引擎构造时建一次 |
| `src/simulation/runtime/activity-resolver.ts` | 55 | 纯函数：分钟 + 日程 → `ResolvedActivity` | `ResidentScheduler.stateAt` |
| `src/simulation/runtime/simulation-engine.ts` | 174 | 持有当前状态；订阅 `clock-tick`；产出快照与单查 | runner / UI store |
| `src/simulation/runtime/simulation-runner.ts` | 78 | `requestAnimationFrame` 循环 + 250ms 节流发布 | 浏览器帧 |
| `src/simulation/runtime/simulation-snapshot.ts` | 222 | 纯投影：状态 + 世界 → DTO，无内部状态 | 引擎的 4 个查询入口 |
| `src/simulation/runtime/simulation-snapshot-types.ts` | 104 | 快照 DTO 契约，UI 只依赖这里 | — |
| `src/simulation/simulation-context.ts` | 40 | world 的只读索引视图（Map），不复制业务数据 | 装配时一次 |
| `src/simulation/initialize-town-simulation.ts` | 27 | 装配入口：world → context → engine → runner | `useSimulationStore.attach` |

一句话分界：**时钟只报时，调度器只索引，解析器只算单人当刻，引擎持有状态，runner 只负责节拍与发布**。快照层不持有任何可变状态，所以同一分钟问两次得到同一份结果。

时间本身的语义（暂停 ≠ 时钟冻结、快进的事件坍缩）已在 `docs/design/30-city-time-engine.md` 写透，本文只写状态与快照这一侧。

### 1.1 一帧的时间流

1. `SimulationRunner.start` 起一个 `requestAnimationFrame` 循环，每帧算 `elapsed` 并调 `engine.advanceRealMs(elapsed)`（`simulation-runner.ts:39-51`，第 47 行）。
2. `SimulationEngine.advanceRealMs` 把增量交给时钟；若本次推进量 > 0 且未暂停，随后调用 `syncAll`（`simulation-engine.ts:74-78`）。
3. `SimulationClock.advanceRealMs` 用 `msPerMinute = 1000 / speed`（`simulation-clock.ts:98-110`，第 102 行）累加；每凑满一分钟就前进整整一分钟并发出 `clock-tick`。运行时并不裁剪单帧增量——`MAX_FRAME_DELTA_MS = 250` 属于阶段 1 的 `ClockController`（`clock/clock-controller.ts:35`），引擎路径不经过它。
4. 引擎在构造时订阅 `clock-tick`（`simulation-engine.ts:41-48`，第 47 行），回调 `applyMinute` 只重算「这一分钟有段起点」的居民（`simulation-engine.ts:97-105`）。
5. `SimulationRunner.notifyIfDue` 每 250ms 调一次 `engine.snapshot()` 并推给 store（`simulation-runner.ts:72-77`）；`subscribe` 会先立即推一次（`66-70`）。

因此正常推进有两级写入：分钟边界上的增量重算（步骤 4），和每帧推进后的全量兜底（步骤 2）。两者都调用同一个纯解析函数，重复执行不会产生不同结果。

### 1.2 暂停与倍速

| 操作 | 时钟侧 | 状态侧 | 代码 |
| --- | --- | --- | --- |
| 暂停 | `pause()` 置 `paused`，`advanceRealMs` 返回 0；这是 UI 暂停的唯一入口 | 帧循环不再推进，快照停在上一分钟；但 `stepMinutes` / `fastForward` 不看 `paused` | `simulation-clock.ts:74-78,98-110`；`simulation-engine.ts:62-72`；完整语义见 `docs/design/30-city-time-engine.md` |
| 继续 | `resume()` 清 `paused` | 下一帧起重新推进 | 同上 |
| 六档倍速 | `setSpeed` 只接受 `CLOCK_SPEEDS` 中的档位 | 下一分钟起按新速度折算 | `simulation-clock.ts:86-92`；`clock-types.ts:17` |
| 快进 | `fastForward` 一次跳跃到目标分钟，只发到达边界的 `clock-tick`（必要时 `hour-changed`/`day-changed`），**不逐分钟发** | 引擎在跳跃后再 `syncAll` | `simulation-clock.ts:119-128`；`simulation-engine.ts:80-85` |

UI 目前没有快进按钮：`useSimulationStore.fastForward` 已实现（`useSimulationStore.ts:62-67`）但无调用方。

## 2. 快照契约

### 2.1 `TownSimulationSnapshot`

| 字段 | 类型 | 口径 / 来源 |
| --- | --- | --- |
| `time` | `SimulationTime` | 时钟快照：`day`（从 1 起）、`hour`、`minute`、`minuteOfDay`、`totalMinutes`（`clock-types.ts:2-10`） |
| `population` | `number` | 居民总数 |
| `households` | `number` | 户数 |
| `employed` | `number` | 排除 `NON_WORKING`（child / elder / homemaker / unemployed）后的人数（`simulation-snapshot.ts:212,222`） |
| `activityCounts` | `Record<ActivityType, number>` | 15 个键齐全，缺省为 0（`40-46`），逐人累加（`200-201`） |
| `workingResidents` | `number` | `working`、`selling`、`crafting`、`transporting_goods` 之和（`202-204`） |
| `restingResidents` | `number` | `resting` + `sleeping`（`205`） |
| `pendingTravelResidents` | `number` | `travelState === "pending-navigation"` 的人数（`206`） |
| `businessStats` | `BusinessSnapshot[]` | 每家商业一条，按名称排序（`140-166`） |
| `selectedResident` | `ResidentSnapshot?` | 仅当调用方把选中 id 传进 `snapshot()` 才填（`simulation-engine.ts:111-113`） |

实测：汴京默认配置 06:10 时 `activityCounts` 为 sleeping 43 / working 35 / waking 17 / eating 5，`pendingTravelResidents` 28。

### 2.2 `ResidentSnapshot` 与单查接口

| 分组 | 字段 | 说明 |
| --- | --- | --- |
| 身份 | `id` `name` `age` `lifeStage` `occupationId?` `occupationName` | 姓名、年龄分段、职业名（`simulation-snapshot-types.ts:25-51`） |
| 住址 | `householdId` `householdName` `homeBuildingId` `homeLabel` | 户名来自户生成：`<姓>家` |
| 工作 | `workplaceId?` `workplaceLabel?` | `workplaceId` 是工位 id（`wp-<建筑 id>`），不是地点 id |
| 当前 | `currentActivity`(+Label) `currentLocationId`(+Label) `destinationLocationId`(+Label) `travelState` | 当前活动与计划位置 |
| 下一项 | `nextActivity`(+Label) `nextActivityMinute` `nextActivityClock` | 由 `nextEntry` 得出 |
| 日程 | `schedule: ResidentScheduleLine[]` | 每一段含 `active` 标记（`simulation-snapshot.ts:54,89`） |
| 家人 | `family: ResidentFamilyLine[]` | 优先用 `relations`，没有就退回 `household.members` 去掉自己（`95-115`） |

单查接口 `SimulationEngine.residentSnapshot(id)`（`simulation-engine.ts:115-117`）存在的理由有三条，都能在代码里指到：

- runner 发布的是 `engine.snapshot()`，不带选中居民（`simulation-runner.ts:60-64`），所以快照里的 `selectedResident` 通常为空。
- store 的 `refresh` 会把 `selectedResidentId` 传进去（`useSimulationStore.ts:68-75`，第 72 行），但那只覆盖「选中后立即刷新」这一条路径。
- 详情面板不等 250ms 节流：用 `useMemo` 直接调 `residentSnapshot(selectedId)`，依赖 `[selectedId, snapshotMinute]`（`src/ui/panels/ResidentDetailPanel.tsx:41-44`，注释 39-40）。这样选中的人与时钟同帧，代价是绕开了 store 的单一数据源。

一个已知的标签回落：`workplaceLabel` 用 `locationLabel(locations, resident.workplaceId)` 求值（`simulation-snapshot.ts:68`），而 `wp-...` 不在 `locations.byId` 里，所以拿到的就是原始 id；UI 只能改用 `businessStats` 反查店名（`ResidentDetailPanel.tsx:80-84`）。

### 2.3 其它 DTO 与统计口径

`BusinessSnapshot`（`simulation-snapshot-types.ts:53-65`）字段：`id`、`name`、`buildingId`、`type`、`status`、`statusLabel`、`staffCount`、`onDutyCount`、`ownerNames`、`openMinute`、`closeMinute`。`BuildingActivityStats`（`67-76`）字段：`buildingId`、`plannedPeople`、`staffCount`、`onDutyCount`、`nextActivityMinute?`、`occupied`、`residentIds`。

| 指标 | 算法 | 代码 | 取舍 |
| --- | --- | --- | --- |
| `workingResidents` | 含 `transporting_goods` | `simulation-snapshot.ts:202-204` | 运货的人算在「在外劳作」里 |
| `onDutyCount` | 只算 `working`/`selling`/`crafting` | `145-148`、`175-178` | 运货的人不算「在岗」，所以两个数会差 |
| `plannedPeople` | `max(目的地是本建筑的人数, 该户人口)` | `186`（`171-174`、`183`） | 住宅没有员工/目的地，用 `householdSize` 补 |
| `occupied` | `planned > 0` 或 `staffIds > 0` 或有住户 | `190` | 「有人」是计划口径，不是空间在场 |
| `nextActivityMinute` | 取该建筑相关居民 `nextActivityTime` 的最小值 | `179-182` | 空建筑为 `undefined` |

## 3. 初始化与生命周期

### 3.1 生成顺序（`buildPopulationWorld`，`population-world.ts:53-109`）

| 步骤 | 代码 | 产出 | 汴京实测 |
| --- | --- | --- | --- |
| 1. 人口种子 | `:54` | `${town.seed}:population` | `little-town-001:population` |
| 2. 户与居民 | `55-59` | `generateHouseholds`（`household-generator.ts:75-138`） | 24 户 / 100 人（儿童 43、成年 50、老年 7） |
| 3. 商业 | `61` | `generateBusinesses`（`occupation-generator.ts:61-152`） | 38 家 |
| 4. 工位与排班 | `62-67` | `assignWorkplaces`（`workplace-assignment.ts:43-138`） | 15 个工作点、125 岗、45 人就业、80 空岗 |
| 5. 回填东家/雇工 | `70-75` | `business.ownerIds` / `employeeIds` | — |
| 6. 地点索引 | `77` | `buildLocationIndex` | — |
| 7. 日程 | `78-83` | `generateSchedules` | 每人一份、每人 0 违规 |
| 8. 营业时间 | `84` | `alignOpeningHours`（**在日程之后**） | 由排班反推 |
| 9. 校验 | `85` | `validateSchedules` → `scheduleIssues` | 0 |
| 10. 初始状态 | `87-94` | `resolveActivity` 逐人算一次 `runtimeStates` | 起始 06:00 |

之后是 `initializeTownSimulation`（`initialize-town-simulation.ts:19-27`）：`createSimulationContext`（`simulation-context.ts:27-39`）把 world 索引进 Map，`new SimulationEngine({ startMinuteOfDay })` 建时钟与调度器，`new SimulationRunner` 建节拍器。`startMinuteOfDay` 由调用方给，store 传 `DEFAULT_START_MINUTE_OF_DAY`（即 6×60，`clock-types.ts:21`；`useSimulationStore.ts:90`）。

注意 `world.runtimeStates` 只是初始快照，引擎自己维护 `states` Map（`simulation-engine.ts:35-39`），不回写 world。

### 3.2 attach / dispose

| 时机 | 行为 | 代码 |
| --- | --- | --- |
| 模块加载 | `attach(useTownStore.getState().world)` 启动一次 | `useSimulationStore.ts:120` |
| world 变化 | 订阅 world 并重新 attach | `useSimulationStore.ts:121` |
| 同一 world 引用 | 直接返回，不重建 | `82` |
| 换世界 | 旧实例 `runner.stop()` + `engine.dispose()`，再新建 | `84-90` |
| 订阅 | `runner.subscribe` 立即推一次，之后每次发布推 snapshot/rows/paused/speed | `92-99` |
| 启动 | `runner.start()` | `100` |
| 装配异常 | 写入 `error`，界面显示错误条 | `110-116` |
| 引擎销毁 | 退订 `clock-tick` 并暂停时钟 | `simulation-engine.ts:151-154` |
| 运行器停止 | 取消 `requestAnimationFrame` | `simulation-runner.ts:53-58` |

重建粒度是「整份模拟」：换 seed 或风格会重建全部居民与日程，不做增量迁移。这是阶段 3 的明确取舍——人口只有 100 量级，重建比迁移便宜。

## 4. 确定性与纯度

### 4.1 seed 命名空间

| 命名空间（拼接在 `town.seed` 后） | 使用处 |
| --- | --- |
| `:population` | `population-world.ts:54`（人口总根，传给下面各层） |
| `:household:`、`:head-age:`、`:spouse-delta:`、`:child-age:`、`:grown-age:`、`:elder-age:`、`:parent-age:`、`:household-size:` | `household-generator.ts:51-67,90` |
| `:resident:`、`:resident-tags:` | `resident-generator.ts:24,28` |
| `:resident-name:` | `resident-names.ts:34` |
| `:hiring-order`、`:homemaker` | `workplace-assignment.ts:54,47` |
| `:schedule:`、`:variation:` | `schedule-generator.ts:78,102` |

没有独立的 `occupation` 命名空间：职业是确定性查表（`occupation-definitions.ts:28-57`），不需要随机。任务书里列的「occupation」命名空间在代码中不存在。

### 4.2 层间纯度

- `src/simulation` 下 grep `from "react"`、`from "three"`、`@react-three` **0 命中**，符合 AGENTS.md「Simulation 不依赖 Render」。
- 同一目录 grep `Math.random`、`Date.now`、`window.`、`document.` **0 命中**；唯一的时间源是 runner 注入的 `now`，默认 `() => performance.now()`（`simulation-runner.ts:31`），可以替换成假时钟做测试。
- 生成器统一从 `core/random` 取 `seededRandom` / `seededInt`（例如 `household-generator.ts:1`），配合上一节的命名空间，同 seed 同配置可复现。
- world 保持 JSON 可序列化，Map 只在 context 里按需重建（`simulation-context.ts:10-13,27-39`）。

## 5. 性能边界

- 人口 100 时，全量重算被注释为「cheap at this population size」（`simulation-engine.ts:87-94`）。
- 分钟边界索引在调度器构造时一次性建好（`resident-scheduler.ts:24-39`），正常推进只碰有段起点的居民（`simulation-engine.ts:97-105`）。
- 快照发布 250ms 一次（`simulation-runner.ts:32,72-77`），即 UI 最多 4 次/秒；引擎内部仍按分钟演化，不随帧率漂移。
- 未做对象池与增量快照：每次发布都新建 DTO 数组（`simulation-snapshot.ts:195-220`）。这是阶段 3 的已知余量，人口上千时需要重新评估。

## 6. 未实现 / 留待阶段 4

| 项目 | 当前状态 | 证据 |
| --- | --- | --- |
| 多线程 / Worker | 无。所有计算在 rAF 回调里同步完成 | `simulation-runner.ts:39-51` |
| 增量调度 | `ResidentScheduler.eventsBetween` 已写好并有单测，但运行时没有消费事件流的调度循环 | `resident-scheduler.ts:57-77`；`tests/simulation/runtime/resident-scheduler.test.ts:60-86` |
| 时间跳跃下的行为追赶 | `fastForward` 只发到达边界的 tick，中间分钟不演化；依赖逐分钟累积的逻辑会被跳过 | `simulation-clock.ts:119-128` |
| 导航请求消费 | `navigationRequests` 只被集成测试断言过，没有运行时消费方 | `simulation-engine.ts:137-145`；`tests/simulation/runtime/simulation-integration.test.ts:145` |
| 模拟状态持久化 / 回放 | 无。状态只活在引擎实例里 | `simulation-engine.ts:35-39` |
| 快照差量（只推变化） | 无，每次全量 | `simulation-runner.ts:60-64` |
| 多实例 / 后台模拟 | 无，同一时刻只有一个 `TownSimulation` | `useSimulationStore.ts:78-79` |

## 7. 测试与验收

- 运行时相关单测：`tests/simulation/runtime/resident-scheduler.test.ts`、`simulation-integration.test.ts`；整个 `tests/simulation` 13 个文件 / 96 个用例（阶段 3 验收数据）。
- 全量：33 个文件 / 242 个用例全过，`npm run typecheck` 0 错误，`npm run build` 4.61s（`dist/assets/index-C_Rr7ZmD.js` 1,123.32 kB，gzip 316.64 kB；CSS 11.23 kB）。
- 起始 06:00、六档倍速与暂停的交互截图：`docs/screenshots/stage-3/ui-clock.png`、`ui-speed60.png`、`ui-paused.png`。
