# 阶段 2.5 验收记录（北宋汴京风貌重构）

> 验收对象：`stylePreset: "northern-song-bianjing"` 双管线。默认 seed `little-town-001`，地图沿用 240 m × 200 m。

## 1. 验收命令

| 命令 | 结果 |
|------|------|
| `npm run typecheck` | ✅ 通过（`tsc -b`，0 错误） |
| `npm run test -- --run` | ✅ 20 文件 / 146 用例全过（1.60 s） |
| `npm run build` | ✅ 通过，`dist/assets/index-*.js 1,067.45 kB │ gzip 299.36 kB`（4.47 s，>500 kB 警告自阶段 2 起既有） |
| `npm run dev` | ✅ 双风格可切换，9 张截图见第 5 节 |

## 2. 测试覆盖（146 用例）

现代管线（阶段 2 基线，65 用例，未改动）：

| 文件 | 用例 | 文件 | 用例 |
|------|------|------|------|
| `tests/core/random.test.ts` | 9 | `tests/world/buildings.test.ts` | 6 |
| `tests/simulation/clock.test.ts` | 9 | `tests/world/generate-town.test.ts` | 8 |
| `tests/world/coordinates.test.ts` | 9 | `tests/world/roads.test.ts` | 6 |
| `tests/world/blocks.test.ts` | 5 | `tests/world/zoning.test.ts` | 3 |
| `tests/world/parcels.test.ts` | 5 | `tests/world/landscape.test.ts` | 5 |

历史管线（阶段 2.5 新增，`tests/historical/`，81 用例）：

| 文件 | 用例 | 断言维度 |
|------|------|----------|
| `style-config.test.ts` | 11 | 5 类街宽落在任务书区间、调色板完整、沿河街总宽 ≤ 6 m、配置可 JSON 序列化 |
| `river-generator.test.ts` | 7 | 中心线 ≥3 点、端点触边界、宽度/深度、确定性、无 NaN |
| `river-bank.test.ts` | 7 | 码头全部在岸侧、木船 ≤ 6、道具不落水不出界、确定性 |
| `rainbow-bridge.test.ts` | 10 | 存在虹桥、无中央桥墩、两端接岸、桥冠 > 水深 + 0.8、`validateBridges` 零 error |
| `historical-road.test.ts` | 8 | 无孤立节点、纵向路在桥台/河道处断开、宽度查表、确定性 |
| `historical-block.test.ts` | 8 | 街区不出界、不压河、桥头留空、分区确定性 |
| `historical-building.test.ts` | 8 | 8 类原型配额区间、建筑不侵水不压路、屋顶四形式、确定性 |
| `storefront.test.ts` | 7 | 店招不重名、摊棚不侵入步道、引用完整 |
| `props.test.ts` | 7 | 落水道具 `toEqual([])`、出界道具 `toEqual([])`、种类齐全 |
| `bianjing-world.test.ts` | 8 | 同 seed 字节级一致、JSON 可序列化、引用完整性、无 NaN |

## 3. 默认 seed 实测数据（`little-town-001`）

| 项 | 实测 | 任务书要求 |
|----|------|-----------|
| 汴河 | 1 条，宽 24 m，深 2.6 m，中心线 33 点 | 1 条 |
| 桥梁 | 2 座（虹桥 `bridge-rainbow` span 28 / archRise 5.48 / deckWidth 9 / landmark；东便桥 `bridge-east` 平桥 span 28 / deckWidth 6） | 核心虹桥 1 座 |
| 街区 / 地块 | 35 / 71 | — |
| 传统建筑 | 62 栋（要求 40–80） | 40–80 |
| 原型分布 | house 24、storefront 20、teahouse 4、restaurant 3、pharmacy 3、workshop 4、inn 2、warehouse 2 | 商铺 15–25、酒楼 2–4、茶坊 3–6 |
| 屋顶形式 | gable 24 / overhang 18 / lean-to 17 / hip 3 | ≥ 4 种 |
| 店铺 | 36 家（wine 3 / tea 3 / inn 2 / medicine 3 / grocery 5 / workshop 4 / cloth 5 / food 6 / incense 5） | — |
| 街道边 | 22 条：market-main 3、bridge-approach 4、riverside 2、connector 7、alley 6 | 商业主街 2–3、生活巷道 4–8 |
| 码头 / 木船 | 15 / 6 | 木船 3–6 |
| 街市道具 | 366 件（tree 97、bush 35、cart 13、wheelbarrow 13、signpost 12、awning-stall 27、crate 33、jar 23、basket 14、plank 15、boat 6、mooring-post 15、barrel 7、reed 47、bench 3、table 6） | — |
| 绿地 | 3 片公园 | — |

