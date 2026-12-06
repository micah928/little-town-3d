# 40 · 步行网络（Walk Network）

> 数据来源：`src/world/navigation/navigation-types.ts`（95 行）、`walk-network-generator.ts`（546 行）、`walk-network-validator.ts`（141 行）、`walk-network.ts`（76 行）、`entrance-generator.ts`（52 行）、`entrance-types.ts`（17 行）、`src/data/styles/northern-song/street-config.ts`。行号为当前工作区实测。
>
> 范围：阶段 4 的数据层——「人站在哪里」这张图的字段语义、七步生成、节点合并、结构校验与诊断。入口取点见 `docs/design/41-building-entrance-connectors.md`；A* 与路径缓存见 `docs/design/42-astar-pathfinding.md`。

## 1. 为什么另起一张图

`navigation-types.ts:4-8` 把边界写死在注释里：道路网络描述车行与街区，步行网络描述人实际能站的位置——码头、桥面、门口、院落。落到代码上，两者不是投影关系，而是两次独立构图：

| 事实 | 道路网络 | 步行网络 | 代码 |
| --- | --- | --- | --- |
| 过河的边 | 存在（桥引道就是一条普通路） | 被丢弃，改由桥面边跨越 | `walk-network-generator.ts:292-298`、`:458-479` |
| 宽度口径 | 车行道 + 人行道 | 按走行面另算，两套管线口径不同 | `:254-257` |
| 端点 | 路段拓扑节点 | 门口、码头、桥头、绿地各补一枚支路节点 | `:331-403` |
| 代价 | 无 | `costFactor` × 长度 × kind 剖面 | `:266-281`、`astar.ts:102` |

所以「路网连通」不等于「人能走到」：跨河道路在步行侧整条消失，人只能过桥；门口不是路网节点，必须由入口支路补出来。

## 2. 数据模型

### 2.1 WalkNode

| 字段 | 类型 | 语义 | 代码 |
| --- | --- | --- | --- |
| `id` | `string` | `wn-####`，四位补零，按创建顺序发号 | `walk-network-generator.ts:86` |
| `position` | `WorldPoint3` | 米制世界坐标，Y 向上，写入前 `round(…, 3)` | `walk-network-generator.ts:87` |
| `type` | `WalkNodeType` | 8 个取值，同时是合并时的优先级 | `navigation-types.ts:9-17`、`:60-69` |
| `layer` | `number` | 「0 地面、1 桥面」的分层槽位 | `navigation-types.ts:35-36` |
| `connectedEdgeIds` | `string[]` | 反向索引，边两端各写一次 | `:162-163` |

生成器实际只写出 6 种类型：`street` / `alley` / `riverside`（`:250-252` 的 `streetNodeType`）、`plaza` / `dock` / `entrance`（`:342`、`:361`、`:378`、`:398`）、`bridge`（`:462-463`）。`intersection` 只存在于枚举与优先表（`navigation-types.ts:10`、`walk-network-generator.ts:61`），没有任何调用点会产出它——道路交汇点在步行侧被建成 `street`。

### 2.2 WalkEdge

| 字段 | 类型 | 语义 | 代码 |
| --- | --- | --- | --- |
| `points` | `WorldPoint3[]` | 完整走行折线，**含两端端点** | `navigation-types.ts:44-45` |
| `length` | `number` | 三维折线长度，`round(…, 3)` | `walk-network-generator.ts:146`、`:154` |
| `width` | `number` | 走行面宽度（米），`round(…, 2)` | `:153` |
| `kind` | `WalkEdgeKind` | 8 个取值，见 §5 | `navigation-types.ts:19-27` |
| `surface` | `WalkSurface` | `stone` / `brick` / `earth` / `wood` / `boardwalk` | `navigation-types.ts:29` |
| `accessible` | `boolean` | 不可走的边不进邻接表 | `walk-network.ts:24` |
| `costFactor` | `number` | 几何长度之上的倍率，恒 ≥ 1 | `walk-network-generator.ts:158` |
| `streetClass?` | `StreetClass` | 仅街巷子边携带，供渲染/标注回溯风格配置 | `:159`（写值处 `:435`） |

建边有两道门槛：起终点是同一节点或点数 < 2（`:139`），长度 < 0.2 m（`:147`），命中即返回 null 且不入表。落表前折线两端会被重新锚定到节点坐标（`:143-145`），避免合并把端点挪走半个米。

### 2.3 WalkNetwork 与 version

