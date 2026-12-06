# 宋代建筑系统

> 阶段 2.5 · 数据来源：`src/data/styles/northern-song/architecture-config.ts`、`src/world/historical-buildings/historical-building-generator.ts`、`src/render/traditional-buildings/compound-layout.ts`

本文描述已经落盘的行为。参数值都带文件与行号，凡是尚未实现的部分集中在第 9 章，正文不把预留写成现状。

## 1. 在管线里的位置

`generateBianjingTown(config)` 按固定顺序跑九步：河道 → 桥 → 街网布局 → 道路 → 街区 → 地块 → 建筑 → 店铺 → 街道道具 → 河岸（`src/world/historical-generation/bianjing-generator.ts:31-51`）。建筑是第 7 步，输入是带临街面的地块 `FrontageParcel[]`，输出是 `Building[]`——每栋多挂一个 `historical` 扩展字段（`src/world/historical-buildings/historical-building-generator.ts:108-129`），里面记着原型、屋顶、木构、开间、临街面、院落。

数据层只决定"哪类原型、几层、多大、什么屋顶"，渲染层只决定"这些数字怎么长出来"。两边的接缝是一个纯数据对象，所以 `world/` 不需要 import three（AGENTS.md 模块依赖约束第 3 条）。

随机源是独立命名空间 `${config.seed}:northern-song:architecture`（`src/world/historical-buildings/historical-building-generator.ts:78`），改建筑逻辑不会扰动河道、店铺、道具的随机流。

## 2. 十二类原型：八类街屋 + 四类地标

`ARCHETYPE_RULES` 在 `src/data/styles/northern-song/architecture-config.ts:45-107`，每类给 9 组参数：层数区间、面宽区间、进深区间、允许屋顶集、袋子权重、是否临街铺面、是否挂招牌、是否贴街对齐、是否有院落，外加墙/木构两个材质槽。前八类是街屋，进入按配额抽样的袋子；后四类是地标，`weight` 全为 0，不参与袋子，由 `LANDMARK_LOTS` 整块占位（第 7 章）。
| 原型 | 层数 | 面宽 m | 进深 m | 允许屋顶 | 铺面 | 招牌 | 院落 | 墙/木构 | 配额 | 实测 | 实测均层 |
|------|------|--------|--------|----------|------|------|------|---------|------|------|----------|
| `house` 普通民居 | 1–2 | 7–11 | 7–10 | gable / overhang | — | — | 有 | plaster / dark | 22 | 18 | 1.44 |
| `storefront` 临街商铺 | 1–2 | 6–10 | 7–11 | gable / lean-to | ✓ | ✓ | — | plaster / warm | 18 | 16 | 1.75 |
| `restaurant` 酒楼 | 2–3 | 11–16 | 12–18 | hip / gable | ✓ | ✓ | — | brick / warm | 3 | 4 | 3.00 |
| `teahouse` 茶坊 | 1–2 | 9–13 | 9–13 | gable / overhang | ✓ | ✓ | — | plaster / warm | 5 | 10 | 2.10 |
| `inn` 客店脚店 | 2 | 12–17 | 13–19 | gable / hip | ✓ | ✓ | 有 | brick / dark | 2 | 1 | 2.00 |
| `pharmacy` 医馆药铺 | 1–2 | 7–10 | 8–11 | gable | ✓ | ✓ | — | plaster / warm | 4 | 3 | 2.00 |
| `workshop` 手工作坊 | 1 | 8–12 | 8–13 | lean-to / gable | ✓ | — | 有 | brick / dark | 5 | 3 | 1.00 |
| `warehouse` 仓储货栈 | 1–2 | 12–18 | 10–15 | gable / lean-to | — | — | — | brick / dark | 3 | 2 | 1.00 |
| `courtyard-mansion` 四合院宅邸 | 2 | 22–26 | 14–16 | gable / overhang | — | — | 有 | brick / warm | 3 | 3 | 2.00 |
| `yamen` 衙门官署 | 1–2 | 26–30 | 12–13 | hip / gable | — | — | 有 | brick / dark | 1 | 1 | 1.00 |
| `school` 学堂 | 1–2 | 20–24 | 12–13 | gable / hip | — | — | 有 | plaster / dark | 1 | 1 | 2.00 |
| `temple` 寺庙 | 1–2 | 26–30 | 12–13 | hip | — | — | 有 | brick / warm | 1 | 1 | 2.00 |

