# 阶段 6.5 差距审计：北宋汴京城市空间与建筑组团优化

> 审计对象：`现代千人小镇/Little Town 3D prompt/phase6-1.docx`（Stage 6.5 任务书）。审计口径：任务书列出的每个构件，在数据层或渲染层是否**有实体**；只有文件与行号能指到的才算有。审计基线：`little-town-001`，63 栋 = 57 街屋 + 6 地标（四合院 3 / 衙门 1 / 学堂 1 / 寺庙 1），与 `docs/qa/stage-2.5-acceptance.md` 一致。

## 0. 结论

- **阶段 6.5 在代码里没有一层落地。** 任务书主张的 `Urban District → Parcel → Building Compound → Multiple Buildings → Entrances`，目前只存在 `District`（6 类 zone）与 `Parcel → Building`（1:1）两段；`Compound` 只是渲染层的一个绘制分支，不产出数据，也不参与入口、寻路、职业、经济、容量。
- **五条规划调整：0 条已满足、4 条部分满足（且其中 3 条只有渲染形体，没有数据）、1 条未满足。** 逐条判定见第 2 节。
- **最要害的一条**：`compound ≠ 多栋建筑组团`。`Parcel.buildingId` 是单值，院落里各厅没有 id、没有入口、没有独立占地；测试还把「一栋占满地块」写成了断言（占地比 > 0.55），而这正是任务书第 1 条要禁止的状态。
- **最便宜的接缝**：`courtyard` 这条导航边已经声明、已经有宽度区间，却从未被生成——它就是把院落内部接进步行网的那根线。

## 1. 现状：compound 是一个绘制函数，不是数据层

| 事实 | 证据 |
| --- | --- |
| 一地一栋：地块只记一个建筑 id | `src/world/historical-buildings/historical-building-generator.ts:162` `parcel.buildingId = building.id;` |
| 院落体块由渲染函数现场拼，返回 void | `src/render/traditional-buildings/compound-layout.ts:65` `export function buildCompound(building: Building, batches: CompoundBatches): void` |
| 历史数据里只有一个布尔院落标记 | `src/world/types/historical.ts:100` `courtyard: boolean;`（无 parts 数组、无局部坐标、无角色） |
| 唯一调用点是渲染分支 | `src/render/traditional-buildings/TraditionalBuildingRenderer.tsx:72-74`（`isCompoundArchetype` → `buildCompound` → `continue`） |
| 测试固化了「单栋占满地块」 | `tests/historical/landmark-buildings.test.ts:51` `expect((mansion.width * mansion.depth) / parcel.area).toBeGreaterThan(0.55)`；实测 0.582 / 0.621 / 0.662（`docs/design/24-song-architecture-system.md:203`） |

结论：任何「加一间厢房、开一道院门、让学童走进讲堂」的需求，今天都只能改渲染函数里的字面量，改完也进不了寻路、职业、经济、容量——因为它们读的是 `Building`，而院落不是 `Building`。

## 2. 五项规划调整逐条判定

### 2.1 宅院组团（正房/厢房/院落/院门/多进/花园/仆役房/仓房/厨房/车马区）

判定：**部分满足，且只在渲染层。** 有院墙、门屋、影壁、正厅、两厢、石板院（`compound-layout.ts:167-253`）；缺多进、花园、仆役房、仓房、厨房、车马区——整个文件只有四类体块函数（`hall` `:110`、`wing` `:148`、`gate` `:161`、`roof` `:88`）。三座宅邸共用同一套布局，`docs/qa/stage-2.5-acceptance.md:156` 自述「没有一进/二进、东西跨院或门房差异」。

### 2.2 官署院落（中轴—门厅—院落—正堂 + 办公/书吏/接待/庭院/附属房舍；官员/书吏/差役/值守）

判定：**部分满足。** 中轴成立：门屋 `:161-165` → 影壁 `:189-194` → 正厅 `:230-241`（`form: "hip"`、`mainWidth` 上限 13.4）→ 两厢；但 `:243` `if (!yamen)` 直接跳过西厢，衙门只有东厢，且没有书吏房/接待房/办公房的分区，只有两座后侧小厅（`:248-251`）。岗位只有 3 个：`src/simulation/occupations/occupation-generator.ts:41` `yamen: ["yamen-official", "yamen-clerk", "yamen-clerk"]`；差役、值守、门房在 `occupation-definitions.ts` 里没有定义（该表 civic 只有 `yamen-official` `:40`、`yamen-clerk` `:41`、`teacher` `:42`、`monk` `:43`）。