`WalkNetwork` 只有三个字段（`navigation-types.ts:59-64`），其中 `version` 是给缓存的合同：`${seed}:walk:${节点数}:${边数}`（`walk-network-generator.ts:482`）。`PathCache` 的键以它打头（`path-cache.ts:9-11`），换图即换键。

注意它只由**数量**构成：同 seed 下若一次改动让节点数、边数不变而几何变了，version 不变，缓存会继续命中旧路线。这是当前实现的既成行为，不是设计意图（见 §9）。

### 2.4 图视图

`buildWalkGraph(network)`（`walk-network.ts:18-30`）建三个索引：`nodeById`、`edgeById`、`adjacency`。邻接表把每条可走边双向压入（`:26-27`），弧上的单价是 `length × costFactor`（`:25`），不含 kind 剖面——那一层在 A* 里乘。同文件还提供 `walkEdgesOf`（`:32-34`）、`nodePosition`（`:36-38`）、`nearestWalkNode`（`:48-60`）、`nodeHeuristic`（`:41-46`）、`sampleEdgePoints`（`:63-76`）。

## 3. 节点合并：两级索引 + 邻格扫描

同一位置会被多轮流程重复落点：道路交叉、支路投影、子边端点。合并逻辑在 `NetworkBuilder.node`（`walk-network-generator.ts:77-98`）：

1. 先按格子键查 `byKey`：`nodeKey` 是「x/y/z 各乘 `NODE_MERGE` 后四舍五入」再拼 layer（`:168-170`）。`NODE_MERGE = 2`（`:21`）就是每米 2 格、边长 0.5 m。
2. 未命中再走半径合并 `neighbour`（`:101-124`）：以该格为中心扫 3×3×3 邻格（`:107-121`），候选须满足 `|Δy| ≤ 0.45`（`:113`）、xz 距离 ≤ `MERGE_RADIUS = 0.6`（`:22`、`:106`、`:114-118`），取最近者。
3. 命中已有节点时按 `NODE_RANK` 提升类型（`:60-69`、`:81`）：`intersection 6 > bridge 5 > plaza 4 > riverside 3 > entrance = dock 2 > street = alley 1`。等级只升不降。

两级索引不是冗余：格子键处理「完全同点」（子边共享端点、桥头与桥面端点），半径合并处理「差几毫米」（交叉点与支路投影几乎但不完全重合，注释见 `:100`）。

0.5 m 格 / 0.6 m 半径这一对数值还有一处副作用：子边切分时被 0.45 m 阈值丢掉的 cut（`:413-414`），其支路投影点仍在 0.6 m 内，会与保留节点合并，支路不会因去重而孤立。**这是从常数推得的行为，代码里没有注释**。

桥面与桥下靠什么分开：`neighbour` 的 y 门限是 0.45 m，桥头节点在 `bridgeDeckHeight(bridge, 0) = 0.55`（`walk-network-generator.ts:338`、`rainbow-bridge-generator.ts:66`），与地面 y = 0 的差刚好越过门限。`layer` 在这一版里从未被写成 1——`:77` 的默认参数恒为 0，所有节点都是 `layer = 0`。分层目前由几何高度差承担，不是拓扑分层（见 §9）。

## 4. buildWalkNetwork 的七步

入口 `buildWalkNetwork(town)`（`walk-network-generator.ts:283`），返回 `NavigationAssets = { network, entrances, diagnostics }`（`navigation-types.ts:91-95`）。

**第 1 步 · 道路过滤**（`:292-298`）。每条道路边先压成 x/z 折线并累计弧长（`:182-189`）；短于 0.5 m 的丢弃（`:294`）；`minRiverDistance(poly, river) <= river.width / 2 + 0.1` 的丢弃（`:295`）。`minRiverDistance` 逐段按 2 m 步长采样求到河道中心线的最近距离（`:192-208`，步长公式在 `:195-198`）。被丢掉的正是所有跨河道路，所以桥必须由第 6 步单独补。

**第 2 步 · 两两求交下切点**（`:301-317`）。每对折线逐段做 `segIntersection`（`:210-221`，行列式 < 1e-9 视作平行，`:216`），命中点按各自弧长 `s` 记进 `cuts`（`:310-313`）。这一步只登记切点，不建节点。

**第 3 步 · 支路点 spurs**（`:329-403`）。`nearestEdgeFor(p, reach)` 在全部折线里找最近投影并把它也登记成 cut（`:319-327`）。四类支路：

