# 54 · 水运航道（Waterway Navigation）

> 数据来源：`src/world/waterway/waterway-types.ts`（68 行）、`waterway-generator.ts`（230 行）、`waterway-network.ts`（56 行）、`navigation-lanes.ts`（32 行）、`waterway-validation.ts`（72 行）、`dock-slots.ts`（23 行）、`src/simulation/boats/boat-navigation.ts`（122 行）。行号为当前工作区实测。
> 范围：汴河上的航道、泊位与船行路线。桥孔净空与降桅见 56，码头经营见 57，船型形制见 55。

## 1. 设计目标与边界

### 1.1 目标

- 把汴河河道变成一张**有方向、有宽度、有吃水**的图：船按吃水选边，按宽度选道，按右边行驶。
- 一条边自带 `direction` 与 `bridgeId`，让"桥下只能单向通过"和"泊位只挂在本码头"成为数据属性而不是特例判断。
- 泊位（`DockingSlot`）是锚点，不是节点：船必须先进节点附近，再靠 `berth()` 吸附到槽位（见 57）。

### 1.2 不做什么

1. 不做流体与水流：没有流速、没有横流、没有漩涡，`speed` 只来自船型预设与边上限。
2. 不做潮汐与季节水位：`waterLevel` 恒为 0（见 56 与 5.3）。
3. 不做船闸、堰埭、绞滩：北宋汴河有船闸（如真州闸一类），本作不建模。
4. 不做会船避让的几何解算：`laneOverlap` 只提供一个"河宽是否够双向并行"的布尔判断，不做碰撞。
5. 不重造桥：桥墩位置、拱线、桥面全部来自阶段 2.5 的三维桥模型。

## 2. 数据结构与公式

### 2.1 网络对象

| 字段 | 类型 | 语义 | 代码行 |
| --- | --- | --- | --- |
| `version` | `string` | `${river.id}:waterway:${nodes}:${edges}` | `waterway-generator.ts:207` |
| `nodes` | `WaterwayNode[]` | 6 类：channel / dock / junction / waiting-zone / bridge-approach / turning-area | `waterway-types.ts:3` |
| `edges` | `WaterwayEdge[]` | 折线 + 宽深 + 方向 + 桥外键 | `waterway-types.ts:18-28` |
| `slots` | `DockingSlot[]` | 泊位，含朝向与允许船型 | `waterway-types.ts:30-34` |

`WaterwayDiagnostics` 7 项（`waterway-types.ts:36-44`）：`nodeCount`、`edgeCount`、`slotCount`、`bridgeApproachCount`、`shallowEdgeIds`、`isolatedNodeIds`、`slotsOutsideWaterIds`。

### 2.2 航道宽度与右行偏移

两条公式决定了船在水面上的横向位置：

```
laneWidth  = round( river.width × (1 − 0.22 × 2), 2 )        // waterway-generator.ts:79
laneOffset = max( 1.2, width × 0.24 )                       // navigation-lanes.ts:4-6
```

- `CHANNEL_LANE = 0.22`（`waterway-generator.ts:17`）是两岸各留 22% 的浅水与岸壁余量；河宽 24 m 时 `laneWidth = 13.44 m`。
- `laneOffset` 是单船偏离航道中线的距离：河宽 13.44 m 时偏移 `13.44 × 0.24 = 3.23 m`，窄到不足 1.2 m 时兜底 1.2 m。
- 偏移方向是**行进方向右侧**：`lanePoints` 用相邻点差分求右法向（`rightX = dz / len`, `rightZ = -dx / len`），正偏移落在右侧（`navigation-lanes.ts:12-27`）。这与宋代内河"右行避让"的通行习惯一致，也让对向船在视觉上分开。
- `laneOverlap(width) = width < laneOffset(width) × 2 + 1.6`（`:30-32`）——河宽不够两船并行时返回 true，供上层决定是否请求独占（当前仅作为诊断量）。

### 2.3 边与方向

