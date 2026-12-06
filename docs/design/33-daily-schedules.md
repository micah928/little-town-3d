# 33 · 每日日程系统（Daily Schedules）

> 数据来源：`src/simulation/schedules/` 下 6 个模块、`src/simulation/occupations/occupation-definitions.ts`、`src/simulation/population-world.ts`。文中每条行为都指到具体行；人口与违规数为阶段 3 验收实测（汴京 seed `little-town-001` + `northern-song-bianjing`）。
>
> 范围：只写阶段 3 已存在的日程生成、地点绑定与结构校验。寻路、沿街行走、到达判定属于阶段 4，见第 6 节。
>
> 配套文档：`docs/design/31-residents-and-households.md`（人口与家庭）、`docs/design/32-occupations-and-workplaces.md`（职业与工位）。

## 1. 模块分工

| 文件 | 行数 | 职责 | 主要导出 |
| --- | --- | --- | --- |
| `src/simulation/schedules/activity-types.ts` | 38 | 15 种活动与中文标签的唯一来源 | `ActivityType`（1-16 行）、`ACTIVITY_LABELS`（18-34 行）、`activityLabel`（36-38 行） |
| `src/simulation/schedules/schedule-types.ts` | 55 | 日程结构、槽位枚举、区间查询 | `ScheduleEntry`（27-36 行）、`DailySchedule`（38-42 行）、`entryAt`（44-48 行）、`nextEntry`（50-55 行） |
| `src/simulation/schedules/schedule-templates.ts` | 148 | 9 个模板的硬编码时段 | `SCHEDULE_TEMPLATES`、`TEMPLATES_BY_ID`（143 行）、`templateFor`（145-148 行） |
| `src/simulation/schedules/schedule-generator.ts` | 103 | 模板 + 地点解析 + 边界抖动 → 每人一份日程 | `generateSchedules`（70-94 行）、`scheduleSignature`（97-99 行） |
| `src/simulation/schedules/schedule-validator.ts` | 78 | 结构校验；营业时间校验函数存在但未接线 | `validateSchedule`（16-41 行）、`validateSchedules`（68-74 行） |
| `src/simulation/schedules/index.ts` | 5 | 汇总导出 | — |

日程只在人口管线里装配一次；之后引擎只做「按分钟解析」，不再改写日程（`src/simulation/runtime/activity-resolver.ts:13-40`）。这个分界让日程成为纯数据，阶段 4 的寻路可以直接在它之上叠加，而不必改动模板或生成器。

## 2. 数据模型

### 2.1 `ScheduleEntry`

| 字段 | 类型 | 语义 |
| --- | --- | --- |
| `id` | `string` | `${resident.id}-eNN`，两位序号，见 `schedule-generator.ts:80` |
| `startMinute` | `number` | 当日分钟，**含**；全天第一条恒为 0 |
| `endMinute` | `number` | 当日分钟，**不含**；最后一条恒为 1440 |
| `activity` | `ActivityType` | 15 值之一，见 2.2 |
| `locationId` | `string` | 已解析的**地点实体 id**，不是槽位名：住宅、店铺、码头、道路边、绿地各自的 id；必须存在于 `LocationIndex.byId`，否则校验器报 `unknown location`（`schedule-validator.ts:34`） |
| `description` | `string` | 自由文本说明，不参与解析 |

时间语义是「左闭右开 + 全天无缝覆盖」：首段从 0 开始、末段到 1440 结束，这两条由模板注释固定（`schedule-templates.ts:23`）并由校验器强制（`schedule-validator.ts:24,26`）。查询用 `entryAt`，先把分钟取模 1440 再线性找区间，找不到就回退最后一段（`schedule-types.ts:44-48`）；`nextEntry` 用 `(索引+1) % length` 回绕（`schedule-types.ts:50-55`）。回绕是「跨午夜仍能给出下一个活动」的基础，也是 UI 显示「下一项」的唯一来源。

### 2.2 `ActivityType`（15 值）

