# 41 · 建筑入口与连接边

> 数据来源：`src/world/navigation/entrance-generator.ts`（52 行）、`entrance-types.ts`（17 行）、`navigation-types.ts`（95 行）、`walk-network-generator.ts`（546 行）、`walk-network-validator.ts`（141 行）、`src/world/types/index.ts`、`src/world/buildings.ts`、`src/world/historical-buildings/historical-building-generator.ts`、`src/simulation/navigation/location-index.ts`。
>
> 范围：一栋建筑如何得到「门」、门如何长出 0.9 m 的门厅外一点（gate）、gate 如何接入步行图，以及校验器对这个过程的硬约束。图的整体结构见 `docs/design/40-walk-network.md`；从 gate 出发的 A* 见 `docs/design/42-astar-pathfinding.md`。

## 1. 为什么入口是「门厅外一点」

步行图的节点是**人能站的位置**，不是建筑。建筑体量本身在步行图里没有表示：没有 footprint 节点，也没有「建筑内部」的边。于是「走到某栋楼」这件事必须落到楼外的一个点上，这个点就是 gate。

如果直接把建筑中心的 `Building.entrance` 当作步行节点，会有三个立刻可见的问题：

1. 节点落在体量内部，任何以「站在节点上」为前提的下游（渲染落点、朝向、后续再接一条边）都会把角色摆进墙里。
2. 入口与街面之间没有边，最后一段「从街边走到门口」不在图里，路径会停在路中间。
3. 入口方向丢失。中心点到中心点没有方向可言，而门口是有朝向的——人要走出来面朝街。

所以实现选了「沿外法线推出 0.9 m」这一条折中：gate 在墙外、离墙面不到一米，既保证可站立，也不至于把门口挪到人行道中间。0.9 这个数字写在 `entrance-generator.ts:25-29` 的注释里（"门厅外 0.9 m"），代码在 `:34-38`。

校验器把这条设计意图变成机器可查的两条：gate 不许落在 footprint 中心附近（`walk-network-validator.ts:115-116`，阈值 0.6 m），gate 也不许退到立面之后（`:117-120`，允许 0.05 m 的浮点余量）。两条合起来表达的是同一句：**gate 必须在墙外、且明显偏离中心。**

## 2. 入口坐标从哪来

`Building.entrance` 是 `{x, y, z}`（`src/world/types/index.ts:103`），两条生成管线各自保证它落在立面上：

| 管线 | 取点方式 | 代码 |
| --- | --- | --- |
| 现代 | `x = parcel.center.x`，`z = pMinZ + setback`——南侧立面上的点 | `src/world/buildings.ts:143`（写入在 `:163`） |
| 汴京 | 按 `side` 0..3 取 footprint 四条边的中点 | `src/world/historical-buildings/historical-building-generator.ts:248-255`，写入 `:145` |

两条管线都不把入口放在中心，这一点是 `outward` 向量能工作的前提：`outward(center, point)`（`entrance-generator.ts:6-12`）算的是 `point - center` 的 xz 分量，长度小于 `1e-6` 时退回 `{x: 0, z: 1}`（`:9-11`），否则归一化（`:12`）。退化分支存在只是为了不让除零产生 NaN，不代表真实数据会走到——现代与汴京的入口都在立面上。

## 3. planEntrances：seed 的生成

`planEntrances(buildings)`（`entrance-generator.ts:30-47`）对每栋建筑产出一枚 `EntranceSeed`（`entrance-types.ts:4-9`：`buildingId` / `position` / `direction` / `type`）：

1. 取 `outward(footprint 中心, building.entrance)` 得到单位外法线（`:34`）。
2. `gate = { x: round(entrance.x + dir.x * 0.9), y: 0, z: round(entrance.z + dir.z * 0.9) }`（`:34-38`）——注意 y 被**强制写 0**，不继承 `entrance.y`。
3. `direction` 两个分量各自 `round`（`:42`）。
4. 结果按 `buildingId` `localeCompare` 排序后返回（`:46`），因此同输入必得同顺序。

`round(value, digits = 3)` 在 `:49-52`。三位小数的取整不是装饰：它让 gate 的坐标与步行网络节点的 `round(…, 3)` 口径一致（`walk-network-generator.ts:87`），节点合并时的相等比较才有意义。

### 3.1 门类型规则

`entranceTypeFor(building)`（`entrance-generator.ts:14-23`）按顺序短路，先历史原型、后现代类型：

| 顺序 | 条件 | 结果 | 行 |
| --- | --- | --- | --- |
| 1 | `archetype` 为 `warehouse` 或 `workshop` | `service` | `:16` |
| 2 | `archetype` 为 `house` | `residential` | `:17` |
| 3 | 其余**有** `archetype` 的历史建筑 | `main` | `:18` |
| 4 | `type` 为 `house` / `townhouse` / `apartment` | `residential` | `:19-21` |
| 5 | 其他 | `main` | `:22` |

