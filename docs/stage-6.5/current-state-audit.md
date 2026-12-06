# 阶段 6.5 Sprint 0 · 现状审计

- 生成时间：2026-11-22
- 工作区：D:\deepseek中three.js项目\现代千人小镇\little-town-3d
- 基线提交：3e4c166 feat(stage-6.5.1): service rooms inside the mansion compounds
- 复现数据：docs/stage-6.5/data/world-audit.json（npx vite-node scripts/world-audit.ts --out=docs/stage-6.5/data/world-audit.json）
- 本文档只记录已实测的事实；推断单独标注。

## 0. 结论摘要

1. 城市是「一地块一建筑」的平面结构：35 街区 / 66 地块 / 63 建筑，地块与建筑 1:1（Parcel.buildingId 单值，src/world/types/index.ts:76-87）。大型地块上放一栋 12–14 m 进深的房子，正是任务书第 1 条要解决的问题。
2. 组团不是数据：Compound 只是渲染函数（buildCompound 返回 void，src/render/traditional-buildings/compound-layout.ts:65），自 6.5.1 起已有 CompoundMassing 数据（src/world/types/compound-massing.ts）与庭院寻路，但没有院落角色、入口清单、内部道路、占地率/开敞率元数据。
3. 地标占地率过高：衙门 0.818 / 寺庙 0.785 / 三座宅院 0.582–0.662，院子被建筑挤到只剩通行余量；任务书要求的院落层次、花园、多进在现有 14–18 m 进深里放不下。
4. 滨河已是 13 栋连续铺面（7.88 m 进深、2–4 层），桥头 4 栋 3–4 层酒楼/茶楼已存在，但 6 栋是 scenic 空壳、没有 frontage 分段与连续性指标、没有真实楼层用途，界面「连续」是几何偶然而非可计算属性。
5. 三张网络齐全且自洽：步行 282 节点/312 边（含 35 条院落边）、运输 200/230（37 个装卸区）、航道 52/51（15 泊位，无浅水、无孤岛、无越界泊位）。入口 63 个只有 type/坐标/连接节点，没有宽度与组团归属。
6. 结构决策：保留「一个 Building 记录 = 一个地块锚点」的既有约束，把 CompoundMassing 升级为组团数据（建筑部件 + 院落 + 入口 + 内部道路 + 覆盖率），不把 Parcel 重构成 Building[]。理由见第 12 节。

## 1. 审计方法

- 代码：读 src/world、src/render/traditional-buildings、src/simulation/economy。
- 世界数据：scripts/world-audit.ts 用生产生成器（generateTown，seed little-town-001，stylePreset northern-song-bianjing）生成世界，测量地块/地标/滨河/三张网络/经济主体，输出 JSON。
- 工程基线：npx vitest run（101 文件 / 707 用例）、npx tsc -b、npm run build。
- 视觉基线：docs/screenshots/stage-6-5-landmark-rooms/before/ 共 7 张 1600×900 实拍（三座宅院俯视 + 衙门 + 寺庙 + 学堂 + 近景），本阶段验收截图的前置基线。

## 2. 工程与代码结构

| 模块 | 文件 | 行数 | 职责 |
| --- | --- | --- | --- |
| src/world | 66 | 6,509 | 街区/地块/建筑/河道/桥/码头/步行·运输·航道网络生成 |
| src/render | 52 | 7,019 | 传统建筑、桥、船、道具、行人渲染 |
| src/simulation | 153 | 12,727 | 时钟/日程/居民/行人/运输/经济 |
| src/ui | 41 | 4,573 | 侧栏、面板、时间条、调试图层 |
| src/data | 11 | 858 | 北宋样式配置（街道、建筑原型、河道、商业、材质） |
| src/core | 5 | 103 | 随机、几何等基础设施 |
| src/app | 1 | 120 | 顶层场景装配 |
| 合计 | 330 | 31,919 | |

阶段 6.5 已交付的四片（都在这份基线里）：

| 提交 | 内容 |
| --- | --- |
| fddb262 | CompoundMassing 数据层（院落墙/门屋/影壁/主厅/厢房/侧厅/塔）+ 生成器 |
| 06b845f | 渲染改为吃 massing 数据（404 盒体 / 6,588 顶点等价） |
| 16cf888 | 庭院寻路（courtyard 边接入步行网，269/300） |
| 3e4c166 | 三座宅院各 4 间服务用房（部件 11 → 15，院落边 23 → 35） |