| 枚举值 | 标签 | 阶段 3 的实际用途 | 计入 `workingResidents` | 计入 `onDutyCount` |
| --- | --- | --- | --- | --- |
| `sleeping` | 睡眠 | 夜间主段；计入 `restingResidents` | 否 | 否 |
| `waking` | 起居 | 起床过渡段（通常 30 分钟） | 否 | 否 |
| `eating` | 用餐 | 三餐；外出吃饭时会产生 pending 出行 | 否 | 否 |
| `working` | 当值 | 员工在岗的主活动 | 是 | 是 |
| `shopping` | 采买 | 去 `market` 槽位（街市道路） | 否 | 否 |
| `socializing` | 交往 | 公园、茶坊、河畔 | 否 | 否 |
| `resting` | 歇息 | 午后与睡前；计入 `restingResidents` | 否 | 否 |
| `visiting` | 拜访 | 邻家、茶坊 | 否 | 否 |
| `transporting_goods` | 运货 | 舟运、搬运；在岗统计的例外项 | 是 | 否 |
| `selling` | 经营 | 摊贩、行商的售货段 | 是 | 是 |
| `crafting` | 制作 | 作坊、工匠 | 是 | 是 |
| `family_time` | 家务 | 归家后的家庭时段 | 否 | 否 |
| `entertainment` | 消遣 | 居家消遣或外出 | 否 | 否 |
| `praying` | 祈愿 | 寺庙祈愿 | 否 | 否 |
| `idle` | 闲坐 | 列表行缺状态时的兜底活动（`simulation-snapshot.ts:117-138`） | 否 | 否 |

最后两列不是活动自身属性，而是统计口径：`buildTownSnapshot` 的 `workingResidents` 把 `working | selling | crafting | transporting_goods` 一起算（`src/simulation/runtime/simulation-snapshot.ts:202-204`），而 `onDutyCount` 只认 `working | selling | crafting`（同文件 145-148 行）。所以运货的人算「就业中」但不算「在岗」，这是刻意的：码头搬运工不在柜台后面。

### 2.3 `LocationSlot` 与解析顺序

| 槽位 | 首选集合 | 次选 | 最终兜底 | 代码 |
| --- | --- | --- | --- | --- |
| `home` | 居民自己的 `homeBuildingId` | — | — | `schedule-generator.ts:23-51` |
| `workplace` | 该居民的 `workplaceId` 映射 | — | 自家 | 同上 |
| `market` | `locations.marketRoads`（market-main / bridge-approach） | 工作地点 | 自家 | 同上 |
| `teahouse` | `locations.teahouses` | 街市道路 | 自家 | 同上 |
| `restaurant` | `locations.restaurants` | 街市道路 | 自家 | 同上 |
| `riverside` | `locations.riversideRoads` | 街市道路 | 自家 | 同上 |
| `park` | `locations.parks` | 河畔道路 | 自家 | 同上 |
| `neighbor` | 除自家外的住宅 | 按 2D 距离就近 | 自家 | 同上 |

「就近」以自家位置为原点、比较平方距离（`schedule-generator.ts:30-31`），最终由 `locations.ts:110-124` 实现（按 id 排序、平手取先序，保证确定性）。所有兜底都收敛到「自家」，所以即使城里没有任何茶坊，日程仍然有合法 `locationId`，校验不会因为缺少某类设施而失败——这也是现代管线（无商铺层）仍能产出 0 违规日程的原因。

## 3. 模板 A–I

代码里是 **9 个模板**（`SCHEDULE_TEMPLATES`，`schedule-templates.ts:25-140`）。任务书写「8 类模板 A–H」，代码实际多出第 9 个——长者模板 `child-elder`；本文按代码逐个列出并编为 A–I。

| 代号 | 模板 id | 覆盖职业（数量） | 典型时段（分钟 → 活动 @ 槽位） | 定义行 |
| --- | --- | --- | --- | --- |
| A | `ordinary` | homemaker、unemployed（2） | 睡 0–5:30 → 起居 5:30–6 → 采买 7:30–9 → 午饭 11:30–13 → 歇息 13–15 → 晚饭 17:30–19 → 睡 22–1440 | 25-39 |
| B | `restaurant-owner` | 酒楼/店铺/药铺/客店掌柜（5） | 当值 6–7、8–14、16–21:30；制作 14–16 | 40-50 |
| C | `teahouse-owner` | 茶坊掌柜（1） | 当值 7–8、8–12、14–18、18–21；12–14 在家午休 | 51-61 |
| D | `shop-assistant` | 伙计/厨师/药师/医者/客店伙计/货栈看守（8） | 当值 7–8、8–12、13–18、18–19；12–13 在店午饭 | 62-73 |
| E | `carpenter` | 木匠/车匠/工匠/学徒（4） | 制作 8:30–12、13–17:30；当值 8–8:30、17:30–18 | 74-87 |
| F | `boatman` | 船夫/船主/码头脚夫/搬运（4） | 当值 5:30–9、17–18；运货 9–12、13:30–17；睡 20–1440 | 88-100 |
| G | `peddler` | 行商/摊贩（2） | 经营 8–11、13–17；11–13 在街市吃饭 | 101-112 |
| H | `child` | 孩童（1） | 交往 9–12 公园、15–17:30 河畔；睡 0–6:30、21–1440 | 113-125 |
| I | `child-elder` | 长者（1） | 拜访 8–10 邻家；交往 10–11 茶坊、14–16 邻家 | 126-140 |

