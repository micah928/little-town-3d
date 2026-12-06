# 32 · 职业与工作点

> 阶段 3 · 代码入口：`src/simulation/occupations/`
> 数据来源：汴京 38 家商业 / 岗位 125 / 就业 45 / 空岗 80 / 空工作点 9（其中空码头 8）；现代管线就业 0
> 截图：`docs/screenshots/stage-3/ui-shop.png`、`ui-locate-workplace.png`、`ui-modern.png`（均 1600×900）

## 1. 三层数据与生成顺序

| 层 | 文件 | 单位 | 关键字段 |
| --- | --- | --- | --- |
| 职业定义 | `src/simulation/occupations/occupation-definitions.ts` | 28 条 | id、name、category、suitableAge、workHours、workplaceTypes |
| 商业实体 | `src/simulation/occupations/business-types.ts:13-22` | 38 家（汴京） | id、buildingId、name、type、ownerIds、employeeIds、openingHours、capacity |
| 工作点 | `src/simulation/occupations/business-types.ts:24-34` | 商铺 / 码头 / 街市 | id、locationId、buildingId?、dockId?、type、capacity、staffIds、openingHours |

生成顺序写死在 `src/simulation/population-world.ts:61-85`：

1. `generateBusinesses(town)` 产出商业与工作点（`:61`）。
2. `assignWorkplaces` 分岗，并把 `ownerIds/employeeIds` 折回 `businesses`（`:62-75`）。
3. `buildLocationIndex`（`:77`）。
4. `generateSchedules`（`:78-83`）。
5. `alignOpeningHours` 用排班反推营业时间（`:84`）。
6. `validateSchedules` 校验（`:85`）。

第 5 步必须在第 4 步之后：营业时间不是配置，而是排班的函数。

## 2. 职业族

| 族 | 代表岗位 | 说明 |
| --- | --- | --- |
| `business` | 酒楼 / 茶坊 / 店铺 / 药铺 / 客店掌柜 | 店主，occupationId 以 `-owner` 结尾 |
| `service` | 厨役、伙计、药师、货栈、客店伙计 | 店铺雇员 |
| `craft` | 木匠、车匠、工匠、学徒 | 作坊 |
| `water` | 船夫、船主、搬运工、挑夫 | 码头与货运 |
| `civic` | 医者、货郎、流动商贩 | 不绑定固定建筑 |
| `none` | 孩童、老年、家庭照料者、暂无固定职业 | 仍写一个 occupationId，不是 `null` |

28 条定义在 `src/simulation/occupations/occupation-definitions.ts:29-56`，默认适龄 `[18, 59]`，例外如下：

| 职业 | 适龄 | 位置 |
| --- | --- | --- |
| 医者 | 24–65 | `src/simulation/occupations/occupation-definitions.ts:39` |
| 学徒 | 14–30 | `src/simulation/occupations/occupation-definitions.ts:45` |
| 孩童 | 0–17 | `src/simulation/occupations/occupation-definitions.ts:53` |
| 老年 | 60–120 | `src/simulation/occupations/occupation-definitions.ts:54` |

`OccupationCategory` 与 `DailyTimeInterval` 的定义在 `src/simulation/occupations/occupation-types.ts:2-14`；`suitableAge` 是分岗时唯一读到的年龄门（`src/simulation/occupations/workplace-assignment.ts:84-91`）。

## 3. 商业与工作点的 id 规则

| 实体 | 形态 | 示例 | 生成处 |
| --- | --- | --- | --- |
| 建筑 | `bldg-` + 4 位 | `bldg-0001` | `src/world/buildings.ts:150`、`src/world/historical-buildings/historical-building-generator.ts:132` |
| 码头 | `dock-` + 3 位 | `dock-000` | `src/world/river/river-bank-generator.ts:62` |
| 商业实体 | `biz-` + 建筑 id | `biz-bldg-0001` | `src/simulation/occupations/occupation-generator.ts:78-79` |
| 商铺工作点 | `wp-` + 建筑 id | `wp-bldg-0001` | `src/simulation/occupations/occupation-generator.ts:89` |
| 码头工作点 | `wp-` + 码头 id | `wp-dock-000` | `src/simulation/occupations/occupation-generator.ts:111-113` |
| 街市工作点 | 固定常量 | `wp-street-market` | `src/simulation/occupations/occupation-generator.ts:140` |

