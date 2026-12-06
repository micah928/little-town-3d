# 43 · 居民出行调度（Resident Travel Scheduling）

> 数据来源：`src/simulation/resident-travel/`（4 个文件）、`src/simulation/pedestrians/pedestrian-system.ts` 的计划侧（第 41–295 行）、`src/simulation/runtime/runtime-types.ts`、`src/simulation/runtime/activity-resolver.ts`、`src/simulation/schedules/`。行号为当前工作区实测。
>
> 范围：日程如何变成一次「几点出门、走哪条路」的计划，以及计划如何被释放给行人。逐帧位移、避让与到站见 `docs/design/44-pedestrian-movement.md`；时间语义见 `docs/design/30-city-time-engine.md`；模板逐段内容见 `docs/design/33-daily-schedules.md`；步行网络本身见 `docs/design/40-walk-network.md`。

## 1. 分层与职责

| 模块 | 行数 | 职责 | 被谁调用 |
| --- | --- | --- | --- |
| `resident-travel/travel-types.ts` | 43 | `TravelPlan` 契约；`wrapMinute` / `minutesUntil` / `travelMinutes` 纯函数 | 计划器、调度器、行人系统 |
| `resident-travel/travel-planner.ts` | 63 | 纯函数：起终点节点 → 路径 → 出发时刻 | `PedestrianSystem.planTrips`（`pedestrian-system.ts:102`、定义在 `213`） |
| `resident-travel/departure-scheduler.ts` | 53 | 每人一条待发计划；按分钟窗口释放 | `pedestrian-system.ts:276`、`281` |
| `resident-travel/navigation-dispatcher.ts` | 12 | 把计划交给行人 / 标记受阻 | `pedestrian-system.ts:286`、`250` |
| `pedestrians/pedestrian-system.ts` | 387 | 计划侧：节流、日程判定、统计（第 41–295 行） | `SimulationEngine.advance`（间接） |

一句话分界：**计划器只算「走多远、几点出门」，调度器只持有「还没出门的计划」，行人系统决定「此刻该不该为这个人排一次计划」**。三者都不写日程。

## 2. 输入侧：九个模板 → 具体日程 → RuntimeState

### 2.1 模板只在生成期存在

`SCHEDULE_TEMPLATES` 共 9 条（`src/simulation/schedules/schedule-templates.ts:24`）：`ordinary` 寻常居家（25）、`restaurant-owner` 酒楼经营（40）、`teahouse-owner` 茶坊经营（51）、`shop-assistant` 店铺伙计（62）、`carpenter` 工匠作息（74）、`boatman` 舟运作息（88）、`peddler` 行商作息（101）、`child` 孩童作息（113）、`child-elder` 长者作息（126）。

模板里的地点是抽象槽位（`home`/`workplace`/`market`…，`schedule-types.ts:4-12`），由 `generateSchedules` 一次绑定成真实 id：槽位解析在 `schedule-generator.ts:23-51`，每条失败链都落回自家住宅（第 31 行）；边界按 ±8 分钟抖动且保证 `MIN_BLOCK = 20`（`17`、`57-68`）；最终写出 `DailySchedule.entries`（`79-86`）。**运行时再也看不到模板**——计划侧只读绑定后的 `DailySchedule`。

### 2.2 TravelState 是「日程结论」，不是「人在路上」

`TravelState = "not-required" | "pending-navigation" | "arrived"`（`runtime-types.ts:4`），由 `resolveActivity` 按相邻两段是否同地点推导（`activity-resolver.ts:20-26`）：

| 情形 | travelState | currentLocationId |
| --- | --- | --- |
| 相邻段同地点，且该地点是自家 | `not-required` | 当前段地点 |
| 相邻段同地点，但不在家 | `arrived` | 当前段地点 |
| 相邻段不同地点 | `pending-navigation` | **上一段地点**（人还停在原处） |

`ResidentRuntimeState` 共 10 个字段（`runtime-types.ts:6-19`），其中 `currentLocationId` 的注释明确写着「planned, not simulated」（第 9 行）。`ResidentNavigationRequest`（`runtime-types.ts:22-27`）是阶段 3 预留的对外请求，引擎用 `navigationRequests()` 按居民 id 排序输出（`simulation-engine.ts:194-202`）。

