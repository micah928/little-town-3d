# 59 · 水陆一体（Land–Water Integration）

> 数据来源：`src/simulation/transport-runtime.ts`（249 行）、`src/simulation/runtime/simulation-engine.ts`（180 行）、`src/simulation/initialize-town-simulation.ts`（65 行）、`src/simulation/traffic/*`（三件 129 行）、`src/ui/panels/TransportPanel.tsx`、`src/render/vehicles/VehicleRenderer.tsx`、`src/render/boats/BoatRenderer.tsx`、`src/render/logistics/PortCargoRenderer.tsx`。行号为当前工作区实测。
> 范围：50–58 的九个部分怎么拼成一台机器，以及拼起来之后哪些数字对得上、哪些没对上。

## 1. 设计目标与边界

### 1.1 目标

- 一条时钟：车、船、货、行人全部由 `SimulationEngine` 的同一个模拟分钟驱动，不允许各自 tick。
- 一条依赖链：`WalkNetwork → TransportNetwork → PortFacility →（车/船/货）`，单向，无回指。
- 一次快进等于多次小步：`advance(180)` 与 `advance(1) × 180` 必须同结果。
- 所有对外数据可 JSON 序列化，渲染层只读不写。

### 1.2 不做什么

1. 不引入 ECS 或通用实体框架：四类实体（车/船/货/人）各有自己的系统类。
2. 不做存档与回放：`TransportRuntime` 没有 `serialize`，重开即重来。
3. 不做多线程 / Worker：全部在主线程，靠批渲染与实例化顶性能。
4. 不做"车等船、船等车"的双向让行；桥面与桥洞是两条独立通道（见 56 的 4.5）。
5. 不做统一调度中心：现有编排是固定顺序的六步循环，不是事件总线。

## 2. 数据结构

### 2.1 TransportSource（对外契约）

| 方法 | 语义 | 代码行 |
| --- | --- | --- |
| `advance(simMinutes, minute)` | 推进一整个交通世界 | `transport-runtime.ts:59` |
| `vehicleTransforms()` | 车的位置/朝向/轮角，渲染直读 | `:60` |
| `boatTransforms()` | 船的位姿、桅杆 extension | `:61` |
| `summary()` | 面板用的聚合快照 | `:62` |
| `logisticsStats()` / `trafficStats()` | 两个子系统的统计 | `:63-64` |

### 2.2 TransportSummary 的七块

| 字段 | 类型 | 内容 | 代码行 |
| --- | --- | --- | --- |
| `vehicles` | `VehicleSummary` | total/moving/waiting/loading/idle/blocked/averageSpeed/totalDistance | `:49` |
| `boats` | `BoatSummary` | total/sailing/waiting/docked/unloading/blocked/averageSpeed | `:50` |
| `traffic` | `TrafficStats` | 7 项（见 2.3） | `:51` |
| `logistics` | `LogisticsStats` | 13 项（见 58） | `:52` |
| `ports` | `PortSummary[]` | 每设施 7 字段 | `:53` |
| `network` | `TransportNetworkSummary` | 8 个计数 | `:54` |
| `bridges` | `BoatSystem["bridgeReport"]` | 每桥净空与通行次数 | `:55` |

`PortSummary { id, kind, label, storedWeight, stackCount, dockedBoatIds[], vehicleIds[] }`（`:27-35`）；`TransportNetworkSummary` 八项为 nodes/edges/loadingZones/narrowEdges/bridgeEdges/waterwayNodes/waterwayEdges/dockingSlots（`:37-46`）。

### 2.3 TrafficStats

`narrowEdges / narrowClaims / narrowWaits / intersectionReservations / pedestrianYields / bridgeWaiting / blockedVehicles`（`traffic/traffic-types.ts`）。注意这七项里有两项当前恒为 0——见 6.1。

## 3. 编排

### 3.1 构造顺序（`transport-runtime.ts:90-114`）

```
buildWalkNetwork(town)                       // 阶段 4 的图，239 : 269
  → buildTransportNetwork(town, walk)        // 适配成 195 : 225
  → buildWaterwayNetwork(town)               // 独立的水上图，52 : 51
  → buildPorts(transport, waterway)          // 投影成 33 个设施
  → VehicleSystem / BoatSystem               // 各自建图、建队
  → LogisticsDispatcher(ports, boats, vehicles, seed)
  → TrafficController(vehicles.graph, boats.bridges)
  → createFleet(DEFAULT_VEHICLE_COUNTS | 覆盖)   // 22 台
  → createFleet(DEFAULT_BOAT_COUNTS | 覆盖)      // 12 艘
  → logistics.seed()                          // 开局 3 条航次
```

`seed` 取自 `town.config.seed`（`:108`），所以同一座城每次跑出的货单一致。依赖是单向的：`物流 → 船/车`、`交通 → 车图 + 桥`，没有任何子系统反向持有 `TransportRuntime`。

### 3.2 一帧的六步（`advance`，`:120-140`）

