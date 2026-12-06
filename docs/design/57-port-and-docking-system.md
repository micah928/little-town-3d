# 57 · 码头与停泊系统（Port and Docking System）

> 数据来源：`src/world/ports/port-types.ts`（34 行）、`port-generator.ts`（57 行）、`port-validation.ts`（32 行）、`src/simulation/ports/dock-manager.ts`（81 行）、`src/world/waterway/dock-slots.ts`（23 行）、`src/world/waterway/waterway-generator.ts`（230 行）、`src/simulation/boats/boat-agent.ts`（286 行）。行号为当前工作区实测。
> 范围：货从哪上岸、船停哪儿、一个泊位能被几艘船占。货物本身见 58，航道见 54。

## 1. 设计目标与边界

### 1.1 目标

- 让物流层能说"送到哪个码头/仓库/店铺"，而不是"送到某个网络节点 id"。
- 一个泊位同一时刻只停一艘船，占位可查、可释放、可在世界重建后清理。
- 泊位的船型白名单来自码头类型（客运 / 货运），不需要每艘船自己判断。
- 容量有限：仓库能堆多少、店铺能放多少，都有数。

### 1.2 不做什么

1. 不建码头建筑与栈桥：码头本体是阶段 2.5 的河岸几何加一个装卸区节点，`ports` 不产出任何 Mesh。
2. 不做起重机、跳板、缆桩、系泊缆绳的动画。
3. 不做锚地与待泊区排队（排队只有"预约不通过就等"这一种）。
4. 不做潮汐与水位变化，`waterLevel` 恒为 0（见 56）。
5. 不做码头工人工种：装卸时间由船的 `crew` 决定，没有独立的码头班组。

## 2. 数据结构

### 2.1 PortFacility

| 字段 | 类型 | 语义 | 代码行 |
| --- | --- | --- | --- |
| `id` | `string` | `"port-" + ownerId` | `port-types.ts:7`，`port-generator.ts:22` |
| `ownerId` | `string` | 码头/仓库/店铺 id | `port-types.ts:8` |
| `kind` | `"dock" \| "warehouse" \| "shop"` | 三类设施 | `port-types.ts:3,9` |
| `label` | `string` | 中文名，来自装卸区 | `:10` |
| `zoneId` | `string` | 对应的 `LoadingZone.id`（车停这儿） | `:12` |
| `nodeId` | `string` | 运输网节点，车辆寻路的起终点 | `:13` |
| `position` | `WorldPoint3` | 世界坐标 | `:14` |
| `capacity` | `number` | 容量（重量单位，见 3.2） | `:15` |
| `dockId?` | `string` | 仅码头有，等于 `ownerId` | `:17`，`port-generator.ts:32` |
| `slotIds` | `string[]` | 泊位 id；非码头为空数组 | `:18`，`port-generator.ts:20` |

`PortDiagnostics`（`port-types.ts:21-28`）六项：`facilityCount / dockCount / warehouseCount / shopCount / docksWithoutSlots[] / duplicateOwnerIds[]`。`PortAssets { version, facilities, diagnostics }`（`:30-34`）。

### 2.2 容量与版本

`CAPACITY: { dock: 240, warehouse: 600, shop: 40 }`（`port-generator.ts:5`）。`version = transport.version + ":ports:" + facilities.length`（`:45`），即 `little-town-001:walk:239:269:transport:195:225:ports:33`。

### 2.3 DockingSlot

字段见 54 的 2.4。本层只用三个：`dockId`（归属）、`allowedBoatTypes`（白名单）、`position/heading`（靠泊位姿）。泊位 id 形如 `ds-<dockId>`，一座码头一个泊位（`waterway-generator.ts:186-192`）。

### 2.4 DockManager

| 成员 | 语义 | 代码行 |
| --- | --- | --- |
| `isFree(slotId)` | 无人占用 | `dock-manager.ts:18-20` |
| `occupant(slotId)` | 占用者 id 或 null | `:22-24` |
| `occupy(slotId, boatId, minute)` | 已被他人占用则返回 false；成功记 `BerthState{slotId,boatId,since}` | `:26-32` |
| `release(boatId)` | 按船释放，返回原泊位 id | `:34-40` |
| `berthOf(boatId)` | 该船的泊位与起始分钟 | `:42-44` |
| `prune(liveBoatIds)` | 世界重建后清掉幽灵泊位 | `:51-60` |
| `freeSlotFor(slots, dockId, boatType, manager)` | 该码头下"船型允许且空闲"的第一个泊位 | `:64-73` |
| `isBerthClose(position, slot)` | 距离 ≤ `DOCK_ARRIVAL_RADIUS`（1.6 m） | `:79-81` |