### 2.3 关键实现事实：计划侧不读 travelState

`planTrips` 决定「要不要给这个人排计划」时读两样东西：行人的 `runtime.navigationState`（`pedestrian-system.ts:213-214`，只放过 `idle/arrived/blocked`）和自己查到的 `DailySchedule`（第 226-227 行）。它**从不**读 `ResidentRuntimeState.travelState`——全仓 grep 该字段只命中 `runtime/` 与快照层，行人目录零命中。

计划侧不读它，读它的是**快照侧**：引擎状态本身仍是阶段 3 的推导值，对外输出前由 `reconcileState`（`src/simulation/runtime/simulation-snapshot.ts:47-76`）折叠行人运行时：

| 行人 `navigationState` | 折叠后的 `travelState` | `currentLocationId` | `destinationLocationId` |
| --- | --- | --- | --- |
| `moving` / `requested` / `planning` | `pending-navigation` | 运行时当前位置（缺省沿用日程值） | 运行时目的地 |
| `arrived` 且位置已到目的地 | `arrived` | 运行时当前位置 | 不变 |
| `arrived` 但日程还没换段 | 保持原值 | 运行时当前位置 | 不变 |

`ResidentSnapshot` / `ResidentListRow` / `pendingTravelResidents` 都走这一条折叠路径（`simulation-snapshot.ts:110`、`:169`、`:236-243`），所以面板上的「目标地点 / 出行状态」与身体位置一致；真实在走人数仍以 `summary().moving`（`pedestrian-system.ts:141-144`）为准，二者口径不同但不再矛盾。

## 3. planTravel：由路线距离反推出发时刻

### 3.1 输入与输出

`TravelPlanInput`（`travel-planner.ts:7-20`）：`residentId` / `fromLocationId` / `toLocationId` / `fromNodeId` / `toNodeId` / `activity` / `targetMinuteOfDay` / `nowMinuteOfDay` / `speed`（米每秒）。

返回 `TravelPlanResult`（`travel-types.ts:28`）：成功为 `plan: TravelPlan`（`travel-types.ts:5-18`，含 `targetMinuteOfDay`、`departureMinuteOfDay`、`travelSeconds`、`path`、`late`）；失败只有 `reason`（`unknown-start` / `unknown-target` / `no-path` / `unreachable`，`pathfinding-types.ts:43-47`），不带路径（`travel-planner.ts:29-37`）。

### 3.2 出发时刻公式

```
minutes   = travelMinutes(path.estimatedTravelSeconds) = estimatedTravelSeconds / 60
departure = wrapMinute(targetMinuteOfDay - minutes)
```

实现在 `travel-planner.ts:46-47`；`travelMinutes` 是 `seconds / 60`（`travel-types.ts:30-32`），`wrapMinute` 归一到 `[0, 1440)`（`travel-types.ts:35-38`）。而 `estimatedTravelSeconds = totalDistance / speed`（`route-builder.ts:24,28-31`），所以出发时刻完全由**真实折线长度**决定，日程里没有任何「提前量」字段。

实测样例：`bldg-0018` → `bldg-0000`（跨虹桥 286.5 m）在 1.2 m/s 下为 238.75 s ≈ 3.98 分钟；目标 08:00 则出发分钟为 `wrapMinute(480 - 3.98) = 476.02`（07:56）。同一路径在 0.05 m/s 的极端速度下会算出负分钟并被搬回前一天晚间（测试 `tests/navigation/travel-planner.test.ts:63-72` 断言结果落在 `[0,1440)` 且 > 1200）。

### 3.3 late 的判定与它的边界

`late = minutes > remaining`，其中 `remaining = wrapMinute(target - now)`（`travel-planner.ts:48,60`）。

| now | target | remaining | 8 分钟路程判定 | 说明 |
| --- | --- | --- | --- | --- |
| 07:00 | 08:00 | 60 | false | 正常 |
| 07:55 | 08:00 | 5 | true | 已不可能准时 |
| 08:10 | 08:00 | 1430 | **false** | 已过点，但被当成「离下一次 08:00 还有 1430 分钟」 |