## 3. 城市生成链路

| 步骤 | 代码 | 产物 |
| --- | --- | --- |
| 河道 | src/world/river/river-generator.ts | RiverSystem（宽 24 m、岸 6 m、深 2.6 m） |
| 桥 | src/world/bridges/rainbow-bridge-generator.ts | 虹桥（x=-12，净空 5.48 m）、东便桥（x=26，净空 3.30 m） |
| 街道 | src/world/historical-streets/road-layout.ts + historical-road-generator.ts | 6 纵 6 横 + 两条沿河街 |
| 街区 | src/world/historical-streets/historical-block-generator.ts:29 | 35 个矩形街区，zone 分类在 :146 |
| 地块 | src/world/historical-streets/historical-parcel-generator.ts:64 | 66 地块；滨河行 :131-165；地标整块 :176-184；地标选块 :237 |
| 建筑 | src/world/historical-buildings/historical-building-generator.ts:78 | 63 建筑；定位 placeOnFrontage :265；滨河 13 栋 :195-205 |
| 组团 | src/world/historical-buildings/compound-massing-generator.ts | 6 栋地标 76 个部件 |
| 店面 | src/world/commerce/streetfront-generator.ts | 37 店面（招牌/幌子/摊位数） |
| 道具 | src/world/historical-props/street-prop-generator.ts | 361 件 |

## 4. 地块与街区实测（seed little-town-001，240×200 m）

| 指标 | 最小 | P25 | 中位 | P75 | 最大 |
| --- | --- | --- | --- | --- | --- |
| 街区宽 | 13.53 | 22.31 | 26.00 | 28.33 | 31.20 |
| 街区深 | 11.86 | 14.57 | 14.86 | 17.39 | 18.16 |
| 街区面积 m² | 197.1 | 326.9 | 370.1 | 450.2 | 566.6 |
| 地块宽 | 7.28 | 9.93 | 12.14 | 24.40 | 31.20 |
| 地块深 | 8.37 | 8.80 | 11.86 | 14.86 | 18.16 |
| 地块面积 m² | 69.8 | 116.2 | 146.5 | 223.4 | 566.6 |

- 地块 zone 分布：commercial 34 / residential 25 / park 5 / civic 2。
- 街区进深受街道间距限制（BIANJING_LAYOUT.horizontals，src/data/styles/northern-song/street-config.ts:52-59，间距 24–26 m，扣两侧退线后 18.16 m 上限）。
- 结论：本阶段可用的最大地块进深 18.16 m，扣退线与间隙后组团进深上限 16.16 m。所有多进院落设计必须在这个预算内成立（见第 11 节）。

## 5. 六栋地标实测

| 建筑 | 原型 | 地块 | 建筑（=组团外框） | 楼层/高 | 地块覆盖率 | 部件 |
| --- | --- | --- | --- | --- | --- | --- |
| bldg-0013 | yamen | 29.40×14.86 | 28.60×12.49 | 1 / 3.0 m | 0.818 | 12 |
| bldg-0014 | temple | 30.30×14.86 | 27.48×12.86 | 2 / 6.0 m | 0.785 | 9 |
| bldg-0015 | courtyard-mansion | 31.20×18.16 | 23.16×14.24 | 2 / 6.0 m | 0.582 | 15 |
| bldg-0016 | courtyard-mansion | 31.20×18.16 | 23.89×14.74 | 2 / 6.0 m | 0.621 | 15 |
| bldg-0017 | school | 28.33×18.16 | 17.36×12.28 | 2 / 6.0 m | 0.414 | 10 |
| bldg-0018 | courtyard-mansion | 27.51×18.16 | 22.61×14.63 | 2 / 6.0 m | 0.662 | 15 |

问题（对任务书第 6/7/8 节）：

- 覆盖率按「建筑外框 / 地块」计，衙门与寺庙超过 0.78，实测院子里只剩 1.0–1.5 m 的通行带，无法容纳任务书要求的「入口—仪门—正堂—后院」或「山门—前院—主殿—后院—塔院」。
- 宅院部件虽已有 15 个，但全部在单层院环上（前院 4 m、后带 2.6 m），没有中院/后院/花园/车马院的空间位置。
- 学堂 10 个部件，缺讲堂之外的教舍、书斋、藏书与集散前院。
- 寺庙只有单东厢，塔在院角但无塔院边界，藏经/僧舍缺失。
- 三座宅院部件完全同构：没有任何「小型/中型/大型」差异。