`wp-` 后面接的是 `locationId`，不一定是建筑 id：`Workplace.locationId` 分别取 `building.id`、`dock.id`、街市道路 id（`src/simulation/occupations/occupation-generator.ts:90`、`:113`、`:141-143`）。

`src/ui/panels/ResidentDetailPanel.tsx:46-52` 的注释写着 "Workplaces are location ids ("wp-<buildingId>")"，实现是 `slice(3)` 后回查建筑表；因此码头 / 街市岗位找不到建筑，定位按钮不出现（`:116-119`）。`wp-<buildingId>` 只对商铺成立。

## 4. 岗位数由业态决定

| 业态 | 岗位数 | 静态营业时间初值 |
| --- | --- | --- |
| `restaurant` | 4 | 07:00–21:30 |
| `teahouse` | 3 | 06:30–21:00 |
| `storefront` | 2 | 07:30–19:00 |
| `pharmacy` | 3 | 07:30–18:30 |
| `inn` | 3 | 06:00–23:00 |
| `workshop` | 3 | 07:30–18:00 |
| `warehouse` | 2 | 06:30–18:30 |

岗位数在 `STAFF_SLOTS`（`src/simulation/occupations/occupation-generator.ts:30-38`），静态营业时间在 `OPENING_HOURS`（`:9-17`）。`Business.capacity` 取岗位数组长度（`:86`），每个岗位是固定 occupationId（`:99-101`）。木工作坊按招牌分：含"车"给 `cartwright`，否则 `carpenter`（`:159-163`）。

静态营业时间只是初值，有成员工时会被排班覆盖（见 §7）。

## 5. 工作点生成

| 类别 | 条件 | id | 容量 | 营业初值 | 位置 |
| --- | --- | --- | --- | --- | --- |
| 商铺 | `historical.archetype` 命中 7 类映射，按建筑 id 排序 | `wp-bldg-####` | `STAFF_SLOTS` | 类型默认 | `src/simulation/occupations/occupation-generator.ts:69-71`、`:88-96` |
| 码头 | 每个 dock；`small-pier` 且 `boatCount === 0` 跳过 | `wp-dock-###` | 4 | 05:30–18:00 | `:105-118` |
| 街市 | 排序后第一条 `market-main` / `bridge-approach` 道路 | `wp-street-market` | 3 | 07:00–17:00 | `:133-144` |

码头岗位由船预算推导（`src/simulation/occupations/occupation-generator.ts:106-129`）：`boatBudget = Σ dock.boatCount`；`boatBudget > 0` 加 `boat-owner`，`boatman` 数量为 `min(boatCount, 2)`，货运码头再加 `dock-porter`。街市三个岗位固定为 `peddler` / `street-vendor` / `peddler`（`:146-148`）。

现代管线 0 商业、0 工作点：`b.historical?.archetype ?? "house"`（`:70`）里 `"house"` 不在映射表；现代无 `docks`；`RoadEdge.streetClass` 是可选字段（`src/world/types/index.ts:56`）且现代道路不填。三段全部落空，所以就业 0。

## 6. 岗位分配算法

`assignWorkplaces(input)`（`src/simulation/occupations/workplace-assignment.ts:43-138`）：

| 步 | 动作 | 位置 |
| --- | --- | --- |
| 1 | 复制 `workplaces`，不改入参 | `:44` |
| 2 | 候选池 = `lifeStage === "adult"` | `:46` |
| 3 | 10% 成人抽为家庭照料者，命名空间 ``${seed}:homemaker`` | `:47-50` |
| 4 | 其余候选 `stableShuffle`，命名空间 ``${seed}:hiring-order`` | `:52-55` |
| 5 | 按工作点分组岗位，`rounds = max(posts.length)` | `:59-65` |
| 6 | 工作点按 `priorityOf(type)` 升序、再按 id 排序 | `:66-68`、`:143-147` |
| 7 | 双层循环 round → workplace，所有工作点共享一个 `cursor` | `:71-99` |
| 8 | 每轮每个工作点取一名未分配且年龄合格者；取不到则 `unfilled++` | `:77-95` |
| 9 | 回填居民 `occupationId`，拆分 `ownerIds` / `employeeIds`，统计就业 | `:101-137` |