第三行是本实现的确定性边界：`remaining` 永远取向前的时间差（与 `minutesUntil` 同语义，`travel-types.ts:41-43`），因此「已经迟到」不会被 `late` 标出。正常情况下 `nextEntry` 给的起点总在当前分钟之后（`schedule-types.ts:50-55`），再叠加 90 分钟前置窗口（见 6.1），落进这一行的情况极少；跨日边界仍可能发生，列在「已知限制」。

## 4. DepartureScheduler：谁该现在出门

### 4.1 数据结构

单个 `Map<residentId, TravelPlan>`（`departure-scheduler.ts:9`）。`schedule` 直接覆盖旧值（`11-13`），所以**同一居民永远不会排队两条计划**；`get` / `cancel` / `size` / `clear` 都是薄封装（`15-52`）。

### 4.2 due 的窗口

`due(nowMinuteOfDay, windowMinutes = 0.4, staleMinutes = 30)`（`departure-scheduler.ts:28`）：

| 常数 | 值 | 语义 |
| --- | --- | --- |
| `windowMinutes` | 0.4 | 允许提前 0.4 分钟放出，避免计划永远差一点点 |
| `staleMinutes` | 30 | 迟到超过 30 分钟的计划直接丢弃，不让人走几小时前那趟路 |

判定式 `sinceDeparture >= -windowMinutes && sinceDeparture <= staleMinutes`（第 37 行）放行；`sinceDeparture > staleMinutes` 时从 Map 删除（`39-41`）。遍历前先复制 `[...this.plans.entries()]`（第 30 行），因此循环内删除是安全的。返回结果按 `residentId` 排序（第 43 行），保证同分钟内释放顺序确定。

### 4.3 跨日归一：一个被修掉的「未来即过期」缺陷

`wrapMinute` 的返回值域是 `[0, 1440)`（`travel-types.ts:35-38`），把「未来」和「很久以前」压进同一个正数区间。设现在 06:00、计划 07:52 出门：

| 写法 | `now - departure` 原始值 | 归一后 | 落入分支 |
| --- | --- | --- | --- |
| 只有 `wrapMinute` | -112 | **1328** | `> 30` → 当作过期删除 |
| 现行实现（33–34 行） | -112 | 1328 → 再减 1440 = **-112** | `>= -0.4` 且 `<= 30` → 保留 |

所以 `if (sinceDeparture > 720) sinceDeparture -= 1440`（`departure-scheduler.ts:33-34`）不是格式修饰，而是这个类能工作的前提：它把值域从 `[0,1440)` 压到 `(-720, 720]`，让「今天稍后」变成负数、「今天更早」保持正数。代码注释把意图写死了——「so a trip scheduled for later today never looks like one that expired hours ago」（`31-32`）。

反过来说，这个类**没有单元测试**：测试目录里没有任何文件引用 `DepartureScheduler`（grep 只命中 `src/` 的四处），该修复目前只能靠集成测试的「blocked 0 + 有到达」间接兜住（见第 10 节）。这是测试缺口，不是实现缺口。

### 4.4 删除路径与 idle 回退的配合

`due` 是唯一会自行删除计划的地方（`39-41`）。计划被丢弃后行人状态仍是 `requested`，必须有人把它拉回 `idle`，否则这个人永远不会再被 `planTrips` 选中（第 214 行只看 `idle/arrived/blocked`）。兜底在同一函数末尾：`requested` 但调度器已无计划 → `idle` + 清目的地 + 站定（`pedestrian-system.ts:287-294`）。两段必须成对存在，删掉任一段都会让行人永久卡死。

## 5. dispatchPlan / blockAgent

`navigation-dispatcher.ts` 只有 12 行：

- `dispatchPlan(agent, plan, atMinute)`：`agent.beginTrip(plan.path, atMinute, plan.activity)`，再把 `plan.late` 写进 `runtime.lateArrival`（`5-8`）。`beginTrip` 重置 `travelled = 0`、置 `moving`、记 `departedAt`，并预算 `estimatedArrivalAt = atMinute + estimatedTravelSeconds / 60`（`pedestrian-agent.ts:48-64`，第 60 行）。
- `blockAgent(agent, reason, atMinute)`：`markBlocked` 置 `blocked`、清空到达估计、把 `waiting` 写进 transform（`pedestrian-agent.ts:80-89`）。

