# 42 · A* 与路径缓存

> 数据来源：`src/simulation/navigation/astar.ts`（171 行）、`pathfinding-types.ts`（82 行）、`path-cache.ts`（65 行）、`path-query.ts`（33 行）、`route-builder.ts`（56 行）、`src/world/navigation/walk-network.ts`（76 行）、`travel-planner.ts`。行号为当前工作区实测。
>
> 范围：从「两个节点 id」到「一条可执行路径 + 缓存统计」的全部逻辑。图本身的字段与生成见 `docs/design/40-walk-network.md`；入口如何变成节点见 `docs/design/41-building-entrance-connectors.md`。行人动画、避障、渲染不在本文范围。

## 1. 调用链

`buildingId` 经 `location-index.ts:53-56` 的 `nodeIdFor` 换成 `nodeId`；`nodeId` 对经 `path-query.ts:14-33` 的 `find` 得到 `PathResult`；成功结果交给 `route-builder.ts:13-26` 编号成 `NavigationPath`；最后由 `travel-planner.ts:27-62` 换算成出发分钟与耗时。

四层各管一件事：缓存与计时在 query，搜索在 astar，编号与深拷贝在 route-builder，时刻换算在 planner。A* 的参数永远是节点 id，不是建筑 id。

## 2. 图视图与启发式

`buildWalkGraph(network)`（`walk-network.ts:18-30`）产出三个索引，邻接表把每条可走边**双向**压入（`:26-27`），弧上携带 `{ edgeId, toNodeId, length, cost }`，其中 `cost = length * costFactor`（`:25`）。`accessible === false` 的边不进表（`:24`）——当前生成器恒写 true（见 40 §9.3），这条分支尚是死代码。

启发式是三维直线距离（`walk-network.ts:41-46`）：

```ts
hypot(dx, dy, dz)   // nodeHeuristic(from, to)
```

A* 每步取 `f = g + h`，`h = nodeHeuristic(node, endNodeId)`（`astar.ts:107`）；注释把性质写明：直线距离永远不会超过真实代价（`astar.ts:59-62`）。证明只需两步，两步都成立：

1. 每条边的 `length` 是三维折线长度，必然 ≥ 两端点的直线距离。
2. `stepCost = length × costFactor × perKind`（`astar.ts:102`），其中 `costFactor` 由生成器 `costFor` 给出且恒 ≥ 1（`costFor` 在 `walk-network-generator.ts:266-281`，写进边在 `:158`，校验在 `walk-network-validator.ts:58`），`perKind` 最小值为 1（`pathfinding-types.ts:30-41`）。

所以 `stepCost ≥ 直线距离 ≥ |h(a) − h(b)|`，启发式既**可采纳**（不高估）也**一致**（三角不等式）。一致性的实用后果：节点一旦进闭集就不必重开，`astar.ts:99` 的「已闭集跳过」是安全的，不需要 reopen 逻辑。

## 3. 堆：唯一的数据结构

`MinHeap`（`astar.ts:21-57`）是手写二叉堆，元素为 `HeapEntry = { nodeId, f }`（`:16-19`）：

| 操作 | 做法 | 行 |
| --- | --- | --- |
| `size` | 直接返回内部数组长度 | `:24-26` |
| `push` | 尾插后上浮，父 `f <= 子 f` 即停 | `:28-37` |
| `pop` | 取根，末元素提根后下沉——每次与**较小的那个孩子**交换 | `:39-56` |

没有 decrease-key：松弛时直接再压一条新记录（`astar.ts:107`），旧记录留在堆里，出堆时靠闭集丢弃（`:89`）。这是「惰性删除」的常用替代，代价是堆内可能重复同一 `nodeId`，换掉的是 id → 堆下标的反向索引表。

## 4. 主循环

`astar(graph, startNodeId, endNodeId, options)`（`astar.ts:63`）默认 `profile = DEFAULT_COST_PROFILE`（`:64`）、`maxVisited = 20000`（`:65`）。`AstarOptions` 的注释直说用途：防止坏图卡住一帧（`:10-14`）。

| 情况 | 返回 | 行 |
| --- | --- | --- |
| 起点不存在 | `unknown-start` | `:66` |
| 终点不存在 | `unknown-target` | `:67` |
| 起终点相同 | **成功**：1 节点、0 边、1 点、距离与代价 0 | `:68-78` |

初始化 `gScore / cameFrom / closed / open` 后（`:80-84`），循环体（`:87-111`）按序做六件事：

