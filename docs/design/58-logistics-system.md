# 58 · 物流与货运（Logistics System）

> 数据来源：`src/simulation/logistics/transport-dispatcher.ts`（465 行）、`logistics-types.ts`（75 行）、`freight-types.ts`（29 行）、`cargo-transfer.ts`（23 行）、`warehouse-system.ts`（63 行）、`transport-task-generator.ts`（56 行）、`src/simulation/ports/loading-system.ts`（37 行）、`unloading-system.ts`（25 行）。行号为当前工作区实测。
> 范围：货怎么被下单、装、运、卸、入库。港口与泊位见 57，车船运动见 53 与 54。

## 1. 设计目标与边界

### 1.1 目标

- 让"街上有货在动"成为一条**可核算**的链路：每一件货都有 id、有起点、有终点、有状态、有耗时。
- 水陆两段式：船把货从对岸码头运过来，马车/人力车再从码头送到仓库与店铺。
- 装卸耗时可算：批量货与箱装货不同、船员多则快、卸货比装货慢一点。
- 失败可见：`tasksFailed` 是硬指标，不允许"货凭空消失"。

### 1.2 不做什么

1. 不做价格、钱、契约、商号、行会；货没有价值，只有重量与数量。
2. 不做库存消耗：店铺收货后不会卖货，需求是凭空生成的（`generateDemand`，见 3.3）。
3. 不做退货、损耗、偷盗、雨水受潮。
4. 不做多段联运的货单合并（一单一件货，不拼箱）。
5. 不做码头工人工种，装卸全由船/车的 `crew` 承担（见 3.1）。

## 2. 数据结构

### 2.1 货物品类（8 种）

| id | 中文 | 单位重量 | 类别 | 颜色 | 代码行 |
| --- | --- | --- | --- | --- | --- |
| `grain` | 漕粮 | 1.2 | bulk | `#c8a96a` | `freight-types.ts:13` |
| `cloth` | 绢帛 | 0.6 | crate | `#d8cfa8` | `:14` |
| `tea` | 茶砖 | 0.8 | crate | `#7a6a3a` | `:15` |
| `salt` | 盐包 | 1.1 | bulk | `#e2ded6` | `:16` |
| `timber` | 木料 | 1.8 | bulk | `#8a6a44` | `:17` |
| `porcelain` | 瓷器 | 0.5 | crate | `#a8b6b0` | `:18` |
| `fish` | 鱼货 | 0.7 | crate | `#7c8a90` | `:19` |
| `firewood` | 柴薪 | 0.9 | bulk | `#6d5a42` | `:20` |

`FreightType { id, label, weightPerUnit, kind, colour }`（`:3-10`）；重量单位注释写明是"hypothetical 宋制 石"（`:6`），即**玩法化单位，不是史料换算**。`freightType(id)` 未知 id 回退首条（`:23-25`）。

### 2.2 FreightCargo 与 TransportTask

| 字段 | 类型 | 语义 | 代码行 |
| --- | --- | --- | --- |
| `FreightCargo.id` | `string` | `cg-####` | `logistics-types.ts:18`，`transport-task-generator.ts:17` |
| `.type` / `.quantity` / `.weight` | `string` / `number` / `number` | 品类、件数、总重 | `:19-21` |
| `.sourceLocationId` / `.destinationLocationId` | `string` | 设施 id（`port-<ownerId>`） | `:22-23` |
| `.status` | `CargoStatus` | `stored → loading → in_transit → unloading → delivered` | `:2,25` |
| `.lastLocationId` | `string` | 最近一次入库的设施 | `:26` |
| `.carriedBy?` | `string` | 承运船/车 id | `:27` |
| `TransportTask.id` | `string` | `tt-####` | `:31`，`transport-task-generator.ts:10` |
| `.transportMode` | `"cart" \| "porter" \| "ship" \| "combined"` | 本作只用 `ship` 与 `cart`/`porter` | `:4,35` |
| `.status` | `TransportTaskStatus` | 9 态 | `:6-15,37` |
| `.createdAt` / `.startedAt?` / `.finishedAt?` | `number` | 模拟分钟，算交付时长用 | `:38-40` |

### 2.3 LogisticsStats（13 字段）

`cargoTotal / cargoStored / cargoInTransit / cargoDelivered / tasksTotal / tasksQueued / tasksActive / tasksDelivered / tasksFailed / shipTasks / cartTasks / transferredUnits / averageDeliveryMinutes`（`logistics-types.ts:43-57`），`emptyLogisticsStats()`（`:59-75`）给全零初值。

### 2.4 常量

| 常量 | 值 | 语义 | 代码行 |
| --- | --- | --- | --- |
| `VEHICLE_UNLOAD_MINUTES` | 4 | 车辆到达后固定卸货分钟 | `transport-dispatcher.ts:32` |
| `MAX_SEEDED_VOYAGES` | 3 | 开局预置航次上限 | `:33` |
| `DEMAND_INTERVAL_MINUTES` | 3 | 店铺补货批次间隔 | `:53` |
| `MAX_OPEN_TASKS` | 12 | 未完成任务上限（queued/assigned/in_transit） | `:54` |
| `MAX_ACTIVE_VOYAGES` | 5 | 同时在航的货船上限 | `:55` |

