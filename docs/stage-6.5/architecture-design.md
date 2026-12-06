# 阶段 6.5 架构设计

- 前置：docs/stage-6.5/current-state-audit.md（Sprint 0 实测）
- 数据：docs/stage-6.5/data/world-audit.json
- 基线提交：3e4c166
- 原则：以现有 src/world → src/render → src/simulation 链路为准；不重写道路、渲染、UI、经济；新增能力全部以可选字段扩展，旧数据缺字段时按旧路径工作。

## 1. 数据模型（CompoundMassing v2）

保留 Parcel → anchor Building 关系（理由见审计第 12 节），把 compound 扩展为组团视图。

src/world/types/compound-massing.ts 新增：

| 类型 | 字段 | 说明 |
| --- | --- | --- |
| CompoundType | "mansion" / "yamen" / "school" / "temple" / "commercial" | 组团类型 |
| CompoundTier | "small" / "medium" / "large" | 宅邸三档；其他类型省略 |
| CompoundPartRole | 既有 11 个 + study / library / lecture-hall / classroom / office / waiting-hall / yimen / sutra-hall / monk-cell / shrine / dormitory / garden-plot / stable-yard / pagoda-base | 部件角色；渲染与寻路按 role 分发 |
| CompoundCourtyard | role(front/middle/rear/side/garden/pagoda/service/public) / x / z / width / depth / area / paved | 院落有真实矩形与面积 |
| CompoundEntrance | role(gate/postern/service-gate/hall-door) / partRole? / x / z / facing("north"/"south"/"east"/"west") / width | 门清单，含宽度 |
| CompoundPath | points[] / width / kind(spine/spur) | 内部道路中心线 |
| CompoundSpace | kind(residence/work/visitor/assembly/entry) / partRole? / capacity | 场所容量接口 |
| CompoundMetadata | lotArea / footprintArea / courtyardArea / coverageRatio / openSpaceRatio | 由部件与院落面积计算，不写死 |

CompoundMassing 变为：

    interface CompoundMassing {
      type: CompoundType;
      tier?: CompoundTier;
      yard: { width: number; depth: number; wallHeight: number };
      parts: CompoundPart[];
      courtyards: CompoundCourtyard[];
      entrances: CompoundEntrance[];
      paths: CompoundPath[];
      spaces: CompoundSpace[];
      metadata: CompoundMetadata;
      pagoda?: CompoundPagoda;
    }

兼容：现有 6 栋地标生成器同步补齐新字段（同一提交内），旧世界数据的 compound 缺失或字段缺失时渲染与寻路按原逻辑降级（compound 未定义 → 单体渲染）。

## 2. 布局引擎

所有布局都在「地块深 18.16 m、扣退线与间隙后组团深 ≤ 16.16 m」内成立；宽度取地块宽 − 0.8，再由原型规则上限。

### 2.1 宅邸三档（实现值，2026-11-22 按实体尺寸更正）

三档不写死尺寸：轴线由「院墙留出的进深 R = depth − 2.46」按档位份额切分，所以一档落在任何地标地块上都成立（`mansionBands(depth, tier)`）。下表份额为实装值，括号内是 depth 14.24 m 时的实际带深。

| 档 | 轴线份额（z 带） | 部件 | 实测部件数 |
| --- | --- | --- | --- |
| A small | 前院 0.42 / 正房 0.34 / 后带 0.24（4.95 / 4.00 / 2.83） | 门屋/影壁/正房/两厢/库房/车马房 | 13 |
| B medium | 前院 0.20 / 二门 0.13 / 中院 0.22 / 正房 0.30 / 后院 0.15（2.36 / 1.53 / 2.59 / 3.53 / 1.77） | + 二门（穿堂）/ 中院书房与库房 | 14 |
| C large | 前院 0.26 / 二门 0.12 / 中院 0.30 / 正房 0.32（3.06 / 1.41 / 3.53 / 3.77） | 无两厢；西跨仆役房/厨房/库房 + 车马院；东跨书房 + 花园 + 花池 | 16 |

