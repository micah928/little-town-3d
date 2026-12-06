# 历史街巷系统

> 阶段 2.5 · 数据来源：`src/data/styles/northern-song/street-config.ts`、`src/world/historical-streets/`、`src/render/town/RoadRenderer.tsx`

街巷系统要解决的不是"画几条路"，而是让**每条街的宽度、临街面、街区退让、地块切条宽度**由同一组参数推导，且纵向道路在水面处必须断开。本文按"配置 → 布局 → 路网 → 街区 → 地块 → 渲染"的顺序写，最后单独交代一处已知限制。

## 1. 五类街道规则

唯一来源 `src/data/styles/northern-song/street-config.ts:20-26`（单位 m）：

| 街类 | width | sidewalk | frontageDepth | shopsDensity | treeDensity | stallDensity | 任务书游戏尺度区间 | 判定 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `market-main` | 10 | 2.2 | 9 | 0.9 | 0.25 | 0.7 | 主街 8–12 | 区间内，居中偏上 |
| `bridge-approach` | 11 | 2.4 | 11 | 1.0 | 0.15 | 0.95 | 主街 8–12 | 区间内，接近上限 |
| `connector` | 6 | 1.4 | 7 | 0.5 | 0.4 | 0.25 | 次级 5–7 | 区间内，居中 |
| `riverside` | 4.8 | 0.6 | 8 | 0.8 | 0.5 | 0.5 | 河岸 3–6 | 区间内，居中偏上 |
| `alley` | 4 | 0.9 | 6 | 0.2 | 0.45 | 0.1 | 巷 3–5 | 区间内，居中 |

两处需要如实说明：

- `frontageDepth` 与 `shopsDensity` 目前**只声明、无消费方**（全仓 grep 无读取），临街进深实际由地块可用深度决定（见第 5 节），店铺生成用 `stallDensity` 而不是 `shopsDensity`（`src/world/commerce/streetfront-generator.ts:37-41`）。它们仍留在配置里作为阶段 3 的语义占位。
- 真正参与几何的是 `width` 与 `sidewalk`：街区与道路都按 `halfInset = width/2 + sidewalk` 计算（`src/world/historical-streets/road-layout.ts:28-42`）。

| 街类 | halfInset 公式 | 值 | 解析后实测 | 本轮边数 |
| --- | --- | --- | --- | --- |
| `market-main` | 10/2 + 2.2 | 7.2 | 7.20 | 3 |
| `bridge-approach` | 11/2 + 2.4 | 7.9 | 7.90 | 4 |
| `connector` | 6/2 + 1.4 | 4.4 | 4.40 | 7 |
| `riverside` | 4.8/2 + 0.6 | 3.0 | 3.00 | 2 |
| `alley` | 4/2 + 0.9 | 2.9 | 2.90 | 6 |

## 2. 布局解析

`buildStreetLayout`（`road-layout.ts:49-85`）只产出"街道坐标表"，不产出几何，随机命名空间固定为 `seed + ":northern-song:streets"`（`:54`）。

- **纵向街**：配置里的 x 逐条加抖动 `(rng() - 0.5) * jitter` 后排序（`:70-72`）。默认配置的 6 条依次为 `connector -86 / alley -48 / bridge-approach -12 / market-main 26 / alley 62 / connector 94`（`street-config.ts:43-65`），抖动幅度分别 1.2 / 1.6 / 0 / 0.8 / 1.8 / 1.0。桥所在的 `-12` 抖动为 0，否则桥就压不到路上。
- **横向街**：配置 6 条，再插入**两条河岸街**（南北各一），合计 8 条后排序（`:74-78`）。
- **河岸街不写死坐标**：先由河道走廊的极值算出岸线——`northEdge = min(中心线 z − half)`、`southEdge = max(中心线 z + half)`（`:57-62`），再各退 `riverside.width/2 + riverside.sidewalk + offset`（`:65-68`，两个 offset 默认都是 0）。默认配置下 `half = 18`、中心线 z ∈ [12.455, 18.994]，于是 `northEdge = -5.545`、`southEdge = 36.994`，两岸街分别落在 **-8.545 / +39.994**，实测 -8.54 / 39.99，与抖动后的其余横街一起排序。
- **河道占位**：`riverZ = { min: northEdge - RIVER_MARGIN, max: southEdge + RIVER_MARGIN }`，`RIVER_MARGIN = 1.5`（`:26, :83`），实测 {-7.045, 38.494}。它给"这条纵向街在 z 方向上被水切开"提供一个粗边界。
- **桥的判定**：`hasBridgeAt` 用桥心与该街坐标的距离 `< 1.5` 判断（`:88-90`），容差就是桥心允许的布局误差。