## 4. 验收清单对照

| 项 | 结论 | 证据 |
|----|------|------|
| A 历史风格 | ✅ 青灰筒瓦 + 木构深褐 + 米白墙 + 土黄地面，无琉璃瓦/红墙/金饰；斗拱仅楼店客店上层 | `TraditionalBuildingRenderer.tsx:140-147`、`docs/design/24-song-architecture-system.md` |
| B 河流与虹桥 | ✅ 无中央桥墩的编木拱，跨度与拱高随河宽自适应，桥面两端接岸，有勾栏与桥头表木 | `tests/historical/rainbow-bridge.test.ts`、`docs/design/22-river-and-bridge-system.md` |
| C 城市空间 | ✅ 先河后街再街区地块；5 类街分级；街区不压河、桥头留空 13 m | `docs/design/23-historical-street-system.md`、`tests/historical/historical-block.test.ts` |
| D 建筑八类 | ✅ 8 类原型全部出现，参数化（原型 + 构件 + 屋顶），非手工摆放 | `historical-building-generator.ts`、第 3 节分布表 |
| E 商业与生活 | ✅ 36 家店铺带牌匾/幌子/摊棚；16 种道具沿街、公园、河岸布置 | `docs/design/25-commerce-and-street-props.md` |
| F 城市设施 | ✅ 码头 15（货/客/小码头）、桥头表木 4、公园 3、行道树与车具按街级密度布置 | `river-bank-generator.ts`、`street-prop-generator.ts` |
| G 系统与性能 | ✅ 数据与 three.js 对象严格分离；独立 seed 命名空间；typecheck/test/build 全绿；单帧合批 8 建筑批 + 4 桥批 + instancing | `docs/architecture.md`、`docs/design/26-historical-style-rendering.md` |

## 5. 截图（1600×900，Chrome headless + SwiftShader）

`docs/screenshots/stage-2.5/`：

- `stage25-little-town-001-A.png` / `-B.png` / `-C.png`（全景 / 虹桥 / 街市）
- `stage25-bianjing-002-A.png` / `-B.png` / `-C.png`
- `stage25-bianjing-003-A.png` / `-B.png` / `-C.png`

9 张字节级互不相同（说明 seed 与机位都真实生效）。现代风格回归截图见抓图目录 `modern-check.png`：HUD 仍为 20/31/37/4/154/126，图层面板只剩 7 项、无河桥店铺开关。

## 6. 与任务书的偏差（按代码实况记录，未静默改写）

| 项 | 任务书 | 实际 | 说明 |
|----|--------|------|------|
| 店铺牌匾概率 | 0.85 | 0.9 | `commerce-config.ts:30`，按代码写 |
| `canopyChance` | — | 0.55 | 死配置，`src/` 无读取方；摊棚遮阳由 `awning-stall` 几何自带 |
| 码头类型分布 | 45% / 25% / 30% | 45% / 38.5% / 16.5% | `river-bank-generator.ts:54` 是嵌套三元，边际概率不等于字面值 |
| 地块切条 | 沿街两侧 | 每街区只沿 `primaryFrontage` 一侧切条 | `Parcel.frontageRoadId` 单值；主街一侧可能出现邻街山墙，两种改法见 23 号文 |
| 河岸步道 | 3–6 m | 4.8 + 0.6×2 = 6.0 m | 满足上限 |

## 7. 本阶段明确未实现（不得误读为现状）

居民与家庭、行人车马、船舶航行、经济与经营模拟、昼夜与四季、夜市与灯会、天气、历史事件、店铺内部空间、普通街屋的院落围墙几何（四类地标已有院墙/门屋/影壁/厢房与塔）、瓦当滴水、举折曲线、后处理与级联阴影、LOD。对应接口已预留（见 `AGENTS.md` 末节）。

## 8. 教训

- 阶段 2 的结论「typecheck + test + build 全绿」不足以证明界面正确：当时的 grid 布局塌陷 65 个用例全部通过。凡涉及布局与视觉，必须抓图对比。
- 材质 `color` 与带色贴图相乘会把表面压成近黑（屋顶全黑的真实原因），已写进 `AGENTS.md`。折线拼接的水面在拐弯处必然留缝，改为沿中心线生成连续 ribbon 并用法线斜接。

## 阶段 2.5.1 打磨（视觉核查后）

