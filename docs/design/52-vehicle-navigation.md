# 52 · 车辆寻路（Vehicle Navigation）

> 数据来源：`src/simulation/vehicle-navigation/vehicle-pathfinder.ts`（82 行）、`vehicle-path-cache.ts`（87 行）、`vehicle-route-builder.ts`（69 行）、`vehicle-route-validator.ts`（35 行）、`src/simulation/navigation/graph-search.ts`（阶段 4 的 A*）、`src/world/transport/transport-network.ts`（74 行）。行号为当前工作区实测。
> 范围：车怎么从 A 院子算到 B 院子。路网数据见 50，车辆怎么沿算出来的折线走见 53。

## 1. 设计目标与边界

### 1.1 目标

- 一次调用给出**一条可执行的折线**：节点序列、边序列、按行进方向展开的点、总长与代价。
- 失败要能说清原因（起点不存在 / 终点不存在 / 无路 / 不可达），让上层决定换车还是放弃。
- 同参数重复查询必须便宜：路径缓存键必须覆盖所有"会让合法路线变非法"的维度。

### 1.2 不做什么

1. 不做多目标、多段（A→B→C）联合优化；Dijkstra/A* 每次只解一对起终点。
2. 不做时变路况：边代价是生成时写死的 `costFactor`，不随拥堵、时刻、天气变化。
3. 不做车道级规划：不选第几车道、不预留会车位、不排"谁先过桥"（后者属于 56 的桥务调度）。
4. 不做掉头与倒车：路线只保证折线上的前进，倒车由 53 的僵局破解兜底。
5. 不重新建图：图直接来自 50 的 `TransportGraph`。

## 2. 数据结构与公式

### 2.1 VehiclePath

| 字段 | 类型 | 语义 | 代码行 |
| --- | --- | --- | --- |
| `nodeIds` / `edgeIds` | `string[]` | 交叉排列的节点与边 | `vehicle-pathfinder.ts:8-10` |
| `points` | `WorldPoint3[]` | 已按行进方向展开、去重的折线 | `:11` |
| `distance` | `number` | 折线长度（米，三位小数） | `:12` |
| `cost` | `number` | Σ `edge.length × edge.costFactor` | `:13` |

失败用 `VehiclePathFailure` 表达（`:16`）：`unknown-start`、`unknown-target`、`no-path`、`unreachable`。上层不需要解析字符串。

### 2.2 邻接与代价

`buildTransportGraph`（`src/world/transport/transport-network.ts`）为每种车型缓存一份邻接表（`:28,42`），只把 `vehicleFits` 通过的边放进弧（`:36`），弧代价是 `edge.length × edge.costFactor`（`:38`）。也就是说：**车型过滤在构图时就完成了**，A* 搜索期间不再判断宽高。

`findVehiclePath`（`vehicle-pathfinder.ts:27`）再做一次显式复核（`:39-45`）：`allowedVehicleTypes.includes(type)`、`width ≤ maxVehicleWidth + 1e-6`、`length ≤ maxVehicleLength + 1e-6`。这次复核是防御性的——邻接表已经筛过一遍，但缓存与外部调用方都可能传入与构图时不一致的车型参数。

启发式用三维欧氏距离（`:52-56`），因为世界坐标是 Y-up 米制，桥面高度会让同一平面位置出现不同节点。

### 2.3 复用阶段 4 的 A*

搜索主体不是新写的，而是 `src/simulation/navigation/graph-search.ts:67` 的 `searchGraph`——阶段 4 行人寻路的那一份（`GraphArc` / `SearchGraph` 接口在 `:6` / `:12`，`heuristic` 回调在 `:15`，开放表推进在 `:81` 与 `:112`）。车辆层只提供两样东西：邻接表与启发式。

### 2.4 路径缓存

`vehicleCacheKey`（`vehicle-path-cache.ts:16-32`）把六个维度拼成一个字符串：`networkVersion | type | width.toFixed(2) | length.toFixed(2) | fromNodeId | toNodeId`。源码注释（`:15`）写的是"每个可能让合法路线变非法的维度"，具体对应：

| 维度 | 不加会怎样 |
| --- | --- |
| `networkVersion` | 街道改宽后仍返回旧路线 |
| `type` | 牛车拿到独轮车算出的窄巷路线 |
| `width` / `length` | 同一型车改了尺寸后复用旧结果 |
| `fromNodeId` / `toNodeId` | 完全不同的旅程互相命中 |

`get` 返回深拷贝（`:34-42,48-57`），调用方改点数组不会污染缓存；`set` 遇到已存在的键保留首条（`:59-62`）；`recordCompute` 做增量平均（`:64-68`）；`hitRate = requests === 0 ? 0 : hits / requests`（`:78-81`）。

### 2.5 路线对象