- 主航道边：`width = laneWidth`、`depth = river.depth`、`direction = bidirectional`、`maxSpeed 2.4`、`costFactor 1`（`waterway-generator.ts:86-99`）。
- 桥前引航道：每座桥两个 `bridge-approach` 节点（南/北），边带 `bridgeId`、`maxSpeed 1.6`、`costFactor 1.15`（`:105-142`）。`BRIDGE_APPROACH_INSET = 2`（`:20`）让引航道节点退到桥体外侧。
- 码头支航道：`width = min(9, laneWidth)`、`depth = min(river.depth, 2.2)`、`maxSpeed 1.1`、`costFactor 1.3`（`:144-194`）。码头前沿因此比主航道更浅更慢，重载漕船进泊要减速。
- 邻接表尊重 `direction`（`waterway-network.ts:26-31`）：`forward` 只加正向弧，`backward` 只加反向弧，`bidirectional` 加两条。代价是 `edge.length × costFactor`（`:25`）。

### 2.4 泊位

`DockingSlot` 由 `waterway-generator.ts:144-194` 生成：`id = "ds-" + dockId`，`nodeId` 指向本码头的 dock 节点，`position` 在河道内退 `SLOT_INSET = 3.2 m`（`:16,149`），`heading` 朝水（`towardWater > 0 ? 0 : π`，0 表示 +Z）。

允许船型按码头类型二选一（`:190`）：

- 客运码头：`passenger`、`combo`、`pleasure`、`fishing`。
- 货运码头：`caochuan`、`freighter`、`combo`、`fishing`。

`DOCK_ARRIVAL_RADIUS = 1.6`（`dock-slots.ts:19`）是"算到达"的容差；`slotForBoat` 取第一个允许该型的槽（`:9`），`slotsForDock` 按 id 排序保证确定性（`:5`）。

### 2.5 船路

`findBoatPath(graph, preset, fromId, toId)`（`boat-navigation.ts:41`）逐弧过滤三件事（`:53-60`）：

1. `edge.depth ≥ preset.draft + MIN_UNDER_KEEL`（`MIN_UNDER_KEEL = 0.3`，`:29`）——漕船吃水 1.1 m 需要 1.4 m 水深，而码头支航道 `depth` 上限 2.2 m，仍能进。
2. `edge.width ≥ preset.width + 0.8`——两侧各留 0.4 m。
3. `edge.maxVesselLength ≥ preset.length`。

过滤失败的边标记为 `shallow`；全程无路且存在浅边时，失败原因写成 `"too-shallow"`（`:78`），上层据此把船留在原地而不是反复重试。搜索仍复用阶段 4 的 `searchGraph`（`graph-search.ts:67`），启发式是欧氏距离 × 0.9（`:69-72`）。

路径点在返回前会被横向偏移：取沿途最小边宽算一次 `laneOffset`，再对整条折线做 `lanePoints`（`:92-100`），因此船在整段航程里保持同一条右行车道，不会忽左忽右。`buildBoatRoute` 把 `distance / max(0.3, speed)` 写成 `estimatedTravelSeconds`（`:103-121`）。

## 3. 决策与理由

### 3.1 为什么水运网不从 WalkNetwork 适配

陆上车行图能从步行网继承，是因为两者是同一种东西（二维地面折线 + 宽度）。水运不是：

1. **拓扑不同**。步行网里桥是"过河的路"，水上桥是"必须钻过去的障碍"；同一座桥在两张图里的角色完全相反（见 56 的桥孔与调度）。
2. **几何不同**。河道中心线与河岸道路平行但不相交，泊位在河道内侧 3.2 m，节点不可能共用。
3. **约束不同**。车关心宽与长，船还关心吃水、桅高、右行偏移与泊位朝向，这些字段在步行网里没有任何宿主。

因此水运网直接由 `river`（`RiverSystem`）生成（`waterway-generator.ts:64-207`），只**借用**阶段 4 的搜索器与折线采样思想：`searchGraph`（52 的同款）与"折线 + 采样距离"（53 的同款）。复用的是算法，不是数据。

### 3.2 为什么 `laneWidth` 取 0.56 倍河宽