解析后的默认布局（单位 m）：

| 方向 | 坐标 |
| --- | --- |
| 纵向 6 条 | -85.70(connector) / -48.10(alley) / -12.00(bridge-approach) / 26.23(market-main) / 61.76(alley) / 94.17(connector) |
| 横向 8 条 | -85.96(conn) / -62.31(conn) / -36.13(market-main) / -8.54(riverside) / 39.99(riverside) / 44.72(alley) / 70.18(conn) / 89.34(alley) |

## 3. 道路生成

`generateHistoricalRoads`（`src/world/historical-streets/historical-road-generator.ts`）把坐标表变成节点与边。

**类型映射**（`:8-14`）：

| streetClass | RoadType | 用途 |
| --- | --- | --- |
| `market-main` | `arterial` | 主干商业街 |
| `bridge-approach` | `arterial` | 桥头引道（含桥本体那条边） |
| `riverside` | `collector` | 沿河街 |
| `connector` | `collector` | 次级连接 |
| `alley` | `local` | 巷 |

**节点去重**：`nodeAt` 用 `${x.toFixed(2)},${z.toFixed(2)}` 作为键（`:30-39`），即 2 位小数内视作同一点，坐标本身存 3 位小数。横向路与纵向路的交点因此不会各建一个节点。

**纵向路必须在水面处断开**（`:64-93`）：

```ts
const gap = bridgeAt(x)
  ? { min: bridge.start.z, max: bridge.end.z }
  : corridorZRangeAtX(river, x, 1.5);
```

- 有桥：断口取 `bridge.start.z .. bridge.end.z`，也就是路面停在南桥台、从北桥台继续，中间交给桥本体那条边；
- 无桥：断口取 `corridorZRangeAtX(river, x, margin = 1.5)`（`src/world/river/river-geometry.ts:94-109`），即该 x 处河道走廊与额外 1.5 m 余量围出的 z 区间，保证路面不落水；
- 断口两端与所有横街坐标一起组成 `stops` 并排序（`:66-71`），逐段判断"这段是否在水里"（`:81` 严格落在 gap 内），出水面才建边（`:83-91`）；`minZ`/`maxZ` 处补 endpoint 节点（`:89`）。

**横向路整幅贯通**（`:95-103`）：从 `minX` 到 `maxX`，在所有纵向街交点处打节点，不因河流断开——河岸街本身就在水外，其他横街在河南或河北。`bridge-approach` 那条横向基准街也照此处理。

**桥本体单独一条边**（`:106-122`）：`type: "local"`、`width: bridge.deckWidth`（虹桥 9 / 东便桥 6）、`streetClass: "bridge-approach"`、`label: bridge.name`。测试据此区分"允许跨水的边"与普通路面（`tests/historical/historical-road.test.ts:48-56` 只认带 `label` 的边可跨水）。

**本轮实测**：43 节点、22 条边，能逐条对上——6 条纵街各被水切成 2 段（12）+ 8 条横街整幅（8）+ 2 条桥（2）= 22。按街类校验：`bridge-approach` 4（纵街两段 + 两条桥）、`market-main` 3（纵街两段 + 横街 1 条）、`connector` 7（纵街 4 + 横街 3）、`alley` 6（纵街 4 + 横街 2）、`riverside` 2，合计 22。

## 4. 街区划分

`generateHistoricalBlocks`（`src/world/historical-streets/historical-block-generator.ts`），随机命名空间 `seed + ":northern-song:blocks"`（`:37`）。

1. **网格**：把 `-width/2`、所有街坐标、`+width/2` 排成 xs / zs（`:38-40`），相邻两条街围出一个矩形。
2. **退让**：矩形各边按**相邻那条街**的 `halfInset` 内缩，靠城界的一侧改用 `BOUNDARY_INSET = 2`（`:44-56`）。
3. **过小丢弃**：任一边 `< MIN_BLOCK_SIDE = 8`（`:60`）。
4. **河道丢弃**：`blockTouchesRiver(polygon, river, clearance)` 为真则丢（`:69`），`clearance = riverHalfCorridor(river) + 4 = 22`（`:40`）。判定用采样法：4 个角 + 4 条边中点 + 质心，任一点到中心线的距离 < clearance 即命中（`:114-128`）。
5. **桥头丢弃**：距任一桥的 `start`/`end` 锚点 `< BRIDGEHEAD_CLEARANCE = 13` 的街区丢掉（`:72`），留出桥头空地。
6. **临街面**：四条边编号 0 南 / 1 东 / 2 北 / 3 西（`:73-77`），逐边 `findRoadAlong` 找路；一条都没有就丢弃（`:79`），并把命中的边记进 `frontageRoadIds`（`:88-90`）。

