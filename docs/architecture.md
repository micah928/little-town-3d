# Little Town 3D 架构说明

> 阶段 6 收尾版本。数据来源：src/ 全量目录、src/world/generation.ts、src/simulation/population-world.ts、src/simulation/initialize-town-simulation.ts、src/simulation/transport-runtime.ts、src/simulation/economy/economy-runtime.ts、src/render/scene/TownScene.tsx、src/render/scene/BianjingScene.tsx。

## 总体架构

```mermaid
flowchart TD
    subgraph Core["core/ — 纯逻辑（Node 可跑）"]
        T[types/index.ts]
        R[random/index.ts<br/>FNV-1a + mulberry32]
        M[math/index.ts]
        E[events/index.ts]
    end

    subgraph Sim["simulation/ — 模拟引擎（无 react / three）"]
        C[clock/<br/>SimulationClock + CLOCK_SPEEDS]
        POP[residents / households<br/>occupations / schedules]
        RT[runtime/<br/>engine + runner + snapshot]
        NAV[navigation/<br/>A* + 路径缓存 + 地点索引]
        TRV[resident-travel/<br/>出行计划 + 出发调度]
        PED[pedestrians/<br/>代理 + 移动 + 避让]
        VNAV[vehicle-navigation/<br/>A\* + 路径缓存 + 路线校验]
        VEH[vehicles/<br/>车辆代理 + 移动 + 转向 + 跟车]
        BNAV[boats/<br/>船只代理 + 航道寻路 + 靠泊]
        BRG[bridge-navigation/<br/>桥孔净空 + 桅杆 + 桥区预约]
        PRT[ports/<br/>泊位管理 + 装卸]
        LOG[logistics/<br/>货物 + 任务 + 调度 + 仓储]
        TRF[traffic/<br/>窄路 + 路口 + 人车 + 河运]
        XRT[transport-runtime.ts<br/>车辆 / 船舶 / 港口 / 物流 / 交通总装]
    end

    subgraph Style["data/styles/ — 风格配置包"]
        NS[northern-song/<br/>street / river / architecture / commerce / material / props]
    end

    subgraph World["world/ — 城市数据（可 JSON 序列化）"]
        MW[现代管线：roads blocks parcels zoning buildings landscape]
        HW[汴京管线：river bridges historical-streets<br/>historical-buildings commerce historical-props]
        WNAV[navigation/<br/>步行网络 + 建筑入口 + 校验]
        WTRA[transport/<br/>陆路运输网络 + 通行限制 + 校验]
        WWAT[waterway/<br/>航道 + 泊位 + 校验]
        WVEH[vehicles/ + boats/<br/>车型 / 船型预设与尺寸]
        WPRT[ports/<br/>港口设施 + 校验]
        GEN[generation.ts<br/>stylePreset 分派]
    end

    subgraph Render["render/ — three.js 场景"]
        TC[TownCanvas.tsx]
        TS[scene/TownScene.tsx<br/>按 stylePreset 分支]
        MOD[现代渲染器：town/*]
        BJ[汴京渲染器：bridges / traditional-buildings<br/>shopfronts / historical-props / 水面]
        RP[people/<br/>行人 InstancedMesh + 路线 + 调试图层]
        RV[vehicles/ + boats/<br/>车船 InstancedMesh]
        RL[logistics/ + ports/ + traffic-effects/<br/>货堆 / 泊位 / 航道 / 接驳线]
        CC[camera/CameraController.tsx]
    end

    subgraph UI["ui/ — React UI"]
        CP[ControlPanel.tsx]
        BP[BuildingInfoPanel.tsx]
        RB[RegenerateBar.tsx]
        PN[panels/<br/>8 个居民面板 + 时间条]
        MV[panels/ResidentMovementPanel<br/>panels/NavigationInfoPanel<br/>controls/Follow + RouteVisibility]
        TV[panels/Transport + VehicleDetail + BoatDetail<br/>Port + Logistics + TrafficStatistics<br/>controls/TransportSceneControl]
    end

    subgraph Store["render/store/"]
        Z[useTownStore.ts<br/>world / config / 图层 / 机位 / focusRequest]
        S[useSimulationStore.ts<br/>engine / snapshot / 选中居民 / 暂停 / 倍速]
        P[pedestrian-ui-store.ts<br/>跟随居民 / 路线可见 / 调试图层]
        TU[transport-ui-store.ts<br/>选中车辆 / 船舶 / 跟随 / 交通图层]
    end

    Core --> Sim
    Core --> World
    Style --> World
    World --> Sim
    World --> WNAV
    WNAV --> NAV
    NAV --> TRV
    TRV --> PED
    World --> WTRA
    World --> WWAT
    WTRA --> VNAV
    WWAT --> BNAV
    VNAV --> VEH
    BNAV --> BRG
    VEH --> XRT
    BNAV --> XRT
    PRT --> XRT
    LOG --> XRT
    TRF --> XRT
    XRT --> RT
    Sim --> S
    TU --> TV
    S --> TV
    S --> RV
    P --> MV
    S --> PN
    S --> MV
    S --> Render
    S --> RP
    World --> Render
    World --> Z
    Z --> UI
    Z --> Render
```

