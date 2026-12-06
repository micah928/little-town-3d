# 汴河河道与桥梁系统

> 阶段 2.5 · 数据来源：`src/data/styles/northern-song/river-config.ts`、`src/world/river/`、`src/world/bridges/`、`src/render/town/river-ribbon.ts`、`src/render/bridges/bridge-geometry.ts`

河道是这条管线里的第一因：道路在桥台处断成两段、街区必须绕河退让、码头要反查最近的街边、桥面高程决定引坡长度，全部由中心线与跨径反推。本文只描述已经落盘的实现；"字段写了但没人读"和"阶段 3 才做"的内容一律收在第 12 节，不混进主流程。

## 1. 在管线中的位置

```mermaid
flowchart TD
  R[generateRiver] --> B[generateBridges]
  R --> S[buildStreetLayout]
  B --> S
  S --> RD[generateHistoricalRoads]
  RD --> BL[generateHistoricalBlocks]
  R --> BK[generateRiverBanks]
```

| 步骤 | 入口 | 关键输出 | 默认配置实测 |
| --- | --- | --- | --- |
| 河道 | `src/world/historical-generation/bianjing-generator.ts:31` | 33 个中心线采样点 | 33 点，z ∈ [12.455, 18.994] |
| 桥 | `bianjing-generator.ts:35-39` | `Bridge[]` | 虹桥拱高 5.48 m / 东便桥 3.30 m |
| 街网 | `bianjing-generator.ts:41-42` | `layout` + `RoadEdge[]` | 43 节点 / 22 边 |
| 河岸 | `bianjing-generator.ts:51` | 码头 + 岸线道具 | 15 处码头、6 条船 |
| 码头挂路 | `bianjing-generator.ts:53-56` | `RiverDock.accessRoadId` | 逐点取最近道路边 |

顺序不可交换：`generateRiverBanks` 排在路网之后（`bianjing-generator.ts:51`），因为码头要用 `nearestRoad` 反查最近的 `edge-*` 才能填 `accessRoadId`（`:53-56`）。桥也必须先于街网生成——纵向路要用 `bridge.start.z`/`bridge.end.z` 当作断口。

## 2. 河道中心线

配置在 `src/data/styles/northern-song/river-config.ts:21-32`：

| 字段 | 值 | 消费点 |
| --- | --- | --- |
| `name` | 汴河 | `RiverSystem.name`（`river-generator.ts:26`） |
| `width` | 24 m | 水面半宽 12 m，码头与桥跨径都从它起算 |
| `depth` | 2.6 m | 平桥拱高下限、通航净空校验 |
| `bankWidth` | 6 m | 河岸带宽度，`riverHalfCorridor = width/2 + bankWidth = 18`（`river-geometry.ts:52-54`） |
| `centerZ` | 14 m | 正弦基线 |
| `meanderAmplitude` | 5 m | 蜿蜒振幅 |
| `meanderWavelength` | 0.55 | 相位系数，见下方语义说明 |
| `samples` | 33 | 采样点数，下限 `Math.max(9, samples)`（`river-generator.ts:13`） |
| `dockSpacing` | 26 m | 码头候选位步长 |

生成公式（`src/world/river/river-generator.ts:17-21`）：

```ts
const t = i / (samples - 1);
const x = minX + (maxX - minX) * t;                        // minX/maxX = ∓config.width/2
const phase = t * Math.PI * 2 * meanderWavelength;
const z = centerZ + Math.sin(phase) * meanderAmplitude;
// 每点坐标 Math.round(v * 1000) / 1000
```

即 x 在 [-120, 120] 上等距（步长 7.5 m），z 是基线 14 上叠加一条振幅 5 m 的正弦。坐标统一 round 到 1e-3（`:21`），`id` 固定为 `river-bian`（`:25`），`navigationEnabled: true`（`:31`）与 `docks: []`（`:32`）由生成器占位，码头随后由河岸生成器补写。

**波长语义有一处不一致，必须写明。** 配置注释（`river-config.ts:12-13`）说 `meanderWavelength` 是"占城宽的波长比例"，但实现把 `t·2π·0.55` 直接当作相位（`river-generator.ts:19`），也就是整条河只走完 **0.55 个正弦周期**（0 → 3.456 rad ≈ 198°）。后果是河道只经历"上升—过峰—回落"三个象限：起点 t=0 相位 0、z = 14.000；峰值出现在 t ≈ 0.4545（`sin(π/2) = 1`）、z = 19.000（采样落点 i=15 得 18.994）；终点相位 3.456 rad、`sin ≈ -0.309`、z = 14 − 1.545 = 12.455。所以河水两端不在同一 z 上，河道整体向 +z 侧外凸。若要真的按"波长 = 城宽比例"理解，`phase` 应改成 `t * 2 * Math.PI / meanderWavelength`，但那会把当前形态压成两个完整周期，属于形态改动而非文档改动。