`EntranceType` 共四值 `main | side | service | residential`（`navigation-types.ts:66`），但**生成器从不产出 `side`**——第 3、5 条都落到 `main`。仓库货栈与作坊走 `service`（货口），住宅走 `residential`，酒楼、客店、店铺一类走 `main`。

## 4. 从 seed 到图节点

入口进入步行图分两处完成，中间隔了两个步骤（子边切分与桥面，见 40 §4）。

**spur 登记**（`walk-network-generator.ts:368-386`）：对每枚 seed，`nearestEdgeFor(entrance.position, ENTRANCE_REACH)` 在全部道路折线里找最近投影（`:369`），`ENTRANCE_REACH = 22`（`:26`）。命中则登记一条支路：

| 字段 | 值 | 行 |
| --- | --- | --- |
| `width` | 1.8 m | `:375` |
| `surface` | `earth` | `:376` |
| `edgeKind` | `entrance-connector` | `:377` |
| `nodeType` | `entrance` | `:378` |
| `entranceType` | 由 `seed.type` 带入 | `:383` |

`:383` 那个字段写进去之后再没有任何读取点——它是一次无用赋值，不影响数据（见 §9）。

**连接边落地**（`:440-456`）：对每条支路建「门点 → 投影点」一条边。门点用 `builder.node(spur.position, spur.nodeType)`（`:447`），投影点**一律先按 `street` 建节点**（`:448`），y 强制 0（`:446`），然后 `edge([门点, 投影点])`（`:449`）。门节点被记进 `entranceNodes` 映射（`:455`），供第 7 步回填 `connectedWalkNodeId`。入口支路的门点与投影点重合时（门正好贴在街边），边会被「起终点相同」门槛丢弃（`:139`），此时支路只剩一个节点。

连接边的几何含义：**从门口外 0.9 m 到街边最近点的一条直线**。它不跟随人行道，也不跟随台阶；在路口附近可能斜穿一小段。这是刻意的简化——入口接驳只需要「可达」，不需要「好看」。

## 5. BuildingEntrance 的字段

`BuildingEntrance`（`navigation-types.ts:68-76`）在 `walk-network-generator.ts:487-499` 组装：

| 字段 | 来源 | 行 |
| --- | --- | --- |
| `id` | `ent-${buildingId}` | `:492` |
| `buildingId` | seed | `:493` |
| `position` | seed 的 gate 坐标（已含 0.9 m 外推） | `:494` |
| `direction` | seed 外法线 | `:495` |
| `connectedWalkNodeId` | `entranceNodes.get(buildingId)` | `:496` |
| `type` | seed 的 `EntranceType` | `:497` |

`connectedWalkNodeId` 是唯一把「建筑」与「图」缝起来的字段。它在下游被 `location-index.ts:25-26` 读成 `buildingId → nodeId` 的双向映射，再由 `:54-55` 的 `nodeIdFor` / `locationIdFor` 暴露给行程规划——A* 的起点终点从来不是建筑 id，而是这两个节点 id。反过来说，某栋楼一旦没有入口记录，它在图里就完全没有表示，`unconnectedBuildingIds` 会把它列出来（`walk-network-generator.ts:530-534`）。

## 6. 校验器里的入口约束

`validateWalkNetwork` 对入口只查三件事（`walk-network-validator.ts:107-121`），全部以 `buildingId` 为索引查 `assets.entrances`：

| 检查 | 级别 | 触发条件 | 文案 | 行 |
| --- | --- | --- | --- | --- |
| 建筑有入口记录 | error | 找不到 `buildingId` 对应的 `BuildingEntrance` | 入口缺失 | `:109-112` |
| 入口指向的节点存在 | error | `connectedWalkNodeId` 为空或不在 `nodeById` 里 | 入口未连到步行节点 | `:113-114` |
| gate 不得落在 footprint 中心 | error | 门到 footprint 中心的距离 < 0.6 m | `entrance of X sits on the footprint centre` | `:115-116` |
| gate 不得退到立面之后 | **warning** | `gateOffset < facadeOffset - 0.05` | `entrance gate of X sits behind the facade` | `:117-120` |

两个 offset 都从 footprint 中心量起：`facadeOffset` 是中心到 `Building.entrance` 的距离，`gateOffset` 是中心到 `BuildingEntrance.position` 的距离。由于 gate 是「入口 + 外法线 × 0.9」，正常数据下 `gateOffset ≈ facadeOffset + 0.9`；0.05 的容差用来吸收三位小数取整（`entrance-generator.ts:34-38`、`:49-52`）。

这条检查为什么是 warning 而不是 error：0.9 m 的外推在极端窄立面上可能被取整吞掉（立面宽度不足 1 m 时），此时 gate 可能几乎贴住立面内侧。把它判成 error 会让整个城市「不合法」，判成 warning 则保留数据但留下痕迹。当前实测数据集里这两项都为零（§9）。

宽度校验另有一条与入口直接相关：`entrance-connector` 的允许区间是 `[1.2, 3]`（`walk-network-validator.ts:21`），生成值 1.8 落在正中（`walk-network-generator.ts:375`）。

## 7. 一次重复计算：planEntrances 被调用两次