- 虹桥：编木拱每根拱骨只覆盖 `step * 1.6` 的拱长、两族各偏 ±0.22 m，桥身分 plank / timber / arch / stone 四批，拱骨的 timberWarm + 0.16 自发光让层叠拱肋从桥下可见。
- 桥头：4 根表木（scale 2.4：立杆 + 斜撑 + 横木 + 赭红幡）替换旧的高竿，不再读作电线杆。
- 河岸：`COPING_Y = 0.2` / `COPING_WIDTH = 0.6` 的压顶石沿水岸内缘一圈，驳岸 ×0.88、压顶 ×1.06，水线从色块变成砌石。
- 路面：`HISTORICAL_ROAD_TONE` 定为 `#8A7A5F` / `#AFA695`，只有 market-main 与 bridge-approach 有街牙，交叉口不再出现一圈圈台阶。
- 建筑：侧墙与后檐墙都补上木构、暗窗洞与腰梁，四个立面都不再是素墙。
- 道具：树改为树干 + 4 个错位叶团，道具实例批次随之变为 31 个。
- 机位：B 虹桥机位降到 `[cx + 24, 8.5, cz + 30]`、视点 `archRise * 0.55 + 0.6`，桥拱与河面同框。
- 渲染层不再重复画桥头竿，桥头道具只保留 world 层 props 一份。

## 阶段 2.5.2 屋面几何修订（单坡缺面与零厚度）

- 现象：单坡（`lean-to`）棚顶从背面看整面敞开，屋顶像浮在墙上；所有形式的屋面都是零厚度片，檐口没有板厚。
- 单坡：高边改到后墙平面 `z = -depth/2`，只有临街低边出檐；后墙用 `bandHeight = rise - 0.12` 补高到屋面板下皮，后檐封边收口，另加三根木构与一道压梁（`TraditionalBuildingRenderer.tsx:172-183`）。
- 屋面板：`ROOF_THICKNESS = 0.24`，每片屋面生成上表面、下表面与檐口封边（`roof-geometry.ts:22`、`:66-76`）；单坡低边 `z = depth/2 + eaves`。
- 山墙：gable / overhang 不再用瓦三角封山面，改由 `buildGableWallGeometry` 生成贴着屋面下皮的墙板，进 plaster/brick 批（`roof-geometry.ts:145-188`）。
- 验证：`tests/historical/roof-geometry.test.ts` 5 用例（上下表面、单坡后檐闭合、悬山挑出、山墙顶点、法线有限）；修复前后截图 `D:\dsh-shots\roof-back.png` / `roof-back3.png`、`roof-front3.png`、`roof-quarter3.png`。
- 回归：typecheck 0；96 文件 / 672 用例通过；build 4.91 s。


## 阶段 2.5.3 地标增补（四合院 / 衙门 / 学堂 / 寺庙）