## 3. 河道校验

`src/world/river/river-validation.ts:17-47` 的全部规则：

| 规则 | 判据 | 失败含义 |
| --- | --- | --- |
| 中心线点数 | `centerline.length < 3` → error | 少于 3 点无法求法线/曲率 |
| 河宽 | `width <= 0` → error | 没有水面 |
| 有限性 | 任一点坐标非有限 → error | NaN/Infinity 会污染下游所有几何 |
| 出界 | 点超出 `world.bounds` → error | 河道画到画布外 |
| 河道触边 | `p.z ± half` 越过 bounds → warning `river corridor reaches the town edge` | 走廊贴边，河岸带被裁断 |
| 折角 | 相邻采样航向差 `> π/6` → warning `river heading changes up to X° per sample` | 中心线转弯过急，ribbon 会自交 |

折角用 `atan2` 求相邻段航向差，差值 `> π` 时取 `2π - d`（`:36-47`）。默认配置实测最大折角 0.45°/采样点，远低于 30° 阈值；测试给了更紧的上界 `maxTurn < π/8`（`tests/historical/river-generator.test.ts:50`）。

## 4. 河岸与码头

入口 `src/world/river/river-bank-generator.ts:13-119`，随机命名空间 `seed + ":northern-song:docks"`（`:20`），因此换 seed 只改码头与岸线道具，不影响河道形状。

- **扫描区间**：`minX = -config.width/2 + 14`、`maxX = config.width/2 - 14`（`:23-24`），避免在城角生成码头；默认配置即 [-106, 106]。
- **候选位**：两侧各扫一遍（`for side of [1,-1]`，`:48`），x 从 `minX + dockSpacing*0.5` 起、步长 26 m、条件 `x <= maxX`（`:50`），即 -93、-67 … 89 共 8 个/侧。
- **自然留空**：`if (rng() < 0.18) continue`（`:51`），18% 的候选位不设码头。
- **类型**：`rng() < 0.45 ? "cargo" : rng() < 0.7 ? "passenger" : "small-pier"`（`:54`）。嵌套判定使理论比例为 cargo 45% / passenger 38.5% / small-pier 16.5%，**不是均等的 45/25/30**；默认配置实测 6 / 5 / 4（共 15 处）。
- **落位**：偏移 `half + 1.2`（`:56`，`half = width/2 = 12`），朝向 `Math.atan2(n.z * side, n.x * side)`（`:59`），y 固定 0.35（`:63`），并记录 `side: "south" | "north"`（`:68`）。

三种码头的尺寸与船位来自 `river-config.ts:35-39`：

| 类型 | width | boats | 附加道具 |
| --- | --- | --- | --- |
| `cargo` | 10 m | 2 | 3 件货箱/桶/筐（`river-bank-generator.ts:87-89`） |
| `passenger` | 7 m | 1 | 1 件 |
| `small-pier` | 4 m | 1 | 1 件 |

每个码头还会派生两种道具：跳板 `plank` 向岸内退 1.6 m、y 0.18（`:73`）；系缆桩 `mooring-post` 向内 0.8 m、y 0.4（`:99`）。

**岸线植被**：每侧固定撒 46 次（`for (let i = 0; i < 46; i++)`，`:103`），x 在城宽内随机（`:104`），法向偏移 `width/2 + rng()*(bankWidth + 1.5)`（`:107`），出界即丢弃（`:110` 用 `config.depth/2`、`config.width/2` 各减 0.8 裁剪）；类型按 `roll` 分档 `reed 55% / bush 25% / tree 20%`（`:111-114`）。这一路贡献 reed 47、bush 35 与部分 tree，全城 tree 合计 97。

## 5. 木船预算

船是全河共享的固定预算，不是每码头独立随机：

```ts
const boatsHere = Math.min(rule.boats, Math.max(0, BOAT_BUDGET - boatCount));
for (let i = 0; i < boatsHere; i++) { boatCount++; /* 落船 */ }
```