1. 取 `f` 最小者（`:88`）；已在闭集则丢弃（`:89`）——惰性删除的收口。
2. 入闭集（`:90`），`visited += 1`（`:91`）。
3. `visited > maxVisited` 立刻返回 `unreachable`（`:92`）。注意是**出堆后**才计数，含义是「被真正展开的节点数」。
4. 命中终点即 `reconstruct(graph, cameFrom, startNodeId, endNodeId, gScore.get(endNodeId) ?? 0)`（`:94-96`）——`cost` 直接取终点 `g`。
5. 遍历邻接弧（`:98`），跳过已闭集（`:99`）与查不到的边（`:100-101`）。
6. 松弛（`:103-107`）：`tentative = g[当前] + stepCost`，`>= g[邻]` 即 `continue`（`:104`）——**等值不入堆**，同代价的两条路线不会互相覆盖，结果只取决于图的插入顺序。

`stepCost` 是唯一代价定义（`astar.ts:102`）：

```ts
const stepCost = edge.length * edge.costFactor * (profile.perKind[edge.kind] ?? 1);
```

堆空仍未到达则 `no-path`（`:111`）。

## 5. reconstruct：索引式方向判断

`reconstruct`（`astar.ts:114-162`）要把「节点链」还原成「折线 + 边链」，难点在边的 `points` **有方向**：同一条边既可能从 `fromNodeId` 走向 `toNodeId`，也可能反向。

**这里曾经写错过**：早先实现是「从节点链尾部往前遍历边，并按节点顺序决定是否反转点列」，反向遍历与点列反转叠在一起，生成了来回折返的路线。修法是把方向判断从「遍历顺序」改成「下标比较」（`:142-145`）：

```ts
const fromNodeId = nodeIds[index];
const toNodeId = nodeIds[index + 1];
const forward = edge.fromNodeId === fromNodeId && edge.toNodeId === toNodeId;
const ordered = forward ? edge.points : [...edge.points].reverse();
```

方向由**这条边两端 id 与节点链相邻两个 id 的比较**决定，与遍历方向彻底解耦；即便将来改成乱序或并行拼接，方向也不会再错。

| 行为 | 行 |
| --- | --- |
| 从终点沿 `cameFrom` 回溯到起点，再 `reverse` 成正向链 | `:121-132` |
| 链断（回溯不到起点）返回 `failure("no-path", …, 0)` | `:126` |
| 起点节点存在才先放 `points[0]`，`totalDistance = 0` | `:134-137` |
| 逐边累加 `totalDistance += edge.length` | `:141` |
| 找不到边则**静默跳过**，该边长度与点列一起消失 | `:139-140` |
| 逐点追加；仅 `i === 0` 且与前一点距离 < 1e-6 时跳过（接缝去重） | `:146-151` |

`totalDistance` 与 `cost` 是两个值：前者是**几何长度**（折线累加），后者是**加权代价**（`gScore`，含两个倍率）。两者并存于成功结构（`pathfinding-types.ts:49-56`），A* 只保证后者最小。

## 6. 失败四态

`PathFailureReason`（`pathfinding-types.ts:43-47`）只有四值，每个退出点对应其中一态：

| reason | 触发 | 行 |
| --- | --- | --- |
| `unknown-start` | `nodeById` 查不到起点 | `astar.ts:66` |
| `unknown-target` | `nodeById` 查不到终点 | `astar.ts:67` |
| `unreachable` | 展开节点数超过 `maxVisited` | `astar.ts:92` |
| `no-path` | 堆空仍未到达；或回溯链断 | `astar.ts:111`、`:126` |

四态共用 `PathFailure`（`pathfinding-types.ts:58-64`）：`{ ok: false, reason, startNodeId, endNodeId, visitedNodes }`，由 `astar.ts:164-171` 统一构造。`no-path`（图确实断开）与 `unreachable`（预算耗尽）必须分开：前者说明网络有问题，后者说明这次搜索花得太多；合并会让「图坏了」被误读成「太远了」。

## 7. DEFAULT_COST_PROFILE

`pathfinding-types.ts:30-41` 的八个数值全部 ≥ 1：

| kind | `perKind` | 生成器 `costFactor` | 实际单价倍率 |
| --- | --- | --- | --- |
| `street` | 1 | 1 | ×1 |
| `alley` | 1.15 | 1.15 | ×1.3225 |
| `riverside` | 1.05 | 1.05 | ×1.1025 |
| `bridge` | 1.1 | 1.1 | ×1.21 |
| `plaza` | 1 | 1（默认分支） | ×1 |
| `courtyard` | 1.25 | 无生成点 | — |
| `entrance-connector` | 1.3 | 1.3 | ×1.69 |
| `dock-connector` | 1.2 | 1.2 | ×1.44 |

第 2、3 列**逐项同值**不是巧合：生成器 `costFor`（`walk-network-generator.ts:266-281`）与 A* 剖面是同一套语义的两份拷贝，而 `stepCost` 同时乘两者（`astar.ts:102`）。因此第 4 列是平方后的值，这是当前实现最有分量的一条已知限制（§12.4）。`courtyard` 在生成器里没有产出点（见 40 §9.2）。