优先级只有三档（`:143-147`）：

| 工作点类型 | `priorityOf` | 排序结果 |
| --- | --- | --- |
| 建筑内（商铺 / 作坊 / 货栈） | 0 | 每轮最先取人 |
| 码头 | 1 | 每轮第二 |
| 街市 | 2 | 每轮最后 |

**为什么不是按 slot 顺序**：如果按岗位数组线性铺开（一家店把 4 个岗位连续填满再下一家），38 家商铺会先吃光全部成年候选，15 个码头工作点全空。按工作点分组轮转后，每家每轮最多取 1 人，码头至少能拿到第一轮剩余。

轮内仍是建筑优先，所以缺口依然存在，且与实测吻合：候选 45 人（成年 50 − 家庭照料者 5），首轮 38 家商铺各取 1 人后只剩 7 人，7 个码头成岗、8 个码头与 1 个街市成空 → 空工作点 9（其中空码头 8）。

游标单向（`:84-91`）：被跳过的人不会在后续岗位被重新考虑。代价是可能留下本可胜任的空岗（实测 `unfilledSlots` 80），收益是 O(n) 与确定性（同 seed 同结果）。

`unfilled` 有三个来源：岗位已满或职业不匹配（`:77-82`）、候选耗尽（`:92-95`）、工作点没有岗位（`:77-78`）。

## 7. 营业时间由排班推导

`alignOpeningHours(businesses, workplaces, schedules)`（`src/simulation/occupations/opening-hours.ts:12-45`）：

| 步 | 动作 | 位置 |
| --- | --- | --- |
| 1 | 建 `scheduleByResident`、`businessByBuilding`（buildingId → Business） | `:17-18` |
| 2 | 跳过没有员工的工作点 | `:21` |
| 3 | 逐员工逐日程块，只收 `WORK_ACTIVITIES` 内且 `entry.locationId === workplace.locationId` 的块 | `:27-32` |
| 4 | 取最早开始、最晚结束 | `:33` |
| 5 | 非法值或 `close <= open` 直接跳过 | `:34` |
| 6 | 区间 = `[max(0, min - 15), min(1440, max + 15)]` | `:37-40` |
| 7 | 同时写 `workplace.openingHours` 与（有 `buildingId` 时）`business.openingHours` | `:41-43` |

`WORK_ACTIVITIES = { "working", "selling", "crafting", "transporting_goods" }`（`:4`），`MARGIN = 15`（`:5`）。没有被排班覆盖的工作点保留 `OPENING_HOURS` 的静态默认（§4）。

## 8. 排班与营业时间的双向校验

| 方向 | 函数 | 规则 | 位置 |
| --- | --- | --- | --- |
| 正向 | `alignOpeningHours` | 排班 → 营业时间 | `src/simulation/occupations/opening-hours.ts:12-45` |
| 反向 | `validateWorkAgainstOpeningHours` | 工作类活动块必须落在 `[open, close]` 内，违规消息 ``${activity} ${start}-${end} outside ${open}-${close}`` | `src/simulation/schedules/schedule-validator.ts:49-66` |
| 结构 | `validateSchedule` | 首块 0、末块 1440、整数、`end > start`、`locationId` 存在、相邻块首尾相接 | `src/simulation/schedules/schedule-validator.ts:24-39` |
| 汇总 | `validateSchedules` | 收集全部问题 | `src/simulation/schedules/schedule-validator.ts:68-74` |

校验器用的是同一个 `WORK_ACTIVITIES`（`src/simulation/schedules/schedule-validator.ts:7`），因此对已被排班覆盖的工作点，反向检查在结构上成立（同集合、同 `locationId` 过滤）。它真正兜住的是"营业时间仍取静态默认"的工作点，以及后续管线改动。