`BOAT_BUDGET = 6`（`river-bank-generator.ts:9`），`boatCount` 从 0 起累加（`:77-84`）。因此前几个 `cargo` 码头就能吃满预算，后面的码头一条船也不会有——这是有意的：任务书要的是"几条河船"，不是游艇码头。船位在河心一侧、横向排布 `width/2 - 3.2 - i*3.4`、带 ±1.1 抖动、y 0.1（`:80-83`）。默认配置实测 `boat 6`，与预算一致；测试给的是区间 3–6 艘（`tests/historical/river-bank.test.ts:34-38`）。

## 6. 桥梁参数化

`generateBridges(river, specs)`（`src/world/bridges/rainbow-bridge-generator.ts:22-59`）完全由河宽与类型推导，没有预制模型：

| 量 | 公式 / 来源 | 虹桥（rainbow） | 东便桥（flat） |
| --- | --- | --- | --- |
| `halfSpan` | `river.width/2 + ABUTMENT_INSET`，`ABUTMENT_INSET = 2`（`:5, :27`） | 14 | 14 |
| `span` | `halfSpan * 2`（`:38`） | 28 m | 28 m |
| `archRise` | rainbow: `clamp(2.6 + width*0.12, 3, 6.5)`；flat: `max(2.4, depth + 0.7)`（`:29-30`） | 5.48 m | 3.30 m |
| `deckWidth` | spec 覆盖，默认 rainbow 9 / flat 6（`:31`） | 9 m | 6 m |
| `deckHeight` | `1.4 + archRise`（`:41`） | 6.88 m | 4.70 m |
| `beamCount` | rainbow 14 / flat 0（`:42`） | 14 | 0 |
| `railingHeight` | 1.05 / 0.95（`:43`） | 1.05 m | 0.95 m |
| `piers` | 恒为 `[]`（`:50`） | 空 | 空 |
| `navigationClearance` | `= archRise`（`:51`） | 5.48 m | 3.30 m |
| `landmark` | `= (type === "rainbow")`（`:52`） | true | false |

锚点：`start.z = c.z - halfSpan`、`end.z = c.z + halfSpan`、`center` 取中心线在同 x 处的点、`rotation = π/2`（`:45-48`），最后按 `center.x` 排序（`:57`）保证输出稳定。两条桥的 x 由 `bianjing-generator.ts:35-38` 指定（虹桥 -12、东便桥 26），桥下中心线 z 因此是 18.99 与 18.30，端点落在 4.99–32.99 与 4.30–32.30。

## 7. 桥面高程函数

桥面不是平面，而是随 t 弯曲的抛物拱（`rainbow-bridge-generator.ts:62-67`）：

```ts
bridgeDeckHeight(bridge, t) = 0.55 + bridge.archRise * 4 * k * (1 - k);  // k = clamp(t, 0, 1)
```

两端 `t = 0 / 1` 得 0.55 m，保证桥面落在岸上（测试断言 `bridgeDeckHeight === 0.55`，`tests/historical/rainbow-bridge.test.ts:51-52`）；桥顶 `t = 0.5` 得 `0.55 + archRise`，即虹桥 6.03 m、东便桥 3.85 m。注意 `deckHeight`（6.88 / 4.70）只是"含拱与结构层的包围盒高度"，**不等于**桥顶标高，渲染与校验都以 `bridgeDeckHeight` 为准。

校验要求桥顶高于水面 `depth + 0.8 = 3.4 m`（`bridge-validation.ts:35`），等价于 `archRise > 2.85`，这也是 `clamp` 下限取 3（留 0.15 m 余量）的由来。

## 8. 编木拱的两族梁

`bridgeBeamSpans(bridge)`（`rainbow-bridge-generator.ts:74-86`）把 n = `beamCount`（14）根梁拆成两族交错排布：`step = 1 / n`；循环 `i < n/2`，family 0 从 `i * step * 2` 起、长度 `min(1, 起点 + step * 1.6)`，family 1 从 `(i + 0.5) * step * 2` 起、同长度，且终点必须 `< 1` 才收进结果。`n < 4` 直接返回空数组（`:75`），平桥 `beamCount = 0` 因此没有拱骨。

n = 14 时得到 7 + 7 = 14 根，每根只覆盖 `1.6/14 ≈ 0.114` 的拱长参数（28 m 跨上约 3.2 m）——这正是"编木拱"名字的由来：短木拱骨首尾交错、互相叠压，而不是一根整木弯成拱。

## 9. 校验规则全表

桥的规则（`src/world/bridges/bridge-validation.ts:16-46`）：