## 3. 流程与公式

### 3.1 港口是装卸区的投影（不是新数据）

`buildPorts(transport, waterway)`（`port-generator.ts:12`）遍历 `transport.network.loadingZones`，每条装卸区生成一个 `PortFacility`；只有 `kind === "dock"` 时把 `waterway.network.slots` 里 `slotId.dockId === ownerId` 的泊位挂上（`:20`）。输出按 `id` 排序（`:35`），保证同 seed 字节一致。

于是三层是同一批点的三种视角：

| 层 | 单元 | 谁用 |
| --- | --- | --- |
| 步行网 | `WalkNode` / 码头入口 | 行人（阶段 4） |
| 运输网 | `LoadingZone` + `TransportNode` | 车辆寻路与停靠（50） |
| 港口 | `PortFacility` | 物流下单、库存、UI（58） |

### 3.2 停靠流程（一帧里的六步）

1. **派单**：`BoatSystem.dispatch(boatId, slotId, taskId)` 先要求"槽空闲或本人持有"，否则 `release("slot-busy")`（`boat-system.ts:106-132`）。
2. **寻路**：`findBoatPath` 按吃水/宽/长筛边（见 54），失败则 `release("no-route:" + reason)`。
3. **接近**：剩余航程 ≤ `BERTH_APPROACH`（26 m）时不再由桥区拦（`boat-agent.ts:134-141`），速度 ×0.55。
4. **靠泊**：`berth()` 在 >3×`BERTH_RADIUS`（5.6 m）时朝泊位转向并按 `min(1.2, dist × 0.5)` 前移；进入 4.2 m 内直接吸附 `slotPosition/slotHeading`（`:251-269`）。
5. **占位**：`docks.occupy(slotId, boatId, minute)`；成功才把 `bridgePassed` 累加进 `crossings`、释放桥预约、升桅，`state = cargo > 0 ? "unloading" : "loading"`（`boat-system.ts:158-170`）。
6. **离泊**：`udock` 释放泊位并置 `ready`（`:182-187`）；`finishBerth` 置 `ready` 但保留泊位（`:176-180`）。

### 3.3 泊位白名单

`waterway-generator.ts:190`：`dock.type === "passenger"` → `[passenger, combo, pleasure, fishing]`；否则 `[caochuan, freighter, combo, fishing]`。`combo` 与 `fishing` 两侧都能停，这就是它们"既跑客运又跑货运"的代码依据。

### 3.4 容量单位

`capacity` 与货物 `weight` 同单位（约等于"担"的玩法化取值，见 58 的 `FREIGHT_TYPES`）。`WarehouseSystem.store` 在 `当前重量 + 新重量 > capacity` 时返回 false（`warehouse-system.ts:19-30`），所以 600 的仓库堆不下第 601 单位，货会留在船上继续占泊位——这是容量真正起作用的地方。

## 4. 决策与理由

### 4.1 为什么港口是"投影"，不是独立生成的设施

独立生成会立刻产生对账问题：泊位挂在某座码头，码头挂在某个装卸区，装卸区挂在某个运输网节点——四份数据四套 id，任何一处漏建都表现为"船停在一个不存在的地方"。改成投影后，`facilities.length === loadingZones.length` 是恒等式（实测 33 = 33），`validatePorts` 只需校验 `zoneId` 与 `slotIds` 是否真实存在（`port-validation.ts:15-29`）。

### 4.2 为什么一泊位只停一艘船

与 56 的桥预约同源：洞里和泊位都是"唯一资源"，互让没有自由度。区别是泊位可以**主动拒绝**（`occupy` 返回 false），而桥只能等。代价是 15 个泊位就是 15 艘并发上限（实测占用 6、有航线 5），吞吐被泊位数卡死；收益是"两条船叠在同一个泊位上"这种视觉灾难不可能发生。

### 4.3 为什么船型白名单放在泊位而不是船上