### 2.3 学堂（主讲堂/书斋/藏书/学生休息/庭院/教师居住；学童定时上下学）

判定：**未满足。** 学堂走通用「门屋 + 正厅 + 双厢 + 石板院」分支，没有讲堂/书斋/藏书/学舍之分。岗位 2 名先生（`occupation-generator.ts:42`）。学童根本没有上学：`occupation-definitions.ts:57` `def("child", "孩童", "none", [at(0), at(0)], [], "child", [0, 17])`，`src/simulation/schedules/schedule-templates.ts:153` 09:00–12:00 去 `park`「街巷嬉戏」、`:156` 15:00–17:30 去 `riverside`「河岸玩耍」——`school` 这个地点槽从未被学童使用。

### 2.4 寺院组团 + 佛塔（山门→前院→主殿→侧殿/藏经→佛塔→后院，配殿/僧舍；塔参数化、多层、塔檐、塔刹、内部层级）

判定：**部分满足。** `compound-layout.ts:196-228` 有四个体块：正殿 `:197`（`x: 3.2`，此时 `w` 为整栋宽，正殿**不在中轴**）、单侧东厢 `:198`、山门 `:199`、五层塔 `:201-227`（石基 4.6×0.9、层宽 3.3 每层 −0.16、层高 2.1、每层 `roof(..., 0.62, "hip")` 檐、塔刹柱 + 三环，`:227` 提前 return）。缺前院/后院纵深序列、藏经楼、僧舍群、双配殿、塔内层级；塔的层数/层高/收分/檐举全是字面量，`HistoricalBuildingData` 里没有塔字段，仓内除本文件无第二处塔实现。形制限制自述见 `docs/qa/stage-2.5-acceptance.md:137`（「塔体为五层简化造型，无塔内楼梯、风铎与瓦当」）。

### 2.5 虹桥两侧滨河商业（层数梯度、廊檐/挑台/观景/栏杆/招牌/酒旗/外摆；不得成不透光墙）

判定：**部分满足，数据有、立面配件缺。** 数据侧已实现层数梯度与连续面：桥头 34 m 内 `restaurant`/`teahouse` 3–4 层（`historical-building-generator.ts:190-193`），其余 `teahouse`/`storefront` 2–3 层（`:195-196`），栋间缝 `gap: 0.08`（`:183`）；前排进深 8.8 m、面宽 9.4–12.4 m、桥头地块 13.2 m（`historical-parcel-generator.ts:19-25`）。立面已有逐层勾栏（`TraditionalBuildingRenderer.tsx:143-151`）与招牌/幌子（`src/data/styles/northern-song/commerce-config.ts:27-28`）。缺：挑台、临水露台、檐廊、河埠、逐层退台——`src/` 内 `grep 挑台|檐廊|veranda|cantilever` 零命中，且 `docs/qa/stage-2.5-acceptance.md:172` 自述。

## 3. 四个子阶段覆盖度

| 子阶段 | 覆盖度 | 已有什么 | 主要缺口 |
| --- | --- | --- | --- |
| 6.5.1 宅院组团 | ~35% | 单院落渲染原型（院墙/门屋/影壁/正厅/两厢） | 无 Building Compound 数据层；无多进/花园/仆役房/仓房/厨房/车马区；地块覆盖率 0.58–0.66 |
| 6.5.2 衙门/学堂/寺庙 + 塔 | ~30% | 三类地标各有 4–5 个体块与围墙；塔有五层形体 | 衙门缺西厢与功能分区；学堂无分区且学童不上学；寺庙正殿偏轴、单配殿、无藏经/僧舍/后院；塔不可参数化 |
| 6.5.3 虹桥酒楼茶楼 + 连续界面 | ~50% | 13 栋沿河楼店连成一面（跨 7 街区，只在跨街处断开），桥头 3–4 层，逐层勾栏，招牌幌子 | 无挑台/檐廊/露台/河埠/退台；高度只按 `floors × 3.0 m` 一层皮（`historical-building-generator.ts:152`） |
| 6.5.4 空间重排/入口网络/容量验证 | ~10% | 6 类 zone；地标靠保留地块抢位（`historical-parcel-generator.ts:27-33`）；每栋 1 个入口 | 无 8 大功能区；`courtyard` 导航边声明未生成；无公共空间节点；容量只有住宅口径（`src/simulation/households/housing-capacity.ts:17-34`） |