`planEntrances` 在 `buildWalkNetwork` 里出现两次：

1. `:368`：建入口 spur 时逐条遍历 seeds。
2. `:489`：组装 `BuildingEntrance[]` 时，循环内对每栋建筑再 `find` 一次对应 seed。

第二次调用是纯重复工作，且写法是「外层遍历建筑、内层 `find`」，复杂度 O(建筑数²)。当前数据集 62 栋，等于约 62² ≈ 3.8k 次比较，量级可忽略；但它把「seeds 只算一次」这个前提写丢了——如果将来入口生成引入随机或外部输入，两处结果不一致会让 gate 坐标与图节点对不上。测试 `building-connectors.test.ts:129-134` 只断言了「两次调用结果相同」，防的是确定性，不是这次重复本身。

## 8. 实测（seed little-town-001 + northern-song-bianjing）

| 指标 | 值 | 说明 |
| --- | --- | --- |
| 建筑数 | 62 | 与入口数相等 |
| `entrances.length` | 62 | 一栋一条，无多门 |
| `entrance` 类型节点 | 62 | 每枚 seed 都长出一个门节点 |
| `entrance-connector` 边 | 62 | 每条支路都成边（门点与投影点未重合） |
| `connectorCount` | 84 | 62 入口 + 15 码头 + 7 广场 |
| `unconnectedBuildingIds` | `[]` | 无漏接建筑 |
| 入口/连接边相关 error 与 warning | 0 | 中心检查、立面后退检查均未触发 |

62 : 62 : 62 的三重相等说明这批数据里没有出现「门贴街边导致边被丢弃」的情况（`walk-network-generator.ts:139-141`）；也没有出现搜索半径 22 m 内找不到街道的建筑。

## 9. 未实现 / 已知限制

1. **`EntranceLink` 与 `gap` 是死类型**。`entrance-types.ts:11-17` 定义了 `{ entrance, gateNodeId, gap }`，全仓库没有生产者也没有消费者，`gap` 从未被计算。真正被下游使用的是 `BuildingEntrance.connectedWalkNodeId`（`navigation-types.ts:74`、`:496` 赋值）。
2. **spur 上的 `entranceType` 无人读**。`walk-network-generator.ts:383` 把 `seed.type` 写进 spur，之后再没有读取点；门类型只从 `BuildingEntrance.type`（`:497`）走出去。
3. **0.9 m 是与立面无关的常数**。台阶进深、雨棚出挑、门廊柱廊都不参与；窄立面上外推可能不足以脱离墙体（§6 的 warning 就是为此留的）。
4. **y 被强制为 0**。gate（`entrance-generator.ts:35-37`）与投影点（`walk-network-generator.ts:440`）都写死 y = 0，因此坡地、二层廊桥、架空平台的入口都不支持。对比桥头支路反其道而行：门点保留桥面高度 0.55、投影点压到 0（`:440-443`），靠斜边接地。
5. **`side` 门类型从不产出**。`entranceTypeFor` 的五个分支（`entrance-generator.ts:16-22`）没有一条返回 `side`，四值枚举实际只用三值。
6. **一栋楼只有一枚入口**。`planEntrances` 每栋产出一枚 seed（`entrance-generator.ts:30-47`），没有「沿街两个门」或「院内门 + 街门」。
7. **连接边是直线，不避让任何东西**。它从门点直插最近投影点，`width` 固定 1.8 m；图里没有障碍物概念（见 40 §9.8），斜穿路口时不作修正。
8. **22 m 搜索半径是硬上限**。`ENTRANCE_REACH = 22`（`walk-network-generator.ts:26`），超过则整栋楼在图里消失，且不会产生 warning——只会出现在 `diagnostics.unconnectedBuildingIds`（`:530-534`）与校验器的入口缺失 error（`walk-network-validator.ts:109-112`）。
9. **planEntrances 重复计算**，见 §7。

## 10. 验证位置

`tests/navigation/building-connectors.test.ts`（135 行）用一组支持盒（`footprintMargin`，`:21-29`）逐项验证本节结论：

| 断言 | 行 |
| --- | --- |
| 每栋建筑恰好一枚入口，`id` 唯一 | `:32-41` |
| gate 距 `entrance` 约 0.9 m，且在立面之外 | `:43-53` |
| gate 距 footprint 中心 > 0.6 m | `:55-65` |
| gate 对 footprint 的余量 > 0.5 m | `:67-77` |
| 方向为单位向量、且与「中心 → 入口」同向 | `:79-91` |
| 对应图节点类型为 `entrance`，位置与 gate 一致 | `:93-105` |
| 连接边 `accessible` 且长度为正 | `:107-122` |
| `unconnectedBuildingIds` 为空、入口数等于建筑数 | `:124-127` |
| `planEntrances` 两次调用结果一致 | `:129-134` |

注意这张表里没有「宽度 1.8」与「surface = earth」的断言——两个值只在生成器里写死（`walk-network-generator.ts:375-376`），由 `walk-network.test.ts:146-160` 的通用宽度区间检查间接覆盖（`[1.2, 3]` 包含 1.8）。