## 分层规则

| 层 | 职责 | 禁止依赖 |
|---|---|---|
| core | 类型 / 确定性随机 / 数学 / 事件 | React / three / DOM |
| simulation | 时钟 / 居民 / 家庭 / 职业 / 日程 / 运行时（阶段 3）；A\* 寻路 / 路径缓存 / 出行调度 / 行人移动（阶段 4）；车辆 / 船舶 / 桥孔 / 港口 / 物流 / 交通（阶段 5）；商品 / 库存 / 账户 / 交易 / 定价 / 生产 / 采购 / 居民需求 / 经济运行时（阶段 6） | react / three / DOM |
| data/styles | 风格参数（街宽 / 河宽 / 建筑原型 / 色板 / 道具表） | three / React |
| world | 生成城市数据（现代 + 汴京两条管线） | React / three |
| render | three.js 场景、几何合批、材质 | 业务决策 |
| ui | 面板 / 按钮 / 图层开关 | 每帧实体数据 |
| app | 三段式布局与挂载 | 业务逻辑堆叠 |

## 双管线分派

`src/world/generation.ts` 第一行即分流，现代路径零改动：

```ts
if (config.stylePreset === "northern-song-bianjing") return generateBianjingTown(config);
// ……以下为阶段 1/2 的现代小镇生成逻辑，未修改
```

汴京管线（`src/world/historical-generation/bianjing-generator.ts`）顺序固定：

```text
generateRiver → generateBridges → buildStreetLayout → generateHistoricalRoads
  → generateHistoricalBlocks → generateHistoricalParcels → generateHistoricalBuildings
  → generateStorefronts → generateHistoricalProps → generateRiverBanks
  → docksWithAccess / bridgeheadPoles / greenSpaces → TownWorld
```

渲染侧同名分派：`src/render/scene/TownScene.tsx` 在 `world.stylePreset === "northern-song-bianjing"` 时返回 `BianjingScene`，否则沿用现代场景组件。

## 确定性随机

所有生成器只从 `seededRandom(seedString)` 取数，种子按用途分命名空间，互不干扰：

| 用途 | 命名空间 | 文件 |
|---|---|---|
| 街网抖动 | `seed:northern-song:streets` | src/world/historical-streets/road-layout.ts:54 |
| 街区 | `seed:northern-song:blocks` | src/world/historical-streets/historical-block-generator.ts:37 |
| 地块切条 | `seed:northern-song:parcels` | src/world/historical-streets/historical-parcel-generator.ts:29 |
| 建筑选型与尺寸 | `seed:northern-song:architecture` | src/world/historical-buildings/historical-building-generator.ts:78 |
| 店铺与摊棚 | `seed:northern-song:commerce` | src/world/commerce/streetfront-generator.ts:18 |
| 街道道具 | `seed:northern-song:props` | src/world/historical-props/street-prop-generator.ts:18 |
| 码头与河岸 | `seed:northern-song:docks` | src/world/river/river-bank-generator.ts:20 |