## 6. 河道、虹桥与滨河商业

- 河道：宽 24 m，两岸各 6 m 岸带，深 2.6 m，15 个码头（DockType 按河段分配）。
- 桥：虹桥 x=-12（span 28，净空 5.48 m），东便桥 x=26（span 28，净空 3.30 m）。航道 15 个泊位都在通航水域内，无浅水边、无孤岛、无越界泊位。
- 滨河建筑 13 栋，全部 7.88 m 进深，立面宽度 6.38–13.12 m：

| 建筑 | 原型 | 层数 | 宽度 | 桥头 | 经营 |
| --- | --- | --- | --- | --- | --- |
| bldg-0000 | teahouse | 2 | 12.85 | 否 | 是 |
| bldg-0001 | storefront | 3 | 6.38 | 否 | 是 |
| bldg-0002 | teahouse | 2 | 11.79 | 否 | 是 |
| bldg-0003 | restaurant | 3 | 13.12 | 是 | 是 |
| bldg-0004 | teahouse | 4 | 9.24 | 是 | 是 |
| bldg-0005 | restaurant | 4 | 13.12 | 是 | 是 |
| bldg-0006 | teahouse | 3 | 11.35 | 是 | 是 |
| bldg-0007 | storefront | 2 | 9.07 | 否 | 否（scenic） |
| bldg-0008 | teahouse | 2 | 9.79 | 否 | 否（scenic） |
| bldg-0009 | storefront | 2 | 9.77 | 否 | 否（scenic） |
| bldg-0010 | teahouse | 3 | 9.98 | 否 | 否（scenic） |
| bldg-0011 | storefront | 3 | 8.71 | 否 | 否（scenic） |
| bldg-0012 | teahouse | 2 | 7.85 | 否 | 否（scenic） |

问题：

- 13 栋只有 7 栋经营（RIVERFRONT_BUSINESSES，historical-building-generator.ts:181），其余 6 栋是 scenic 空壳，滨河「活跃商业长度」只有一半。
- 没有 frontage 分段数据：无法计算 totalRiverfrontLength / occupiedFrontageLength / activeCommercialLength / continuityRatio / gapCount。
- 2–4 层的层数来自 rng 区间（桥头 [3,4]、其余 [2,3]），不是按「酒楼—茶楼—大型商铺」节奏排布；也没有楼层用途（一层店面/二层雅座/三层临河雅间）。
- 桥头 4 栋虽高，但院落/挑台/檐廊全无，立面上看不出「三层酒楼」。

## 7. 三张网络与入口实测

| 网络 | 节点 | 边 | 明细 |
| --- | --- | --- | --- |
| Walk | 282 | 312 | street 105 / alley 40 / riverside 39 / plaza 7 / dock-connector 15 / entrance-connector 69 / courtyard 35 / bridge 2 |
| Transport | 200 | 230 | 37 个装卸区（loadingZones） |
| Waterway | 52 | 51 | 15 个泊位，bridgeApproaches 4 |

- 入口 63 个：main 40 / service 5 / residential 18，结构为 id、buildingId、position、direction、connectedWalkNodeId、type（src/world/navigation/entrance-types.ts）。缺：宽度、组团归属、朝向角度、连接的街道节点 id。
- 院落房门不进入口清单，只体现在 courtyard 边的 walk 节点里（src/world/navigation/courtyard-path-generator.ts），因此「组团有几个门、哪个门朝街」目前无法从数据回答。
- 运输装卸区只认街道面（transport-network-generator.ts 的 SKIPPED_KINDS 仍含 courtyard），车马院、货栈后院都不产生装卸区。

## 8. 商业与居民基线

- 经济主体 33 个（37 店面里 33 个 economyEnabled），商品 39 类；启动库存 1,303 件 / 63,669 文；市面货币 500,000 文。
- 人口 100 人 / 21 户 / 就业 43 人（civic 岗位 3+2+2 未计入经济）。
- 七天实测（docs/qa/data/stage-6-1-new-world.json）：成交 1,169 / 尝试 1,624（72.0%），失败 455（28.0%），末库存 4,279 件，资金守恒。
- 与本次改造相关的事实：业务主体以 buildingId 为键，居民以 buildingId 记录住宅与工作地点，因此建筑 id 必须稳定（见第 12 节决策）。

## 9. 可复用模块