- 院落清单：A 前院 + 后院；B 前院 + 中院 + 后院；C 前院 + 中院 + 服务走廊（service）+ 东花园（unpaved）。
- 影壁贴门洞内面立（`SCREEN_INSET 0.1`），不占前院进深；前后院由 `freeYard()` 从部件反量，不靠写死矩形。
- 服务房一律贴院墙、侧墙开门（`doorSide: "x"`），门朝跨院走廊；这样任何房间都不会顶在厢房门洞前（上一版把前院房放在门屋两侧，正好挡死两厢的门，导致两栋宅邸的厢房在步行网上不可达）。
- 花池为 `garden-plot`（walkable:false，0.22 m 土台），花园为 unpaved 院落，不占建筑批次。
- 花园为 unpaved 院落（paved:false）+ 0.5 m 花池，不占建筑批次。
- 不得把普通民居升级：只有 archetype = courtyard-mansion 走这条路径，house 保持原单体规则。

### 2.2 官署（yamen）

实现值：轴线份额 court 0.20 / 仪门 0.12 / 中院 0.30 / 正堂 0.38（`MANSION` 之外的 `CIVIC_BANDS.yamen`），序为 门屋 → 前院 → 仪门 → 中院 → 正堂，主轴线性。

- **衙门不立影壁**（2026-11-22 更正）：第二道门是仪门，影壁只属于宅邸。`freeYard()` 以 `|x| − w/2 − 0.3` 当对称半宽，中轴上的影壁会把半宽算成负数使院落退化为 null；门洞内面到仪门本来只剩 1.5 m，塞影壁只会把前院压到 1.1 m。代码中已改为 `if (archetype === "courtyard-mansion")` 才生成 screen-wall。
- 正堂 `main-hall`，宽 `min(width − 6.4, 13.4)`、歇山（hip），居中；中院两侧贴墙各一间：书吏房 `office`（−x）与等候区 `waiting-hall`（+x），`doorSide: "x"`、门朝中院。等候区记为 `spaces.kind = "visitor"`（容量 6），对应任务书 official/clerk/guard/visitor 的场所接口。
- 实测 bldg-0013 28.60×12.49：11 部件；前院 27.36×1.51 = 41.21 m²，中院 21.76×2.11 = 45.90 m²；coverage 0.246、openSpace 0.199；4 条路径 / 4 个入口；`blockedRoles` 为空。

### 2.3 学堂（school）

实现值：`CIVIC_BANDS.school` = court 0.18 / 中院 0.26 / 讲堂 0.34 / 后院 0.22；序为 门屋 → 集散前院 → 中院 → 讲堂 → 后院。

- 讲堂 `lecture-hall`（任务书要求「主讲堂」，因此不是 main-hall）、悬山（gable），宽 `min(width − (2.8 + 1.5) × 2, 10.0)` = `min(width − 8.6, 10)`。不额外留 1.5 m 侧通道时，两侧教舍与讲堂之间只剩 0.1 m，后院藏书会被判为不可达。
- 中院两侧贴墙：教舍 `classroom`（−x，work 容量 4）、书斋 `study`（+x）；后院 −x 侧藏书 `library`。三间均 `doorSide: "x"`。
- 实测 bldg-0017 17.36×12.28：11 部件；前院 16.12×1.27、中院 10.52×1.65、后院 10.52×1.46；coverage 0.145、openSpace 0.103；`blockedRoles` 为空。
- 学童日程仍未接入 school（civic 岗位与日程归 Sprint 5），任务书「student/pupil 场所」目前只有 `spaces` 数据接口，没有对应行为。

### 2.4 寺庙（temple）

实现值：`CIVIC_BANDS.temple` = court 0.22 / 中院 0.26 / 主殿 0.30 / 后院 0.22；序为 山门 → 前院 → 中院 → 主殿 → 后院。

- 主殿 `main-hall` 居中、歇山，宽 `min(width − 8.0, 12.0, (westFree − 0.5 − baseWidth) × 2)`，其中 `westFree = width/2 − WALL_THICKNESS/2 − 0.2`。第三项是给西侧塔院让位：不加时合成尺寸 23 m 地块上塔基会插入大殿 0.08 m。
- 东侧贴墙：藏经 `sutra-hall`（中院 +x）、僧舍 `monk-cell`（后院 +x）；**西侧整院留给塔**（`role: "pagoda"` 院落，paved，范围由 `hallWidth` 与院墙反量），塔基居中、独立于主殿轴线。
- 实测 bldg-0014 27.48×12.86：10 部件；塔院 7.08×5.82 = 41.23 m²，前院 13.48×1.79、中院 13.48×1.80、后院 20.64×1.59；coverage 0.188、openSpace 0.272；塔 x −9.84、z −1.07（7 层）；`blockedRoles` 为空。

### 2.5 佛塔（独立原型）