`inn` 与 `workshop` 的层数是退化区间（`[2,2]` 与 `[1,1]`），所以客店恒为两层、檐高恒 6.0 m；作坊恒为单层。檐高不单独存储，就是 `floors * TIMBER_SYSTEM.floorHeight`（`historical-building-generator.ts:140` × `architecture-config.ts:93`）。

“配额”是 `ARCHETYPE_TARGET`（`src/world/historical-buildings/historical-building-generator.ts:33-47`）：八类街屋合计 62，四合院 3，其余三类地标各 1，合计 68。袋子只用八类街屋的 62 份；地标由 Pass 0 直接落到整块地标地上，河岸排屋由 Pass R 先占 13 块河岸地（第 7.7 节），两者都不掷密度骰。“实测”是 seed `little-town-001`、默认配置（240×200 m、密度 0.75、绿地 0.5、公园 0.18）的真实产出：63 栋 = 57 栋街屋 + 6 栋地标（house 18、storefront 16、teahouse 10、restaurant 4、inn 1、pharmacy 3、workshop 3、warehouse 2；四合院 3、衙门/学堂/寺庙各 1）。57 栋街屋里有 13 栋是 Pass R 的河岸排屋，袋子只在剩余地块上再建 44 栋；袋子没有跑满，是 Pass R 先占位、地块放弃与密度掷骰共同的结果。

## 3. 两遍选型：袋子 + 落后份额优先

### 3.1 袋子

`bag` 是一个预先装满的数组：按 `BAG_ORDER`（`:61-70`，酒楼 → 茶坊 → 客店 → 药铺 → 商铺 → 作坊 → 货栈 → 民居）顺序，每类塞 `ARCHETYPE_TARGET` 份（`:87-89`）。四类地标不在 `BAG_ORDER` 里，所以袋子容量恒为 62，且内容在生成开始时就固定了；地标另走 Pass 0，河岸排屋另走 Pass R。

这里的 `ARCHETYPE_RULES.weight`（`architecture-config.ts:45-107` 中的 weight 槽：民居 40、商铺 22、作坊 8、茶坊 6、货栈 5、酒楼 4、药铺 4、客店 3；四类地标均为 0）是"这个原型在袋子里被塞多少份"的历史来源，真正生效的配额是 `ARCHETYPE_TARGET`。两者不一致时以 `ARCHETYPE_TARGET` 为准。

源码里写明了不用"每块地独立掷骰"的原因（`:30-31` 注释）：逐地块随机会让民居把商业街稀释掉，结果一个酒楼都出不来。

### 3.2 优先级与密度

地块先按 `priority` 降序排（`:87`）。`priority` 由临街面宽度和地块面积合成（`:324-327`）：

- 临街面加成：>9 m 给 0.2，>7 m 给 0.1，否则 0；
- 面积加成：`min(1, area / 260) * 0.4`；
- 总量再夹到 `[0, 1]`。

`MAX_HISTORICAL_BUILDINGS = 76`（`:48`）是硬上限，Pass R 与两遍循环都以它 break（`:188`、`:208`、`:220`）。

建不建由一次掷骰决定：`rng() > densityFor(priority)` 就跳过（`:210`）。密度是 `0.72 + 0.26 * priorityValue`（`:378-380`）——即使优先级最低的地块也有 72% 的建设概率，优先级最高的地块也只有 98%，永远不会是 100%。这解释了为什么默认密度 0.75 下 66 个地块只出了 63 栋（其中 13 栋河岸排屋与 6 栋地标不掷密度）。

`chooseArchetype(bag, parcel, side)`（`:276-295`）在袋子里还剩下的原型中挑一个，打分方式是：

```
score = remaining[archetype] / ARCHETYPE_TARGET[archetype]
```

（`:288`）得分最高的赢——也就是“配额被用得最少的类别优先”。这就是“落后份额优先”：酒楼配额 3 栋，若还剩 3 栋则得分 1.0，会压过还剩 18 栋的民居（18/22 ≈ 0.82）。