因此改材质、改店铺密度不会挪动地块与建筑位置。

## 核心数据流

1. **生成流**：`useTownStore.regenerate()` / `setStyle()` → `generateTown({ config })` → 新的 `TownWorld` → 各渲染器 `useMemo` 重建几何。
2. **随机流**：见上表；`Math.random` 不进 world/core。
3. **状态流**：Zustand 存 `world` / `config` / 图层开关 / 机位 / 选中建筑；几何顶点不进 React state。
4. **时间流**：`SimulationRunner` 自己持有 rAF 循环（`src/simulation/runtime/simulation-runner.ts`），每帧 `engine.advanceRealMs(dt)` 推进 `SimulationClock`，每 250 ms 发布一次快照；`useSimulationStore` 订阅后写入 Zustand，时间条与面板再读它。阶段 2 的 `CityClock` 仍存在但只服务现代 HUD，未被渲染层接入。
5. **事件流**：`core/events` 的 `Emitter` 供模拟层内部解耦，不跨层广播到 React。

## 模拟层装配顺序（阶段 3）

`src/simulation/population-world.ts` 的 `buildPopulationWorld` 是唯一装配入口，顺序固定：

1. 居民：`generateResidents`（seed 命名空间 `:population`）
2. 家庭：`generateHouseholds`（住宅判定只认 `deriveHousingCapacity`，容量是硬上限）
3. 职业与岗位：`generateOccupations` → `assignWorkplaces`（按工作点分组 + 轮次 round-robin）
4. 营业时间：`alignOpeningHours` 由当班者日程反推，写回 `workplace.openingHours` 与 `Business.openingHours`
5. 日程：`generateSchedules`（9 模板，地点槽位回退到自家）
6. 校验：`validateSchedules`（重叠 / 空洞 / 越界 / 活动-地点 / 营业时间）

`initializeTownSimulation(world)` 在其上再装配 `SimulationEngine` + `SimulationRunner`；`useSimulationStore` 在世界变化时 dispose 旧 engine 并重建，保证 regenerate / 换风格后模拟与世界一致。

## 步行网络与行人装配（阶段 4）

`src/simulation/initialize-town-simulation.ts` 在引擎之后追加五步，全部为纯数据或纯模拟对象：

1. `buildWalkNetwork(town)` → `WalkNetwork` + `BuildingEntrance[]` + `WalkNetworkDiagnostics`
2. `validateWalkNetwork(assets, town)`（孤立节点 / 端点漂移 / 宽度区间 / 非桥边越水 / 连通分量数）
3. `buildWalkGraph(network)` → 邻接表 + 节点/边索引
4. `buildLocationIndex(town, assets)` → 地点 id ↔ 步行节点 id（建筑走入口、码头/绿地/道路按几何就近）
5. `new PedestrianSystem({ context, assets, graph, locations })` → `engine.attachPedestrianSource(pedestrians)`

时间量纲的唯一来源是 `SimulationClock`：**1 实秒 = 1 模拟分钟**（`src/simulation/clock/simulation-clock.ts` 的 `msPerMinute = 1000 / speed`）。引擎因此维护第二只小数时钟 `pedestrianMinute`，按 `simMinutes = elapsedMs * speed / 1000` 累加后交给 `PedestrianSystem.advance(simMinutes, pedestrianMinute)`；时钟本身仍按整分钟步进，行人侧不受整分钟粒度限制。

出行由 `PedestrianSystem.planTrips` 在每 0.2 模拟分钟触发一次：取当前与下一条日程、跳过同地点、按 `PLAN_LOOKAHEAD_MINUTES = 90` 限制提前量，再走 `planTravel`（A\* + 路径缓存，按路线长度反推出发时刻）与 `DepartureScheduler`。派发后由 `stepAgent` 沿路径折线积分位置，避让只做 ≤0.3 m 的横向偏移，因此不会穿墙或越水。