放在船上意味着"客船自己知道不能停货码头"，每加一种船型就要改一遍船。放在泊位上，新增船型只需在生成器里决定它进哪个白名单，船本身对码头无知识。这也让 `freeSlotFor`（`dock-manager.ts:64-73`）能用一条 `find` 完成筛选。

### 4.4 为什么复用阶段 4 的装卸区，而不是新建"码头节点"

阶段 4 的 `dock-connector` 已经把码头连到了步行网（`walk-network-generator`），阶段 5 的运输网又把它升级成 `loading-zone` 边（宽 2.6 m，可用 1.2 m，只放独轮车/人力车，见 50）。如果码头再自建一套节点，就会出现"车能到的码头"和"船能到的码头"两个不同的集合。现在两者是同一批 `ownerId`：车的 `zoneId` 与船的 `slot.dockId` 都是它。实测 15 个码头在两侧一一对上，`validatePorts` 与 `validateWaterway` 都 valid。

## 5. 实测数字

- 设施 33 个 = 码头 15 + 仓库 2 + 店铺 16，与运输网装卸区数量完全一致；`ports` 版本号尾段 `:ports:33`。
- 泊位 15 个，一码头一个；`DOCKFREE { slots: 15, occupied: 6, boatsWithRoute: 5 }`（450 分钟末）。
- 容量：码头 240 × 15、仓库 600 × 2、店铺 40 × 16；全程 `cargoTotal 614`、`cargoStored 0`、`cargoInTransit 14`——600 件已交付，仓库没有积压到接近上限。
- 校验：`validatePorts` errors 0 / warnings 0；`docksWithoutSlots` 为空。
- 靠泊容差：`BERTH_RADIUS 1.4`（吸附）、`BERTH_APPROACH 26`（不再被桥拦）、`DOCK_ARRIVAL_RADIUS 1.6`（`dock-slots.ts:19`）。三者的关系是 1.4 < 1.6 < 26：吸附半径小于"算到达"半径，避免船在到达边界上抖。
- 桥在码头附近时优先靠泊：`BERTH_APPROACH` 的判断排在桥判断之前（`boat-agent.ts:134-141`），实测 `bridgeWaiting` 只有 4，说明没有船被卡在"已过桥却还在等桥"的状态。

## 6. 已知限制与艺术化假设

1. **一座码头只有一个泊位**：`waterway-generator.ts` 每码头生成一个 `DockingSlot`，所以 15 个码头就是 15 个泊位。真实汴河码头是连续岸线，可同时靠泊多船。
2. **没有排队公平性**：`freeSlotFor` 取"第一个空闲"，先到先得但不保证 FIFO；一艘船可能反复抢不到同一个泊位。
3. **容量从不触发拒绝**：实测 `cargoStored 0`、`cargoInTransit 14`，仓库远未打满，240/600/40 这三个数在 450 分钟内没有被真正考验过。
4. **码头的视觉规模与容量无关**：渲染层每设施最多画 6 个货箱、全局上限 400（`cargo-stack-layout.ts:4,7`），所以"仓库 600 容量"在画面上永远只有 6 摞箱子。
5. **靠泊是吸附不是物理**：进入 4.2 m 内直接设位姿，没有缆绳、没有碰撞、没有横向漂移。
6. **`prune` 只在世界重建时用**，正常运行期若船对象被删而没有先 `release`，泊位会一直显示被占（当前没有删除路径，属潜在风险）。
7. **容量数值是玩法化取值**（240/600/40），不是宋代码头的史料数字；不得表述为考据。

## 7. 验证位置

- `tests/transport/ports/dock-slots.test.ts:17,63`：`buildPorts` 的投影与 `validatePorts` 的错误/警告。
- `tests/transport/ports/dock-slots.test.ts`：泊位白名单、`slotsForDock` 的确定性排序与 `DockManager` 的占位/释放/`prune`/`freeSlotFor`。
- `tests/transport/integration/river-to-port.test.ts` / `port-to-cart.test.ts`：船到港 → 卸货 → 马车接力的两段链路；泊位占用与 `ports` 汇总为验收实测。
- UI：`src/ui/panels/PortPanel.tsx` 读 `transportSummary().ports`；渲染：`src/render/logistics/cargo-stack-layout.ts:69`（`cargoFacilitySlots`）、`:87`（`layoutCargoCrates`）。