候选还要过 `ZONE_ALLOWED`（`:52-59`）：公园地块只允许四合院宅邸（`park: ["courtyard-mansion"]`），民居不许直接面向市场主街——这是"民居不临市"的硬约束，写在数据表里而不是散落在判断里。衙门、学堂、寺庙允许落在 civic/office 街区，但由 Pass 0 抢在袋子之前占位。

`canPlace`（`:298-313`）在真正建房之前先回答"这块地放得下这类原型吗"。它检查区间下界与临街面是否匹配，避免 `chooseArchetype` 挑中一个注定失败的类别、白白消耗随机数。真正的尺寸计算在 `placeOnFrontage`（`:202-270`）里重做一遍，所以探针不修改任何状态，是纯查询。

`placeOnFrontage`（`:257`）的三个硬门槛：

- 临街面 < 5.2 m，或可用长度 < 6.2 m → 返回 `null`（`:274`）；
- 面宽 = `min(frontage - gap, rule.width 上界)`（`:276`），`gap` 默认 0.8、河岸排屋传 0.08；进深同理（`:277`）；
- 算出来面宽或进深 < 4.4 m → 返回 `null`（`:278`）。

### 3.5 第二遍填缝

第二遍（`:219-227`）扫剩下没建的地块，按 `FILL_ORDER = ["house", "storefront", "workshop"]`（`:233`）依次试，每个都要求：分区允许、当前数量未到 `FILL_CAP`、`build` 成功。`FILL_CAP` 是 `house 26 / storefront 22 / workshop 7`，其余五类为 0（`:235-244`）——填缝只允许"廉价壳子"，不允许第二遍偷偷加酒楼。

### 3.6 为什么必须有两遍

两遍解决的是两个不同的问题，缺一个都会塌：

- **第一遍管比例**。配额袋子 + 落后份额优先，保证 8 类原型的组合像一条真实的汴京街，而不是随机拼盘。代价是它会跳过地块（`:210` 的密度掷骰）和放弃放不下的配额（`:211-212`），于是街面出现断口。
- **第二遍管连续**。临街铺面一断，店铺、幌子、摊棚就跟着断（他们逐个 `storefrontEnabled` 建筑挂上去，见 `docs/design/25-commerce-and-street-props.md`）。填缝用 cheapest shell 把断口补上，同时用 `FILL_CAP` 把补的量锁死，不破坏第一遍的比例。

阶段 2.5 原先的 62 栋数据建立在八类街屋上；加入四类地标与沿河商业带后，seed `little-town-001` 实测 63 栋（57 街屋 + 6 地标），其中 13 栋街屋是 Pass R 的河岸排屋。剩余街屋仍按“袋子比例 + 第二遍填缝”分配，地标由 Pass 0 固定占六块地，三者不互相补数。

## 4. 面宽为什么到不了区间上界

- 临街地块按条带切分，条带宽度夹在 `MIN_STRIP = 5.6` 与 `MAX_STRIP = 8.4`（`src/world/historical-streets/historical-parcel-generator.ts:11-12`）；
- 建筑面宽 = `min(frontage - gap, rule 上界)`（`historical-building-generator.ts:276`），普通街屋 `gap = 0.8`；
- 地块 setback 普通 1.2 m、河岸排屋 0.12 m（`historical-parcel-generator.ts:109`）。

所以建筑面宽的上限由街网切条决定，而不是由原型表决定；原型表给的是"这类建筑最多能有多宽"，实际总被地块再削一刀。改 `ARCHETYPE_RULES` 的宽度上界不会让街上的房子变宽，改条带宽度才会——这个耦合是刻意的：先有临街面，后有建筑。

## 5. 木构体系

### 5.1 参数

`TIMBER_SYSTEM`（`src/data/styles/northern-song/architecture-config.ts:81-96`）：

| 字段 | 值 | 行 |
|------|-----|----|
| `floorHeight` | 3.0 m | `:93` |
| `columnSpacing` | [2.6, 3.4] m | `:83` |
| `columnRadius` | 0.16 m | `:84` |
| `beamHeight` | 0.28 m | `:85` |
| `beamDepth` | 0.2 m | `:86` |
| `eavesDepth` | [0.9, 1.5] m | `:88` |
| `roofPitch` | [0.42, 0.58] | `:90` |
| `railingHeight` | 0.95 m | `:91` |
| `storefrontOpenRatio` | 0.62 | `:92` |
| `bracketArchetypes` | `["restaurant", "inn"]` | `:95` |