## 8. PathCache

`PathCache`（`path-cache.ts:17-54`）是一个 Map 加四个计数器：

| 成员 | 行为 | 行 |
| --- | --- | --- |
| `cacheKey` | `${networkVersion}|${startNodeId}|${endNodeId}` | `:9-11` |
| `get` | `requests += 1`；未命中 `misses += 1` 返回 null；命中 `hits += 1` 返回 `clonePath` 副本 | `:21-30` |
| `set` | 写入前先 `clonePath` | `:32-34` |
| `recordCompute` | `computed += 1`；滑动平均 `total = avg × (computed − 1) + ms`，`avg = total / computed` | `:36-40` |
| `getStats` | 返回统计副本 | `:42-44` |
| `size` / `clear` | 条目数 / 清空条目**并复位全部计数** | `:46-48`、`:50-53` |
| `clonePath` | 逐层复制 `nodeIds` / `edgeIds` / `points` | `:56-65` |

三个设计点：

- **方向敏感**：键里含 `start` 与 `end`，A→B 与 B→A 是两条记录（`path-cache.test.ts:33-42` 断言了版本与方向的隔离）。
- **副本进出**：`get` 与 `set` 都克隆，调用方就地改对象污染不到缓存（测试 `:69-83`）。
- **平均而非总和**：`recordCompute` 维护滑动平均（`:36-40`），实测 `averageComputeMs = 0.0835` 即它的输出；样本 2/4/6 → 4（测试 `:95-103`）。

`PathCacheStats` 五字段（`pathfinding-types.ts:68-74`）：`requests` / `hits` / `misses` / `computed` / `averageComputeMs`。`emptyCacheStats`（`:76-78`）给初值，`cacheHitRate`（`:80-82`）在 `requests === 0` 时返回 0 而不是 NaN。

## 9. path-query：命中与未命中

`createPathQuery(graph)`（`path-query.ts:14-33`）把缓存、图与计时器缝在一起：

| 步骤 | 行为 | 行 |
| --- | --- | --- |
| 1 | 建 `PathCache`，`version = graph.network.version`（**建时取一次**） | `:15-16` |
| 2 | 每次查询现算 `key` | `:20` |
| 3 | `cache.get(key)`；命中直接 `return`，不进 A* | `:21-22` |
| 4 | 未命中时 `performance.now()` 起表 | `:23` |
| 5 | 调 `astar(graph, start, end)` | `:24` |
| 6 | 不论成败都 `recordCompute(耗时)` | `:25` |
| 7 | **仅 `result.ok` 时** `cache.set(key, result)` | `:26` |

第 6、7 条的不对称是刻意的：失败也计一次计算耗时，但不写缓存——同一对不可达节点每次都会被重搜（`path-cache.test.ts:146-155`：两次失败后 `computed = 2`、`misses = 2`、`size = 0`）。接口 `PathQuery`（`path-query.ts:6-11`）只有 `find` / `getStats` / `getCacheSize` / `clear`，没有预热或预取。

## 10. route-builder：编号与预计耗时

`buildNavigationPath`（`route-builder.ts:13-26`）：模块级 `routeSequence`（初值 0，`:3`）先自增（`:14`），`id = path-${String(routeSequence).padStart(5, "0")}`（`:16`），即 `path-00001`、`path-00002`…；`nodeIds` / `edgeIds` / `points` 深拷贝（`:20-22`），`totalDistance` 透传（`:23`），`estimatedTravelSeconds = travelSeconds(totalDistance, speed)`（`:24`）。

`travelSeconds`（`:28-31`）：`speed <= 0` 返回 `Infinity`，否则 `distance / speed`。编号是模块级计数器，`resetRouteSequence`（`:33-35`）只影响命名，与缓存无关。

预计耗时只吃 `totalDistance`，不吃 `cost`：巷子与入口接驳的倍率不会让耗时变长。两个口径并存要记住——**A* 优化的是 cost，人会花的是 totalDistance / speed**。

`remainingPoints(path, travelledDistance)`（`:37-56`）供移动使用：按累计距离跳过已走完的段（`:45-48`），在当前段内按比例插值出精确位置（`:49-50`），再追加剩余顶点（`:51-52`）；全程走完只返回最后一点（`:54-55`）。它不重采样，返回「插值点 + 原折线子集」。

## 11. 实测：seed little-town-001 + northern-song-bianjing

一次 300 模拟分钟的运行（速度 1.2 m/s），`PathQuery` 统计：

| 指标 | 值 |
| --- | --- |
| `requests` | 119 |
| `hits` / `misses` | 34 / 85 |
| `computed` | 85（每次未命中一次计算，与 misses 相等） |
| `averageComputeMs` | 0.0835 |
| 命中率 | 34 / 119 ≈ 28.6% |
| 累计搜索耗时 | 85 × 0.0835 ≈ 7.1 ms / 300 模拟分钟 |