**时间同步的两个细节**：`SimulationEngine.fastForward` 维护 `clockRemainder`，把小于 1 分钟的请求累积起来，攒够整分钟才推时钟，同时把完整跨度交给行人层；`PedestrianSystem.advance` 再把跨度按 `ADVANCE_CHUNK_MINUTES = 1` 分块重放，保证「一次 `fastForward(180)`」与「180 次 `fastForward(1)`」落点一致，大步长不会被 `MAX_SUBSTEPS` 截断。

**travelState 在快照层折叠**：引擎自身的状态仍是阶段 3 的日程推导值，`src/simulation/runtime/simulation-snapshot.ts` 的 `reconcileState` 在输出前读行人运行时——`moving` / `requested` / `planning` 折叠成 `pending-navigation` 并带上 `destinationLocationId`，`arrived` 折叠成 `arrived` 并带上 `currentLocationId`。因此面板上的「目标地点 / 出行状态」与身体位置一致，`pendingTravelResidents` 也按同一路径统计。

## 陆路与水路运输装配（阶段 5）

陆路网络不重建地图，而是从阶段 4 的步行网络**适配**：`src/world/transport/transport-network-generator.ts` 的 `buildTransportNetwork(town, walk)` 剔除 `entrance-connector` 与 `courtyard`，把 `dock-connector` 映射成 `loading-zone`，再为每个码头 / 货栈 / 店铺补一条堆场支路。通行能力由 `vehicle-restrictions.ts` 统一决定：可用宽度 = 边宽 − 1.4 m（`PEDESTRIAN_SHARE`）；桥面再减 2.6 m（`BRIDGE_SHARE`）。于是虹桥可用 3.4 m（七类车全通），东便桥只剩 1.4 m（仅独轮车 / 人力车 / 轿子），驴车以上必须改道——这是可观察的通行限制，而不是配置开关。

装配顺序（`src/simulation/initialize-town-simulation.ts` + `src/simulation/transport-runtime.ts`）：

1. `buildTransportNetwork(town, navigation)` → `TransportAssets`，`validateTransportNetwork` 校验越水 / 孤立 / 不可达堆场
2. `buildWaterwayNetwork(town)` → 航道中心线节点 + 桥入口 + 每码头一个 `DockingSlot`
3. `buildPorts(transport, waterway)` → 33 个港口设施（码头 / 货栈 / 店铺）
4. `new TransportRuntime(town, options, transport, waterway, pedestrians)`：内部依次构造 `VehicleSystem`（22 辆）、`BoatSystem`（12 艘）、`LogisticsDispatcher`、`TrafficController`
5. `engine.attachTransportSource(transport)`：`TransportSource.advance(simMinutes, minute)` 与行人并列，同样按 ≤1 分钟分块

时间与暂停：车辆 / 船舶只由 `advance` 推进，没有独立动画计时器；暂停时引擎不再调用 `advance`，全部动态交通实体停在原位。

桥孔净空来自三维桥体（`src/simulation/bridge-navigation/bridge-clearance.ts` 的 `bridgeClearanceConfig` 用 `bridgeDeckHeight` 推桥面顶与桥底），不写死数值；`MastController` 按 `mastHeight + CLEARANCE_SAFETY_MARGIN > openingHeight` 决定是否降桅，`BoatBridgeScheduler` 保证单桥单船进入桥区。

## 商业经营与商品流通装配（阶段 6）

经济层不重建商业主体：阶段 3 的 `Business`（`biz-<buildingId>`、营业时间、店主/雇工）仍是唯一真值，阶段 6 的 `EconomyBusiness` 用 `businessId` 一对一引用它，另带 `inventoryId` / `accountId` / `productIds` / `restockRules` / `operatingState`。这样日程、职业与快照不受影响。

装配顺序（`src/simulation/initialize-town-simulation.ts` + `src/simulation/economy/economy-runtime.ts`）：