层高 3.0 m 是全局常量，所以"檐高"是层数的线性函数；柱距、出檐、举高、柱径都在生成时按区间抽样，写进 `historical.structure` 与 `historical.roof`（`historical-building-generator.ts:99-120`）。

### 5.2 构件放置（渲染层）

`src/render/traditional-buildings/TraditionalBuildingRenderer.tsx` 里，每栋建筑按同一套路往上堆：

1. **台基**——`w + 0.7` × 0.32 × `d + 0.7`（`:84`），四面各外扩 0.35 m，是宋式"须弥座"的极简替代；
2. **墙体**——山墙与后檐墙的素墙盒（`:93-95`）；木构、窗洞与腰梁贴在第 4 条，不与墙体重复；
3. **门面**——开敞铺面时拆成墙垛（`:100-105`）、门楣（`:106`）、内里暗空间（`:107`）与柜台（`:108`）；封闭门面直接一面墙（`:110-111`）。开口宽度 = `w * 0.7`（`:89`），门高 `min(bodyTop - 0.5, 2.9)`（`:88`）；
4. **侧墙与后檐墙木构**——侧墙每侧在 z = −0.3d / 0 / +0.3d 立三根竖向木构（截面 0.16 × (bodyTop − 0.32) × 0.24），两侧各开一个暗窗洞，再压一道腰梁（`:114-124`）；后檐墙在 x = −0.3w / 0 / +0.3w 立三根 0.22 m 宽木构，居中一个暗窗洞，腰梁贴在墙外（`:126-131`）。窗台高 `windowY = min(bodyTop - 0.9, 1.6)`（`:115`），保证窗台不高于 1.6 m 也不顶到檐口；
5. **檐柱与额枋**——柱距 `max(2.2, columnSpacing)`（`:134`），开间数 `max(2, round(w / spacing))`（`:135`），柱列（`:136-139`）与柱头额枋（`:140`）成对出现；
6. **楼层勾栏**——3–4 层楼店的识别特征：`for (let level = 1; level < building.floors; level++)` 在每层 `floorHeight` 处放一道通面阔横杆、按开间分布的栏杆柱与扶手（`:143-151`），沿河立面因此能读出层数；2 层建筑的几何与旧版一致；
7. **斗拱**——仅 `TIMBER_SYSTEM.bracketArchetypes` 里的原型（酒楼、客店），画在 `bodyTop` 檐口一带，两层叠置（`:154-160`）。普通民居与商铺没有斗拱，这是 AGENTS.md「历史风格约束」里的硬规定。

注意第 5、7 条的分工：柱列是"每栋都有"的通用木构，斗拱是"只给楼店"的身份标记。把斗拱加给民居会立刻让街景变成明清影视城，而不是北宋。

## 6. 屋顶几何

### 6.1 参数与调用

`buildRoofGeometry(spec)`（`src/render/traditional-buildings/roof-geometry.ts:30`）的输入 `RoofSpec`（`:5-17`）只有六个字段：`width`、`depth`、`rise`、`eaves`、`gableOver`、`form`。调用点在 `TraditionalBuildingRenderer.tsx:162-173`：

- 出檐：`overhang` 形式把 `eaves` 再乘 1.15（`:164`）；
- 举高：`rise = (d / 2) * pitch`（`:165`），`pitch` 来自 `roofPitch` 区间，所以坡度是"半进深 × 举高比"，符合宋《营造法式》举折的线性近似；
- 板厚：`ROOF_THICKNESS = 0.24`（`roof-geometry.ts:22`）。每片屋面生成"上表面 + 下表面 + 檐口封边"，檐口因此有可见厚度，不再是一张零厚度的纸。

### 6.2 四种形式的几何差异