| 规则 | 判据 | 级别 | 失败含义 |
| --- | --- | --- | --- |
| 至少一座桥 | `bridges.length === 0` | error | 河两岸不通 |
| 必须有虹桥 | 无 `type === "rainbow"` | error | 汴京地标缺失（"bianjing needs a rainbow bridge"） |
| id 唯一 | 重复 id | error | 下游按 id 索引会串桥 |
| 跨径 | `span < river.width` | error | 桥比河窄，会掉进水里 |
| 桥宽 | `deckWidth <= 0` | error | 没有可通行桥面 |
| 无水中桥墩 | `piers.length > 0` | error | "must not stand on piers in the water"：编木拱靠两岸桥台受力 |
| 起点在岸 | `start.z > center.z - waterHalf` | error | 起点已经在水面上 |
| 终点在岸 | `end.z < center.z + waterHalf` | error | 终点已经在水面上 |
| 桥台对中 | `Math.abs(start.z - (center.z - halfDeck)) > 0.01` | warning | 桥台偏移，断面不对称 |
| 通航净空 | `bridgeDeckHeight(b, 0.5) <= depth + 0.8` | error | 船过不去 |
| 虹桥拱骨 | `beamCount < 8` | error | 编木拱梁数不足，形制不成立 |
| 虹桥拱高 | `archRise < 2` | error | 拱太平，观感退化成平桥 |
| 落地 | 虹桥 `bridgeDeckHeight(b, 0) < 0.65` | warning | 桥面没有真正落到岸上 |
| 有限性 | 锚点坐标非有限 | error | NaN 会炸掉整条渲染链 |

河道规则见第 3 节；两套校验都作用在 `generateBianjingTown` 的产物上，warning 只打印不阻断。

## 10. 河道渲染

`src/render/town/river-ribbon.ts` 用同一套采样点铺四条**连续** ribbon（不是逐段四边形），这样折线拐点不会露缝：

| 条带 | 顶点 | 高度 | 说明 |
| --- | --- | --- | --- |
| 水面 | 两侧 `±half` | `WATER_Y = -0.24`（`:4`） | 略低于地面，靠驳岸立面遮住接缝 |
| 砾石岸带 | `half → half + bankWidth` 两侧 | `BANK_Y = 0.13`（`:5`） | 比水面高 0.37 m，形成河滩 |
| 驳岸立面 | `side * half` 处的垂直面 | `BANK_Y → QUAY_FOOT_Y = -0.5`（`:6`） | 石砌挡墙，hint 朝内决定法线朝向 |
| 压顶石 | 顶面 `half - 0.12 → half + COPING_WIDTH` | `COPING_Y = 0.2`（`:7`） | 沿水岸内缘一圈，外扩 `COPING_WIDTH = 0.6`；岸带内缘因此从 `half + COPING_WIDTH` 起（`:8, 100-123`） |

两条关键实现细节：

1. **斜接法线**：`rings()`（`:26-38`）对每个采样点取前后邻点连线的平均方向作为该点法线，相当于把折线"斜接"成连续带；逐段各算各的法线会在拐点留下楔形缺口。
2. **绕序**：`quad()`（`:44-60`）用叉积与一个提示点的点积决定三角形绕序，避免某一侧条带被背面剔除后消失。

材质在 `src/render/town/RiverRenderer.tsx:43-64`：水面 `#718E91`（roughness 0.16、metalness 0.2）；岸带 `stoneBank #9A9488`（roughness 0.95）；驳岸 `stoneBank × 0.88`（roughness 0.95、`DoubleSide`，以免从水面侧看穿）；压顶石 `stoneBank × 1.06`（roughness 0.9、`DoubleSide`）。

地面必须为河让出洞口，否则 `BANK_Y` 之上的地面片会盖住水面：`riverHolePolygon` 把左岸点与反转后的右岸点拼成闭环（`RiverRenderer.tsx:8-25`），`BianjingScene` 把它传给 `GroundRenderer`（`src/render/scene/BianjingScene.tsx:26, 43`），后者以 `(x, -z)` 写成 Shape 洞再 `rotateX(-π/2)`（`src/render/town/GroundRenderer.tsx:22-43`）；地面本体是 `±(width + 6)/2` 的方形。

## 11. 桥梁渲染

