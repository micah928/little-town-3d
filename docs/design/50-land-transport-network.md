# 50 · 陆地运输网络（Land Transport Network）

> 数据来源：`src/world/transport/transport-types.ts`（127 行）、`src/world/transport/transport-network-generator.ts`（356 行）、`src/world/transport/vehicle-restrictions.ts`（102 行）、`src/world/transport/transport-network.ts`（74 行）、`src/world/transport/transport-edge-validator.ts`（91 行）。行号为当前工作区实测。
> 范围：阶段 5 的陆地车辆路网（汴京 `little-town-001`）。水运航道见 54，桥孔净空见 56，装卸点经营见 57。

## 1. 设计目标与边界

### 1.1 目标

- 在阶段 4 已通过校验的步行网络之上，产出**车辆可读**的路网：每条边自带"什么车能上、多快、多贵"。
- 一个 `TransportNetwork` 对象回答三个问题：车型 A 能否从节点 i 走到节点 j；这条边值不值得走；装卸点挂在哪。
- 全部数据可 JSON 序列化；`world/` 不 import three / React / DOM（AGENTS.md 模块约束）。

### 1.2 不做什么

1. 不生成任何几何。路面、石板、桥台仍由 `render/` 负责，运输层只有折线点。
2. 不画车道中心线。车辆沿边折线的采样点行驶（见 53），左右轮迹由渲染层处理。
3. 不做信号机、排队区、临时路障与单行时段管制。
4. 不重算桥面高度与坡度。桥边的 `maxVehicleWidth` 只由桥宽推出；拱线属于 `render/bridges/bridge-geometry.ts`，净空属于 56。
5. 不改阶段 4 的 `WalkNetwork`。适配是**只读**的，步行数据一个字段都不动。

## 2. 数据结构与公式

### 2.1 网络对象

| 字段 | 类型 | 语义 | 代码行 |
| --- | --- | --- | --- |
| `version` | `string` | 指纹，含步行与运输两级的节点/边数 | `transport-network-generator.ts:306` |
| `nodes` | `TransportNode[]` | 路口 / 街段 / 市场 / 桥 / 码头 / 院落 / 装卸点，7 类 | `transport-types.ts:14-24` |
| `edges` | `TransportEdge[]` | 双向折线，单向由 `direction` 表达 | `transport-types.ts:36-47` |
| `loadingZones` | `LoadingZone[]` | 装卸点的所有者与坐标 | `transport-types.ts:51-58` |

`TransportDiagnostics` 共 8 项（`transport-types.ts:67`）：`nodeCount`、`edgeCount`、`loadingZoneCount`、`bridgeEdgeCount`、`narrowEdgeCount`、`isolatedNodeIds`、`waterCrossingEdgeIds`、`unreachableLoadingZoneIds`。诊断在生成末尾一次算完（`transport-network-generator.ts:315-356`），不参与寻路。

### 2.2 边字段

`TransportEdge`（`transport-types.ts:36-47`）里真正影响车辆的是四个数加两个表：

| 字段 | 类型 | 语义 | 代码行 |
| --- | --- | --- | --- |
| `kind` | `TransportEdgeKind` | street / alley / riverside / bridge / plaza / loading-zone | `transport-types.ts:26-34` |
| `width` | `number` | 边宽（米），来自步行网络或装卸支路常量 | `transport-types.ts:38` |
| `allowedVehicleTypes` | `VehicleType[]` | 显式白名单，寻路只认它 | `transport-types.ts:40` |
| `maxVehicleWidth` / `maxVehicleLength` | `number` | 白名单的自洽上界，供校验与诊断 | `transport-types.ts:41-42` |
| `maxSpeed` | `number` | m/s，按边类型基数与窄道折扣算出 | `transport-types.ts:43` |
| `isNarrow` | `boolean` | 可用宽度 < 2.2 m | `transport-types.ts:44` |
| `costFactor` | `number` | 无量纲代价系数，A\* 用 `length × costFactor` | `transport-types.ts:45` |
| `streetClass` / `bridgeId` | `string?` | 街巷分级与桥梁外键 | `transport-types.ts:46-47` |