`advance(simMinutes, minute)` 先按 `CHUNK_MINUTES = 1`（`:20`）切片，每片依次：

1. `traffic.update(vehicles.frames())`：按 id 升序重置并重新申领窄路（`traffic-controller.ts:64-72`）。
2. `vehicles.advance(chunk, { pedestrianCountAt, narrowHold })`：注入两个回调——行人密度与窄路让行（`:128-131`）。
3. `boats.advance(chunk, cursor)`：船、桅杆、桥预约。
4. `logistics.advance(chunk, cursor)`：船卸货 → 车卸货 → 生成需求 → 派单。
5. `dispatchAmbient(chunk)`：每 2 分钟最多派 3 台空车去随机装卸区（`:22-23,143-157`）。
6. `dispatchAmbientBoats(chunk)`：每 7 分钟让一艘小船去别的泊位巡游（`:24-25,160-179`）。

最后统计 `waitingForBridge` 的船数并写回 `traffic.recordBridgeWait`（`:136-137`）。顺序不可交换：交通先申领、车再动、船再动、物流最后对账——反过来的话，物流会看到"刚出发还没动"的车，把 task 误判为在途失败。

### 3.3 与仿真引擎的接缝

`SimulationEngine.advanceRealMs`（`:102-114`）用 `pedestrianMinute` 作为**唯一的连续模拟时间**，同时喂给行人与交通：`transportSource?.advance(simMinutes, this.pedestrianMinute)`（`:110`）。`fastForward`（`:116-128`）走同一条口子（`:125`），所以 60× 快进与实时同步。`attachTransportSource`（`:134-136`）让引擎可在测试里拿到空实现。

装配在 `initialize-town-simulation.ts:41-51`：步行网建两次（引擎一次、`TransportRuntime` 内部一次），`transportAssets` 复用外部那份，行人系统先建、再作为第 5 个参数注入 `TransportRuntime`（`:50`）——因此车的行人探针能真的看到人，而不是永远读到 0。

### 3.4 渲染与 UI 的读口

| 消费方 | 读什么 | 代码行 |
| --- | --- | --- |
| `VehicleRenderer` | `engine.vehicleTransforms()`，批次容量 `max(24, live + 4)` | `VehicleRenderer.tsx:16-17` |
| `BoatRenderer` | `engine.boatTransforms()`，固定 32 艘批次 | `BoatRenderer.tsx:19`、`boat-parts.ts:9` |
| `PortCargoRenderer` | `engine.transportSummary().ports` → 货箱布局 | `PortCargoRenderer.tsx:53` |
| `TransportPanel` | `transportSummary()`，500 ms 轮询 | `TransportPanel.tsx:11,18,33` |
| `PortPanel` / `LogisticsPanel` / `TrafficStatisticsPanel` | 同一个 summary 的三个切片 | `PortPanel.tsx:20` 等 |

渲染层三个距离常量：船 `BOAT_HIDE_DISTANCE 420`（`boat-parts.ts:7`）、车 `VEHICLE_HIDE_DISTANCE 400`（`vehicle-models.ts:89`）、货箱全局 400 实例（`cargo-stack-layout.ts:4`）。

## 4. 决策与理由

### 4.1 为什么按 1 分钟切片

`advance(180)` 若不切片，车会一次走 180 分钟的路、绕过所有中途判定（窄路、行人、桥预约）。切片后每次只有 1 分钟的位移，判定点足够密。代价是快进要循环 180 次——实测 450 分钟 ×（22 车 + 12 船 + 1130 任务）在 Node 里仍是秒级，够用。`1e-9` 容差（`:124`）防止浮点小数把最后一片吞掉。

### 4.2 为什么交通是"注入回调"而不是"持有系统引用"

`vehicles.advance` 只拿两个函数：`pedestrianCountAt(x,z,radius)` 与 `narrowHold(vehicleId)`（`:128-131`）。车辆系统因此不知道行人系统与交通控制器的存在，测试里可以塞 `() => 0` 直接跑。这是本项目里"依赖倒置"用得最实的一处：跨系统只传 2 个函数，不传 2 个对象。

### 4.3 为什么行人在前、交通在后

行人系统先建（`initialize-town-simulation.ts:45-46`），再作为参数进 `TransportRuntime`（`:50`）。反向（交通先建、行人后注入）需要 setter 与"未注入时"的空态分支，且第一帧车的探针会读到空。单向构造把这类时序问题消掉。

### 4.4 为什么整条链从 `WalkNetwork` 出发（复用 vs 重造的总账）

阶段 5 没有另造城市几何：街、巷、河岸、广场、码头、桥面全部来自阶段 4 的步行网与阶段 2.5 的河道/桥梁数据。运输网做的是**加宽与过滤**（`usable = width − 1.4`，桥面 `− 2.6`，见 50），水运网做的是**另起一张图但复用同一套搜索器与折线采样**（见 54、55 的 4.3）。