`src/render/bridges/bridge-geometry.ts` 把桥拆成"单位盒 + 变换矩阵"，核心是 `spanMatrix`（`:54-72`）：`makeBasis(x, y, zz)` 定朝向、`scale(length, thickness, width)` 拉伸、位置取跨度中点——任意长度的梁都只是同一个 `UNIT_BOX` 的一次变换。构件位置统一由 `surface(frame, t, lateral, lift, drop)` 给出：`y = bridgeDeckHeight - drop * 4t(1-t) + lift`；拱骨取 `ARCH_DROP = 0.42`（`:10`、`:43-51`）。所有构件最终按材质合并进 `GeoBatch`（`src/render/shared/geo-batch.ts:9`），四批 `plank` / `timber` / `arch` / `stone` 各出 1 个 draw call，合计 4 个。

| 构件 | 段数/数量 | 关键参数 | 代码 |
| --- | --- | --- | --- |
| 桥面板 | 30 段（`DECK_SEGMENTS`） | 厚 0.24；两端段宽 +0.5、中段 +0.06 | `:97-108` |
| 侧纵梁 | 每侧 30 段 | lane `±(halfWidth - 0.18)`、lift -0.16、截面 0.2×0.34 | `:124-133` |
| 编木拱骨 | 14 根 × 2 侧 | `archLift = -thickness * 0.5 - 0.04`、`archLane = halfWidth - 0.8`；两族各偏 `±0.22`（`familyShift`） | `:138-155` |
| 横系梁 | 从第 0 根起每 3 根取 1 根（14 根 → 5 根） | 截面 `thickness * 0.6` 见方（`timberThickness` 0.42 → 0.252 m），与拱骨同 `archLift` | `:157-167` |
| 勾栏柱 | `max(8, round(span/2.4)) = 12` → 每侧 13 根 | 截面 0.14×0.14、高 `railingHeight` | `:154-168` |
| 栏板 | 12 跨 × 2 层 × 2 侧 = 48 段 | 高度 0.52 / 0.94 × `railingHeight`，截面 0.1×0.12 | `:169-184` |
| 桥台 | 每端 1 块砌石 | `2.6 × (top + 0.9) × (deckWidth + 2.2)`，外移 1.1 | `:187-207` |
| 压顶 | 每端 1 块 | `3.1 × 0.2 × (deckWidth + 2.8)` | `:187-207` |
| 引坡 | 每端 1 块 | 从 2.4 m 伸到 6.2 m、落到 y 0.12、厚 0.3 | `:187-207` |
| 桥头表木 | landmark 桥 4 根（world 层道具） | 立杆 `0.09–0.13 × 3.2`、横木 `1.85`、幡 `0.42 × 0.95`，整体 scale 2.4 | `prop-parts.ts:90-103`；`bianjing-generator.ts:101-121` |

勾栏柱距直接由跨径推出（`span / 2.4`），河更宽时栏杆自动变密而不是被拉伸。材质在 `src/render/bridges/RainbowBridgeRenderer.tsx:12-31`：`deckPlank #8E6B47`（0.9）、`timberDark #76553B`（0.85）、`timberWarm`（0.82 + `emissive × 0.16`）、`stoneBank #9A9488`（0.95），四批各一个 `mesh`（`:28-35`）。

## 12. 未实现 / 阶段 3 预留

| 项 | 现状证据 | 预留接口 |
| --- | --- | --- |
| 船行行为（船动、靠离泊） | 船只是 `TownProp`（`src/world/types/index.ts:140-148`），`HistoricalPropRenderer` 无 `useFrame` | `TownProp.kind = "boat"`（`river-bank-generator.ts:80-83`） |
| `navigationEnabled` | 写入 `river-generator.ts:31`，全仓无读取方 | `RiverSystem.navigationEnabled` |
| `RiverConfig` 的 `clearance` | `river-config.ts:17, 31` 从未被消费；街区改用自算的 `riverHalfCorridor + 4 = 22`（`historical-block-generator.ts:40`），数值巧合相同 | 无 |
| 水闸 / 闸门 | 全仓无相关代码 | 无 |
| 桥上市集摊位 | `awning-stall` 只由 `streetfront-generator.ts:76` 生成，`Bridge` 类型无摊位列 | `Commerce.stallCount` 语义 + `Bridge` 新字段 |
| 码头专属几何 | 码头的 3D 只由 `plank` + `mooring-post` 道具表达，没有台基网格 | `RiverDock` 数据已带 `width/type/rotation`（`src/world/types/historical.ts:24-34`） |
| 桥面通行 / 行人过桥 | 桥只有几何，没有连通性图 | `Bridge.roadId` + `edge-bridge` 边 |

这些都不是"少写一行"，而是阶段 3（居民与交通）才需要的能力；在此之前，桥与船只是静态场景。