日程本身由职业模板 + 抖动生成：`MIN_BLOCK = 20`（`src/simulation/schedules/schedule-generator.ts:17`），内边界 ±8 分钟（`:57-68`）。实测汴京日程违规 0。

## 9. 实测

| 指标 | 汴京 | 现代 |
| --- | --- | --- |
| 商业实体 | 38 | 0 |
| 岗位总数 `slotsTotal` | 125 | 0 |
| 已填岗位 | 45 | 0 |
| 空岗 `unfilledSlots` | 80 | 0 |
| 就业居民 | 45 | 0 |
| 成年未就业 `unemployedAdults` | 0 | — |
| 家庭照料者 | 5 | — |
| 码头工作点 | 15 | 0 |
| 空工作点 | 9（空码头 8） | — |
| 日程违规 | 0 | — |

已填 45 = `slotsTotal` 125 − `unfilledSlots` 80，与就业 45 对齐：每个就业居民恰好占一个岗位。

## 10. 未实现 / 留待阶段 4

| 项 | 现状 | 证据 |
| --- | --- | --- |
| 招聘 / 解雇 / 求职 | 分岗在人口生成时一次完成，运行期没有改岗 API | `src/simulation/population-world.ts:62-67` |
| 工资 / 消费 / 库存 / 交易 | `Business` 只有店主、雇员、营业时间、容量，没有货币字段 | `src/simulation/occupations/business-types.ts:13-22` |
| 顾客与客流 | `openingStatus` 只产出 `open/closing/closed/paused` 字符串，不驱动居民 | `src/simulation/occupations/business-types.ts:36-48` |
| 轮班 / 换岗 / 晋升 | 一人一岗，`staffIds` 与 `resident.workplaceId` 一对一 | `src/simulation/occupations/workplace-assignment.ts:96-110` |
| 通勤与导航 | 只留了 `navigationRequests`，注释写明 Phase 4 消费 | `src/simulation/runtime/simulation-engine.ts:137-145` |
| 船预算与实际船只一致 | 岗位按 `Σ dock.boatCount`（`src/simulation/occupations/occupation-generator.ts:106`，规则 `src/data/styles/northern-song/river-config.ts:35-38`：cargo 2 / passenger 1 / small-pier 1），河面实际船只受 `BOAT_BUDGET = 6` 限制 | `src/world/river/river-bank-generator.ts:9`、`:77` |
| 无船小码头分支 | `small-pier && boatCount === 0` 是防御分支；规则给 small-pier `boats = 1`，生成世界不触发 | `src/simulation/occupations/occupation-generator.ts:109`、`src/data/styles/northern-song/river-config.ts:35-38` |
| 无牌匾商铺名 | fallback `replace("building-", "")` 与真实前缀 `bldg-` 不匹配，名字里会留裸 id | `src/simulation/occupations/occupation-generator.ts:81` |
| 码头 / 街市岗位定位 | `wp-dock-*`、`wp-street-market` 找不到建筑，不显示定位按钮 | `src/ui/panels/ResidentDetailPanel.tsx:46-52`、`:116-119` |
| 现代管线商业与就业 | archetype 缺省成 `"house"` 后不在映射表，商业 / 岗位全为 0 | `src/simulation/occupations/occupation-generator.ts:70` |

## 11. 验收

| 项 | 结果 |
| --- | --- |
| 测试 | 33 个测试文件 / 242 个用例全过；`tests/simulation` 13 个文件 / 96 个用例 |
| 岗位分配用例 | `tests/simulation/occupations/workplace-assignment.test.ts:47-100`：岗位不超容量、`ownerIds` / `employeeIds` 一致、就业数 = 已填岗位、家庭照料者占比、同 seed 确定性 |
| 排班校验用例 | `tests/simulation/schedules/schedule-validation.test.ts:71-107`：工作块落在营业时间内、违规消息格式、工人数、时段首尾相接 |
| 类型检查 | `npm run typecheck` 0 错误 |
| 构建 | 4.61s；JS 1,123.32 kB（gzip 316.64 kB），CSS 11.23 kB |
| 截图 | `ui-shop.png`、`ui-locate-workplace.png`、`ui-modern.png`，均 1600×900 |