塔并入 src/world/historical-buildings/compound-massing-generator.ts（未单独拆 `pagoda-generator.ts`，因为塔只有一处生成点、渲染只读数据；拆分会在两处维护同一份收分公式）：

    interface PagodaConfig {
      floors: number;
      totalHeight: number;
      baseWidth: number;
      floorHeight: number;
      roofOverhang: number;
      taperRatio: number;
      finialHeight: number;
    }

- 默认 `PAGODA_PLAN`：7 层、层高 3.0 m、层间 0.5 m、塔基 5.6 m、收分 0.92（每层内收 0.4 m）、檐口外挑 0.75 m（竖向 0.638 m）、塔身高 1.2 m、塔帽 2.2×1.0 m、塔刹 2.4 m。
- `pagodaHeight(config: Omit<PagodaConfig, "totalHeight">)` = 1.2 + 层数 × (层高 + 0.5) + 塔帽高 + 塔刹 = **29.1 m**；`PAGODA_CONFIG = { ...PAGODA_PLAN, totalHeight: pagodaHeight(PAGODA_PLAN) }`。旧版声明 26.0 m 而渲染画到 28.34 m，本次改为一处计算、两处消费（`CompoundPagoda` 增必填 `storeyGap/capWidth/capRise/finialHeight`，`compound-layout.ts` 的 `pagodaTower()` 不再自带常量）。
- 可视性：塔作为额外障碍物传入 `planCompoundRoutes(parts, yard, extraBlockers)`，塔院由 `freeYard()` 按塔基反量，因此任何部件都不会落进塔院（比「塔院无高于 3 m 部件」更强）；塔与主殿的水平净距由 `tower.x + tower.width/2 ≤ −hall.width/2` 断言。
- 测试：`tests/historical/compound-massing.test.ts` 断言 `PAGODA_CONFIG.totalHeight === pagodaHeight(PAGODA_CONFIG)`，且 `baseHeight + 层数 × (层高 + 层间) + capRise + finial ≈ totalHeight`；`compound-layout.test.ts` 断言渲染顶点最高点落在 `pagodaHeight ± 2 m`。

## 3. 入口与内部道路

- BuildingEntrance 扩展（src/world/navigation/entrance-types.ts）：width / compoundId / role("compound-gate"|"building-door"|"service") / streetNodeId / facingDeg，全部可选。
- 组团门由 compound.entrances 记录；步行网仍由 courtyard-path-generator 生成节点，但中心线改读 compound.paths（与 massing 同一份几何），节点合并规则保持不变（主厅门与绿地节点 16 cm 时保持不焊）。
- 内部道路：主脊 = 门 → 影壁绕行 → 主厅门；支线 = 主脊中点到每个房门。宽度：主脊 3.0 m、支线 2.2 m。
- 校验：每个可走部件必须落在至少一条 path 的 2.6 m 邻域内，否则报 blockedPartRoles。Sprint 3 后全城 6 栋地标 `blockedRoles` 均为空（衙门东侧厅的厢房穿插随官署重编排一并消失）。

## 4. 滨河 Frontage 系统（实现值，2026-11-22）

三个文件：`src/world/riverfront/frontage-types.ts`（契约）、`frontage-generator.ts`（测量）、`floor-uses.ts`（楼层用途）。

| 类型 | 实现字段 |
| --- | --- |
| FrontageKind | `commerce` / `open-space` / `dock-passage` / `bridge-plaza` / `gap` |
| FrontageSegment | id / bank / kind / startX / endX / length / buildingId? / parcelId? / archetype? / floors? / height? / entranceX? / active? |
| FrontageMetrics | bank / availableLength / occupiedLength / activeCommercialLength / openSpaceLength / gapLength / gapCount / **seamLength** / continuityRatio / activeCommercialRatio / segments |
| FrontagePlan | segments + banks + 上述总量（与 Metrics 同名字段，接缝也计入） |
| FloorUse | level / use(`shopfront` / `dining` / `private-room` / `lookout` / `guest-room` / `workshop`) / seats |