`VehicleRoute`（`vehicle-route-builder.ts:5-18`）在路径之外补了身份与估算：`id`（`vr-` + 5 位序号，`:56`）、起终点 node 与 location 各一对、`totalDistance`、`estimatedTravelSeconds = round(distance / max(0.2, speed) × 10) / 10`（`:67`）。`remainingRoutePoints(points, travelled)`（`:27-42`）把首段按已走距离插值切开，供渲染层只画剩余路线。

`validateVehicleRoute`（`vehicle-route-validator.ts:10-34`）是一层独立校验：点数 ≥ 2、`totalDistance > 0`、边都存在、边白名单含该车型、边两端与 `nodeIds` 对得上、累计边长与 `totalDistance` 差 ≤ 0.05 m。它防的是"缓存被外部改坏"与"路线拼装错位"，不是防 A* 算错。

## 3. 决策与理由

### 3.1 为什么不重写一个"车辆专用"寻路器

阶段 4 已经把 A*、开放表、启发式接口、失败原因透传写完并测过（`tests/navigation/astar.test.ts`）。车辆与行人需要的搜索**是同一种搜索**，差异全在图的形状上：行人图按步行宽度筛边，车辆图按 `usable` 与白名单筛边。重写一份只会得到两份逐渐分叉的 A*，且两份都要各自维护"确定性"与"失败原因"这两件容易出错的事。代价是车辆层必须遵守 `SearchGraph` 的接口约束（邻接表 + 启发式），不能再往搜索器里塞"边代价随车重变化"这类私有逻辑；这条代价记在 6.4。

### 3.2 为什么缓存键要带 `networkVersion`

`version` 由 50 的生成器写在网络里（`transport-network-generator.ts:306`），含两级节点/边计数。街网一旦重新生成，`version` 必然变化，缓存在**不改一行失效代码**的前提下整体失效。这是把"失效"变成"数据指纹"，避免在 UI、测试、运行时三处各写一个 reset 钩子。

### 3.3 为什么不做时变代价

车辆只有 22 台，最窄的 35 条边上看不到排队（见第 4 节的 `narrowClaims` 为 0）。给 225 条边做逐分钟重算的代价模型，换不到可观测的路径差异，属于过早优化。真要做，正确位置是 `TransportGraph` 的弧代价生成处，而不是 A* 内部。

## 4. 实测数字

`little-town-001`，450 模拟分钟（05:00 起，900 步 × 0.5 分钟）：

| 指标 | 值 |
| --- | --- |
| 路径请求（`pathRequests`） | 1278 |
| 缓存命中（`cacheHits`） | 568 |
| 命中率 | 44.4%（`cacheHitRate` 0.444） |
| 单次计算耗时 | 0.134–0.252 ms（`averageComputeMs` 多次运行，终值为 0.14） |
| 同期运输任务 | 1130（其中船舶 521、车辆 609） |

命中率不到一半是正常的：1130 个任务里绝大多数是"某车从当前院子到某个新目的地"，起点随上一单结束位置变化，缓存键也就跟着变。缓存真正的收益在回程与重复取货（`scheduleReturnVoyage` 反复走同一对码头）。

## 5. 已知限制与艺术化复原假设

1. **缓存只增不删**：`VehiclePathCache` 没有 LRU 或容量上限（`:59-62` 只负责保留首条），一整天下来条目数等于不同查询键的数量。当前规模（1278 次请求）无问题，长跑需要清理策略。
2. **没有转弯代价**：掉头、绕环岛与直行同价，A* 会给出几何上最短但驾驶上很别扭的路线；缓解手段只有 53 的转角减速（`nearCorner ×0.62`）。
3. **启发式用欧氏距离而非曼哈顿**：在密路网里会略微高估可采纳性，仍满足一致性要求，但比"按边类型缩放的距离"要松。
4. **边代价不含坡度、路面与堵塞**：虹桥拱起 5.48 m，牛车上桥的实际代价远高于 `costFactor 1.4`。
5. **失败原因粒度粗**：`no-path` 不告诉调用方"是因为某条窄边、还是因为终点在孤岛"；诊断要靠 50 的 `unreachableLoadingZoneIds` 预先查。
6. **`remainingRoutePoints` 是纯几何裁剪**，不处理车辆已经偏离折线的情况（被挤开后仍按原参数裁剪）。

## 6. 验证位置

- `tests/transport/vehicle-pathfinding.test.ts:33` 连通性与 id 对得上；`:58` 过窄支路拒绝车型；`:71` 未知端点；`:83` 同参数结果确定；`:90` 路线可被裁剪；`:117` 篡改路线必须被校验器拒绝。
- `tests/transport/vehicle-pathfinding.test.ts:138` 缓存键覆盖全部维度；`:146` 请求/命中/未命中计数；`:162` 返回副本；`:173` 保留首条且平均耗时正确。
- `tests/transport/land-network.test.ts:105-120` 邻接表只装白名单车型，且按车型记忆化。
- 运行时统计出口：`src/simulation/vehicles/vehicle-system.ts:252-260`（`stats()`）。