1. 交通层先建好（`TransportRuntime`），因为经济层要借用它的堆场（`loadingZones`）与港口设施（`ports.facilities`）；阶段 5 自带的随机补货用 `ambientDemand: false` 关掉，改由采购单驱动
2. `buildEconomyBusinesses`：为每家店建库存（`inv:<businessId>`）与账户，从城市发行账户（operator）拨开业本钱，再按 `initialStockFactor = 0.3` 铺首批货——店铺开门即低于安全库存，第一小时就有真实的采购需求
3. 24 个家庭账户开户（开局月钱 900 文）+ 家庭库存（`inv:household:<id>`，140 件 / 320 kg）；`mapSharedYards` 给没有自有堆场的店铺找 90 m 内最近街边堆场
4. `ShoppingSystem` / `ProductionEngine` / `ProcurementSystem` / `ExternalSupplySystem` 依次构造；`transport.logistics.onDelivery` 回调把到货事件接回采购单与外来货源单
5. `engine.attachEconomySource(economy)`：`EconomySource.advance(simMinutes, minute)` 与行人、交通并列

时间语义：经济账只在整分钟结算——`advance` 把小数分钟存进 `pendingMinutes`，够一分钟才 `step` 一次；引擎的 `fastForward` 同样按整分钟交错推进三个 source，因此「实时播」与「快进」得到同一终态（`tests/simulation/runtime/simulation-integration.test.ts` 的分块 / 快进一致性用例覆盖）。

在岗判定用行人真实位置而非仅看时间：`isResidentAt(residentId, buildingId) = pedestrians.navigationRuntime(residentId)?.currentLocationId === buildingId`，因此店主外出采买时店铺会转入 `preparing`。营业状态 = 时间 × 营业时间 × 在岗 × 库存（`src/simulation/economy/business/business-operations.ts` 的 `resolveOperatingState`）。

交易链路（`TransactionEngine.purchase`）：验货 → 验钱 → 预留卖方库存 → 转账（双条 `LedgerEntry`）→ FIFO 扣批次 → 入买方库存；任一步失败都回滚（含反向转账），并记一条 `status: "failed"` 的交易。服务类商品（酒菜一席 / 茶饮一席 / 客房一晚，`storable: false`）不经过库存，按现做只结算钱。

## 目录（当前阶段，实测）