### 2.3 宽度到车型的推导

只有一条主公式，其余都是它的推论（`vehicle-restrictions.ts:59-62`）：

```
usable = round( max( 0.8, width − share ) ),  share = 2.6 (桥面) | 1.4 (其余)
```

- 1.4 m 是行人肩宽加会车余量，2.6 m 是桥面两侧勾栏与避让的合计预留（常数 `PEDESTRIAN_SHARE` / `BRIDGE_SHARE`，`vehicle-restrictions.ts:10-12`）。
- `MIN_USABLE = 0.8`（`:14`）保证再窄的边也留一条独轮车缝。
- 车身宽度不超过 `usable` 才有资格（`vehicleFits`，`:94`，含 1e-6 容差）。
- 车身长度上限按可用宽度分档（`:75-76`）：`usable < 1.8` 时 2.4 m；桥面 `usable < 3` 时 4.5 m，否则 8 m；其余 7.5 m。
- `isNarrow = usable < 2.2`（`:80`）。
- `maxSpeed = round(KIND_SPEED[kind] × (isNarrow ? 0.8 : 1))`（`:81`）。
- `costFactor = round(KIND_COST[kind] + (isNarrow ? 0.25 : 0) + 0.1 / max(usable, 0.8))`（`:82`）——最后一项让窄边在同样长度下更贵，A* 因此倾向主干道。

| 边类型 | `KIND_SPEED` | `KIND_COST` | 代码行 |
| --- | --- | --- | --- |
| street | 1.5 | 1.0 | `vehicle-restrictions.ts:22,31` |
| alley | 1.05 | 1.3 | `:23,32` |
| riverside | 1.15 | 1.15 | `:24,33` |
| bridge | 0.95 | 1.4 | `:25,34` |
| plaza | 1.0 | 1.2 | `:26,35` |
| loading-zone | 0.7 | 1.5 | `:27,36` |

街巷分级另有一条硬规则：`alley` 或 `streetClass === "alley"` 时白名单收窄为 `ALLEY_VEHICLES`——独轮车、人力车、轿子、驴车（`:19,65-71`）。畜力大车不许进巷，不是靠寻路"碰壁"，而是根本不在邻接表里。

### 2.4 id 与 version

- 边 `te-####`、节点 `tn-###`、装卸区 `tz-###`，序号在生成器内自增，保证同 seed 字节级一致。
- `version = `${seed}:walk:${walkNodes}:${walkEdges}:transport:${nodes}:${edges}``（`transport-network-generator.ts:306`）。它同时钉住两级网络的规模，路径缓存因此不需要额外的失效钩子（见 52）。

## 3. 决策与理由：从 WalkNetwork 适配

### 3.1 为什么不重造一张地图

这是阶段 5 最省事也最有风险的一次取舍，理由按权重排：

1. **合法性已经买过单**。阶段 4 的步行网有越水、孤立、连通性三套校验（`src/world/navigation/walk-network-validator.ts`）。重造一张车行图等于把这三套校验再做一遍，而收益只是"更贴车"。
2. **同一座城的两种视图必须对得上**。居民走的路和车走的路如果是两套坐标，装卸点、桥头、巷口这些共享概念会出现两套真值，之后每次调街宽都要改两处。
3. **桥与码头已经落在步行网里**。`bridge`、`dock-connector` 两类边本就为阶段 4 的行人过河与上码头而建，天生是车行的瓶颈，正好是运输层最需要的稀缺资源。
4. **诊断可以复用**。运输层的 `waterCrossingEdgeIds` 与步行层的越水校验同构，代码可以直接对着同一批几何查。

### 3.2 代价