**分区优先序**（`:146-170`，先命中先返回）：

| 优先级 | 条件 | 结果 |
| --- | --- | --- |
| 1 | 桥头 `< bridgeheadRadius = 26` | `commercial` |
| 2 | 临 `market-main` 或 `bridge-approach` | `commercial` |
| 3 | 临 `riverside` 且 `rng() < 0.7` | `commercial` |
| 4 | 在 `coreRadius = 42` 内且 `rng() < 0.45` | `mixed` |
| 5 | 面积 `> 900` 且 `rng() < 0.12` | `park` |
| 6 | 临 `connector` 且 `rng() < 0.3` | `civic` |
| 7 | 其余 | `residential` |

`bridgeheadRadius` 与 `coreRadius` 来自 `street-config.ts:43-65`。分类之后还有一道**事后保底**：在非 `commercial` 且面积 `≥ 400` 的街区里按面积取前 `PARK_BLOCKS = 3` 个改成 `park`（`:99-105`），保证绿地数量不受随机数摆布。

**本轮实测 35 个街区**：`commercial` 20 / `residential` 10 / `park` 3 / `civic` 2 / `mixed` 0。park 数量恰好等于 `PARK_BLOCKS`，说明这 3 处全部由事后保底产出（若分类器另掷出 park，总数会大于 3）。测试给的是区间断言：街区 20–80（`tests/historical/historical-block.test.ts:20-21`）、`commercial > residential * 0.5`（`:47-49`）。

## 5. 地块切条

`generateHistoricalParcels`（`src/world/historical-streets/historical-parcel-generator.ts`）：

- 每个街区只取一条 `primaryFrontage`：按 `STREET_PRIORITY`（`bridge-approach 5 / market-main 4 / riverside 3 / connector 2 / alley 1`，`historical-block-generator.ts:130-136`）比较，**只有严格更大才替换**（`:138-144`），并列时先入者胜——而临街面的遍历顺序是南、东、北、西。
- 找不到对应道路边就整块跳过（`:33-81`）。
- 沿这条边切条：`count = max(1, floor(length / MAX_STRIP))`，`MIN_STRIP = 5.6`、`MAX_STRIP = 8.4`（`:9-10, :44`）；每段先取 `ideal * (0.82 + rng() * 0.36)` 再归一化（`:86-96`），避免等宽排列。
- 段宽 `< MIN_STRIP * 0.75 = 4.2` 的条丢掉（`:49`）。
- 每条沿**整个街区深度**切成矩形条（`:53-65`），`setback = 1.2`、`frontageRoadId` 指向那条主临街边、`id` 形如 `parcel-###`（`:70-77`）。
- 收尾有 `assertParcelsInsideBlocks`（`:99-120`）兜住"地块越出街区"这类错误。

**本轮实测**：71 块地、单街区最多 3 块，街区与地块比为 35 : 71；其中 9 块地没有建筑（地块太小或深度不够，见 `src/world/historical-buildings/historical-building-generator.ts:202-270` 的 `placeOnFrontage` 放弃条件）。临街面方向分布 0:19 / 1:19 / 2:14 / 3:10。

## 6. 已知限制：只切一条临街边

当前每个街区**只沿 `primaryFrontage` 切条**，第二条临街边不切地块。这不是遗漏，而是本阶段的取舍，代价必须写清：

- **机制**：`findRoadAlong` 只按坐标匹配 `|first.x - coordinate| < 0.9`（或 z，`historical-block-generator.ts:184-197`），并返回数组中**第一条**命中的边。街区 4 条边里只有 `primaryFrontage` 那条被投入切条。
- **实证**：35 个街区都命中 ≥2 条 `frontageRoadIds`，但 71 块地只引用了 4 条道路边——`edge-004`（bridge-approach@x=-12）、`edge-006`（market-main@x=26.232）、`edge-013`（connector@z=-62.306）、`edge-018`（connector@z=70.176）。也就是说，两条南北向主街各自"包办"了整列街区的地块。
- **副作用一**：主街一侧是邻街建筑的**山墙**——地块只朝主临街边开口，建筑入口也就落在那条边上（`historical-building-generator.ts:202-270`），另一条临街面退化成侧墙。
- **副作用二**：坐标匹配不分段。街区 `block-019`（中心 10, 81）的地块引用 `edge-004`，而 `edge-004` 实际只覆盖 `z ∈ [-100, 4.992]`（桥南段），说明被水切开的南北两段共享同一个 `frontageRoadId`。数据层不区分段，渲染层也只能按整条街铺路面。

**可能的改法**：