两者都不改日程，也不改传入的 `TravelPlan`。

## 6. planTrips：节流、判定顺序与统计

### 6.1 三个常数

| 常数 | 值 | 位置 | 作用 |
| --- | --- | --- | --- |
| `PLAN_INTERVAL_MINUTES` | 0.2 | `pedestrian-system.ts:40` | 计划节拍：两次计划间隔 ≥ 0.2 **模拟**分钟（12 模拟秒） |
| `PLAN_LOOKAHEAD_MINUTES` | 90 | `45` | 只给 90 分钟内要开始的下一段排计划，更远的人保持 idle |
| `BLOCK_RETRY_MINUTES` | 6 | `43` | 受阻后 6 模拟分钟再试 |

节流判据是 `atMinute - lastPlanMinute >= PLAN_INTERVAL_MINUTES`（`95-98`），`lastPlanMinute` 初值 `Number.NEGATIVE_INFINITY`（第 66 行），所以第一帧必然计划一次。注意是**模拟**分钟：1× 下每 12 实秒计划一次，60× 下单帧推进常 ≥ 0.2 模拟分钟，于是每帧都计划。

### 6.2 一次遍历的判定顺序

对每个 agent 依次（`pedestrian-system.ts:213-291`）：

1. 状态门：`moving/requested/planning` 跳过（第 208 行）。
2. 重试门：`blocked` 且 `blockedUntil > atMinute` 跳过（`209-210`）。
3. `considered += 1`（第 217 行）——只有通过前两门的人才计数。
4. 读当前段与下一段（`218-219`）；两段同地点 → `sameLocation` 并跳过（`220-223`）；距下一段开始 > 90 分钟 → `tooEarly` 并跳过（`225-228`）。
5. 起点取 `agent.runtime.currentLocationId ?? current.locationId`（第 230 行）；等于目的地 → `sameLocation` 并跳过（`231-234`）。
6. 地点 → 节点（`236-238`）；缺任一 → `missingFrom/missingTo`、`blockAgent`、6 分钟后重试（`239-245`）。
7. `planTravel`（`247-260`）；失败 → `pathFailed`、`blockAgent`、6 分钟后重试（`261-266`）。
8. 成功 → `planned += 1`、写调度器、写 `requested`、状态置 `requested`（`267-271`）。

随后第二段循环释放到点计划（`274-285`）：`due` 返回的人若不是 `moving`，就 `cancel` + 清 `requested` + 清 `blockedUntil` → `dispatchPlan` → `departed += 1`，并把前 40 条写进 `dispatchLog`（`282-284`）。

### 6.3 requested Map 的真实角色

`requested`（第 62 行）只在三处 `set/delete`（`269,278,290`），**没有任何读取参与判断**——第 208 行的门看的是 `runtime.navigationState`。它目前是纯记账（方便调试时枚举「计划中的人」），真正的去重是 `DepartureScheduler` 的 Map 覆盖语义。

### 6.4 计数器口径

`planStats` 共 8 个键（`pedestrian-system.ts:65`），经 `planMetrics()` 拷贝返回（`358`）：

| 键 | 计数时机 |
| --- | --- |
| `considered` | 通过状态门与重试门（217） |
| `sameLocation` | 相邻段同地点（221、232） |
| `tooEarly` | 距下一段开始 > 90 分钟（226） |
| `missingFrom` / `missingTo` | 地点解析不到节点（239、240） |
| `pathFailed` | `planTravel` 返回失败（262） |
| `planned` | 计划成功入调度器（267） |
| `departed` | 计划被释放给行人（281） |

`considered` 是**人次·节拍**而不是人数：一个人被考虑 300 次就计 300。

## 7. 「不得篡改日程原始数据」如何做到