适配不是零成本，最明显的一处是宽度：`dock-connector` 边在步行网里宽 2.6 m，继承到运输层后可用宽度只有 1.2 m，只能放行独轮车与人力车。这**不是**设计意图，是继承的结果——码头前沿的真正装卸通道本应 6 m（见 3.4 的 spur）。保留它的理由是不改步行数据；代价写进 5.1。

### 3.3 映射与过滤

- `KIND_MAP`（`transport-network-generator.ts:20-27`）把步行边类型映射到 6 类运输边；`SKIPPED_KINDS`（`:18`）跳过绿地、室内等不该跑车的类型。
- 被跳过的边不会在运输网里留洞：连通的节点仍然通过相邻的 street / alley 边可达，孤立节点由诊断兜底（`:344-353`）。
- 每条边都过一遍 `restrictionsFor`，白名单、长度上限、速度、代价一次算完并写死进数据——运行时不再做车型判定，寻路只读 `allowedVehicleTypes`。

### 3.4 装卸区附着

三类所有者走三条路（`transport-network-generator.ts:191-253`）：

| 所有者 | 附着方式 | 支路宽度 | 可用宽度 | 放行车型 |
| --- | --- | --- | --- | --- |
| `dock` | 直接挂最近的 `dock` 节点，不建支路 | — | 走 `dock-connector` 的 1.2 m | 2 型 |
| `warehouse` | 就近挂到 ≤ 12 m 的街边节点 | 6 m | 4.6 m | 全 7 型 |
| `shop` | 就近挂到 ≤ 8 m 的街边节点，最多 28 家 | 3.2 m | 1.8 m | 5 型（到马车为止） |

shop 的 28 家上限（`:30-34`）是性能与画面双重考虑：再多就会出现一条街上十几个支路节点，视觉上像补丁，A\* 的开放表也会被这些死胡同撑大。

### 3.5 桥边

每座桥在运输网里恰好一条 `bridge` 边，靠桥中点 ≤ 8 m 配对（`:98-111`）。桥宽直接取三维桥的 `deckWidth`，于是虹桥 9 m 桥面折成 6 m 边、东便桥 6 m 桥面折成 4 m 边——扣掉桥面自身占位后，两条桥边的可用宽度分别是 3.4 m 与 1.4 m。**"驴马牛驼必须走虹桥"不是写死的规则，是这两个数算出来的结果**（`tests/transport/vehicle-bridge-access.test.ts:45-70`）。

### 3.6 校验

`validateTransportNetwork`（`transport-edge-validator.ts`）分两级：

- error：节点 < 8（`:30`）、边 < 节点 − 1（`:31`）、坐标非有限（`:34`）、孤立节点（`:35`）、边引用缺失节点（`:39`）、点数 < 2（`:43`）、`length ≤ 0`（`:45`）、宽度越出 1.2–12 m（`:12,46`）、白名单里混进放不下的车型（`:51-52`）、越水边（`:66`）、孤立节点诊断（`:72`）、没有装卸区（`:75`）、装卸区指向不存在的节点（`:77-82`）。
- warning：边对所有车型关闭（`:49`）、桥边数不等于 `town.bridges.length`（`:58`）、桥边缺 `bridgeId`（`:62`）、桥面材质非 wood（`:63`）、不可达装卸区（`:69`）。

## 4. 实测数字

`little-town-001`（`seed: little-town-001`，`stylePreset: northern-song-bianjing`）一次生成：

| 指标 | 值 |
| --- | --- |
| 节点 / 边 | 195 / 225 |
| 装卸区 | 33（dock 15、warehouse 2、shop 16） |
| 桥边 | 2 |
| 窄边（`isNarrow`） | 35 |
| 越水边 / 孤立节点 | 0 / 0 |
| `validateTransportNetwork` | `valid: true`，errors 与 warnings 均为空 |
| `version` | `little-town-001:walk:239:269:transport:195:225` |