| 支路 | 触发源 | 搜索半径 | 节点类型 | 边 kind | 宽度（m） | 高度 y | 代码 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 桥头 | `bridge.start` / `bridge.end` | 26 m | `plaza` | `plaza` | `min(6, max(2.4, deckWidth-2.4))` | 0.55（`bridgeDeckHeight(…,0)`） | `:25`、`:331-349` |
| 码头 | `town.docks[]` | 20 m | `dock` | `dock-connector` | 2.6 | 0 | `:27`、`:351-366` |
| 入口 | `planEntrances(town)` | 22 m | `entrance` | `entrance-connector` | 1.8 | 0 | `:26`、`:368-386` |
| 绿地 | `town.greenSpaces[]` | 22 m | `plaza` | `plaza` | 3.2 | 0 | `:388-403` |

找不到投影的支路直接跳过（`:334`、`:353`、`:370`、`:390`）：入口侧少一条入口（建筑进入 `unconnectedBuildingIds`），桥侧少一条桥面边（第 6 步会因此跳过整座桥，见 §6 的桥数检查）。

**第 4 步 · 切分子边**（`:405-438`）。每条折线的 cut 按 `s` 排序并夹到 `[0, length]`（`:407-409`），首尾补 0 与 length（`:410`、`:417`）；与前一切点间距 < 0.45 m、或距末端 < 0.45 m 的 cut 丢弃（`:413-414`）。两个断点之间取原折线中段顶点（两端各留 0.4 m，`:425-428`），与断点一起组成 y = 0 的折线（`:429`）建边。`kind` 由 `streetKind` 决定：`streetClass === "alley"` → `alley`，`"riverside"` → `riverside`，`type === "local"` → `alley`，其余 → `street`（`:243-248`）。

**第 5 步 · 支路连接边**（`:440-456`）。每条支路建「门点 → 投影点」一条边；投影点 y 被写死 0（`:446`），并一律先按 `street` 建节点（`:448`），若该处已有更高等级节点，`NODE_RANK` 保留原类型。桥头这条边天然是斜的：门点在桥面高度 0.55，投影点被压到 0（`:446-449`），桥头引道就靠这条斜边接地，没有单独的坡道构件。入口支路的门节点记进 `entranceNodes`（`:455`），供第 7 步回填。

**第 6 步 · 桥面**（`:458-479`）。只处理「两个桥头都找到了」的桥（`:460-461`）。以桥头节点为端点（`:462-463`），沿 start→end 直线按 `DECK_SAMPLES = 12`（`:24`）采样 13 个点，y 取 `bridgeDeckHeight(bridge, t) = 0.55 + archRise·4t(1-t)`（`walk-network-generator.ts:465-472`、`rainbow-bridge-generator.ts:62-67`），kind `bridge`、surface `wood`、宽度 `min(6, max(4, deckWidth-3))`（`:473-478`）。桥面端点用 `builder.node(position, "bridge")` 建点，会与第 3 步同位置的 `plaza` 桥头节点合并并把类型提升为 `bridge`——**桥面与街道的连接是合并出来的，不是查表接出来的**。

**第 7 步 · 收尾**（`:481-503`）。写 version（`:482`）；按 `buildingId` 排序组装 `BuildingEntrance[]`（`:487-499`，`id = ent-${buildingId}` 在 `:492`，循环内又调一次 `planEntrances`，`:489`）；跑 `diagnose`（`:501`）。

## 5. 宽度、面层与 costFactor

宽度有两套口径（`:254-257`）：有 `streetClass` 时直接取风格街宽 `NORTHERN_SONG_STREETS[class].width`；否则取 `max(2.4, edge.width - 1.2)`，即现代管线扣除两侧各 0.6 m。风格街宽为 market-main 10 / riverside 4.8 / connector 6 / alley 4 / bridge-approach 11（`street-config.ts:21-25`）。

| kind | 生成来源与宽度公式 | 可达宽度 | validator 区间 | costFactor |
| --- | --- | --- | --- | --- |
| `street` | 风格街宽，或现代 `max(2.4, w-1.2)` | 10 / 6 / 11，或 ≥ 2.4 | 3–12 | 1（`:278-279`） |
| `alley` | 风格街宽 4，或 `edge.type === "local"` 的现代路 | 4，或 ≥ 2.4 | 2.4–6 | 1.15（`:268-269`） |
| `riverside` | 风格街宽 | 4.8 | 2.4–6 | 1.05（`:270-271`） |
| `bridge` | `min(6, max(4, deckWidth-3))` | 4–6 | 4–6 | 1.1（`:272-273`） |
| `plaza` | 桥头 `min(6, max(2.4, deckWidth-2.4))` 或绿地 3.2 | 2.4–6 | 1.5–6 | 1（默认分支，`:278-279`） |
| `entrance-connector` | 固定 1.8 | 1.8 | 1.2–3 | 1.3（`:274-275`） |
| `dock-connector` | 固定 2.6 | 2.6 | 1.2–4 | 1.2（`:276-277`） |
| `courtyard` | 无生成点 | — | 2–4 | 1（生成器）/ 1.25（A* 剖面） |