`requests = hits + misses` 自洽（119 = 34 + 85）。命中率不到三成，说明这批居民的出行 OD 很分散：119 次查询只有 34 次撞上已有条目。图有 239 个节点，有向点对上限 239 × 238 ≈ 5.7 万；62 栋建筑的建筑对是 62 × 61 = 3782 个有向组合（1891 对无向）。

平均 0.0835 ms 说明单次搜索绝对成本很低：即使全部未命中，300 模拟分钟也只花不到 10 ms。**缓存当前的收益主要是「重复 OD 不重算」，不是「省下可观时间」。**

四条样例路径（1.2 m/s）：bldg-0018 → bldg-0000 跨河 286.5 m / cost 306.1 / 21 边 / 22 节点 / 35 点；bldg-0021 → bldg-0001 43.8 m / 5 边；edge-000 → bldg-0005 145.3 m / 6 边；bldg-0018 → dock-000 237.2 m / 21 边。第一行 `cost / distance = 1.068`：主体 `street`（1）、过桥段 1.1、两端 `entrance-connector` 1.3，与 §7 的平方倍率口径一致。

## 12. 未实现 / 已知限制

1. **缓存无上限、无淘汰**。`PathCache` 只有 Map 与计数（`path-cache.ts:17-54`），无容量参数、无 LRU，条目随不同 OD 对单调增长。
2. **失败不入缓存**（`path-query.ts:26`）。不可达点对每次重算，重复失败持续消耗 `computed` 与时间。
3. **version 只看节点数与边数**（`walk-network-generator.ts:482`）。同数量不同几何时缓存不失效；且 `createPathQuery` 建时取一次 version（`path-query.ts:16`），图对象被替换而 query 复用则完全察觉不到。
4. **`costFactor` 与 `perKind` 重复相乘**（`astar.ts:102` 同时乘两张逐项同值的表）。巷子实际 ×1.3225、入口接驳 ×1.69，权重被平方放大，与「设计上写的 1.15」对不上。
5. **启发式在平方倍率下仍可采纳但变松**（§2）：`h` 是一门倍率都没乘的直线距离，会展开多于「按实际单价估」的节点。这是保守选择；但没有 tie-breaking（`:104` 用 `>=`），同 `f` 的展开顺序由堆结构与插入顺序决定。
6. **`reconstruct` 缺边静默跳过**（`astar.ts:139-140`）。图里出现悬空 `edgeId` 时路线悄悄少一段，既不报错也不抽掉对应 `nodeIds`。
7. **没有路径平滑**。点列是各边折线的直接拼接，接缝去重只处理每段首点（`:146-151`）；转角处会有折角，不做拉直（string-pulling）。
8. **`maxVisited = 20000` 是硬上限**（`astar.ts:65`）。239 节点远用不到，但换更大网络后，一次坏查询会被判 `unreachable` 而不是「慢」。
9. **预计耗时忽略加权代价**（`route-builder.ts:24`）：`totalDistance / speed`，巷子与入口接驳不折算时间。
10. **`courtyard` 是死枚举**（`pathfinding-types.ts:37`）：剖面有 1.25，生成器从不产出该 kind（见 40 §9.2）。
11. **每次 `find` 重建 key 字符串**（`path-query.ts:20`）。当前量级（119 次 / 300 分钟）无关紧要，但与 AGENTS.md「模拟循环禁止每帧分配」的取向相反。
12. **`clear` 连统计一起复位**（`path-cache.ts:50-53`），「保留统计只换图」做不到。

## 13. 验证位置

`tests/navigation/astar.test.ts`（163 行）：`cost >= totalDistance`（`:81-89`）；点列长度与 `totalDistance` 偏差 < 0.1 m（`:103-106`）；逐边 `length × costFactor × perKind` 求和与 `cost` 相符到 6 位小数（`:109-121`）；断开图返回 `no-path` 且 `visitedNodes > 0`（`:137-143`）；`maxVisited = 1` 返回 `unreachable`（`:145-150`）；起终点相同返回单点、0 边、0 距离（`:152-162`）。

`tests/navigation/path-cache.test.ts`（156 行）：键形状 `v1|a|b`、版本与方向各自隔离（`:33-42`）；两次 `get` 得到互不影响的副本（`:69-83`）；`recordCompute` 平均 2/4/6 → 4（`:95-103`）；重复查询后 `computed = 1`、`hits = 1`、`requests = 2`、`size = 1`（`:130-144`）；失败不入缓存（`:146-155`）。

一处覆盖缺口：`astar.test.ts:109-121` 用与实现相同的乘法口径重算 `cost`，等于把实现抄进测试，§12.4 的重复计费不会因此被发现。