### 3.1 选择链路

1. 居民的 `occupationId` 由工位分配决定：儿童固定 `child`、老人固定 `elder`，其余按岗位 → `homemaker` → `unemployed` 依次回落（`src/simulation/occupations/workplace-assignment.ts:101-110`）。
2. `generateSchedules` 用 `OCCUPATIONS_BY_ID.get(occupationId)?.dailyScheduleTemplateId` 取模板 id（`schedule-generator.ts:76-77`）。
3. `templateFor` 查 `TEMPLATES_BY_ID`，查不到就回退 `SCHEDULE_TEMPLATES[0]`（A，`schedule-templates.ts:145-148`）。
4. 年龄只通过职业进入：`child` 限 0–17 岁、`elder` 限 60–120 岁（`occupation-definitions.ts:53-54`），职业由年龄筛出（`workplace-assignment.ts:101-110`）。

家庭不参与选模板：户只决定 `homeBuildingId` 与户名，不改变任何人的时段。同一户里父亲可能是 B、母亲是 D、孩子是 H，这正是「同一屋檐下的一天互不相同」的实现方式，也让建筑面板的「计划活动人数」有内容可算。

### 3.2 抖动与 id

| 项目 | 规则 | 代码 |
| --- | --- | --- |
| 边界抖动 | 每段边界 `(rng()-0.5)*16`，即 ±8 分钟 | `schedule-generator.ts:57-68` |
| 最小段长 | `MIN_BLOCK = 20` 分钟，抖动后夹在 `[前一段+20, 后一段-20]` | `schedule-generator.ts:17,57-68` |
| 抖动随机源 | `${seed}:schedule:${resident.id}` | `schedule-generator.ts:78` |
| 日程 id | `schedule-${resident.id}` | `schedule-generator.ts:88` |
| 变体标记 | `${seed}:variation:${residentId}`，取值 0–3，仅用于签名/区分 | `schedule-generator.ts:101-103` |

抖动是「同模板的人不会在同一分钟一起出门」的唯一手段：±8 分钟足以让同岗位的两个伙计错开，又不会破坏 20 分钟的最小段长。

## 4. 校验规则

`validateSchedule` 逐条检查，命中即产出一条 `ScheduleIssue`（`scheduleId`、可选 `entryId`、`message`，`schedule-validator.ts:9-13`）：

| 触发条件 | 消息 | 行号 |
| --- | --- | --- |
| 日程没有任何段 | `schedule has no entries` | 21 |
| 首段起点不是 0 | `first entry starts at X, expected 0` | 24 |
| 末段终点不是 1440 | `last entry ends at X, expected 1440` | 26 |
| 边界不是整数 | `non-integer boundary` | 30 |
| 边界落在 `[0, 1440]` 之外 | `boundary outside the day` | 32 |
| 空区间或倒置区间（`end <= start`） | `empty or inverted interval` | 33 |
| `locationId` 不在 `locations.byId` 里 | `unknown location <id>` | 34 |
| 与上一段之间存在空隙或重叠 | `gap or overlap after <上一段 id>` | 37 |

聚合入口是 `validateSchedules`（`schedule-validator.ts:68-74`），在人口管线最后一步调用（`src/simulation/population-world.ts:85`），结果放进 `TownSimulationWorld.scheduleIssues`（`population-world.ts:35-47`）。汴京默认配置实测 **0 条违规**。

### 4.1 校验的盲区

- **不检查活动与地点是否匹配**：`working` 放在自家也是合法的，校验器只看 id 是否存在。
- `validateWorkAgainstOpeningHours`（`schedule-validator.ts:49-66`）已导出、逻辑完整，但**生产管线里没有调用点**——它只被单测直接调用（`tests/simulation/schedules/schedule-validation.test.ts:99-116`）。它检查的是「工作时间是否落在营业时段内」。
- 营业时间实际上是由排班**反推**出来的：`alignOpeningHours`（`src/simulation/occupations/opening-hours.ts:12-45`）取每个工位员工工作段的最早开始与最晚结束，向两侧各放宽 15 分钟（`MARGIN = 15`，第 5 行），夹在 `[0, 1440]`；调用点在日程之后（`population-world.ts:84`）。因此「工作时间超出营业时间」在当前实现里不可能出现，不是因为校验，而是因为营业时间从日程里算出来。
- 校验器也不检查同一居民一天里活动是否单调合理（例如连续两个 `sleeping`），那是模板的责任。

## 5. 出行占位：`pending-navigation`