| 模块 | 复用方式 |
| --- | --- |
| CompoundMassing 数据 + 生成器 | 直接扩展为组团数据（部件/院落/入口/覆盖率） |
| compound-layout.ts 渲染器 | 按 role 分发已就绪，新角色复用 hall()/wing() |
| courtyard-path-generator.ts | 已能读部件朝向生成院门腿，扩到院落与跨院 |
| walk-network-generator.ts（:290） | 入口连接逻辑可复用，新增组团入口类型 |
| transport-network-generator.ts | 装卸区生成可扩展到车马院 |
| HistoricalArchetype 规则表 | 三种宅邸/官署/学堂/寺庙尺寸放进同一张表 |
| 经济 Business 系统 | 不重写，只增加楼层用途与容量字段 |
| 截图流水线（puppeteer-core + lite dev server） | 14 张验收截图直接复用 |

## 10. 需要新增或修改的模块

| 模块 | 类型 | 内容 |
| --- | --- | --- |
| src/world/types/compound-massing.ts | 改 | 院落角色、入口、内部道路、覆盖率元数据、宅邸等级 |
| src/world/historical-buildings/compound-massing-generator.ts | 改 | 三档宅邸、官署、学堂、寺庙、佛塔布局 |
| src/world/types/historical.ts | 改 | compound 元数据扩展 |
| src/world/types/index.ts | 改 | schemaVersion、世界级 compound/frontage 索引 |
| src/world/historical-buildings/pagoda-generator.ts | 新 | 独立佛塔原型（层数/收分/塔刹/塔院） |
| src/world/riverfront/frontage-generator.ts | 新 | 滨河分段、节奏、连续性指标 |
| src/data/styles/northern-song/architecture-config.ts | 改 | 宅邸三档尺寸、官署/学堂/寺庙尺寸、楼层用途 |
| src/world/navigation/entrance-*.ts | 改 | 入口宽度/归属/朝向/街道节点 |
| src/world/transport/transport-network-generator.ts | 改 | 车马院与货栈后院的装卸区 |
| src/simulation/occupations/* | 改 | official/clerk/teacher/monk/servant 等场所容量接口 |
| src/ui/** | 改 | 组团与滨河调试图层、统计面板 |
| scripts/world-audit.ts | 新 | 可复现审计（已交付） |

## 11. 空间预算（本次设计的硬约束）

地块进深上限 18.16 m；placeOnFrontage 的进深可用量 = 地块深 − setback − 0.8（historical-building-generator.ts:284-286）。地标地块 setback 1.2，因此组团进深上限 16.16 m；宽度上限 = 地块宽 − gap 0.8（27.5–31.2 m 地块 → 26.7–30.4 m，现被原型规则卡在 22–30 m）。

| 目标 | 进深需求 | 现有预算 16.16 m 是否成立 |
| --- | --- | --- |
| 小型宅邸 A（一进 + 后部附属） | 门屋 1.8 + 院 4.2 + 正房 4.2 + 后带 3.4 = 13.6 | 成立 |
| 中型宅邸 B（两进 + 厢房 + 书房/库房） | 1.9 + 3.2 + 正厅 4.4 + 中院 2.8 + 后厅 3.6 = 15.9 | 成立 |
| 大型宅邸 C（三进 + 东西跨院） | 1.9 + 3.0 + 正厅 4.4 + 中院 2.9 + 后厅 3.6 = 15.8 | 成立（跨院走横向宽度） |
| 官署（门厅—仪门—正堂—后院） | 2.2 + 2.6 + 正堂 5.0 + 后院 3.2 = 13.0 | 成立（地块 14.86） |
| 学堂（集散前院—讲堂—教舍—后院） | 2.2 + 3.4 + 讲堂 5.0 + 3.0 = 13.6 | 成立（地块 18.16） |
| 寺庙（山门—前院—主殿—后院 + 塔院） | 2.2 + 3.2 + 主殿 5.0 + 3.0 = 13.4 | 成立（地块 14.86，塔院走横向） |
| 佛塔 | 塔基 5.6×5.6，7 层 × 3.0 m + 塔刹 | 塔院 ≥ 8×8，寺庙地块宽 30.3 可用 |

结论：不需要加深街道网格，三进院子靠 3 m 级院落 + 横向跨院在 16.16 m 进深内成立；代价是院落尺度偏紧，必须在文档与验收里如实说明（第 14 节「存在风险」）。

## 12. 结构决策：适配模型（Compound 作为地块内的多建筑记录）

决策：保留 Parcel → 单个 anchor Building 的既有关系，把组团建成「一个地块内多栋建筑 + 多院落」的数据视图：

- Building.width/depth 仍表示组团外框，Building.id 仍是经济/居民/网络引用的稳定键。
- CompoundMassing 扩展为：parts（建筑，含 role/facing/floors/height/spaces）、courtyards（院落，含 role/rect/area/paved）、entrances（门，含 role/width/facing/streetNodeId）、paths（内部道路）、metadata（lotArea/buildingFootprintArea/courtyardArea/coverageRatio/openSpaceRatio）。
- 世界层增加 compounds 索引（id → parcelId → buildingId），供 UI 与校验使用。

理由：

1. 任务书允许「以现有源码和已验证的工程架构为基础调整实现方式」（第 23 节）。
2. 经济 33 主体、100 居民住宅/工作、63 入口、312 条步行边都以 buildingId/parcelId 为键；把 Parcel 重构成 Building[] 需要同时改经济、居民、网络、存档与全部阶段 3–6 测试，属于任务书明确排除的「全面重建」。
3. 现有 parts 已经是空间上独立的多栋建筑，缺的是数据语义（院落/入口/覆盖率）而不是空间重复。
4. 迁移成本：新增字段全部可选；缺失时按旧版单体渲染（compound 未定义即走单体路径），旧世界数据不需要改动。

代价与风险：任务书里 BuildingCompound.buildings: Building[] 的字面结构不会出现；本仓库以 parts 承担该角色，需在交付报告里明确写清差异（不写成「已满足全部字段」）。

## 13. 回归风险与缓解

| 风险 | 影响面 | 缓解 |
| --- | --- | --- |
| 地标建筑外框尺寸变化 | 地块覆盖率断言（compound-massing.test.ts 断言 >0.55）、庭院寻路节点、步行网边数、经济主体数量 | 先加「外框尺寸 + 部件集合」不变量测试，再改尺寸；网络数字写进测试而非文档 |
| 滨河层数/宽度变化 | 37 店面、33 经营主体、经济 7 天基线 | 保持店面数量与经营数量不变，只重排层数与 frontage 类型 |
| 新增部件角色 | 渲染批次（8 个）、寻路 DOOR_ROLES、部件不重叠断言 | 角色→批次映射集中在 placePart；新角色必须有门与可通行性测试 |
| 新增入口字段 | 63 入口、312 边、69 条 entrance-connector | 字段可选，先补数据再改生成逻辑 |
| 世界统计变化 | 文档与 README 的硬编码数字 | 所有数字改由 scripts/world-audit.ts 生成，文档引用 JSON |
| 截图基线 | 视觉验收 | 以 docs/screenshots/stage-6-5-landmark-rooms/before/ 为改造前基线 |

## 14. Sprint 覆盖度（截至本审计）

| Sprint | 内容 | 状态 |
| --- | --- | --- |
| 0 | 审计与基线 | 已完成（本文档 + world-audit.json + before 截图） |
| 1 | 组团基础：massing 数据、渲染吃数据、庭院寻路 | 部分完成（缺院落角色/入口清单/内部道路/覆盖率元数据） |
| 2 | 三种宅邸 | 未开始（现有三座同构，各 15 部件） |
| 3 | 官署/学堂/寺庙/佛塔 | 未开始（现有 12/10/9 部件，缺完整空间程序与独立佛塔原型） |
| 4 | 滨河界面 | 未开始（几何连续但无分段数据、6 栋 scenic、无指标） |
| 5 | 交通/商业/居民适配 | 未开始（入口无宽度、车马院无装卸区、无楼层用途与容量） |
| 6 | UI/优化/验收 | 未开始（无组团图层、无统计面板、无 14 张验收截图） |

## 15. 未查项

- 未测极端种子（seed 变化时地标是否总能拿到 ≥16 m 进深地块）；Sprint 1 会加多 seed 断言。
- 未测 3–4 层河房在 7.88 m 进深下的楼层净高是否满足任务书「真实楼层结构」（渲染层每层 3.0 m，见 TIMBER_SYSTEM.floorHeight，src/data/styles/northern-song/architecture-config.ts:122，尚缺楼层用途数据）。
- 未测观演距离下的佛塔遮挡（需要 Sprint 3 的可视性检查）。
- 未测新增部件对 8 个 GeoBatch 三角面数与帧率的影响（Sprint 6 统一测）。