```text
src/
├── app/App.tsx                       三段式布局（左控制面板 / 中场景 / 右建筑信息）
├── core/{types,random,math,events}
├── simulation/
│   ├── clock/                        SimulationTime / CLOCK_SPEEDS / 暂停与快进 / 跨日事件
│   ├── residents/                    身份、姓名、lifeStage、注册表
│   ├── households/                   家庭生成 + 住宅容量 deriveHousingCapacity
│   ├── occupations/                  职业定义、岗位生成、轮次分配、alignOpeningHours
│   ├── schedules/                    9 个模板、地点槽位、日程校验
│   ├── runtime/                      活动解析、引擎、rAF 运行器、快照构建（含小数行人时钟）
│   ├── navigation/                   astar / path-cache / path-query / location-index / route-builder
│   ├── resident-travel/              出行计划、出发调度、派发
│   ├── pedestrians/                  代理、折线采样、朝向、避让、空间网格、PedestrianSystem
│   ├── vehicle-navigation/           vehicle-pathfinder / path-cache / route-builder / route-validator
│   ├── vehicles/                     车辆代理、折线移动、转向、跟车间距、VehicleSystem
│   ├── boats/                        船只代理、航道寻路、靠泊、跟船、BoatSystem
│   ├── bridge-navigation/            bridge-clearance / mast-control / bridge-traffic-zone / boat-bridge-scheduler
│   ├── ports/                        dock-manager / loading-system / unloading-system
│   ├── logistics/                    货类、货物、任务生成、调度、装卸交接、仓储
│   ├── traffic/                      narrow-road-control / intersection-reservation / pedestrian-vehicle-interaction / river-traffic-control
│   ├── economy/
│   │   ├── catalog/                  goods-types / goods-catalog（39 种商品、8 单位、7 类）
│   │   ├── inventory/                inventory-manager（批次 / 预留 / 转移）/ storage-capacity / stock-transfer
│   │   ├── finance/                  account-manager / ledger-manager（借贷双记，货币单位「文」）
│   │   ├── business/                 business-types / business-hours / business-staff / business-operations / business-generator
│   │   ├── market/                   price-manager（加价 × 稀缺，±15%）/ product-offers
│   │   ├── transactions/             transaction-engine（原子购买）/ purchase / sales / stats
│   │   ├── production/               recipe-manager / production-engine（占料 → 计时 → 入库）
│   │   ├── procurement/              restock-planner / supplier-registry / purchase-order / external-supply
│   │   ├── demand/                   household-needs / store-choice / shopping-system
│   │   ├── economy-runtime.ts        catalog→inventory→finance→business→market→transactions→production→procurement→demand 总装（EconomySource）
│   │   └── economy-types.ts          businessRows / inventoryRows / summary / snapshot 只读投影
│   ├── transport-runtime.ts          车辆 + 船舶 + 港口 + 物流 + 交通总装（TransportSource）
│   ├── population-world.ts           一次装配（居民 → 家庭 → 职业 → 岗位 → 营业时间 → 日程 → 校验）
│   ├── simulation-context.ts         按居民索引日程
│   ├── locations.ts                  地点 id 解析
│   └── initialize-town-simulation.ts 引擎 + 运行器装配
├── data/economy/                    goods.ts（39 种商品）/ recipes.ts（7 条配方）/ business-presets.ts（12 业态）
├── data/styles/northern-song/
│   ├── style-config.ts               风格元信息与总开关
│   ├── street-config.ts              5 类街道宽度/人行道/临街进深/密度 + BIANJING_LAYOUT 坐标
│   ├── river-config.ts               河宽 24m / 深 2.6m / 蜿蜒参数 / 码头间距
│   ├── architecture-config.ts        12 类原型（8 类街屋 + 4 类地标）+ 木构体系 + 屋顶形式
│   ├── commerce-config.ts            摊位/幌子/招牌概率
│   ├── material-config.ts            12 色调色板
│   └── props-config.ts               16 种道具尺寸与规则
├── world/
│   ├── config.ts                     TownConfig（含可选 stylePreset）
│   ├── generation.ts                 管线分派
│   ├── roads.ts blocks.ts parcels.ts zoning.ts buildings.ts landscape.ts validation.ts
│   ├── coordinates/                  坐标工具与边界
│   ├── types/{index,historical}.ts   数据契约（禁止 Mesh/Material）
│   ├── river/                        river-generator / river-geometry / river-bank-generator / river-validation
│   ├── bridges/                      rainbow-bridge-generator / bridge-validation
│   ├── historical-streets/           road-layout / historical-road-generator / historical-block-generator / historical-parcel-generator
│   ├── historical-buildings/         historical-building-generator
│   ├── commerce/                     streetfront-generator
│   ├── historical-props/             street-prop-generator
│   ├── navigation/                   entrance-generator / walk-network-generator / walk-network / walk-network-validator
│   ├── transport/                    运输网络生成 / 通行限制 / 图与校验
│   ├── waterway/                     航道网络 / 车道偏移 / 泊位 / 校验
│   ├── vehicles/                     车型预设与尺寸（七类）
│   ├── boats/                        船型预设与尺寸（六类）
│   ├── ports/                        港口设施与校验
│   └── historical-generation/        bianjing-generator（总装）
├── render/
│   ├── TownCanvas.tsx                R3F Canvas（shadows / dpr / 初始机位）
│   ├── scene/TownScene.tsx           管线分派
│   ├── scene/BianjingScene.tsx       汴京场景叠放顺序
│   ├── scene/Lighting.tsx            太阳平行光 + 半球光（props 化，可开阴影）
│   ├── town/                         现代渲染器 + 汴京复用件（Ground/Road/River/Park/Tree/Building/Overlays/道具）
│   ├── bridges/                      bridge-geometry（编木拱构件化）+ RainbowBridgeRenderer
│   ├── traditional-buildings/        TraditionalBuildingRenderer / roof-geometry / compound-layout / tile-texture
│   ├── shopfronts/                   ShopfrontRenderer（店招 + 幌子）
│   ├── historical-props/             HistoricalPropRenderer + prop-parts
│   ├── people/                       PedestrianRenderer（9 批 InstancedMesh）/ 路线 / 调试图层 / 拾取
│   ├── vehicles/                     VehicleRenderer（11 批 InstancedMesh：车厢/车轮/车辕/牲畜/货载/车夫）+ 拾取
│   ├── boats/                        BoatRenderer（7 批：船体/船舱/桅杆/旗/桨/船员/货物）
│   ├── logistics/                    PortCargoRenderer（货堆 InstancedMesh）
│   ├── ports/                        DockSlotOverlay（泊位占用标记）
│   ├── traffic-effects/              WaterwayOverlay（航道折线）/ TransportNetworkOverlay（接驳线）
│   ├── shared/geo-batch.ts           几何合批（按材质合并 BufferGeometry）
│   ├── camera/CameraController.tsx   A/B/C 作者机位 + OrbitControls + 八方向候选跟随
│   └── store/
│       ├── useTownStore.ts           world/config/layers/cameraPreset/focusRequest + URL 直达参数
│       ├── useSimulationStore.ts     engine/snapshot/选中居民/暂停/倍速（250ms 节流订阅）
│       ├── pedestrian-ui-store.ts    跟随居民 / 路线可见 / 调试图层
│       ├── transport-ui-store.ts     选中车辆 / 船舶 / 跟随 / 交通图层
│       └── economy-ui-store.ts       选中商铺 / 面板切换 / 六个经济图层
├── ui/                               ControlPanel / BuildingInfoPanel / RegenerateBar
│   ├── panels/                       时间条 / 人口 / 活动分布 / 居民列表 / 详情 / 家庭 / 职业 / 商业
│   │                                  + 行人出行统计 ResidentMovementPanel / 出行导航 NavigationInfoPanel
│   │                                  + 交通控制台 TransportPanel / 车辆 VehicleDetailPanel / 船舶 BoatDetailPanel
│   │                                  + 港口 PortPanel / 物流 LogisticsPanel / 交通统计 TrafficStatisticsPanel
│   ├── economy/                      EconomyOverviewPanel / MarketPricePanel / BusinessListPanel / BusinessDetailPanel
│   │                                  + InventoryPanel / TransactionPanel / ProcurementPanel / ProductionPanel
│   │                                  + WarehousePanel / EconomyChartsPanel
│   ├── controls/                     跟随居民 FollowResidentControl / 路线与调试图层 RouteVisibilityControl
│   │                                  + 交通验收场景 TransportSceneControl / 经营验收场景 EconomySceneControl
│   └── stores/resident-ui-store.ts   选中居民、筛选、右栏 tab、定位动作
└── styles/index.css                  .app-* 三段式 grid + 面板样式
```