| `TravelState` | 何时产生 | 含义 |
| --- | --- | --- |
| `not-required` | 当前段与上一段同地点，且当前段是居家活动 | 不需要移动 |
| `arrived` | 当前段与上一段同地点，且不是居家活动 | 视为已在场（例如整天在店里） |
| `pending-navigation` | 当前段与上一段地点不同 | 需要出行；阶段 3 只标记，不移动 |

判定在 `resolveActivity`（`src/simulation/runtime/activity-resolver.ts:13-40`）：`samePlace` 比较 `previous.locationId === entry.locationId`（第 20 行），不同就置 `pending-navigation`（21-25 行），而 `currentLocationId` 仍取上一段的地点（第 26 行）。也就是说，「当前位置」是**计划位置**，不是模拟位置——`runtime-types.ts:6-19` 的字段注释写的就是 `planned, not simulated`。

`navigationRequestFor` 能把 pending 展开成一条起终点请求（`activity-resolver.ts:42-51`），`SimulationEngine.navigationRequests` 也能批量产出（`src/simulation/runtime/simulation-engine.ts:137-145`），但阶段 3 的运行时没有任何消费方，只有集成测试直接断言过它（`tests/simulation/runtime/simulation-integration.test.ts:145`）。实测 06:10 有 28 人处于 `pending-navigation`，这个数会随时间累积：因为阶段 3 从不把 pending 改成 arrived。

## 6. 未实现 / 留待阶段 4

| 项目 | 当前状态 | 接管点 |
| --- | --- | --- |
| 真实寻路（A*/流场） | 无。地点只有 id，没有路径 | `navigationRequestFor` 的输出 |
| 沿街行走与路网约束 | 无。居民没有坐标 | 阶段 4 导航层 |
| 避障、桥梁/码头通行 | 无。`Bridge`/`RiverDock` 只作为世界数据存在 | 阶段 4 导航层 |
| 交通耗时与到达时刻 | 无。`pending-navigation` 不会变成 `arrived` | `TravelState` 状态机 |
| 出行对日程的影响（迟到/改计划） | 无 | 阶段 4 运行时 |
| 在 UI 里编辑个人日程 | 无。日程只读展示（`ResidentDetailPanel` 的时间轴） | 未排期 |
| 日程违规的 UI 提示 | 无。`scheduleIssues` 已生成但无人读 | 未排期 |

## 7. 测试与实测

- 日程相关单测在 `tests/simulation/schedules/schedule-generator.test.ts` 与 `schedule-validation.test.ts`；整个 `tests/simulation` 为 13 个文件 / 96 个用例（阶段 3 验收数据）。
- 全量测试 33 个文件 / 242 个用例全过；`npm run typecheck` 0 错误。
- 汴京默认配置：100 位居民、24 户、日程违规 0；现代管线 72 位居民、17 户，同样 0 违规（模板与兜底相同，只少了商铺/码头层的地点）。

## 8. 阶段 4 补充：跑腿改点与 travelState 折叠

### 8.1 `applyErrands`：让日程产生真实的出门理由

`src/simulation/schedules/schedule-generator.ts` 在模板展开之后追加一遍 `applyErrands`（`:98` 起）：对每位成年居民，取自家内完成的 `eating / family_time / resting / socializing` 时段，若时长 ≥ `ERRAND_MIN_MINUTES = 45`（`:71`）且距家 ≤ `ERRAND_MAX_METRES = 150`（`:73`）处有对应的茶坊 / 酒楼 / 商铺，则以 `ERRAND_CHANCE = 0.55`（`:74`）的概率把该时段的**地点槽位**换成店，时间不变，每人最多改 `ERRAND_MAX_PER_RESIDENT = 2` 段（`:72`）。

- 随机源是 `seededRandom(seed + ":errand:" + resident.id)`（`:98` 的实际写法是模板字符串 `${seed}:errand:${resident.id}`），与其它命名空间隔离；同 seed 同结果。
- 只改地点、不改时间，因此不会引入日程重叠或空洞；`validateSchedules` 仍然 0 违规。
- 儿童不参与（模板里儿童的时段以自家/邻里为主）。
- 这是阶段 4 商业街在走人数从 9 升到 14 的真实来源，不是人为塞人。

### 8.2 `travelState` 的真相在快照层

日程侧依旧只写 `not-required` / `pending-navigation` / `arrived` 三种值，行人系统不回写引擎状态。对外快照在 `src/simulation/runtime/simulation-snapshot.ts` 的 `reconcileState`（`:47-76`）里折叠：`moving / requested / planning` → `pending-navigation` 并采用行人的 `destinationLocationId`；`arrived` → `arrived` 并采用行人的 `currentLocationId`。改动发生在 `:110`（单居民快照）、`:169`（列表行）、`:236-243`（聚合统计）三条出口上，所以面板、列表、`pendingTravelResidents` 口径一致。