0.56 来自两岸各 22% 的浅水余量（`CHANNEL_LANE = 0.22`）。这不是测出来的，是按"岸壁附近水浅、船不会贴岸行驶"的常识定的：河宽 24 m 时留出 5.28 m 岸带，主航道 13.44 m 刚好容两艘 4.6 m 宽的漕船并行（2 × 4.6 + 两侧偏移 3.23 × 2 ≈ 15.7 m，略超，故 `laneOverlap(13.44)` 为 true，重船实际是错时通过）。这条推论写在 5.2。

### 3.3 为什么不做船闸与水流

汴河确实有闸，但闸意味着"水位随闸室变化"，会牵动 56 的净空计算（`waterLevel` 从常量 0 变为时间函数）与全部降桅逻辑。当前船型吃水 0.45–1.1 m、河深 2.6 m（`river-config.ts:24`），不做闸也能跑通全天 450 分钟无 blocked。这是有意识的取舍：先把"桥—桅—泊位"这条主链跑对，再加闸。

## 4. 实测数字

`little-town-001`（河宽 24 m）：

| 指标 | 值 |
| --- | --- |
| 航道节点 / 边 | 52 / 51 |
| 泊位 | 15（与 15 个码头一一对应） |
| 节点类型分布 | turning-area 2、channel 31、bridge-approach 4、dock 15 |
| `laneWidth` | 13.44 m |
| `laneOffset` | 3.23 m（13.44 × 0.24） |
| `validateWaterway` | `valid: true` |
| 全天船路请求 | 526（`boatStats.pathRequests`） |
| 全天过桥次数 | 230（`boatStats.crossings`） |
| 同时在航峰值 | 5（`maxSailing`） |
| 在册船数 | 12（漕船 3、货船 3、客船 2、客货 1、游船 1、小船 2） |

桥前引航道 4 个节点 = 2 座桥 × 2（`waterway-validation.ts:53-54` 断言这个等式，不等就报 error）。51 条边 = 主航道 + 4 条引航道边 + 15 条码头支航道 + 若干连接边；泊位 15 个全部落在水面内（`slotsOutsideWaterIds` 为空）。

## 5. 已知限制与艺术化复原假设

1. **`laneOffset` 是整段统一的**：`findBoatPath` 取沿途最小边宽只算一次偏移（`boat-navigation.ts:92`），所以船进入更窄的码头支航道时不会额外收窄，视觉上会贴岸。
2. **`laneOverlap` 未参与让行**：它只说明"河宽不够并行"，但没有任何一处调用它去请求独占航道；两船对向全靠 56 的桥务预约与视觉分离。
3. **水位恒为 0**：净空（见 56）按 `waterLevel = 0` 算；枯水/丰水会整体改变 5.37 m 与 3.19 m 两个数，本作不做。
4. **没有水流与风向**：漕船逆水与顺水同速，帆只作为视觉构件存在。
5. **河道折线来自阶段 2.5 的河心线**，不是实测汴河断面；「岸带 22%」是艺术化复原假设。
6. **泊位一律朝水**，没有斜列式、没有栈桥；真实汴京码头有木栈桥与踏步，本作只做贴岸浮泊。
7. **航道深度只有两档**（主航道 `river.depth`、码头支航道 `min(depth, 2.2)`），没有浅滩格。

## 6. 验证位置

- `tests/transport/waterway/waterway-network.test.ts` 节点/边/泊位计数、方向邻接、失败原因与 `laneWidth` 推导。
- 52/51/15、节点类型分布与桥孔净空为本阶段验收实测（净空推导由 `tests/transport/bridge/bridge-clearance.test.ts` 覆盖）。
- `tests/transport/integration/end-to-end-transport.test.ts` 全链路推进；船路请求 526、过桥 230、在航峰值 5 为该验收的实测输出。
- 生成侧校验：`src/world/waterway/waterway-validation.ts:15` 的 `validateWaterway`（越水、孤立、泊位出水面、引航道数量、泊位间距 < 6 m 全部覆盖）。