| 形式 | 几何做法 | 代码 |
|------|----------|------|
| `gable` 人字坡 | 双坡屋面板，两端只封檐口薄边（博风板）；山墙三角由 `buildGableWallGeometry` 单独生成并进墙材质批 | `roof-geometry.ts:93-111`、`:145-188` |
| `overhang` 悬山 | 同上，屋面越过山墙，水平超出量 = `gableOver`，默认 0.5 m，且**只在 overhang 生效** | `:28`、`:29` |
| `hip` 歇山 | 两端收成三角坡，`ridgeHalf = max(0.6, width * 0.16)`，板面同样有下表面与四面檐口封边 | `:31`、`:100-110` |
| `lean-to` 棚顶遮檐 | 单坡：高边落在后墙平面 `z = -depth/2`，只有临街低边出挑 `eaves`；高边下的后墙补高并由后檐封边收口 | `:78-92`；`TraditionalBuildingRenderer.tsx:172-183` |

半宽/半深的算法是先加出檐再加悬山挑出：`hw = width / 2 + eaves + gableOver`、`hd = depth / 2 + eaves`（`:28-30`）。UV 按实际构件的斜边长度除以瓦的物理尺寸生成——`hypot / 0.34` 与 `/ 1.05`（`:45-53`），也就是每 0.34 m 一个瓦垄、每 1.05 m 一行瓦——这样不同大小的屋顶上瓦的密度一致，不会出现"小房子瓦片被拉大"。

一条硬约束：单坡的高边必须在后墙平面上（`zHigh = -depth/2`），不能像双坡那样四周都出檐；否则高边悬在空中，从背面看就是"屋顶浮着、建筑缺一面"。

### 6.3 roofMetrics、正脊与山墙

`roofMetrics(spec)`（`:132-139`）把屋顶的外包尺寸与高度一次性算出来。渲染端非 `lean-to` 才加正脊（`TraditionalBuildingRenderer.tsx:176-177`），临街檐口压一条边（`:190-193`）；`lean-to` 没有正脊，改为把后墙补高到屋面板下皮、加三根木构与一道压梁（`:178-189`）。

山墙三角不再用瓦面封口：`buildGableWallGeometry`（`roof-geometry.ts:145-188`）在 `x = ±width/2` 各生成一片墙板，上缘贴着屋面板下皮（`rise - 0.24`），用建筑自身的 plaster/brick 批渲染（`TraditionalBuildingRenderer.tsx:169-172`）。这样侧面看到的是"瓦檐薄边 + 退进的山墙"，而不是一整面瓦片山墙。

正脊用独立材质 `roofRidge`，颜色比瓦深一档（`material-config.ts` 的 `roofRidge #4A5350` 对 `roofTile #626B69`），远看是屋顶的轮廓线。

### 6.4 筒瓦贴图与"双重染色"坑

`tileTexture(baseColor)`（`src/render/traditional-buildings/tile-texture.ts:9-40`）在内存里画一张 64 px 的 canvas：底色打底（`:18-19`）→ 横向明暗渐变（`:21-27`）→ 瓦缝与行线（`:29-32`）→ 转成 `CanvasTexture`，开 `RepeatWrapping`、`anisotropy 4`、`SRGBColorSpace`（`:34-38`）。结果按 `baseColor` 缓存在 Map 里（`:3`），一色一张贴图，不重复生成。

**踩坑记录**：贴图本身已经带了颜色与明暗，材质 `color` 必须是 `#ffffff`（`TraditionalBuildingRenderer.tsx:191-196`）。若再给一个非白色，sRGB 空间下贴图色与材质色相乘会二次染色，屋顶直接压成近黑。这条现在写进了 AGENTS.md 的 Three.js 规范，属于"改之前先看一眼"的类型。

## 7. 四类地标（六座）的院落与塔

### 7.1 地标先占整块地

四类地标不参与街屋配额，而是占完整街区：四合院占三块（两个公园街区 + 一个住宅街区），衙门、学堂、寺庙各占一块，共六块。`LANDMARK_LOTS`（`src/world/historical-streets/historical-parcel-generator.ts:28-33`）把它们的 `frontage` 设为 `Number.POSITIVE_INFINITY`，所以一块地只出一个地标地块。

街区选择在 `assignLandmarkBlocks`（`:237`）：

1. 衙门与寺庙从 civic / office 街区里取（`take([...civic, ...office], "yamen")`、同池再取 `"temple"`）；
2. 四合院宅邸取面积最大的两个公园街区，再取面积最大的住宅街区（`take(parks, "courtyard-mansion")` 两次，再 `take(residential, "courtyard-mansion")`）；
3. 学堂取面积最大的商业街区。