| 改法 | 做法 | 代价 |
| --- | --- | --- |
| A. 两侧切条 | 对每条 `frontageRoadId` 都切一遍，取并集 | 地块数从 71 显著上升、形状更碎；`MAX_HISTORICAL_BUILDINGS = 76`（`historical-building-generator.ts:44`）会更早触顶，建筑平均占地下降 |
| B. 转角地块 | 两条临街边各切到角部，交叉处留 L 形地块 | `Parcel` 只有单个 `frontageRoadId`，要加第二临街字段；`frontageSide` 的单侧假定（0..3）与旋转表要改 |

两种改法都会改变地块与建筑计数，因此必须重跑 10 个历史测试里的区间断言，例如街区 20–80（`tests/historical/historical-block.test.ts:20-21`）、建筑 40–80 与原型区间（`tests/historical/historical-building.test.ts:31-33, 42-47`）、店铺 ≥15 与外摆 ≤3（`tests/historical/storefront.test.ts:13, 56`）。定位是"已知限制"，不是"待修 bug"——在阶段 3 之前，山墙朝向主街只是观感损失，不影响任何数据合法性。

## 7. 路面渲染

`RoadRenderer`（`src/render/town/RoadRenderer.tsx`）按边逐条生成平面，最后按色调合并成 1–3 个 `mesh`。

| 项 | 历史风格取值 | 位置 |
| --- | --- | --- |
| 路面色 | `surface: "#8A7A5F"` | `RoadRenderer.tsx:15` `HISTORICAL_ROAD_TONE` |
| 街牙色 | `sidewalk: "#AFA695"` | 同上 |
| 车道线 | 无（`line` 字段缺失，`:59` 只在有 `line` 时画虚线） | 同上 |
| 路面标高 | y = 0.02 | `:44` |
| 街牙标高 | y = 0.04（高出 2 cm，防止 z-fighting） | `:55` |
| 合批 | 路面 / 街牙 / 车道线各合并为一份 `BufferGeometry` | `:77-79` |

**街牙只有主街才有**：`BianjingScene` 传入的 `kerbWidth` 回调只对 `market-main`（2.2 m）与 `bridge-approach`（2.4 m）返回该街 `sidewalk`，其余街类返回 0（`src/render/scene/BianjingScene.tsx:27-34`，注释即"只有两条铺装宋街保留石砌街牙，巷子保持土边"）。`RoadRenderer` 在 `sw > 0.05` 时才铺两侧条带（`:47-48`），于是 `connector / alley / riverside` 是纯粹的土路边缘。

**明度差是"街巷可读"的主要手段，这是艺术化取舍**：地面 `groundEarth = #BFAE8C`（`src/data/styles/northern-song/material-config.ts:30`，由 `BianjingScene.tsx:43` 传入 `GroundRenderer`）比路面 `#8A7A5F` 明显亮。按 WCAG 相对亮度公式计算，两者相对亮度约 0.432 与 0.201，对比度约 **1.92 : 1**——不足以当作"路面材质差异"，但足以在俯视 1600×900 的截图里读出街巷走向。街牙色 `#AFA695`（相对亮度 0.386）比路面亮 1.73 : 1、与地面只有 1.11 : 1，所以只有主街在路面旁多出一圈浅灰石镶边，巷子与地面近乎无缝。按 `AGENTS.md` 的历史风格约束，这属于**艺术化复原假设**：宋代街巷的真实铺装（砖、石、夯土的分区）没有可靠依据，用明度分层保证可读性优先，不宣称考据结论。

## 8. 未实现 / 阶段 3 预留

| 项 | 现状证据 | 说明 |
| --- | --- | --- |
| `frontageDepth` / `shopsDensity` | `street-config.ts:14-15` 只声明，全仓无读取 | 进深由地块可用深度决定，店铺密度用 `stallDensity` |
| 第二条临街边切地块 | 见第 6 节 | 主街可能出现山墙 |
| 街道路面分段语义 | `findRoadAlong` 只按坐标匹配（`historical-block-generator.ts:184-197`） | 被水切开的南北两段共用一个 `frontageRoadId` |
| 人行道铺装 | 只有街牙色条带，没有独立砖石贴图 | `RoadRenderer` 材质为纯色 |
| 街道坡度 | 所有路面平面 y 固定 0.02/0.04 | 地形是平的，没有竖向设计 |
| 行人 / 车流 | `RoadEdge` 无通行能力字段，`simulation/` 只有 clock | 阶段 3 的寻路入口 |
| 街道级 UI | `src/ui/ControlPanel.tsx` 只统计数量 | 无按街类筛选 |

街巷数据本身已经具备阶段 3 需要的一切：`streetClass` + `RoadType` 两级语义、每条边的起止点与宽度、街区到临街边的引用、地块到临街边的引用。缺的是"谁在上面走"。