面层规则（`:259-264`）：主干道与 market-main → `stone`；巷子 → `earth`；沿河 → `brick`；bridge-approach → `stone`；其余 → `earth`。桥面与码头在支路处各自写死 `wood` / `boardwalk`（`:359`、`:476`）。

两处口径不一致值得记住：历史街宽是**整条街宽（含人行道）**，现代是**扣除 1.2 m**；同一张图里两种口径并存。另外现代公式的下界 2.4 m 低于 `street` 的下限 3 m——路宽 < 4.2 m 的非 local 道路会算出越界宽度，这是一条未被测试覆盖的边界。

## 6. 校验：validateWalkNetwork

`validateWalkNetwork(assets, town)`（`walk-network-validator.ts:26`）只做结构检查，返回 `{ valid, errors, warnings }`（`:5-9`、`:123`）。

| 检查 | 级别 | 代码 |
| --- | --- | --- |
| 节点数 < 8 | error | `:32` |
| 边数 < 节点数 - 1 | error | `:33` |
| 节点坐标非有限值 | error | `:35-38` |
| 孤立节点（`connectedEdgeIds` 为空） | error | `:39` |
| 边引用不存在的节点 / 点数 < 2 | error | `:43-46` |
| 边端点偏离节点 > 0.05 m（`ENDPOINT_TOLERANCE`） | error | `:12`、`:51-56` |
| 长度非有限或 ≤ 0 | error | `:57` |
| `costFactor` 非有限或 < 1 | error | `:58` |
| 宽度越出 `WIDTH_LIMITS` | error | `:14-23`、`:59-62` |
| 有 `bridge` 边但世界里没有桥 | error | `:63` |
| 连通分量 > 1 | error | `:66-94` |
| 非桥边穿水 | error | `:96-101` |
| `bridgeEdgeCount` ≠ 桥数 | error | `:103-105` |
| 建筑没有入口记录 | error | `:107-112` |
| 入口指向缺失节点 | error | `:113-114` |
| 门距 footprint 中心 < 0.6 m | error | `:115-116` |
| 门口退到立面之后 | **warning** | `:117-120` |

连通性检查用的是**显式栈遍历**（`:76-90`），不是递归也不是队列；等价于求连通分量，分量数 > 1 时把最小分量的节点数和一个样本 id 写进错误（`:92-94`）。注释把动机写明：一个可站立的小岛会把居民困住（`:66`）。

越水检测 `edgeCrossesWater`（`:126-141`）跳过大桥边（`:98`），其余边逐段按 2 m 步长采样，只要有一点满足 `riverDistance < width/2 - 0.4` 就判穿越（`:137`，0.4 是硬编码字面量）。

## 7. 诊断：diagnose

`diagnose`（`walk-network-generator.ts:505-546`）产出 `WalkNetworkDiagnostics`（`navigation-types.ts:78-89`）：孤立节点列表（`:507`）、越水边列表（`:508-529`）、未连接建筑（`:530-534`），以及六项计数（`:535-545`：`nodeCount` / `edgeCount` / `entranceCount` / `connectorCount` / `bridgeEdgeCount` / `riversideEdgeCount`）。越水检测与校验器同法但用同一处 2 m 采样与 `WATER_MARGIN`（`:516`、`:521`），因此 `diagnostics.riverCrossingEdgeIds` 与 `validateWalkNetwork` 的穿水错误理应同时为空或同时非空。

## 8. 实测：seed little-town-001 + northern-song-bianjing

| 指标 | 值 |
| --- | --- |
| `version` | `little-town-001:walk:239:269` |
| 节点 / 边 | 239 / 269 |
| 建筑入口 | 62 |
| 连接边 `connectorCount` | 84 |
| 桥面边 / 河岸边 | 2 / 33 |
| 连通分量 | 1 |
| `isolatedNodeIds` / `unconnectedBuildingIds` / `riverCrossingEdgeIds` | `[]` / `[]` / `[]` |
| `validateWalkNetwork` | `valid = true`，errors 0，warnings 0 |

边 kind 分布（合计 269）：