- 分段：每岸取滨河行地块的 x 包络作为可用临河面（桥洞、街道穿越都落在这段里，属同一段界面）。`commerce` 段逐栋取 `historical.riverfront` 建筑，同一遍把 `building.historical.galleryDepth` 算好。
- 合法开敞按优先级挖：`bridge-plaza`（桥心 ±7 m）→ `dock-passage`（同岸码头 ±半宽）→ `open-space`（与临河行相交的道路边 ±半宽）。每类先减去已被占用的区间，剩余片按长度定性：> 0.5 m 记开敞，≤ 0.5 m 记接缝。
- 指标口径：`continuityRatio = occupied / (available − open)`、`activeCommercialRatio = active / (available − open)`；`gap` 只记 > 0.5 m 的断口，接缝单独记 `seamLength`，于是 `available = occupied + open + gap + seam` 恒成立（测试逐岸校验，容差 0.01 m）。
- 节奏：`RIVER_RHYTHM = [storefront 1 层, storefront 2 层, teahouse 2 层, restaurant 4 层, storefront 2 层, inn 2 层]` 按地块 x 升序循环，且只有第一栋酒楼能到 4 层（`tallRestaurantTaken`，其余一律 2 层）；桥头地块另走强制项（restaurant / teahouse 交替、恒 2 层 = 6.0 m，`BRIDGE_SILHOUETTE_FLOORS`）。实测 stage7 世界 25 栋临河：1 层 4 / 2 层 20 / 3 层 0 / 4 层 1；stage6 世界 13 栋：1 层 2 / 2 层 10 / 3 层 0 / 4 层 1。4 段桥头地块距桥心 13.60 / 14.03 / 14.50 / 26.60 m，全部 6.0 m 高，虹桥轮廓不被压住。
- 楼层：`floorUsesFor(archetype, floors)` 一层店面（库房/作坊改 `workshop`）、酒楼二层雅座 16 座 / 茶楼 10 座、顶层且 ≥3 层为望台（6 / 4 座）、其余临河雅间；客店上层 `guest-room`。
- 挑台：`galleryDepth = clamp(|前沿 z − 河心 z| − 河宽/2 − 1 m, 0, 1.15)`，正面背河（`sign(cos rot) != towardsRiver`）时为 0。实测 13 栋全部命中 1.15 m 上限——临河净空约 18 m，上限是尺度上限而非净空上限。
- 约束核对：13 栋临河建筑外框最近角距水面最小 12.56 m（`riverDistance(角) − 河宽/2`）；桥头恒 2 层；桥 `navigationClearance`（5.48 / 3.30）未改；码头通道与桥头广场先从临河面挖掉，再算占用。

## 5. 商业、场所容量与职业（实现值）

- 不改经济系统：`Business` 未增必需字段；新增的 `floorUses` / `galleryDepth` / `frontage` 全部可选，`venues` 是独立索引（`SimulationContext.venues`）。库存、价格、采购、交易、账本、营业状态判定代码未改。
- 场所容量（`src/simulation/venues/venue-capacity.ts`）：`VenueCapacity` 给齐任务书 11.3 的五类容量 —— `staff`（员工容量，Σ workplace.capacity）、`guests`（顾客容量 = Σ 楼层座位 + 一层站位 6）、`serviceArea`（宽×深）、`floors: VenueFloor[]`（逐层 level / use / seats / standing / guests）、`entranceWidth` + `entrancePerMinute`（门宽 × 0.6 人/(m·s) × 60；组团取 gate 宽度，街屋取 `min(2.4, 宽×0.34)`）。`buildVenueIndex(town, workplaces)` 按 buildingId 汇总。实测 **42 处场所、顾客容量 538、员工容量 94**（酒楼 6 家 178 座、茶楼 7 家 108 座、店铺 17 家 134 座、学堂 24 座、官署 16 座、寺庙 16 座）。
- 逐层用途：`floorUsesFor(archetype, floors)`；civic 首层固定用途（官署 `hall` 12 座、学堂 `classroom` 24 座、寺庙 `shrine` 16 座），上层 `private-room` 4 座；酒楼 / 茶楼 / 客店与临河规则同源。
- 职业：`CIVIC_SLOTS` **未改**，实测官署 3（official + 2 clerk）、学堂 2（teacher）、寺庙 2（monk）。任务书 12.1 的**差役**与**仆役**本轮只做场所容量预留（`visitor` 场所 + 仆役房部件），没有招聘 —— 把 `CIVIC_SLOTS` 提到 5/3/3 会改变就业人数与阶段 3–6 的全部回归基线，超出「不全面重建」约束，记为未收口项。
- 居民可访问：新增 `studying`（「就学」）活动，35 名学童 09:00–12:00 在学堂；`LocationIndex` 增 `schools` / `temples`，`LocationSlot` 增 `school` / `temple`；香客按 20% 概率把一段 ≥ 30 分钟的居家休息改成入寺进香（独立 seed 命名空间 `:temple:<residentId>`，不动既有采买随机流），实测 6 名香客。
- 容量是度量不是强制：35 名学童 > 学堂 24 座，超编照常派发（任务书 11.3 只要求可配置容量，未要求排队）。
- ID 稳定：没有改动任何 `buildingId` / `parcelId`；`venues` 以既有 buildingId 为键，不新增参与经济引用的 id，因此**无需数据迁移**。