> 注意：`src/ui/stores/useAppStore.ts` 是阶段 1 遗留、当前无任何引用；真正的 store 是 `src/render/store/useTownStore.ts`。

## 渲染层叠放顺序（汴京）

`src/render/scene/BianjingScene.tsx` 自上而下：

1. `<color>` + `<fog>`（#cfd9d4，190–520）
2. `<Lighting shadows bounds={170} sunIntensity={1.95} fillIntensity={1.55} />`
3. `GroundRenderer`（带 `hole`：把河道走廊挖空）
4. `RiverRenderer`（水面 ribbon + 砾石岸带 + 石砌驳岸）
5. `RoadRenderer tone={HISTORICAL_ROAD_TONE} kerbWidth={按街级}`
6. `ParkRenderer`
7. `TraditionalBuildingRenderer`（8 个材质合批）
8. `RainbowBridgeRenderer`（4 个材质合批：桥板 / 木构 / 编木拱 / 砌石）
9. `ShopfrontRenderer`
10. `HistoricalPropRenderer`（instancing）
11. `PedestrianRenderer`（9 批 InstancedMesh，每帧从 `engine.pedestrianTransforms()` 写矩阵）
12. `ResidentRouteRenderer`（仅选中居民：起点 / 终点 / 已走 / 剩余四段）
13. `NavigationDebugRenderer`（步行网络 / 入口 / 寻路折线 / 朝向，默认关闭）
14. `VehicleRenderer`（11 批 InstancedMesh，每帧读 `engine.vehicleTransforms()`）
15. `BoatRenderer`（7 批，桅杆按 `mast.extension` 纵向缩放，船桨按速度相位摆动）
16. `PortCargoRenderer`（货堆 InstancedMesh，350 ms 轮询 `transportSummary()`，单批上限 400 箱）
17. `TransportNetworkOverlay`（运输网络接驳线，默认关闭）
18. `WaterwayOverlay`（航道中心线与泊位连线，默认关闭）
19. `DockSlotOverlay`（泊位占用标记，默认关闭）
20. `Overlays`（街区 / 地块 / 功能区，默认关闭）