1. `TravelPlan.departureMinuteOfDay` 的注释写明「derived, never read from the schedule」（`travel-types.ts:12`）：出发时刻算在计划对象上，不写回 `ScheduleEntry`。
2. `planTrips` 对日程的全部动作是 `entryAt` / `nextEntry` 两次只读查询（`pedestrian-system.ts:226-227`），两者都是纯函数（`schedule-types.ts:44-55`）。
3. 所有写操作都指向行人自己的对象：`agent.runtime.*`、`agent.transform`、`this.scheduler`、`this.requested`、`this.blockedUntil`（`269-271`、`277-279`、`291-293`）。
4. 类注释把这条写成契约：「It never touches Three.js and never rewrites a schedule」（`pedestrian-system.ts:50-51`）。

代价：日程生成后不可调，没有「临时改道 / 缩短某段」的通道（列在「未实现」）。

## 8. 一次 300 模拟分钟的实测

同一 town（seed `little-town-001` + `northern-song-bianjing`，`targetResidents: 100`）连跑 300 模拟分钟的计划侧记录：

| 指标 | 值 |
| --- | --- |
| `moving` 峰值 | 13 |
| 走过路的人数（distinct walkers） | 75 |
| `considered` | 51 899 |
| `sameLocation` | 48 449（93.4%） |
| `tooEarly` | 3 331（6.4%） |
| `planned` | 119（0.23%） |
| `departed` | 102 |
| `blocked` | 0 |

- 九成以上「被考虑」被判定为相邻两段同地点，计划侧开销主要花在判定「不用走」上——这是 0.2 分钟节拍能承受的原因。
- `planned` 119 而 `departed` 102，差 17 条：已入调度器但出发时刻还没到（或被新计划覆盖）。
- `blocked` 0 与 `missingFrom/missingTo/pathFailed` 0 一致：步行网络连通（239 节点 / 269 边、连通分量 1），没有地点解析不到节点。
- 峰值 13 人同时在走，远低于 75 个曾走路的人：出行在时间上是稀疏的，不是持续推进的人流。

同一轮的路径缓存：请求 119、命中 34、未命中 85、平均计算 0.0835 ms（口径 `pathfinding-types.ts:68-74`）。命中率约 28.6%，因为每对起终点在 300 分钟内通常只问一两次。

## 9. 未实现 / 已知限制

1. **`travelState` 只在快照层折叠**：引擎内部的 `states` Map 仍是阶段 3 的推导值（`activity-resolver.ts:20-26`），行人状态只经 `reconcileState` 进入对外输出；直接读 `engine.stateOf()` 拿到的是日程口径。
2. **已过点不漏判 late**：`remaining = wrapMinute(target - now)`（`travel-planner.ts:48`）把「已过目标时刻」算成「离下一次还有 ~1430 分钟」，`late` 为 false（见 3.3）。
3. **`DepartureScheduler` 无单测**：跨日归一的修复只有集成层兜底。
4. **无中途重规划**：`moving` 后第 208 行就跳过，不因拥堵改道；`cancelled` 状态在全流程中从未被设置。
5. **作息不可调**：不篡改日程的代价（第 7 节）；也**无车辆/轿/船**，`travelSeconds` 恒等于「折线长度 / 步行速度」。
6. **受阻只有一种处理**：6 分钟后原样重试，没有降级终点、没有改去别处。
7. **`requested` Map 只写不读**（6.3），属冗余记账而非判定依据。
8. **计划节拍无预算上限**：60× 下每帧都会跑一次 `planTrips`，没有「每帧最多 N 次计划」的保护。

## 10. 验证入口

| 断言 | 位置 |
| --- | --- |
| 出发时刻 = 目标 - 路程，跨午夜回绕且结果落在 `[0,1440)` | `tests/navigation/travel-planner.test.ts:54-72` |
| `late` 在提前量不足时置位、正常时清零 | `tests/navigation/travel-planner.test.ts:83-90` |
| 缺起点/终点返回 `unknown-start` / `unknown-target` 且不带 plan | `tests/navigation/travel-planner.test.ts:92-109` |
| 同一问题第二次走缓存 | `tests/navigation/travel-planner.test.ts:111-119` |
| 整镇 60 分钟无人 blocked、≥5 人出发、有到达、桥被走过 | `tests/navigation/integration.test.ts:86-100,109-113` |