地标块跳过河岸前排切分（`if (riverfrontFrontage && !landmark)`，`:131`），再从内陆主临街面把整块地一次 `emit`（`:176-184`）；普通块按 `Math.floor(length / MAX_STRIP)` 等分成条带（`:186-187`）。整块预留因此不会在院墙边挤出 1 m 的碎地。

### 7.2 建筑生成：Pass 0

`generateHistoricalBuildings` 在原来的两遍之前插入 Pass 0（`src/world/historical-buildings/historical-building-generator.ts:160-164`）：先给所有 `entry.landmark` 建楼，`build(entry, entry.landmark)` 直接指定原型，不掷骰、不看密度。Pass 1 开头 `if (used.has(entry.parcel.id)) continue;`，所以同一块地不会被普通建筑再占一次。

实测六座（seed `little-town-001`）：

| 地标 | id | 街区 | 位置 (x, z) | 面宽 × 进深 | 地块面积 / 占地比 |
|------|----|------|-------------|-------------|-------------------|
| 衙门 | bldg-0013 | block-000 | (-103.3, -74.2) | 28.6 × 12.5 m | 436.8 m² / 0.818 |
| 寺庙 | bldg-0014 | block-005 | (-66.2, -74.3) | 27.5 × 12.9 m | 450.2 m² / 0.785 |
| 四合院宅邸 | bldg-0015 | block-008 | (-65.7, 57.5) | 23.2 × 14.2 m | 566.5 m² / 0.582 |
| 四合院宅邸 | bldg-0016 | block-013 | (-29.6, 57.2) | 23.9 × 14.7 m | 566.6 m² / 0.621 |
| 学堂 | bldg-0017 | block-018 | (3.2, 56.7) | 17.4 × 12.3 m | 514.5 m² / 0.414 |
| 四合院宅邸 | bldg-0018 | block-028 | (78.4, 57.3) | 22.6 × 14.6 m | 499.6 m² / 0.662 |

### 7.3 院落几何

`buildCompound(building, batches)`（`src/render/traditional-buildings/compound-layout.ts:65`）不再画成一栋大房子，而是院墙 + 门屋 + 影壁 + 正厅 + 两厢：

- 四合院原型 22–26 × 14–16 m（`architecture-config.ts:87-91`），院墙随尺寸放大；实测三座占地比为 0.582 / 0.621 / 0.662，不再在大宅基地上留一片空院；
- 院墙高 2.35 m、厚 0.32 m，临街留 4.8 m 门洞；门屋 2.4 m 深、檐高 3.5 m；
- 四合院与衙门在门内 `d/2 - 3.0` 立影壁（宽 4.2 m、高 2.4 m）；
- 正厅宽度：衙门 `min(w - 6.4, 13.4)`，其余 `min(w - 5.2, 11.0)`；进深 5.2 / 4.8 m；
- 两厢各 2.8 m 宽、沿 Z 布置，屋顶旋转 `Math.PI / 2`；
- 石板庭院铺满 `(w - 1.0) × (d - 1.0)`。

八类构件仍复用同一套 `GeoBatch`（stone / plaster / brick / timberDark / timberWarm / roof / ridge / interior），因此一座院落和一座民居一样，只按材质各出 1 个 draw call，不因为多出厢房而增加材质数。

### 7.4 寺庙的塔

寺庙在正殿之外加一座五层塔（`compound-layout.ts:201-227`）：

- 石基 4.6 × 4.6 × 0.9 m，上叠 3.9 × 3.9 × 0.2 m 台明；
- 五层塔身宽 3.3 m，逐层收 0.16 m，每层高 2.1 m；
- 每层四角攒尖檐（hip，举高 0.62 m），顶层檐举高 1.0 m；
- 塔刹为细柱 + 三层递减环，总高约 17 m（测试断言落在 13–22 m 区间）。

塔与正殿并置，从 civic 街区的西侧入口看是先塔后殿；这也是 `civic-pair` 截图里最容易被认出的轮廓。

### 7.5 街道道具避让