这条选择的代价写在数字里：`WalkNetwork` 239 节点 / 269 边 → `TransportNetwork` 195 节点 / 225 边（砍掉 44 节点 / 44 边，主要是人行小径与过窄巷道）；`PortFacility` 33 个 = 装卸区 33 个（零新增坐标）；`WaterwayNetwork` 52 / 51 是唯一独立生成的一张图。如果重造一张车辆专用图，这 195 个节点的对齐工作与两套 id 的对账成本会立刻出现，而且"车能到、人不能到"的怪现象会不可避免。

### 4.5 为什么把 `seed()` 放在构造函数末尾而不是第一次 `advance`

开局就要有船在动，否则快进 1 分钟时河面是空的。`seed()` 同时重置两个序号（任务 `tt-####`、货 `cg-####`），保证"同一座城 → 同一批货单"。

## 5. 实测数字

450 模拟分钟（05:00 起，seed `little-town-001`）横向对账：

| 层 | 规模 | 今天的动态 |
| --- | --- | --- |
| 步行网 | 239 节点 / 269 边 | 阶段 4 的存量，本阶段只读 |
| 运输网 | 195 节点 / 225 边 / 33 装卸区 / 2 桥边 / 35 窄边 | 22 台车，在途均值 8.47、峰值 17、总里程 1726.7 m、0 blocked |
| 水运网 | 52 节点 / 51 边 / 15 泊位 | 12 艘船，在航 1、等待 4、系泊 2、装卸 5、blocked 0 |
| 港口 | 33 设施（码头 15 / 仓库 2 / 店铺 16） | 泊位占用 6、有航线 5 |
| 桥 | 2（虹桥 / 东便桥） | 通行 221 / 9 次、降桅 524 次、等桥 860.5 分钟 |
| 物流 | 614 件货 / 1130 任务 | 交付 600 件、任务交付 1116、失败 0、平均 7.8 分钟 |
| 车辆路径缓存 | 1278 请求 / 568 命中 | 命中率 44.4%、平均 0.134–0.252 ms |

一致性校验：`tasksDelivered 1116 + tasksActive 14 = 1130` ✓；`cargoDelivered 600 + cargoInTransit 14 = 614` ✓；`shipTasks 521 + cartTasks 609 = 1130` ✓；两座桥通行 221 + 9 = 230 = `boatStats.crossings 230` ✓；`validateTransportNetwork` 与 `validateWaterway` 均 `valid: true` ✓。

不匹配但可解释：`tasksFailed 0` 而 `tasksDelivered 1116 < tasksTotal 1130`——差的 14 就是仍在途的那批（船在卸、车在路上）。`tasksDelivered (1116) ≫ cargoDelivered (600)`——一件货两段运输各记一次任务完成（见 58 的 6.2）。

## 6. 已知限制

1. **十字路口预约是死代码**：`intersection-reservation.ts` 的 `reserve` 从未被 `TransportRuntime` 调用，`traffic.stats()` 只读 `size`，所以实测 `intersectionReservations 0`、`narrowClaims 0`、`pedestrianYields 0`。窄路让行（`narrow-road-control`）已接线但 450 分钟内零触发——35 条窄边上一辆车都没遇到对向来车，说明当前车流还没密到能考验互让。这是本阶段最值得怀疑的一组"健康指标"：它们不是"没有冲突"，而是"没有检测到"。
2. **船运吞吐极低**：12 艘船里只有 1 艘在航，同时占用 5 条回程航次上限中的 5 条（`MAX_ACTIVE_VOYAGES`），说明瓶颈在泊位与装卸节奏，不在船数。
3. **步行网建两次**：`initialize-town-simulation.ts:41` 与 `TransportRuntime` 构造函数内部各建一次；同 seed 结果一致，但白算一遍（约 200 节点的生成 + 校验）。
4. **没有存档**：整条链只有构造，没有序列化；刷新即回到 05:00。
5. **渲染上限写死**：船 32 批次、车 `max(24, live+4)`、货箱 400 实例。超出部分直接不画，不报错——若未来把船加到 40 艘，画面会静默少 8 艘。
6. **`TransportSummary.bridges` 是 `BoatSystem` 方法的返回类型**（`transport-runtime.ts:55`），把船的私有形状泄进了聚合契约；改船的报告字段会连带改 summary 的类型。
7. **未实现**：车船互让、跨系统事件、时间表（班船）、夜间闭桥、存档回放。

## 7. 验证位置

- `tests/transport/integration/end-to-end-transport.test.ts`：450 分钟级全链路对账（第 5 节的每个数都出自同一次验收实测）。
- `tests/transport/land-network.test.ts` / `tests/transport/waterway/waterway-network.test.ts`：两张图的规模、校验与桥净空。
- `tests/transport/integration/river-to-port.test.ts:15-19` / `port-to-cart.test.ts:15-23`：`TransportRuntime` 的构造顺序与子系统接线。
- `tests/simulation/runtime/simulation-integration.test.ts`：引擎推进、快进与居民日程的集成。
- `src/ui/panels/TransportPanel.tsx:11` 的 `TRANSPORT_POLL_MS = 500` 是 UI 侧唯一的刷新节奏来源。