## 4. 六类地标缺项清单

- **佛塔**：无 `pagoda` 原型与生成器；层数/层高/收分/檐举全字面量；无平座、无塔内层级、无风铎瓦当；无宋代塔制考据来源。
- **寺院组团**：4 个体块；正殿 `x = +3.2` 偏轴；单侧东厢（无西配殿）；无藏经楼、无僧舍、无后院、无钟鼓楼/放生池；道具避让按整块足迹剔除（`src/world/historical-generation/bianjing-generator.ts:89` `LANDMARK_ARCHETYPES`），院内没有独立空间。
- **官署院落**：门屋 → 影壁 → 正厅 → 东厢 → 两座后侧小厅；缺西厢（`compound-layout.ts:243`）、缺书吏房/接待房/办公房；岗位 3 人、无差役/值守/门房。
- **学堂院落**：通用布局；缺讲堂/书斋/藏书/学舍/教师居所；岗位 2 名先生、0 名学童；学童日程不去 `school`。
- **宅院**：三座宅邸同构；缺多进、花园、仆役房、仓房、厨房、车马区；无院门层级（一门进全院）。
- **滨河楼店**：有层数与勾栏，缺挑台/檐廊/露台/河埠/退台；13 栋中 7 栋经营、6 栋景观店面（`historical-building-generator.ts:173` `RIVERFRONT_BUSINESSES = 7`）。

## 5. 受影响模块（阶段 3–7 各一条理由）

| 模块 | 落点 | 为什么必须改 |
| --- | --- | --- |
| `simulation/occupations` | `occupation-generator.ts:30-50`（`STAFF_SLOTS` / `CIVIC_SLOTS` / `CIVIC_HOURS`） | 岗位按「每栋」发槽；一个院落要出官员/书吏/差役/值守、教师/学童、僧人/香客、富商/仆役/门房，必须能按 compound 子体块发槽 |
| `simulation/schedules` | `schedule-templates.ts:148-160` 孩童模板 | 学童上下学需要新的 `school` 地点槽与固定时段；差役/值守要错峰当值 |
| `world/navigation` | `entrance-generator.ts`（一栋一门）+ `navigation-types.ts:25` `courtyard` | 63 入口 = 63 栋，院落内部完全不可达；`courtyard` 与 `intersection` 都是死枚举（`docs/design/40-walk-network.md:194`） |
| `world/transport` | `transport-network-generator.ts:18` `SKIPPED_KINDS = new Set(["entrance-connector", "courtyard"])` | 后门/车马区/仓房需要独立装卸区；现在把院落内部整类跳过 |
| `simulation/economy` | `business-generator` 一栋一主体（`businessId = biz-${building.id}`） | 院落内多店铺 = 多经营主体共用一个 buildingId；现结构一栋只能一个 `Business` |
| `simulation/households` | `housing-capacity.ts:17-34` | 容量按单栋算（宅邸 10 人）；千人目标需要院落级/街区级容量口径 |
| `render/traditional-buildings` | `compound-layout.ts` 全文 | 体块由函数内字面量决定，必须改成吃数据，否则几何改动不可测、不参与寻路 |

## 6. 与七天实测的交叉证据

新世界实测（`docs/qa/stage-6-1-new-world-measurement.md`）已经从数字侧说明「空间变了」的代价，这些数字同时是 6.5.4 的输入：

- 平均步行 79.7 → 131.1 m（+64.5%）、需求取消率 23.1% → 33.1%：商铺沿河聚集、住宅退到内街，顾客走得更远、更容易半路放弃。
- 失败率 17.5% → 28.0%，同时期末 33/33 家仍有库存（2,106 件）：世界不缺货，缺的是「顾客要的货在顾客走到的那家店里」。院落与临街多点铺面（6.5.1/6.5.3）是把需求摊开的手段之一。
- 6 栋滨河景观店面不进经营（`RIVERFRONT_BUSINESSES = 7`）：滨河商业带现在是「一半店面当布景」。
- civic 岗位（衙门 3 / 学堂 2 / 寺庙 2）只上下班，不发薪、不消费、不进账本：6.5.2 扩展这些岗位时必须同时解决它们与经济层的关系，否则千人阶段会出现 10+ 个「影子就业」。