## 6. 网络适配（实现值）

- WalkNetwork：**278 节点 / 308 边 / 63 入口**（节点 street 85 / riverside 41 / alley 30 / bridge 4 / dock 15 / entrance 94 / plaza 3 / courtyard 6）。63 个入口的 `connectedWalkNodeId` 全在街道连通分量；6 个院落枢纽、15 个码头节点、4 个桥面节点同属该分量；6 栋地标的关键房间门（`KEY_ROOMS`：官署 main-hall/office/waiting-hall、寺庙 main-hall/sutra-hall/monk-cell、学堂 lecture-hall/classroom/study/library、宅邸 main-hall）经 `toWorld` 变换后 1.2 m 内都有可达节点。见 `tests/navigation/landmark-access.test.ts`。
- TransportNetwork：**201 节点 / 231 边 / 38 装卸区**（码头 15 / 货栈 1 / 车马 2 / 店铺 20）。`SKIPPED_KINDS` 仍跳过 `entrance-connector` 与 `courtyard`；带 `stable` 或 `stable-yard` 的组团单独放行 —— 装卸点取 gate 外的街道投影（支线宽 6 m，与货栈同档），实测距门 5.60 m，语义是「门外候车」。实得 bldg-0016（车马院）与 bldg-0018（马厩）各一处，bldg-0015 无车马空间故无。`validateTransportNetwork` 0 错 0 警；诊断 0 孤立 / 0 越水 / 0 不可达。
- 港口：设施 36 处（码头 15 / 货栈 1 / 店铺 20）——`buildPorts` 跳过 `stable`，候车地不是货场，`CAPACITY` 表里没有该项。
- WaterwayNetwork：航道与泊位未改（52 节点 / 51 边 / 15 泊位）。新增断言：13 栋临河建筑外框距水面最小 12.56 m；15 个泊位不在任何建筑外框 0.3 m 内；航道 channel/junction 节点距临河行 > 2 m；`slotsOutsideWaterIds` 与 `isolatedNodeIds` 为空；桥净空 5.48 / 3.30 m 未变。

## 7. 渲染

- 8 个 GeoBatch 不变（stone/plaster/brick/timberDark/timberWarm/roof/ridge/interior）。
- 新角色映射：study/library/lecture-hall/classroom/office/waiting-hall/sutra-hall/monk-cell/dormitory → hall()（可带 facing 与层数）；yimen → hall() 薄体；shrine → hall() 小体量；garden-plot → brick 花池；stable-yard/pagoda-base → court 铺装。
- 不新增材质、不为瓦片建独立 Mesh；部件仍是盒体 + 屋顶/山墙网格，沿用现有合批。
- 建筑拾取：63 个隐形 mesh 收敛为 1 个透明 `InstancedMesh`（`building-picking-proxy`，单位盒共享几何）；单实例对应单栋，`instanceId` 直接索引 `buildings`。
- 叠加层：1 个 InstancedMesh（≤256 单位盒，单材质、禁用色调映射）+ 1 个 InstancedMesh（≤128 入口柱）+ 1 个 LineSegments（≤512 段、顶点色）；数据来自纯函数 `buildCompoundOverlay`。

## 8. 确定性

- 每个生成器沿用 seededRandom 与独立命名空间：${seed}:biansong:compound:*、:frontage:*、:pagoda:*。
- 分配规则（哪座宅院是大型）按地块 id 排序后固定索引，不依赖对象插入顺序。
- 测试：同 seed 生成两次，compound/parts/courtyards/frontage 深比较相等。

## 9. UI（实现值，2026-11-22）