| kind | 数量 | 说明 |
| --- | --- | --- |
| `street` | 110 | 主干与次干子边 |
| `alley` | 40 | 巷子子边 |
| `riverside` | 33 | 沿河街子边 |
| `entrance-connector` | 62 | 一栋一条 |
| `dock-connector` | 15 | 一个码头一条 |
| `plaza` | 7 | 4 个桥头 + 3 块绿地（由节点统计反推，非直接测量） |
| `bridge` | 2 | 两座桥各一条桥面边 |

节点 type 分布（合计 239）：`street` 90 / `riverside` 35 / `alley` 30 / `entrance` 62 / `dock` 15 / `bridge` 4 / `plaza` 3。

两组数能互相印证：`plaza` 边 7 = 桥头 4 + 绿地 3，而 `plaza` 节点只剩 3——4 个桥头节点在第 6 步被升级成 `bridge`；`bridge` 节点 4 对应 2 座桥 × 2 端；`entrance` 节点 62 与 `entrance-connector` 62 一一对应；`connectorCount = 84 = 62 + 15 + 7`。

四条样例路径（1.2 m/s）：

| 起点 → 终点 | 距离 | 代价 | 节点 | 边 | 点 |
| --- | --- | --- | --- | --- | --- |
| bldg-0018 → bldg-0000（南岸住宅 → 北岸酒楼，过虹桥） | 286.5 m | 306.1 | 22 | 21 | 35 |
| bldg-0021 → bldg-0001 | 43.8 m | — | — | 5 | — |
| edge-000 → bldg-0005 | 145.3 m | — | — | 6 | — |
| bldg-0018 → dock-000 | 237.2 m | — | — | 21 | — |

第一行 `cost / distance = 1.068`：主体是 `street`（系数 1），过桥段 1.1，两端各一条 `entrance-connector` 1.3，与 A* 的乘法口径吻合（见 42 §7）。

## 9. 未实现 / 已知限制

1. **`layer` 恒为 0**。字段与语义都在（`navigation-types.ts:35-36`），但生成器从不传第二参数（`walk-network-generator.ts:77`）；桥面与地面的区分靠 y 门限 0.45 m（`:113`）与桥头高度 0.55（`:338`）。没有真正的垂直分层，也就没有「同一 xz 两层」的表达力。
2. **`intersection` 与 `courtyard` 是死枚举**。前者在 `NODE_RANK` 里排最高（`:61`）却无人产出；后者在成本表与宽度表里都有（`pathfinding-types.ts:37`、`walk-network-validator.ts:20`）却无人产出。
3. **`accessible` 恒为 true**。生成器唯一写它的地方是 `spec.accessible ?? true`（`:157`），而没有任何调用点传 `false`；邻接表与校验器里的跳过分支（`walk-network.ts:24`、`walk-network-validator.ts:70`）目前是死代码。
4. **version 只看数量**（`:482`）。同数量不同几何会命中旧缓存，见 42 §12.3。
5. **宽度口径不统一**：历史取整条街宽（含人行道），现代扣 1.2 m（`:254-257`）；现代公式下界 2.4 m 低于 `street` 校验下限 3 m。
6. **支路接入点一律先按 `street` 建节点**（`:448`）。投影落在巷子或沿河街上时，靠 `NODE_RANK` 保留原类型只是「碰巧正确」；如果先建的节点更低级，类型会停在 `street`。
7. **`costFactor` 与 A* 剖面重复计费**。生成器 `costFor`（`:266-281`）与 `DEFAULT_COST_PROFILE`（`pathfinding-types.ts:30-41`）逐项同值，而 `stepCost` 同时乘两者（`astar.ts:102`）。
8. **没有障碍物概念**。摊位、树、桥栏都不在这张图里；`width` 只是数字，不参与避让（避让属行人层，不在本文范围）。
9. **`planEntrances` 每次建网被调两次**（`:368`、`:489`），第二次在循环内，复杂度 O(建筑数²)，详见 41 §7。

## 10. 验证位置

`tests/navigation/walk-network.test.ts`（196 行）覆盖：连通与规模（`:43-48`）、id 唯一（`:50-55`）、边的端点与反向索引一致（`:57-77`）、无孤立节点（`:79-86`）、数值有限（`:88-104`）、JSON 往返无损（`:106-111`）、`length` 与折线长一致（`:113-124`）、边锚在端点上（`:126-144`）、宽度落在 kind 区间（`:146-160`）、诊断与图一致（`:162-175`）、校验器零 error 零 warning（`:177-182`）、图辅助函数（`:184-195`）。宽度区间在测试里复制了一份常量表（`:21-30`），与 `WIDTH_LIMITS`（`walk-network-validator.ts:14-23`）同值但不同源。