`bianjing-generator.ts` 的 `insideLandmarkLot`（`src/world/historical-generation/bianjing-generator.ts:91`）把道具位置逆旋转到建筑局部坐标，若落在 `|x| <= width/2 + 0.8` 且 `|z| <= depth/2 + 0.8` 内就剔除。这样树种、摊棚、旗杆不会从院墙里长出来；实测 361 个道具中没有一个落进六座院落（`tests/historical/landmark-buildings.test.ts`）。

### 7.6 地标与人口、职业

四合院宅邸按 10 人容量进入住房池（`src/simulation/households/housing-capacity.ts:21-34`，`source: "mansion"`），一栋宅邸住一户 8–10 人；普通民居仍是 4–7 人。100 人目标下实测 21 栋可住建筑（house 18 + mansion 3）、容量 124，实际生成 21 户 / 100 人；全镇就业 43 人。

衙门、学堂、寺庙各自生成 civic 工作点（`wp-<buildingId>`），岗位数 3 / 2 / 2，对应知县、书吏、学堂先生、僧人四类职业；招聘时先配齐这 7 个 civic 岗位，再按轮次填商业与码头（`src/simulation/occupations/workplace-assignment.ts:99-105`）。实测 3 / 2 / 2 满员，且这三类工作点不生成 `Business`，不参与商品交易。

### 7.7 沿河商业排屋与桥头楼店

河岸第一排不再复用内陆窄条，而是从临河街区切出一条独立的前排（`historical-parcel-generator.ts:14-25`）：

- 进深固定 8.8 m（`RIVERFRONT_DEPTH`），宽度 9.4–12.4 m（`RIVERFRONT_MIN_STRIP` / `RIVERFRONT_MAX_STRIP`），setback 0.12 m（`RIVERFRONT_SETBACK`）；
- 桥头 34 m 内（`BRIDGEHEAD_RADIUS`）优先 13.2 m 宽（`BRIDGEHEAD_LOT`），让楼店有足够面阔摆开间与招牌；
- 前排 `zone` 直接记为 commercial、`frontageRoadId` 取临河道路（实测 `edge-015`）、`riverfront: true`；从 `inlandRect` 扣掉 8.8 m 后再切内陆条带（`:131-165`）。

`generateHistoricalBuildings` 在 Pass 0 之前跑 Pass R（`historical-building-generator.ts:168-197`）：遍历已按 priority 排好的地块，只处理 `riverfront`，桥头按酒楼/茶坊交替、楼层 `[3,4]`，其余按茶坊/商铺交替、楼层 `[2,3]`；`gap` 从普通街屋的 0.8 m 收到 0.08 m，相邻店面几乎无缝（`:183`、`:102`）。全河岸共 13 栋，沿北岸 7 个 block 连成一条商业面，只在跨街处断开。

桥头四栋实测为 bldg-0003 酒楼 3 层 13.12 m、bldg-0004 茶坊 4 层 9.24 m、bldg-0005 酒楼 4 层 13.12 m、bldg-0006 茶坊 3 层 11.35 m；其余 9 栋为 2–3 层茶坊/商铺。3–4 层的可读性靠渲染端的逐层勾栏（`TraditionalBuildingRenderer.tsx:143-151`）：每层一道通面阔横杆、按开间分布的栏杆柱与扶手，远处不再是一整片高墙。

经济层只收前 7 栋河岸店（`RIVERFRONT_BUSINESSES = 7`），其余 6 栋保留店面外观但不生成 `Business`（`historical.economyEnabled = false`）。理由是全城只有 43 名就业成年人，13 栋全部开店会产生 46 个商业岗位，逼出“有店无员”的坏状态；`occupation-generator.ts:81-86` 用 `b.historical?.economyEnabled !== false` 过滤后，世界仍是 33 家经营主体、52 个工作点、43 人就业，`unstaffed = 0`。scenic 店面仍有门面、招牌与柜台几何，只是不进入交易与账本。

实测（seed `little-town-001`）：63 栋 / 66 地块 / 37 店铺（33 家经营）/ 361 道具；步行 241 节点 / 271 边 / 63 入口；运输 200 节点 / 230 边 / 37 装卸区。截图见 `docs/screenshots/stage-2.5-riverfront/`。