- 图层主开关（沿用左侧图层面板）：`compounds`「组团」与 `frontage`「临河面」，只在汴京风格出现；URL 可用 `?layers=compounds,frontage` 预置。
- 子图层（面板内）：占地轮廓（4 根贴院墙的细框条）、院落（按 `CompoundCourtyardRole` 着色，y 0.12）、入口（gate 黄 / service-gate 灰，y 0.14 短柱）、院内路径（`CompoundPath` 线段，y 0.16）；临河带贴水侧步道（y 0.18，宽 1.6 m）。
- 「组团与临河」面板：组团数、地块/占地面积、占地率、院内开敞、入口数、院内路径长度；建筑类型（宅邸/官署/学堂/寺庙/楼店，含家数与占地）、房间构成（按角色计数降序）、滨河连续性（可用/占用/经营临河/合法开敞/断口段数与长度/连续性比率）。比例一律面积加权。
- 建筑信息面板补六行：组团类型、院落房间数与部件数、占地率、院内开敞、楼层用途（店面/雅座/雅间/望台/客房/作坊/厅堂/讲堂/佛殿）、临河挑台深度。
- 未实现：高度与占地率的场景内浮标（需要逐栋 Sprite 或 Canvas 纹理，违反「不为装饰新建材质」）。

## 10. 测试计划（按任务书 18 节）

| 组 | 断言 |
| --- | --- |
| 组团 | 一地块一组团多部件；部件在院墙内；部件两两不重叠（含新角色）；院落面积 > 0 且不重叠；coverageRatio ≤ 0.55；openSpaceRatio ≥ 0.10（原定 0.30 在 16.16 m 进深下不可达，见实施报告偏差一节）；每个可走部件有门；同 seed 一致；多 seed 下地标都能拿到 ≥16 m 进深 |
| 宅邸 | A/B/C 三档都存在且尺寸/部件集合不同；院落层次（前/中/后/花园/车马）齐全；主厅与厢房间距 ≥ 1.2 m；花园存在且 unpaved |
| 官署/学堂/寺庙/佛塔 | 各自必需空间齐全；塔层数/高度符合配置；塔不碰撞、不被遮挡；塔院无其它部件（已落地：`tests/historical/civic-compounds.test.ts` 7 用例） |
| 滨河 | 酒楼茶楼按任务书排 3–4 层，随后按用户反馈压到「1–2 层为主、恰好一栋 4 层酒楼、桥头 2 层」；每层有用途；连续性可算且 ≥ 0.8；开放空间不误判；码头前 6 m 无建筑；河道未侵占；桥心 ±14 m 高度受限；净空不变 |
| 网络 | 六类入口都在 walk 网；车马院装卸区连街；码头↔货栈通道存在；航道无越界泊位 |
| 回归 | Stage 3–6 既有用例全绿（当前全量 724 用例）+ 7 天经济复跑（数字变化记入报告） |

## 11. Sprint 落地顺序（每片一个提交，先测试后渲染）

| Sprint | 交付 | 主要文件 |
| --- | --- | --- |
| 1 | 模型 v2 + 布局引擎 + 入口/院落/内部道路数据 + 覆盖率元数据 | compound-massing.ts / compound-massing-generator.ts / courtyard-path-generator.ts / 测试 |
| 2 | 宅邸 A/B/C + 花园 + 车马院 + 截图 | compound-massing-generator.ts / compound-layout.ts / 测试 |
| 3 | 官署/学堂/寺庙完整空间程序 + 独立佛塔 + 可视性 | 同上 + pagoda-generator.ts |
| 4 | 滨河 frontage 系统 + 节奏（1–2 层为主，局部 3–4 层）+ 指标 + 楼层用途 | frontage-generator.ts / historical-building-generator.ts / 测试 |
| 5 | 入口宽度与归属、车马院装卸区、场所容量、职业、网络回归 | entrance-*.ts / transport-network-generator.ts / occupations / 测试 |
| 6 | UI 图层与统计、14 张验收截图、5 份报告、构建 | src/ui/** / docs/stage-6.5/** |

## 12. 风险与备选

- 进深 16.16 m 下三进院落尺度偏紧（院 3.0 m）：不做道路网格重排（任务书排除全面重建道路），在验收报告如实记录；若后续要真实尺度，需要 Sprint 之外的地块加深方案（把 horizon 街道间距从 24–26 m 提到 30 m，重排全城并重算 Stage 3–6 基线）。
- 三档宅邸会改变地标建筑外框尺寸，从而改变覆盖率、庭院节点数与步行网边数；所有相关测试与文档数字以 scripts/world-audit.ts 输出为准。
- 滨河 6 栋 scenic 转为「有容量数据的潜在商业」，不改成经营（就业 43 人不足以支撑 13 家同时营业，Stage 6.1 已实测 11 家零成交）。这部分在交付报告标为「部分完成：界面与容量完成，经营未启用」。