`byKind` 分布：street 110、alley 40、riverside 33、plaza 7、loading-zone 33、bridge 2。33 条 loading-zone 边正好由两部分组成：15 条继承自步行网 `dock-connector`，18 条是新建支路（warehouse 2 + shop 16）。这个等式是"装卸区数 = loading-zone 边数"的成因，也是 `tests/transport/land-network.test.ts:87` 断言的内容。

宽度与放行（探针按每类首个样本记录，故只是样本而非全量）：

| 边（`streetClass`） | 边宽 m | `maxVehicleWidth` | 放行车型数 |
| --- | --- | --- | --- |
| street:connector | 6 | 4.6 | 7 |
| street:market-main | 10 | 8.6 | 7 |
| street:bridge-approach | 11 | 9.6 | 7 |
| alley:alley | 4 | 2.6 | 4 |
| riverside:riverside | 4.8 | 3.4 | 7 |
| plaza | 6 | 4.6 | 7 |
| loading-zone（继承的 dock-connector） | 2.6 | 1.2 | 2 |
| bridge（虹桥） | 6 | 3.4 | 7 |
| bridge（东便桥） | 4 | 1.4 | 3 |

两条桥边的白名单原样打印如下（本阶段验收实测，seed `little-town-001`）：

- `te-0205 / bridge-rainbow`：宽 6，`maxVehicleWidth` 3.4，放行 7 型（含驴车、马车、牛车、驼队、轿子）。
- `te-0206 / bridge-east`：宽 4，`maxVehicleWidth` 1.4，只放行独轮车、人力车、轿子。

## 5. 已知限制与艺术化复原假设

1. **继承来的窄码头通道**：15 条 `dock-connector` 边可用宽度 1.2 m，码头因此只能靠独轮车与人力车接驳；真实汴京码头前沿可并行两辆太平车。这条要修就得改步行网（阶段 4 的边界），本期不动。
2. **支路接到边的起点节点**，不是接到折线最近点。同一院子里两家店的支路可能共用同一个攀接节点，视觉上像同一条巷子；对寻路无影响（节点是显式连通单位），对观感有影响。
3. **街宽是阶段 4 的步行设计值**，不是宋代街巷的实测宽度。《东京梦华录》给的御街尺度与本作 11 m 的 `bridge-approach` 不是同一量级，全部宽度属于艺术化复原假设。
4. **车型宽高是 gameplay 尺度**，`vehicle-presets.ts:6-7` 的注释直言"gameplay-scale reconstruction, not an archaeological measurement"。
5. **一条边只有一组限制**，没有"前 5 m 窄、后 20 m 宽"的分段宽度；折线点只用于几何，不携带宽度。
6. **没有单行与时段管制**：夜市占街、栅栏闭市、桥梁宵禁都不在数据模型里。
7. **`costFactor` 不含坡度**。虹桥拱起 5.48 m，畜力车实际代价远高于平路，当前只按 `bridge` 的 1.4 计。
8. **没有左行/右行**：陆上车流不做侧向偏移，对向会车靠窄道锁（见 53 的 `NarrowRoadControl`）与视觉避让。

## 6. 验证位置

- `tests/transport/land-network.test.ts:30` 校验器必须干净；`:68` 每条边的限制与宽度自洽；`:81` 桥边数 = 桥数、loading-zone 边数 = 装卸区数；`:148` 诊断字段与实际计数一致。
- `tests/transport/vehicle-restrictions.test.ts` 逐类边验证可用宽度、白名单、窄道判定与代价公式。
- `tests/transport/vehicle-bridge-access.test.ts:45` 两桥桥面宽差；`:55` 重车不上窄桥；`:70` 宽车不进窄桥邻接表。
- 本文第 4 节数字为本阶段验收实测（同 seed 复现）；`tests/transport/land-network.test.ts` 的计数与校验断言与之同源。