## 7. 最小可行实施顺序（按依赖，每步可独立验收）

1. **数据层**：`src/world/types/historical.ts` 增可选 `compound?: { parts: CompoundPart[] }`，`CompoundPart` 至少含 `role`（正房/厢房/门屋/配殿/藏经/僧舍/塔/仓房/车马区）、局部 `x`/`z`、`width`/`depth`/`height`、`floors`、`walkable`。老字段全部可选，现代管线零影响。验收：新字段进类型 + 一个序列化往返测试。
2. **体块生成器**：新建 `compound-part-generator.ts`，按 archetype 出 `parts[]`：宅院 3 进 + 花园 + 仆役院/仓房/厨房/车马区；衙门中轴 + 双厢 + 书吏房/接待；学堂讲堂/书斋/藏书/学舍；寺庙山门→前院→正殿→双配殿→藏经→塔→后院 + 僧舍。塔参数（层数/层高/收分/檐举/塔刹）进 `architecture-config.ts`。验收：每个 archetype 的 parts 数量与角色有断言，塔层数可参数化。
3. **渲染吃数据**：`compound-layout.ts` 改遍历 `parts`，无 `parts` 时回退现有 recipe。验收：截图与 `docs/screenshots/stage-2.5-landmarks/` 对比（AGENTS.md 要求布局视觉改动留前后截图），旧世界几何不变。
4. **入口与寻路**：`entrance-generator.ts` 每院出「院门 + 各进院门 + 主体块门」；`walk-network-generator.ts` 发射 `courtyard` 节点，宽度按 `walk-network-validator.ts:20` 的 2–4 m。验收：每院入口数 > 1、`courtyard` 边数 > 0。
5. **运输适配**：把 `courtyard` 移出 `SKIPPED_KINDS`，为仓房/车马区生成 `loading-zone`。验收：一辆货车能从街到仓房。
6. **岗位与日程**：扩 `CIVIC_SLOTS` 与 `occupation-definitions.ts`（差役/值守/门房/学童/香客/仆役），`schedule-templates.ts` 增学童上学、差役当值、香客进香三套模板。验收：学童 09:00 出现在 `school`。
7. **滨河立面**：`historical` 增可选 `riverfront?: { balcony: boolean; gallery: boolean; setbackPerFloor: number }`，渲染按此出挑台/檐廊/退台，保留现有勾栏。验收：截图 + 临河前排开口率（不得成不透光墙）。
8. **容量与网络验证**：新增 6.5 校验——每院入口数、`courtyard` 节点数、每功能区容纳人口、视廊开口率，并入 `tests/historical/`。验收：一次 `npx vitest run tests/historical` + 新世界七天重跑（`scripts/economy-7day.ts`）数字对比。

顺序理由：1–3 是纯数据/渲染改造，可独立验收且不动模拟；4–5 依赖 parts 的局部坐标；6–7 依赖 4 的入口与 3 的体块；8 最后跑，因为它要断言前 7 步的产物。

## 8. 需要先定的三件事（不做决定就会返工）

1. **覆盖率条线要不要改**：`tests/historical/landmark-buildings.test.ts:51` 的 > 0.55 与任务书「地块不能被单栋建筑占满」直接冲突，6.5.1 必须把它改成上界（例如 < 0.5）或按 parts 逐块断言。
2. **宅邸户数口径**：新世界 21 户 / 100 人（旧世界 24 户），千人阶段要靠院落容量还是靠更多地块支撑人口，决定 6.5.1 与 6.5.4 谁先动。
3. **civic 岗位是否入经济**：不入，则 6.5.2 的官署/学堂/寺院岗位只是日程表上的影子；入，则要先改 `business` 模型让它能表达非商业服务主体。

## 9. 未查项

- 宋代寺院/宅院形制与塔制的考据依据：仓库内无专门考据文档，`docs/research/21-northern-song-visual-reference.md` 未逐节核对是否覆盖塔制。
- 滨河「挑台/檐廊」的宋代具体做法（工程量、出挑深度、与勾栏的关系）尚无参考图与尺寸来源，属于需要补研究的一项。

## 10. 实施进度

### 10.1 已落地：数据层（`fddb262`）