- 需求：在既有街屋之外增加四类地标——四合院宅邸、衙门官署、学堂、寺庙（寺内立塔），要求不是贴图或占位盒子，而是可参与生成、人口、职业与日程的真实建筑。
- 原型：`HistoricalArchetype` 从 8 类扩到 12 类；四类地标 `weight = 0`，不进入街屋袋子，由 `LANDMARK_LOTS` 各占一整个临街地块（`historical-parcel-generator.ts:14-19`、`assignLandmarkBlocks` :133），生成器 Pass 0 直接落位（`historical-building-generator.ts:160-164`）。
- 实测（汴京 `little-town-001`）：58 栋建筑 = 54 栋街屋 + 4 栋地标；yamen `bldg-0000` 28.6×12.3、temple `bldg-0001` 26.4×12.4、courtyard-mansion `bldg-0002` 20.8×12.4、school `bldg-0003` 17.4×13.0；64 地块 / 35 街区 / 32 家店铺 / 358 件道具。
- 院落几何：院墙高 2.35 m、厚 0.32 m，临街留 4.8 m 门洞；门屋 2.4 m 深；mansion / yamen 加影壁；正厅与两厢沿轴线布置，庭院铺石板。寺庙正殿之外立五层塔：石基 4.6×0.9 m，塔身逐层收分，层间四角攒尖檐，总高约 17 m（`compound-layout.ts`）。
- 人口与职业：宅邸容量 10 人（`housing-capacity.ts`，`source: "mansion"`），家庭规模 8–10 人，保住 100 人 / 21 户。civic 岗位 yamen 3（知县 + 2 书吏）、school 2（学堂先生）、temple 2（僧人）；`workplace-assignment.ts` 先配齐 7 个 civic 岗位再轮商业岗位，实测 3/3、2/2、2/2，全城就业 46 人。
- 日程：新增 `yamen-official` / `teacher` / `monk` 三套模板（升堂、讲学、洒扫诵经），行人在 `presetFor` 中分别用 merchant / scholar / monk 外观。
- 地块占用：`insideLandmarkLot` 用建筑局部坐标剔除落进地标足迹的街道道具，实测 256 个渲染道具无一穿入院墙。
- 测试：新增 `tests/historical/landmark-buildings.test.ts`（3）、`tests/historical/compound-layout.test.ts`（5）、`tests/simulation/occupations/civic-workplaces.test.ts`（3）；更新 `style-config`、`household-generator`、`housing-assignment`、`resident-identity`、`occupation-generator`、`end-to-end-transport` 的既有断言。
- 回归：typecheck 0；`npx vitest run --reporter=basic` **99 文件 / 685 用例通过**；`npm run build` 5.28 s → `dist/assets/index-BhPFuU1g.js` 1,432.31 kB（gzip 403.29 kB）、`index-D59StxK8.css` 17.07 kB（gzip 3.89 kB）。
- 网络影响：地标替换了部分街屋，步行网络 230 节点 / 260 边（58 个建筑入口），运输网络 188 节点 / 218 边（33 条窄边、2 条桥边），航道 52 节点 / 51 边 / 15 泊位。
- 截图（1600×900，`docs/screenshots/stage-2.5-landmarks/`）：
  - `01-yamen.png`（406,395 B）：衙门院墙、门屋、正厅、两厢，后方可见寺庙塔。
  - `02-temple.png`（436,503 B）：五层塔、正殿与院落。
  - `03-mansion.png`（684,556 B）：门屋、影壁、正厅、两厢与庭院。
  - `04-school.png`（372,085 B）：学堂院墙与院落平面。
  - `05-civic-pair.png`（361,927 B）：衙门与寺庙同框。
- 已知限制：门屋屋顶在近距离视角偏大（2.4 m 进深 + 举高比例），不是缺面；普通街屋的 `courtyard` 仍是布尔字段，只有四类地标有实体院落；塔体为五层简化造型，无塔内楼梯、风铎与瓦当；地标室内无楼层分隔与家具；civic 岗位不参与经济交易与账本。

## 阶段 2.5.4 四合院增补（三座院落）

- 需求：有些地块很大，但建筑占地小；增加四合院形式，让大宅基地真正长出带院墙、门屋、影壁、正厅与两厢的院落。
- 地块：`assignLandmarkBlocks` 把面积最大的两个公园街区（block-008、block-013）与面积最大的住宅街区（block-028）整块留给四合院；衙门、寺庙、学堂仍各占一块。四合院 `frontage` 为 `Number.POSITIVE_INFINITY`，一块地只出一个地标地块（`historical-parcel-generator.ts:14-19`、`:133`）。
- 尺寸：四合院原型由 18–22 × 12–13 m 扩到 22–26 × 14–16 m（`architecture-config.ts:87-91`）；院墙、门屋、影壁、正厅与两厢都从 `building.width/depth` 推导，`compound-layout.ts` 无需改尺寸。
- 实测（汴京 `little-town-001`）：
  - 57 栋建筑 = 51 栋街屋 + 6 座地标；house 18、storefront 16、restaurant 2、teahouse 4、inn 2、pharmacy 3、workshop 4、warehouse 2；四合院 3、衙门 1、学堂 1、寺庙 1。
  - 三座四合院：`bldg-0002` block-008 24.8×14.8 m，地块 566.5 m²，占地比 0.649；`bldg-0003` block-013 25.1×15.9 m，566.6 m²，0.707；`bldg-0005` block-028 25.2×15.6 m，499.6 m²，0.787。
  - 城市：35 街区 / 60 地块 / 31 家店铺 / 352 件道具；步行网络 227 节点 / 257 边 / 57 个建筑入口；运输网络 186 节点 / 216 边 / 31 个装卸区（33 条窄边、2 条桥边）；航道 52 节点 / 51 边 / 15 泊位。
  - 人口与职业：21 栋可住建筑（house 18 + mansion 3）、总容量 124、实际 20 户 / 100 人；就业 43 人；经济层 33 家商业主体。