现代场景 `src/render/scene/TownScene.tsx` 复用 11–13 与 14、16、17（现代世界无河无桥，不挂船与航道层），导航资产仍来自汴京侧装配，现代世界走同一 `WalkNetwork` 构建逻辑（84 节点 / 89 边 / 0 桥边）。

## 性能现状

- 构建产物：`dist/assets/index-BrpfprRp.js` 1,433.90 kB（gzip 403.89 kB）、`index-D59StxK8.css` 17.07 kB（gzip 3.89 kB），5.95 s；Vite 提示 >500kB 警告——阶段 2 起既有，未做 manualChunks 拆分。
- 汴京一帧的合批：建筑 8 批、桥 4 批、道具 instancing（31 个批次）、水面/岸带/驳岸/压顶各 1 条 ribbon、道路按材质各 1 批。
- 行人：9 个 InstancedMesh 批次 → 主渲染 9 个 draw call、阴影 pass 再 9 个；每人 12 个实例、8 份模块级共享几何 + 1 份 `MeshStandardMaterial`，超出 `PEDESTRIAN_HIDE_DISTANCE = 340` m 写隐藏矩阵而不是重建批次。
- 交通：车辆 11 批（车厢 / 车篷 / 车轮 / 车辕 / 牲畜 / 牲畜腿 / 驮袋 / 车夫 / 车夫头 / 货载 + 车身），船只 7 批（船体 / 船舱 / 桅杆 / 旗 / 桨 / 船员 / 货物），货堆 1 批，航道 3 个对象、运输网络 4 个对象、泊位标记 1 批；车船几何与材质均为模块级共享，超出 `VEHICLE_HIDE_DISTANCE = 400` m / `BOAT_HIDE_DISTANCE = 420` m 写隐藏矩阵。
- headless + swiftshader 下 rAF 只有 2–5 fps，因此仓库内只记录 draw call 与三角形预算，FPS 需在真机复核。
- 目标仍是 60 FPS @1080p（桌面）；1000+ 居民同屏需要先做 LOD 与更粗的批次切分。

## 测试与验证

- `tests/` 99 文件 / 686 用例：阶段 3 收尾 33 文件 / 242 用例，阶段 4 新增 `tests/navigation/` 12 文件 / 99 用例，阶段 5 新增 `tests/transport/` 23 文件 / 173 用例，阶段 6 新增 `tests/economy/` 27 文件 / 153 用例（catalog 2、inventory 4、finance 2、business 3、market 2、production 3、transaction 3、demand 3、procurement 5、integration 1）；阶段 5 明细（land-network 12、vehicle-movement 13、vehicle-restrictions 10、vehicle-pathfinding 10、vehicle-steering 8、vehicle-following 7、vehicle-bridge-access 7、pedestrian-interaction 6、waterway/{waterway-network 10、boat-movement 9、boat-docking 9、boat-pathfinding 8、boat-following 6}、bridge/{mast-control 9、boat-bridge-crossing 8、bridge-clearance 5}、ports/{cargo-loading 9、dock-slots 6、cargo-unloading 6、logistics-dispatch 6}、integration/{river-to-port 3、port-to-cart 3、end-to-end-transport 3}）。
- 视觉验证无自动化：用 Chrome headless + puppeteer-core 抓 1600×900 截图，按 seed × 机位组合比对。历史上的教训：阶段 2 的 grid 布局塌陷没有任何测试能发现，只能靠截图。