`CompoundMassing`（院墙尺寸 + `CompoundPart[]` + 参数化 `CompoundPagoda`）挂在 `HistoricalBuildingData.compound` 上，由 `src/world/historical-buildings/compound-massing-generator.ts` 按 archetype 生成；只有四类地标产出，街屋与现代管线零影响（字段可选）。这一片是现有渲染 recipe 的**等价抽取**：新增房间（花园/仆役房/仓房/厨房/车马区）刻意没做，因为它们会改视觉，必须单独走截图门。

### 10.2 已落地：渲染层吃数据（本次）

`src/render/traditional-buildings/compound-layout.ts` 不再用 `building.width/depth` 现场算体块，只遍历 `compound.parts` 与 `compound.pagoda`；massing 缺失时一个盒子都不画——渲染层不再持有第二套布局，改房间只改数据层一处。

等价性验证（一次性脚本：把 HEAD 旧实现与本实现按批次逐项比对盒体矩阵与网格顶点，脚本用完即删）：

| 量 | 值 |
| --- | --- |
| 参与比对的建筑 | 6 栋（四合院 3 / 衙门 1 / 学堂 1 / 寺庙 1） |
| 盒体矩阵 | 404 个全等 |
| 屋顶/山墙网格 | 52 个，6,588 个顶点全等（含索引顺序） |
| 最大偏差 | 5.0e-4 m |

最大偏差来自**决定**：`CompoundPart` 坐标按 1 mm 网格取整，作为数据层的稳定网格；渲染层自己的细节（檐口、勾栏、塔刹）保持原有精度，全部从 part 尺寸派生。因此这 0.5 mm 是取整，不是走位。

### 10.3 已落地：庭院寻路（本次）

`courtyard` 从一个只声明不发射的死枚举变成真边：`src/world/navigation/courtyard-path-generator.ts` 用 massing 算院落内部路径（世界坐标），`walk-network-generator.ts` 把它们当作 `kind: "courtyard"` 的边接入步行网，并由一条 `entrance-connector`（宽 1.8）把门洞内外接起来。

规划规则（全部来自 massing，不读渲染层）：

- 门洞节点 = `gate.z − 1.2`，院子中心节点 hub = 主厅前沿 + 2.0 m，都夹在墙内 0.16 m；hub 若落进实体，按 0.35 m 步长朝门口挪最多 6 次，仍不通就返回 null（这栋楼不接线，而不是画一条穿墙路）。
- 有影壁的 4 栋走正交三段绕行 `[门洞, (bend, 门洞z), (bend, hub.z), hub]`，`bend = 影壁半宽 + 1.2`，两侧择一通；无影壁走直线。对角斜切**不可行**：影壁 0.7 m 深加 0.35 m 余量后每侧带宽 0.7 m，任何斜线都会命中。
- 每扇门（`main-hall`/`wing`/`side-hall`）先试 `hub → 门` 直线，不行再试先横后纵的 L 形廊道；两条都撞就把 role 记进 `blockedPartRoles` 并**不连线**——用穿墙路掩盖体块错误比缺一条边更糟。

判定统一用 Liang–Barsky 线段-矩形相交，余量 0.35 m（`court` 与 `gate` 不算障碍）。实测 6 栋全部成路：23 条 `courtyard` 边（6 条主轴 + 17 条门腿），网络从 241 节点/271 边长到 269/300，`validateWalkNetwork` 仍是 0 error 0 warning。

顺带暴露并绕过两个既有问题：

- **衙门东侧厅不可达**：东厢（局部 x=12.60, z=−0.2, 2.8×6.4）与东侧厅（x=11.90, z=−4.05, 3.4×3.4）互相穿插，规划器如实把 `side-hall` 报成 blocked，测试直接断言两个矩形重叠。修体块是渲染改动，留到新增房间那一片一起做。
- **节点半径合并会开后院捷径**：bldg-0015 主厅门节点与绿地 plaza 节点相距 0.164 m，被 `MERGE_RADIUS` 焊成一个点，等于从公园直穿后墙进院。`NetworkBuilder.node` 因此新增 `merge` 参数（默认 true），院落节点传 false——院子只能从门洞进。

`courtyard` 节点的 rank 设为 2（低于 plaza/street），路由不会为了省距离把行人塞进死路。