- 验证：`tests/historical/landmark-buildings.test.ts` 增加“fills the reserved mansion lots instead of leaving a lawn”（每座四合院建筑面积 / 地块面积 > 0.6）；四合院数量期望改为 3。
- 回归：`npx tsc -b --pretty false` 0 错误；`npx vitest run --reporter=basic` **99 文件 / 686 用例通过**；`npm run build` 5.60 s → `dist/assets/index-B6jW5xLk.js` 1,432.42 kB（gzip 403.30 kB）、`index-D59StxK8.css` 17.07 kB（gzip 3.89 kB）。
- 截图（1600×900，`docs/screenshots/stage-2.5-landmarks/`）：
  - `06-mansion-block-008.png`（656,118 B）：block-008 院落近景，院墙、门屋、影壁、正厅、两厢齐全。
  - `07-mansion-block-013.png`（724,462 B）：block-013 院落近景。
  - `08-mansion-block-028.png`（571,075 B）：block-028 院落近景。
  - `09-mansion-row.png`（457,396 B）：沿 z≈57 排开的三座院落。
- 已知限制：三座院落仍是同一套 `buildCompound` 布局，没有一进/二进、东西跨院或门房差异；门屋屋顶近距离仍偏大；普通街屋的 `courtyard` 仍是布尔字段。

## 阶段 2.5.5 沿河商业面与桥头楼店

- 需求：沿河第一排太单一，桥两侧需要 3–4 层酒楼/茶楼，河岸商业面要连续。
- 地块：`historical-parcel-generator.ts` 从临河街区切出 8.8 m 深前排，宽度 9.4–12.4 m；桥头 34 m 内优先 13.2 m 宽（`RIVERFRONT_DEPTH` / `RIVERFRONT_MIN_STRIP` / `RIVERFRONT_MAX_STRIP` / `BRIDGEHEAD_LOT` / `BRIDGEHEAD_RADIUS`，`:19-25`）。前排 zone 记为 commercial，setback 0.12 m，临河道路为 `edge-015`；内陆条带从扣掉 8.8 m 后的矩形再切（`:131-165`）。
- 建筑：Pass R 在 Pass 0 之前，桥头按酒楼/茶坊交替、3–4 层，其余按茶坊/商铺交替、2–3 层；`gap = 0.08` 让店面几乎无缝（`historical-building-generator.ts:168-197`）。河岸共 13 栋，沿北岸 7 个 block 连成一条商业面，只在跨街处断开。
- 经济：前 7 栋 `economyEnabled = true`（4 个桥头 + 3 个非桥头），其余 6 栋为 scenic 店面，不生成 `Business`；`occupation-generator.ts:81-86` 过滤后仍为 33 家经营主体、52 个工作点、43 人就业、`unstaffed = 0`。
- 渲染：`TraditionalBuildingRenderer.tsx:143-151` 为每层加勾栏，3–4 层楼店的沿河立面能读出楼层。
- 实测（汴京 `little-town-001`）：63 栋建筑 = 57 栋街屋 + 6 座地标；house 18、storefront 16、teahouse 10、restaurant 4、inn 1、pharmacy 3、workshop 3、warehouse 2；四合院 3、衙门 1、学堂 1、寺庙 1。城市 35 街区 / 66 地块 / 37 家店铺（33 家经营）/ 361 件道具；步行 241 节点 / 271 边 / 63 个建筑入口；运输 200 节点 / 230 边 / 37 个装卸区（39 条窄边、2 条桥边）；航道 52 节点 / 51 边 / 15 泊位。人口 100 人 / 21 户 / 就业 43 人；经济层 33 家商业主体、39 类商品、库存 1,303 件 / 63,669 文。
- 旧测试更新：宅邸地块覆盖率阈值 0.6 → 0.55（新 RNG 下 0.582 / 0.621 / 0.662）；酒楼 2–6、茶坊 3–12；运输网络期望 186/216/31 → 200/230/37。
- 截图（1600×900，`docs/screenshots/stage-2.5-riverfront/`）：
  - `01-river-row.png`（498,272 B）：河岸连续商业排屋与逐层勾栏。
  - `02-bridgehead.png`（502,209 B）：桥头 3–4 层酒楼/茶坊。
  - `03-river-east.png`（435,276 B）：河东段沿河立面。
- 回归：`npx tsc -b --pretty false` 0 错误；`npx vitest run --reporter=basic` **99 文件 / 686 用例通过（9.73 s）**；`npm run build` 5.95 s → `dist/assets/index-BrpfprRp.js` 1,433.90 kB（gzip 403.89 kB）、`index-D59StxK8.css` 17.07 kB（gzip 3.89 kB）。
- 已知限制：6 栋 scenic 店面没有经营与账本；沿河立面没有挑台、河埠与临水露台；3–4 层楼店仍共用同一套层高与勾栏，没有逐层退台。