## 3. 公式与流程

### 3.1 装卸工时

```
loadingMinutes(q, crew, kind)   = max(0.5, round(q × perUnit / max(1, crew) × 10) / 10)
unloadingMinutes(q, crew, kind) = max(0.5, round(q × perUnit / max(1, crew) × 1.15 × 10) / 10)
perUnit = kind === "bulk" ? 0.35 : 0.6   // 分钟/件
```

`loading-system.ts:4-8`（`perUnit` 在 `:5`，`max(1, crew)` 在 `:6`）；`unloading-system.ts:4-8`（`×1.15` 在 `:7`）。下限 0.5 分钟保证"1 件货 6 个船员"这类情况不会 0 秒完成；保留一位小数是为了让 UI 的分钟数稳定显示。

### 3.2 两种 dwell 不是同一个数

| 承运者 | dwell 时长 | 依据 |
| --- | --- | --- |
| 车辆 | **固定 4 分钟** | `VEHICLE_UNLOAD_MINUTES`（`transport-dispatcher.ts:32,355`） |
| 船 | **装卸公式算出** | `unloadingMinutes` / `loadingMinutes`（`:168-172`） |

例：漕船卸 60 件 bulk、6 名船员 → `60 × 0.35 / 6 × 1.15 = 4.0` 分钟；小船卸 6 件 crate、1 名船员 → `6 × 0.6 / 1 × 1.15 = 4.14` 分钟。也就是说船的 dwell 量级与车的 4 分钟接近，但**大船载得多并不更慢**（船员同时增加）。

### 3.3 两段式链路

```
船（ship 任务）              车（cart / porter 任务）
码头A ──→ 码头B ──[卸货 dwell]──→ 续派 porter 任务 ──→ 最近仓库（否则最近店铺）
                                                         └→ delivered、入库、clearRoute、setHomeZone
```

- 船到岸后：`cargo.status = "stored"`、`warehouses.store`、`transferredUnits += quantity`、`finishBerth`、ship 任务 `delivered`，随后**立刻**为同一件货建一条 `porter` 任务指向最近仓库（`transport-dispatcher.ts:173-198`）。
- 车到达后：`arrived → unloading`、起 4 分钟 dwell、到期 `cargo.status = "delivered"`、`tasksDelivered++`、`deliveryMinutes += minute − createdAt`、`currentLoad = 0`、`clearRoute()`、`setHomeZone(destination.zoneId)`（`:345-369`）。最后一步让车"就地过夜"而不是瞬移回原院。
- 因此**一件货可能产生两个任务**：运到码头的 ship 任务 + 从码头送走的 porter 任务。`tasksTotal` 与 `cargoTotal` 不相等是正常的。

### 3.4 需求生成（每 3 分钟一批）

`generateDemand`（`:265-302`）：累计满 3 分钟 → 若 `queued + assigned + in_transit ≥ 12` 则跳过 → 按 `demandCursor` 轮转店铺（按 id 排序，保证确定性）→ 源优先"最近仓库"，没有仓库则"最近码头"（`:280-283`）→ `quantity = 3 + floor(r × 6)`（`:286`）→ 建 `cart` 任务。随机数用 `seededRandom(`${seed}:demand:${cursor}`)`（`:284`），同 seed 同序列。

### 3.5 回程航次（最多 5 条并行）

`scheduleReturnVoyage`（`:217-262`）：条件依次是"无航线 → `capacity ≥ 20` → 在航数 < 5 → 有异侧空闲码头（优先）→ 有泊位"；`quantity = 8 + floor(r × 8)`、货类随机（`:231-233`）。`dispatch` 失败时**回滚** `tasks.pop()` + `cargos.delete()`（`:249-254`），注释写明"不留幽灵任务与幽灵货"。

### 3.6 车辆选择（`candidateVehicles`，`:416-430`）

1. 排除 `sedan_chair`（轿子不拉货）；
2. 只取 `idle / arrived / ready` 且无路线的车；
3. 优先 `capacity ≥ quantity`；不足则退化为全部候选；
4. 重货（`weight ≥ 8`）优先独轮车，否则优先人力车；同分按 id 排序。

派车时**逐个尝试**，成功才把任务标 `in_transit`（`:403-412`）。注释写明理由：一辆开不过去的车不能把任务吞掉，否则这个任务永远卡在 `queued`。

## 4. 决策与理由

### 4.1 为什么"货"与"任务"是两个实体

一件货可以被运两次（船 + 车），而"谁在运、什么时候起运"属于任务。合成一个实体就得在同一个对象上反复覆盖状态，`averageDeliveryMinutes` 也无从计算。分成两实体后，`cargo.status` 记货的物理位置，`task.status` 记某一段运输的进度，两者互为校验：实测 `tasksDelivered 1116 / tasksTotal 1130`、`cargoDelivered 600 / cargoTotal 614`，两个比例的差额都正好等于在途的 14，说明没有"任务完成而货没到"的错位。