测试：`tests/navigation/courtyard-path.test.ts` 7 例（成路性、门洞在轴线且在院内、所有折点不出墙、任何腿不穿 hall/wing/wall、影壁绕行折点数、衙门东侧厅 blocked、旋转建筑反解），`tests/navigation/walk-network.test.ts` 加 2 例（`courtyard` 边数 = Σ 计划边数且宽度 2–4、从每栋街口 BFS 能到达该栋每个院落节点）。

### 10.4 院落房间（切片 4）

目标：宅院组团从「院墙 + 主厅 + 两厢」变成有服务用房的院落，数据层与渲染层同源，房门接入步行网。

数据层：`CompoundPartRole` 增 `servant-room` / `kitchen` / `storehouse` / `stable` 四个角色；`CompoundPart` 增 `facing: 1 | -1`（门朝 +z 还是 −z），渲染与寻路共用这一个字段，不再各自猜朝向。

布局（`mansionRooms()`，三座 courtyard-mansion 各 4 间）：

| 位置 | 房间 | 朝向 | 高 |
| --- | --- | --- | --- |
| 前院 −x / +x | 仆役房 / 厨房 | −z（朝院） | 2.9 m |
| 后带 −x / +x | 仓房 / 车马区 | +z（朝院） | 3.0 / 2.5 m |

三条边界不是审美，是路径约束（`compound-massing-generator.ts`）：

- 主脊绕影壁的折点 = 影壁半宽 2.3 + 净距 1.2 = 3.5 m，加 0.35 m 质量边距 → 前院房内边 `ROOM_FRONT_INSET = 4.3`；
- 前院房外边 = 厢房内侧面 − `ROOM_GAP`(0.45)，后带内边 = 主厅半宽 + `ROOM_GAP`，后带外边 = 后墙内面 − `ROOM_GAP`；
- 后带房进深 = `ROOM_DEPTH`(3.0) 与「后墙内面 − 0.45」取小，宽度不足 `ROOM_MIN`(1.6) 时该房不生成（不会出负宽度）。

实测（seed `little-town-001`）：

| 建筑 | 前院房 | 后带房 | 部件数 |
| --- | --- | --- | --- |
| bldg-0015 | 3.73×3.00 @x±6.17 z4.95 | 2.08×2.66 @x±6.99 z−5.18 | 11 → 15 |
| bldg-0016 | 4.09×3.00 @x±6.35 z4.95 | 2.44×2.91 @x±7.17 z−5.30 | 11 → 15 |
| bldg-0018 | 3.46×3.00 @x±6.03 z4.95 | 1.81×2.86 @x±6.85 z−5.28 | 11 → 15 |

渲染：`hall()` 接受 `facing`，门、门簪、檐柱、额枋、二层勾栏整面镜像到 −z 面，新角色复用同一套 hall；没有新增材质批次（仍 8 个 `GeoBatch`），所以三座宅院多 12 个房间不掉帧。

寻路：`DOOR_ROLES` 扩到 7 个角色，`doorPoint()` 认 `facing`。12 个房门全部接通——前院房从hub 直连；后带房的门在厢房（内侧面 8.13）与主厅（外沿 5.85）之间 0.45 m 净宽的侧院里，走 L 形两段线下来。全城 `blockedPartRoles` 仍只有衙门东侧厅 1 个，既有断言的语义没被稀释。

验证：`npx vitest run` 101 文件 / 707 用例通过；`npx tsc -b` 0；步行网 282 节点 / 312 边（院落边 23 → 35，`courtyard` 校验 0 错 0 警）。视觉：衙门 before/after 逐像素比对 289 / 1,440,000 = 0.02% 差异，且全部落在右侧统计面板与时间条（时间刻度不同），3D 视口 0 差异——宅院以外的地标确实没动。截图 `docs/screenshots/stage-6-5-landmark-rooms/{before,after}/`（各 7 张同机位 + after 补 2 张侧视/后视）。

未做：花园。院是单侧窄环，第五个体块（或花池）都会压在已规划的门腿或主脊折点上；要放花园必须先有多进院深度（civic 地块约需 20 m 进深），留到 6.5.4 整体重排一起解决，本切片不硬塞。

### 10.5 下一片

按第 7 节顺序：切片 5 = 运输装卸区（步骤 5）适配新院落与房间；随后岗位与日程（步骤 6，含学童去 school、门房/差役）、滨河挑台檐廊（步骤 7）、容量与网络验证（步骤 8）。衙门/学堂/寺庙的房间与衙门东侧厅穿插修补归 6.5.2。