## 8. 八个材质合批

`TraditionalBuildingRenderer` 把 63 栋建筑（含六座院落）拆成 **8 个材质批**（`TraditionalBuildingRenderer.tsx:30-40`），每批一份 `BufferGeometry`、一个 mesh（`:206-210`），合批工具是 `src/render/shared/geo-batch.ts`（`add` 会先 `toNonIndexed` 再拼 position/normal/uv，`:18-32`）。

| 批 | 承载构件 | 颜色来源 | roughness |
|----|----------|----------|-----------|
| `stone` | 台基、石作 | `stoneBank` #9A9488 | 0.95 |
| `plaster` | 夯土/抹灰墙、山墙 | `wallPlaster` #DED5C2 | 0.95 |
| `brick` | 砖墙（酒楼/客店/作坊/货栈） | `wallBrick` #928B7D | 0.95 |
| `timberDark` | 深褐木构（檐柱、额枋、门楣） | `timberDark` #76553B | 0.85 |
| `timberWarm` | 暖木构（临街商铺、茶坊） | `timberWarm` #A67D52 | 0.8 |
| `roof` | 屋面（带筒瓦贴图） | `color: #ffffff` + map | 0.85 |
| `ridge` | 正脊与檐口压边 | `roofRidge` #4A5350 | 0.8 |
| `interior` | 开敞铺面的内里暗空间 | #2c2620 | 1 |

颜色表在 `src/data/styles/northern-song/material-config.ts:22-37`；哪栋用 plaster 还是 brick、dark 还是 warm，由 `archetypeMaterials(archetype, palette)`（`architecture-config.ts:98-108`）按原型的材质槽决定，所以同一批材质能同时服务十二类原型。

屋面材质额外开 `DoubleSide`（`TraditionalBuildingRenderer.tsx:198-205`）。屋面板现在自带下表面，双面渲染是低机位与檐口封边绕序的保险，而不是补救"透空"。

点击交互不靠这些批：每栋另有一个透明代理盒（`:212-225`，opacity 0）与选中线框（`:227-235`），所以拾取精度与合批无关。

## 9. 未实现 / 阶段 3 预留

以下在阶段 2.5 明确没有做，写在此处以免被误读成现状：

- **斗拱铺作层**。当前斗拱是两层方盒叠置的剪影（`TraditionalBuildingRenderer.tsx:141-147`），没有栌斗/华拱/昂的出跳分解；预留位置就是这段循环，替换成构件化的铺作即可，不影响数据层。
- **举折曲线**。屋面是直线双坡（`roof-geometry.ts:93-99`），宋式"举折"的凹曲剖面没有实现；`RoofSpec.rise` 只表达总举高。
- **瓦当、滴水**。檐口没有瓦件收头，只有一条压边（`TraditionalBuildingRenderer.tsx:184-187`）。
- **彩画、匾额书写、门窗格心**。除牌匾方盒（见 `docs/design/25-commerce-and-street-props.md`）外没有任何装饰构件，`interior` 批是纯深色块。
- **普通街屋的院落围墙**。四类地标已有院墙、门屋、影壁、厢房与塔（第 7 章）；普通民居/客店/作坊的 `historical.courtyard` 仍只是一个布尔字段，没有对应的墙、门、天井几何。预留位置仍是渲染层的台基之后、墙体之前。
- **河岸 scenic 店面**。河岸 13 栋里只有前 7 栋进入经济层，其余 6 栋有门面、招牌与柜台，但不生成 `Business`、不参与交易；等就业人口增加后把 `RIVERFRONT_BUSINESSES` 调大即可，几何无需改。沿河立面也还没有挑台、河埠与临水露台。
- **地标室内与瓦作细节**。院内的正厅、厢房、塔身都是体块 + 屋面，没有楼层分隔、家具、匾额、塔内楼梯；塔檐没有瓦当、滴水与风铎。
- **室内空间**。开敞门面后面的"内里暗空间"是一个盒子，不可进入、无楼层分隔。

形制上的取舍需要标注：悬山挑出 0.5 m、歇山收山 `width * 0.16`、出檐 0.9–1.5 m 都是**艺术化复原假设**，为了让 1600×900 的截图有正确的剪影比例，不是考据结论。