### 4.2 为什么是两段式，而不是船直接送到店铺

汴河码头都在河边，店铺在街巷里，船到不了。两段式还有一个副作用是**让马车有活干**：521 个 ship 任务会产生大量 porter 任务，正好喂饱 22 台车（实测车辆总里程 1726.7 m、在途均值 8.47）。若改成"船直达"，河边的车就只剩店铺补货这一条线，街道会空。

### 4.3 为什么未完成任务上限 12、并行航次上限 5

这是两个方向的刹车：`MAX_OPEN_TASKS 12` 挡住"需求无限生成"，`MAX_ACTIVE_VOYAGES 5` 挡住"12 艘船全挤在河口"。5 恰好匹配 15 个泊位里可用的货运泊位规模——实测同时占用 6 个泊位、5 艘有航线。没有这两个上限，早期版本会出现任务表无限增长而船在排队，`averageDeliveryMinutes` 从 7.8 分钟涨到几十分钟（这是设计时的观察，非当前版本可复现的实测）。

### 4.4 为什么复用运输网与港口，而不新建一张"物流图"

物流需要的是"从哪个装卸区出发、到哪个装卸区结束"，这正是阶段 5 运输网已经有的东西（`LoadingZone.zoneId` / `nodeId`，见 50），而运输网本身是阶段 4 `WalkNetwork` 的适配产物。再建一张物流图意味着三份节点 id 要互相对齐——这正是 57 的 4.1 已经拒绝的做法。当前链路是：`WalkNetwork → TransportNetwork → PortFacility`，每层只加语义不加新坐标，`assignQueued` 里唯一需要的校验就是 `vehicles.zone(zoneId) !== null`（`:398`）：**车开不进去的装卸区，任务不下发**。

## 5. 实测数字

450 模拟分钟（05:00 起，seed `little-town-001`，本阶段验收实测）：

| 指标 | 值 |
| --- | --- |
| 货物总数 / 已交付 / 在途 | 614 / **600** / 14 |
| 任务总数 / 已交付 / 活跃 / 排队 / 失败 | 1130 / 1116 / 14 / 0 / **0** |
| 船运任务 / 陆运任务 | 521 / 609 |
| 累计转运件数 | 12322 |
| 平均交付时长 | **7.8** 分钟 |
| 仓库结存 | `cargoStored 0` |

读法：450 分钟交付 600 件，约 1.33 件/分钟；平均 7.8 分钟一单，其中包含寻路、过桥、装卸与末端 4 分钟 dwell。`tasksFailed 0` 是这套系统最重要的指标——它意味着从开局预置到全天补货，没有任何一件货因"车开不过去 / 船没有泊位 / 仓库满了"而丢单。

另外两条与 58 直接相关的实测：车辆总里程 1726.7 m、0 blocked（53）；船过桥 230 次、等桥 860.5 分钟（56）——这两项分别约束了陆段与水段的吞吐上限。

## 6. 已知限制与艺术化假设

1. **需求凭空生成**：店铺不卖货、库存不减少，`generateDemand` 每 3 分钟造一批新货。所以"600 件已交付"不代表消费了 600 件。
2. **`tasksDelivered 1116 > cargoDelivered 600`**：一件货两段运输各算一次任务完成，两个计数不可互相校验，只能各自与自己的总数比。
3. **`transferredUnits 12322` 是重复计数的搬运量**（船卸一次、车送一次各记一次），不能当"进城货量"读。
4. **没有真实排队**：`assignQueued` 每帧按任务数组顺序尝试，先建的任务先派；但船的分配用 `find` 取"第一艘空闲且 capacity ≥ 20"，不保证公平。
5. **车辆卸货固定 4 分钟**，与货量无关：一辆独轮车运 1 件与运 18 件都停 4 分钟。船则按公式，两者不统一是已知的不一致。
6. **重量单位是玩法化"石"**（`freight-types.ts:6`），8 种货的单位重量（0.5–1.8）没有史料对应，只用于"重货优先独轮车"这一个判断与仓库容量。
7. **未实现**：价格、商号、契约、损耗、退货、码头工人、夜间闭市。

## 7. 验证位置

- `tests/transport/integration/end-to-end-transport.test.ts`：全链路推进与 `logistics` 13 字段的验收实测。
- `tests/transport/ports/cargo-loading.test.ts` / `cargo-unloading.test.ts`：装卸公式的取整、下限与 `×1.15` 卸货加成（`:25-50`）。
- `tests/transport/ports/logistics-dispatch.test.ts`：派单、两段式链路与序号生成。
- 状态机：`logistics-types.ts:2` 的 5 态与 `:6-15` 的 9 态是唯一枚举来源，UI 与测试都从这里取。
- UI：`src/ui/panels/LogisticsPanel.tsx` 读 `logisticsStats()`。