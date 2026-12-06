# AGENTS.md — Little Town 3D 开发规范

## 项目定位

基于 Three.js 的三维城市生活模拟系统。目标：构建拥有完整城市环境、居民行为、家庭关系、交通系统的实时动态小镇。

## 当前阶段

Phase 1 已完成（工程骨架、确定性随机、城市时钟、3D 场景骨架、HUD、单元测试）。
Phase 2 已完成（程序化城市构建：坐标系统、道路网格、街区/地块划分、功能分区、建筑生成、绿化与街道设施、Three.js 渲染层、建筑点击交互、UI 控制台、完整测试与文档）。
Phase 2.5 已完成（北宋汴京风貌重构：汴河与码头、编木拱虹桥、历史街巷分级、12 类宋代建筑（8 类街屋 + 4 类地标）与 4 种屋顶、沿河连续商业排屋与桥头 3–4 层楼店、店铺与街市道具、历史风格渲染、风格切换 UI、文档与验收）。现代小镇风格保持可用。
Phase 3 已完成（城市时间引擎、居民与家庭、职业与经营场所、每日日程、模拟运行时与快照、居民交互控制台、验收文档）。
Phase 4 已完成（步行网络与建筑入口、A\* 寻路与路径缓存、出行调度、行人移动与避让、InstancedMesh 人物渲染与动画、点击选中 / 镜头跟随 / 路线可视化 / 调试图层、验收文档）。
Phase 5 已完成（陆路运输网络、七类车辆、航道与六类船、虹桥净空与桅杆、码头泊位、物流状态机、交通统计、验收文档）。
Phase 6 已完成（商品目录、库存与批次、账户与账本、商业主体与营业状态、定价与交易、生产、采购与外部河运货源、居民需求与消费、十块经营面板与七个经济图层、验收文档）。
Phase 6.5 已交付（Sprint 0–6：组团数据模型、三档宅邸、官署/学堂/寺庙与佛塔、滨河逐层界面与 frontage 指标、入口与场所容量/学童上学/车马装卸区/河道净空适配、组团与临河调试图层/统计面板/单一拾取代理/14 张验收截图与三份报告）。
Phase 7 已交付（Sprint 0–8；Sprint 0 交付：现状审计与性能基线 `docs/stage-7/current-state-audit.md`、帧统计探针 `render/perf/`；Sprint 1 已交付：360×300 城市与 1,200 人入口 `world/city-scale.ts`、面积容量模型与多户住宅 `simulation/households/`；Sprint 2 已交付：岗位随城市规模扩张、`simulation/activities/`（有座位的具体场所 + 出发抖动 + 空闲规划延后）、`docs/stage-7/population-design.md`；Sprint 3 已交付：`simulation/social/`（五类关系、45 / 180 分钟冷却、聚坐与同僚）、`schedules/family-outings.ts`（整窗合家外出 39 场）；Sprint 4 已交付：`simulation/pedestrians/update-config.ts`（近 70 m / 中 180 m 三带，0.2 / 0.5 / 1 分钟刷新）、折线游标、整数键空间网格、按朝向分类的避让；Sprint 5 已交付：`render/crowd-bench/` 三种提交方式（9 部件 InstancedMesh / 合并几何 + 顶点着色器 / 2 三角 impostor）与 12 格实测 `docs/stage-7/crowd-rendering-benchmark.md`；Sprint 6 已交付：`render/people/pedestrian-lod.ts`（近 45 / 中 110 / 远 260 / 上限 420 四级）、`pedestrian-poses.ts`（15 个动作 + 0.35 s 交叉淡入）、`pedestrian-far.ts`（60 三角剪影 + 2 三角卡片，15 / 8 Hz 降频）、近景实例紧凑化（三角形 858k → 265k）；Sprint 7 已交付：`simulation/pedestrians/crowd-stats.ts`（十一项人群计数全部由相位、步行动态与社交现算）、`ui/city/CityLifePanel.tsx`（人群 / 座位 / 职业 / 聚集点 / 性能四格 / 热力图开关）、七字段检索与详情补充（当前互动 / 位置 / 剩余路程 / 街区地块）、`render/people/CrowdHeatmap.tsx`（10 m 格、512 实例、0.5 s 重建）；Sprint 8 已交付：`?population=` 三档人口与 `?pause=1` 时钟冻结、`simulation/runtime/simulation-save.ts` 确定性重放存档（配方 + 时钟、14 天上限）、座位账本泄漏修复（`sync` 提到早退之前）、七天连续运行与 15 张验收截图 `docs/stage-7/screenshots/`、四份交付报告；`docs/stage-7/implementation-report.md` 记录每个 Sprint；目标 1000–1500 名居民与动态社会行为已达成 1,200 默认 / 1,500 压力）。
Phase 8 已交付（Sprint 0–9 + V2.0 场地美化与昼夜光照 + V2.16 五区界面；Sprint 0 已交付：现状审计与基线 `docs/stage-8/current-state-audit.md`、改造前截图 `docs/stage-8/baseline/`；Sprint 1 已交付：`simulation/calendar/`（方形游戏历 12×30=360 日、四季各 90 日、24 节令每 15 日、13 条节庆目录含元宵与除夕跨午夜）、快照 `calendar` 与时间条读数、`?day=N` 与绝对起点 `startTotalMinutes`，设计见 `docs/stage-8/calendar-and-season-design.md`；Sprint 2 已交付：`simulation/weather/`（七态天气、季节权重与转移、seed 确定性时间线、`?weather=` 钉住）、行人雨天推迟露天闲暇与降步速、购物走近权重、`render/environment/WeatherRig.tsx` 的天空/雾/光/雨幕/湿地，报告见 `docs/stage-8/weather-system-report.md`；Sprint 3 已交付：`simulation/events/`（九类事件定义、13 个生命周期状态、场地与时间窗冲突检查、min(申请, 场地) 容量、天气策略 ignore/postpone/cancel/indoor-only、历史与幂等 tick）、引擎 `attachEventSource` 与快照 `events`、三条日常公共活动目录，设计见 `docs/stage-8/event-system-design.md`；Sprint 4 已交付：`simulation/events/festival-events.ts`（13 条节庆翻成事件定义，场地种类 / 容量 / 天气策略一张规格表）、`festival-scheduler.ts`（提前 1 天订场、8 天视野、被拒每分钟重试，挂在引擎上替掉裸管理器）、`water-event-route.ts`（stage7 得 360.2 m 赛道 / 三条泳道 / 23 个观众码头，venue id `water:race-course`）、`boats` 的 `cruise` 与 `returnToHome`（真船沿泳道跑，载货与跨桥拒赛），目录与史料边界见 `docs/stage-8/festival-catalog.md`；Sprint 5 已交付：`simulation/events/stall-layout.ts`（真实街道与绿地上的摊位槽位，桥面与窄街拒绝，避建筑 / 河廊 / 桥体）、`stall-system.ts`（从 `economy.inventories` 挑真实商户与商品、事件生命周期跟随、幂等）、`render/events/MarketStalls.tsx`（1 个 InstancedMesh；多货箱与棚、柜、柱同批），见 `docs/stage-8/market-and-stalls.md`；Sprint 6 已交付：`simulation/events/event-participation.ts`（三道上限取最小、权重抽签、同户同组、6 波进场）、`event-crowd.ts`（邀请与散场、到场 / 离开 / 角色计数、散场失败三次后放弃）、`water-event-director.ts`（3 道 6 艘空船、最近端掉头、闭幕后返航）、`PedestrianSystem` 的 eventTrip 通道与 `planMetrics().eventTrips`，见 `docs/stage-8/participation-and-crowd.md`；Sprint 7 已交付：`simulation/events/stall-trade.ts`（到场即成交，走 `TransactionEngine.purchase`，货架与库存各减一件，`transactionId` 含分钟号防重）、`festival-demand.ts`（市集期间 `walkFactor 0.8` + 每户 `intentBonus 1`，只改去哪买与能办几件）、`simulation/ecology/`（最挤公共场所 ≥ 45 人与断货 ≥ 4 家两种触发，冷却 240 / 每日 4 / 并发 2，被拒不冷却）、购物 `hasOpenIntentFor` 与 `EventCrowd.busy`，见 `docs/stage-8/commerce-and-ecology.md`；Sprint 8 已交付：`render/events/event-decorations.ts`（纯函数装饰计划：灯笼事件判定、每摊一灯两柱一幡、演出台 6×3.6 m、上限 96/24/12/4、按 id 排序确定性）、`render/events/EventDecorations.tsx`（4 个 InstancedMesh，0.5 s 刷新，灯笼自发光不点光，卸载 dispose）、`ui/events/`（城市日历 / 城市事件 / 生态监控 / `?debug=1` 调试台，纯函数模型可单测）、`WeatherRig` 的季节三表（天空乘数 / 日光色 / 环境光色）、`CityEventManager.attendance` 读 `EventCrowd.attendingByEvent`（面板参与人数是量出来的），见 `docs/stage-8/visuals-and-ui.md`；Sprint 9 已交付：综合验收（七天连续 10,080 分钟 / 13.35 ms 每模拟分钟 / 资金守恒 500,000、30 天历史 31 条；三档人口 1,000 / 1,200 / 1,500 人 8.76 / 10.73 / 12.86 ms 每分钟；同日并发四场接受三场、峰值 5 场同活 / 49 人到场 / 10.01 ms 每分钟；18 张验收图与 `docs/stage-8/architecture-design.md`、`urban-ecology-report.md`、`performance-report.md`、`test-report.md`、`visual-acceptance-report.md`）；V2.16 已交付：五区界面（顶栏七枚读数、左侧九节导航、右侧 Inspector、底部时钟 + 24 h 事件轨道 + SEED/重新生成）、`ui/shell/` 三模式（沉浸 / 管理 / 分析）与四档响应式（1920 / 1600 / 1366 图标栏 / 1280 抽屉）、场景浮动事件标签与建筑点选回栏，见 `docs/stage-8/ui-redesign.md`）。

- Stage 8.1 评审跟进（2026-11-23）：城市品牌按风格显示「北宋汴京」；元宵灯彩改成 5 个实例部件（灯身 / 灯盖 / 吊绳 / 流苏 / 绳串）并新增店铺窗光；端午新增独立龙舟资产（六艘参赛船、13 块龙头、龙尾、两舷朱漆带、八名桨手共享同一划桨相位），全部走 `InstancedMesh` 且不发点光。第二批已落地：雨天积水 / 檐口滴水 / 行人伞（`render/environment/rain-details.ts`，seed 确定性布点）、行人逐人视锥剔除（`pedestrian-batches.ts` 实例级测锥 + `setRain` 伞批），缺货→补货闭环修好（同堆场就地交付，不再建 `source === destination` 的运输任务），见 `docs/stage-8/review-followup.md`。第三批已落地：街屋柱础 / 店面石阶 / 窗棂（`TraditionalBuildingRenderer.tsx`，全部走既有 `GeoBatch`）、铺装加密（16 m 板 + 1.6 m 缝、上限 420）与路沿排水沟（`gutter` preset），并修正铺装高度（0.02 → 0.055，原来整片埋在人行道下）。第四批已落地：灯笼光晕（程序化径向渐变贴图 + 单个加法混合 `InstancedMesh`，亮度按 `1 - daylightFactor` 变化，**不做全屏 Bloom**）与寺院门前陈设（香炉 + 两通石碑，按建筑入口法线摆放）；第五批已落地：宅邸前庭的假山（新道具 `rockery`）与花坛、码头堆场的木箱与木桶货排（沿长边每 6 m 两侧各一件），均按建筑入口法线避让建筑本体与车行道。第六批已落地：檐口瓦当与滴水瓦（每 0.42 m 一枚、六棱短柱，`mergeParts()` 合批进 ridge 批次）、店面槛框与半开板门、实墙门扇立框与门前石阶、滨河亲水台阶（新道具 `water-stairs`，每条滨河步道一组、上限 6 组，直接入计划绕过障碍场）。第七批已落地：岸灯与河面倒影（`world/venues/water-reflections.ts` 选岸灯并算法线落点，`VenueDressing.tsx` 用 1 个加法混合 `InstancedMesh` 画贴水光带，夜色门控；岸灯在 `lights` 上限 64 时优先占位）。第八批已落地：匾额金边与托木、挑出式竖招（`frontageWidth ≥ 3.2`）、幌子横杆（`ShopfrontRenderer.tsx` 新增一个 `trim` 批次，只多 1 个 draw call），以及屋脊两端脊头 / 翘尖与悬山博风板（并进 `ridge` 批次）。第九批：寺院塔院的塔与回廊早在 6.5 就存在（`pagodaFrom` / `pagodaTower`），本批只补两张验收图并纠正记录（仍无独立配殿与僧房）。第十批已落地：城市记忆面板（`ui/save/SavePanel.tsx`）把既有 `simulation-save` 接到界面——导出配方 + 时钟的 JSON、载入时按配方重建并在存档分钟暂停、`replayTo` 分块重放；`SimulationClock.startMinuteOfDay` 与 `pendingRestore` 是这条链的两处新增。第十一批已落地：P2 界面细则——统计与正文小字放大 1–2 px、商铺名录改成搜索 + 状态 chip + 按业态折叠（`ui/economy/business-list-model.ts` 三个纯函数）、live 事件卡按 `LIVE_RANK` 排序并加 `is-live` 强调、场景标签按「人数 / 距离」加权并丢弃 320 m 以外。第十二批已落地：营业口径统一——「商铺经营」改读经济层在岗状态并新增 `preparing` / `out_of_stock` 圆点，挂牌时间只作括注。第十三批已落地：匾额文字贴图——店名进一张 1024² 图集（`render/shopfronts/plaque-atlas.ts`），每块匾一枚带切片 UV 的四边形（`plaque` 批次，仍只多 1 个 draw call），招牌从「只有木色板面 + 金边」变成「深漆底、退金字」。

- Stage 9 第一阶段（2026-11-24，工作树未提交）：时间内核从「方历 12×30=360 日」换成真实公历 + 真实农历 + 天文节气。新增 `simulation/almanac/`（`gregorian` / `lunar` / `lunar-astronomical` / `solar-terms` / `sun-times` / `bianjing-almanac`，纯计算、无 React、无 three）；`simulation/calendar/` 保留「日序号 ↔ 公历 ↔ 农历 ↔ 节气 ↔ 节庆」的换算层，`CityCalendarDate` 增 `gregorian` / `lunar` / `seasonLength`，季节改由立春 / 立夏 / 立秋 / 立冬四个节气夹出，不再有 `DAYS_PER_YEAR` / `DAYS_PER_SEASON`。时钟支持「时序回溯」（historical，可跳日）与「随今时而行」（realtime，跟电脑时钟）两种行止，时区可选汴京 UTC+8 或电脑本地；存档升到 v2 并必须带 `clock`（旧 v1 存档解析后补默认锚点 1101-02-04 / UTC+8）。界面侧新增双行历书看板 `ui/almanac/`（上行透明=时辰双名 + 日出日落 + 天气，下行淡纸=公历 + 农历 + 节气卡）、「时序回溯」面板 `ui/time/TimeTravelPanel.tsx`（时钟条右端的「时序 / 今时」chip 打开）。测试：`tests/almanac/` 四份（含 1900–2100 历表与天文重建的对账）、`tests/ui/almanac-board.test.ts`。

- Stage 9 第二阶段（2026-11-24）：按《整体提升1.2》§12 落地五件——①底部纸底交还画布：`.app-bottom` 透明，纸底只留在看板下行与展开层，沉浸模式不再铺深色纸；②看板首行给出全天唯一一枚精确时刻（`卯时 清宁·沐晞 06:00`）；③新增 `ui/almanac/ShichenAxis.tsx` 十二时辰进度轴（12 段边界全部来自 `ui/time/shichen.ts`，日出日落画虚线，拖动 / 点段 / ←→ 改时刻，`role="slider"`；折叠态与 ≤1100px 不渲染）；④二十四节气盘 `SolarTermWheel` 进展开层 `.bottom-body__side`（入参改成 `daysIntoTerm`，`0` 才是「今日交节」）；⑤对象锚定透明卡片 `ui/shell/ObjectInfoCard.tsx` + `render/selection/SelectionAnchorProjector.tsx` 取代右侧 Inspector 常驻栏：点选只出小卡与左情境条，`展开详情` 才开 `aside.app-inspector.is-detail`（430px、role=dialog、Esc 先关详情），`RightOverlayPanel` 与 `ui-shell-store` 的右栏字段一并删除。顶栏「时」chip 与「面板」按钮随之删除。验收：`tsc -b` 0 错、`vitest run` 187 文件 / 1,213 例全绿、1600 / 1366 / 1024 三档无横向溢出、离线单文件（3,905,371 B）折叠 112 px / 展开 376 px 均正常。

- Stage 9 专项整改（2026-11-25）：`render/traditional-buildings/facade-structure.ts` 纯函数负责门窗洞口周围墙段与柱位规划；侧窗与后窗留出墙洞，临街柱位和柱础避让门洞。`ui/shell/ui-shell-store.ts` 增加左导航未锁定的悬停开合状态，桌面左缘触发、离开 420 ms 收起，点击可锁定；触屏保留点击操作。对象情境卡片标题升至 18 px，事实文字升至 14 px；面板字号改由 `--type-panel-title` / `--type-body` / `--type-label` 统一设定。`stage82-shell.css` 删除一组已被最终样式整体覆盖的旧壳体背景块。完整验收数据见 `docs/stage-9/remediation-audit.md`。

## 技术栈

- React 18 + TypeScript 5（strict mode）
- Vite 5
- Three.js r180+ / React Three Fiber / Drei
- Zustand（UI 状态）
- Vitest（单元测试）

## 目录结构

```text
src/
├── app/            App.tsx 三段式布局；不做业务堆叠
├── core/           纯逻辑：types / math / random / events
├── simulation/     模拟：clock / almanac / calendar / weather / events / residents / households / occupations / schedules / runtime / navigation / resident-travel / pedestrians / vehicle-navigation / vehicles / boats / bridge-navigation / ports / logistics / traffic（无 React、无 three）
├── data/styles/    风格配置包：northern-song（street / river / architecture / commerce / material / props）
├── world/          城市数据：现代生成器 + 汴京生成器（river / bridges / historical-* / commerce / historical-props / navigation / transport / waterway / vehicles / boats / ports）
├── render/         Three.js：现代渲染器 + 汴京渲染器（bridges / traditional-buildings：立面洞口与柱位纯规则 / shopfronts / historical-props / people / vehicles / boats / logistics / ports / traffic-effects / economy）
├── ui/             React UI：panels（居民 8 + 交通 6）/ controls（跟随、图层、交通场景）/ stores（居民、行人、交通）/ almanac（历书看板）/ time（时辰与「时序回溯」）/ 控制面板与建筑信息面板
├── styles/         全局 CSS
└── main.tsx
```

## 模块依赖约束（最重要）

以下规则**必须**遵守，违反视为架构破坏：

1. **Core 不依赖 UI / Render / DOM**。core 目录下禁止 import React / three / window / document。Core 必须能在 Node 环境中独立运行。
2. **Simulation 不依赖 Render**。simulation 目录下禁止 import three / @react-three。Simulation 输出数据，由 render 消费。
3. **World / data 不依赖 Render**。`world/` 与 `data/` 禁止 import three / React / DOM；只产出可 JSON 序列化的业务数据，禁止把 Mesh / Material / Texture 写进数据。
4. **Render 不做业务决策**。Render 只读取 Simulation / World 的输出，不修改模拟状态。
5. **UI 不管理每帧实体坐标**。Zustand 只存界面状态（选中、暂停、面板开关、图层、机位、当前风格）。居民位置等高频数据由 render 层通过 useFrame 从模拟系统直接读取，不进 React 状态。
6. **App 不堆业务**。App.tsx 只做顶层布局和系统挂载。业务逻辑按归属拆到各层。

## TypeScript 编码规范

- 启用 `strict`、`noUnusedLocals`、`noUnusedParameters`。
- 优先用 `type` 表示联合/函数类型，`interface` 表示对象结构。
- 禁止用 `any` 规避类型；必要时用 `unknown` + 类型守卫。
- 导出函数用显式返回类型标注。
- 文件名：组件用 `PascalCase.tsx`，其他用 `kebab-case.ts` 或 `index.ts`。

## Three.js 开发规范

- 优先用 R3F 声明式写法；必要时用 `useThree` 拿到原始 three 对象。
- `useFrame` 中避免创建新对象；复用 Vector3 / Matrix4 等临时对象。
- 大量同类实体必须合批：同一材质的构件合并为一份 BufferGeometry（见 `render/shared/geo-batch.ts`）或使用 InstancedMesh；禁止一实一 mesh。
- 组件卸载时由 R3F 自动 dispose；手动创建的 geometry / material / texture 必须在 cleanup 中 dispose。
- 贴图已带颜色时，材质 `color` 必须为 `#ffffff`，否则 sRGB 两次相乘会把表面压成近黑（阶段 2.5 踩过的坑）。

## 测试要求

- 所有 `core/` 和 `simulation/` 模块必须有 Vitest 单元测试。
- 生成器必须覆盖：确定性（同 seed 同结果）、JSON 可序列化、无 NaN、引用完整性、空间合法性（不落水 / 不出界 / 不压路）。
- 测试文件位于 `tests/<层>/<模块>.test.ts`；历史管线测试在 `tests/historical/`。
- CI 必须通过：`npm run typecheck`、`npm run test -- --run`、`npm run build`。
- 布局与视觉没有测试覆盖的部分，改动后必须抓截图对比（见 docs/qa/ 的验收记录）。

## 性能要求

- 目标 60 FPS @ 1080p（桌面），支持 1000+ 居民同屏。
- Draw call 预算：单帧 < 500。
- 三角形预算：单帧 < 2M；单栋增量 —— 街屋 ≤ +20%（以同页同 seed 的改前实测为基线），组团地标 ≤ +3,000 tris（跨度线性涨，不适用百分比口径）。椽/檩/博风落地后的实测：街屋 +7.0…+17.2%、yamen +2,376。
- 禁止每帧 GC 分配；模拟循环中禁止新建临时对象。

## 代码修改约束

- 不允许为了通过测试而修改架构约束。
- 不允许提前实现超出当前阶段的功能（详见任务书「本次明确不开发的内容」章节）。
- 新增模块必须在 AGENTS.md 中登记职责。
- 修改 `core/` 或 `simulation/` 的公开接口必须更新测试。
- 修改既有公开接口（`TownConfig`、`TownWorld`、`RoadEdge`、`Building`）必须向后兼容：新字段一律可选，现代管线行为不得改变。

## world 模块职责

现代管线（Phase 2）：

- `world/coordinates/`：世界坐标系（Y-up 米制，原点居中）+ 几何工具（面积/质心/内点/边界）。
- `world/types/`：ZoneType/RoadType/BuildingType 与全部世界实体接口；`historical.ts` 为阶段 2.5 扩展。
- `world/config.ts`：TownConfig 与 DEFAULT_TOWN_CONFIG，所有生成参数唯一来源（含可选 `stylePreset`）。
- `world/roads.ts`：Manhattan 网格道路生成（节点/边/端点）。
- `world/blocks.ts`：由路网划分街区，向内缩进路宽+人行道。
- `world/parcels.ts`：街区递归二分为地块（target/min 面积约束）。
- `world/zoning.ts`：按 centrality 分配 6 类功能区。
- `world/buildings.ts`：按分区+面积+RNG 生成 8 类建筑。
- `world/landscape.ts`：公园/行道树/路灯/长椅等设施。
- `world/generation.ts`：generateTown 管线入口；首行按 `stylePreset` 分派到汴京管线。
- `world/validation.ts`：世界数据校验（引用完整性/边界/有限性）。

汴京管线（Phase 2.5）：

- `world/river/`：河道中心线生成、河道几何查询（走廊/断面/距离）、河岸与码头、河道校验。
- `world/bridges/`：编木拱桥与平桥生成（跨度/拱高随河宽自适应）、桥梁校验（无中央桥墩、桥面接两岸、通航净空）。
- `world/historical-streets/`：街网布局（5 类街 + 抖动）、历史道路、街区、临街地块切条；河岸前排单独切 8.8 m 深条带。
- `world/historical-buildings/`：12 类宋代原型选型与参数化体量生成（8 类街屋 + 四合院 / 衙门 / 学堂 / 寺庙四类地标）；Pass R 先建河岸商业排屋（桥头 3–4 层酒楼/茶坊，前 7 栋进入经济层）。
- `world/city-scale.ts`（阶段 7）：两座城市的口径——`stage6` 240×200 回归基线、`stage7` 360×300 交付城市（含 `HousingConfig`）；`cityConfig` 是唯一入口，`DEFAULT_TOWN_CONFIG` 不变。
- `world/venues/`（阶段 8 V2.0）：场地装束的纯数据与纯计划。滨河亲水台阶是唯一直接 `props.push` 的道具：它必须站在河岸半宽 + 0.45 m 处，而 `ObstacleField` 会以河道为由拒绝一切正常道具；上限 6 组。`venue-classify.ts` 把世界读成 12 类场地（街道按 `streetClass`、建筑按 `historical.archetype`、每码头、每桥两端、每非 median 绿地），`venue-profiles.ts` 给每类一份 `VenueStyleProfile`（铺装 / 植被 / 家具 / 灯型四个 preset + 两个密度 + 三个许可位），`venue-dressing.ts` 的 `planVenueDressing(world, opts)` 用 `seededRandom(seed:venue:<id>)` 输出铺装块、家具植被与灯位。**铺装是 4 cm 的板，不写导航图；车道上不放家具（`ObstacleField` 的 roads 表）；铺装检查中心 + 四角，不检查整块外接圆**。街道板按 16 m + 1.6 m 缝铺、上限 420 块，两侧车行道内缘另铺 `gutter` 深色沟槽；铺装抬到 y = 0.055，必须高于 `RoadRenderer` 的人行道（0.04），否则整批板子会被人行道盖住——这是 V2.0 截图里「灰带其实是人行道」的原因。`water-reflections.ts` 的 `planWaterReflections(lights, river)` 只收离中心线 `half − 0.5` 到 `half + 7` 的灯，光带从灯位朝河道推；**岸灯必须走 `bankLights`、在循环结束后按 `maxLights − bankLights.length` 收边再追加**，否则 1,200 人世界的 64 盏上限会把岸灯全部挤掉，倒影归零。
- `world/riverfront/`（阶段 6.5）：`FrontagePlan` 临河界面分段与指标（可用/占用/活跃/开敞/断口/接缝 + 连续性）、`floorUsesFor` 逐层用途；`TownWorld.frontage` 与 `HistoricalBuildingData.{floorUses, galleryDepth}` 由此写入，纯数据。
- `world/historical-buildings/compound-*`（阶段 6.5）：`CompoundMassing` 是组团唯一真值（院墙/院墙尺寸/部件/院落/入口/内部道路/场所/元数据/塔），`compound-geometry.ts` 出几何，渲染与寻路都只读它。
- `world/commerce/`：店铺（牌匾/幌子/摊棚）生成。
- `world/historical-props/`：街道与公园道具布置。
- `world/historical-generation/`：`generateBianjingTown` 总装。

world 层禁止 import three / React / DOM，保证可在 Node 运行与测试。

## simulation 模块职责（Phase 3）

- `simulation/almanac/`（Stage 9）：历法内核，纯计算、无 React / three / DOM。`almanac-types.ts` 是**冻结契约**（`AlmanacSnapshot` / `AlmanacSettings` / `ClockSettings` / `GregorianDate` / `LunarDate` / `SolarTermMoment` / `SunTimes` / `LUNAR_RANGE` / `DEFAULT_ALMANAC_ANCHOR = 1101-02-04` / `BIANJING_*`），改字段等于改三方接口，必须先改三方。`gregorian.ts` 用整数日算法（`dayNumber` / `gregorianFromDayNumber` / `addDays` / `weekdayOf` / `minuteForGregorian` / `gregorianFromMinute` / `ganzhiYear` / `zodiacOf`），不依赖 `Date`（本地时区会把 1101 算歪）。`lunar.ts` 两条互不混用的路：1900–2100 读 `lunarInfo` 历表（表索引用独立的 `TABLE_FIRST_YEAR = 1900`，**不要改成 `LUNAR_RANGE.firstYear`**，否则 201 项整体错位），1101–1899 走 `lunar-astronomical.ts`（Meeus 49.1 定朔 + 视黄经中气置闰，未加 ΔT，误差 ±1 天）。`solar-terms.ts` 是 15° 等分 + 牛顿迭代，`sun-times.ts` 是 NOAA 简化式（几何地平，无蒙气差）。`LUNAR_RANGE` 之外 `lunarFor` 返回 `available: false` + 固定 `reason`，UI 必须原样显示，**禁止借别的年份补猜**（日历面板与看板必须同时说「不可用」）。
- `simulation/calendar/`（Stage 9 重写）：日序号 ↔ 公历 ↔ 农历 ↔ 节气 ↔ 节庆的换算层，日期一律由 `totalMinutes` 派生，不另存状态。`CityCalendarDate` 现含 `gregorian` / `lunar` / `term` / `seasonLength`，`month` / `day` 在农历可用时是**农历**月日；季节由立春 / 立夏 / 立秋 / 立冬四个节气夹出（`seasonWindow`），`seasonDay` 从节气当日算 1，`daysLeftInSeason = seasonLength - seasonDay`。`solSolarTerm` 只在节气当日给值，`solarTermBeginsOn` 逐日判断节气起始。节庆（`festival-catalog.ts`，13 条）按节气或农历月日定日：`festivalDateInYear` 是唯一换算入口，**禁止在别处写「第 N 天」或 `(month-1)*30+(day-1)` 这类旧方历算式**；旧常量 `DAYS_PER_YEAR` / `DAYS_PER_SEASON` / `DAYS_PER_MONTH` / `MONTHS_PER_SEASON` 已删除，`MINUTES_PER_DAY = 1440` 仍在 `calendar-types.ts`。禁止在这里 import three / React / DOM。
- `simulation/weather/`（阶段 8）：`weather-types.ts`（七种 `WeatherType`、每种的最短/最长时长、温度偏移、风力、强度、四季权重与转移表）、`climate.ts`（连续年曲线 + 昼夜温差 + 空气/地面/水温 + `snowCoverage` / `snowDepth` / `iceCoverage` / `iceShoreCoverage` / `iceCenterCoverage` / `surfaceWetness` + `surfaces`；双冰账本按 0.34 岸 / 0.66 河心面积加权，岸冰先冻、河心后封，回暖时河心先融；纯状态机，无 React / three）、`surface-snow.ts`（六类表面 `roof-sun/roof-shade/road/courtyard/bridge/canopy` 各自的 coverage/depth/age/compaction/wetness/temperature/lastSnowMinute；按表面温度、日照、雨、风、坡度与材质融化，有雪表面温度上限 0.6°C，禁止 72h 硬切加速/归零）、`weather-timeline.ts`（`WeatherTimeline.stateAt(totalMinutes)` 二分查段、`climateFor(totalMinutes)` 从近 7 天预热并按 10 分钟增量积分、`snapshotAt` 合并气候字段并带剩余分钟、`segments()` 返回**拷贝**，否则遍历时查段尾会不断追加新段）、`weather-effects.ts`（户外吸引力 / 步速 / 遮蔽 / 走近买权重 / 能见度与 `waitsOutWeather`）。天气一律由 seed + 起点分钟决定，不写存档字段；渲染侧只允许读 `engine.weather`。禁止在这里 import three / React / DOM。
- `simulation/events/`（阶段 8）：事件层。`event-types.ts` 定义九类 `CityEventCategory`、13 个状态（含 `paused` / `postponed`）、`CityEventDefinition`、`CityEvent`、`EventHistoryEntry` 与 `CityEventSnapshot`；`event-registry.ts` 只做数据校验与查表，节庆定义不得写成巨型 switch；`event-manager.ts` 负责排期（同 `venueId` 时间窗相交即 `venue-conflict`）、容量（min(申请量, 场地容量)，不足返回 `venue-too-small`）、天气闸门（`outdoorAppeal < 0.5` 时 postpone 120 分钟最多 2 次，或 cancel / indoor-only 减半）、生命周期推进（`tick` 只前进、历史只写一次）与快照；`event-catalog.ts` 是日常公共活动数据；`festival-events.ts` 把日历节庆翻成定义（一张 `SPECS` 表定场地种类、申请容量、天气策略与标签，禁止在管理器里认具体节庆）；`festival-scheduler.ts` 从日历取发生项、提前一天订场、被拒下一分钟重试，作为 `CityEventSource` 挂在引擎上；`water-event-route.ts` 从真实航道挑无桥赛段并切泳道（`WATER_EVENT_VENUE_ID = "water:race-course"`）；`stall-layout.ts` 的 `planStallLayout` 是纯函数，街道只放 10 / 11 m 主街（路缘 1 m + 摊深 1.5 m + 中间 3 m 步行面），桥面与窄街回 `unknown-venue` / `narrow-street`，绿地按网格由中心外扩；`stall-system.ts` 的 `MarketStallSystem` 一家商户一摊、只读 `economy.inventories` 的可用量（普通货上架 `units = clamp(floor(可用 × 0.25), 1, 24)`，featured 节令货提交现有库存、单摊最多 3 种，不搬货不扣库存），`sync(events)` 幂等（存活只改 `isOpen`，结束即整批删除），真实交易与补货留给 Sprint 7；`event-participation.ts` 是纯函数式的参与决策（`attendanceCap = min(200, 场地 × 0.6, 空闲人口 × 0.28)`、权重 0.55+rand×0.9 乘年龄 / 距离 / 天气、有职责者必到不占名额、同户同组同波），禁止在这里读运行时状态；`event-crowd.ts` 的 `EventCrowd` 按事件惰性建名册，只回答 `invitationFor` / `departureFor` 并记录 arrived / left / byRole，不得自己移动居民；`water-event-director.ts` 只通过 `BoatSystem.cruise` 与 `returnToHome` 操作真船（空船才上场），不得另造动画船。`stall-trade.ts` 的 `StallTradeSystem` 是摊位收银台：到场者一票一摊、走 `TransactionEngine.purchase`、成功后货架与商户库存各减一件，`transactionId` 含分钟号，重复调用被判重；失败按缺钱 / 缺货分类，**不得直接改余额或凭空造货**。`festival-demand.ts` 是纯函数：只把「街上有市集」翻译成 `walkFactor 0.8` 与每户 `intentBonus 1`，不得改需求条数与预算。场地来自 `buildVenueIndex` 与 `LocationIndex` 的城市地点池。禁止在这里 import three / React / DOM，也不得直接改居民、库存或网格。

- `simulation/ecology/`（阶段 8）：自发事件层。`ecology-types.ts` 定义两类触发（`crowd-gathering` / `supply-shortage`）、阈值、信号与计数器；`urban-ecology.ts` 每 `scanMinutes = 5` 分钟读两个既有测量值——最挤的公共场所人数与 `economy.stockAlerts().outOfStock`——过线才通过 `CityEventManager.schedule` 预订 `street-performance`（提前 30 分钟）或 `supply-convoy`（提前 45 分钟）。护栏：冷却 240 分钟、每日 4 场、并发存活 2 场、跨午夜重置；被对方拒只记 `refused` 且不启动冷却。**禁止随机生成热闹事件、禁止在这里动居民或库存**，只产出信号与排期请求。
- `ui/almanac/`（Stage 9）：双行历书看板。`AlmanacBoard.tsx` 只吃 props（`almanac` / `weather` / `minuteOfDay` / `collapsed` / `onToggleCollapsed` / `onTermSelect`），导出的 `AlmanacBoardView` 是 hook-free 版本供测试；`shichen-alias.ts` 是十二时辰双名的唯一来源（「酉时 暮安·听晚」），`term-notes.ts` 是二十四节气物候一句话。上行不带纸底、下行是淡纸；上行文字行里的 `HH:MM` 是全天唯一一枚精确时刻（`ShichenAxis.tsx` 的时辰轴本身不画数字），日出日落仍只说时辰；**禁止 Emoji、禁止 `backdrop-filter`**。`ShichenAxis.tsx` 是十二时辰进度轴（拖动/点选/方向键改时刻，经 `onSeekMinute` 交给 shell），折叠态与 ≤1100px 不渲染它。`src/styles/stage9-board.css` 是它的唯一样式入口。
- `ui/calendar/`（Stage 8.2 / Stage 9 接线）：`SolarTermWheel.tsx` 是二十四节气盘（`currentTerm` / `season` / `daysIntoTerm` / `daysToNextTerm` / `size` clamp 300…360 / `onSeasonClick`），入参必须来自 `AlmanacSnapshot`——`daysIntoTerm === 0` 才说「今日交节」，别拿「距下一气」当交节判据；`solar-term-visuals.tsx` 是节气图形与分季分组的唯一来源。它只挂在看板展开层的 `.bottom-body__side`，折叠态不渲染；≤1100px 与折叠态同时隐藏十二时辰轴。
- `ui/time/`（Stage 9）：`shichen.ts`（十二时辰、刻、`shichenForMinute`、`momentLabelOf`）与 `TimeTravelPanel.tsx`（「时序回溯」面板：行止 / 时区 / 年月日 / 时辰，`clampDate` 把日期夹在 1101–2100 并落在真实月长上；跳日走 `useSimulationStore.travelTo`，它重建城市而不是逐分钟重放）。`src/styles/stage9-time.css` 同时管面板与时钟条右端那枚「时序 / 今时」chip。
- `simulation/clock/` 的 `ClockSettings`（`mode: historical | realtime`、`timeZone: bianjing | local`、`almanac.anchor + utcOffsetMinutes`）是唯一时间口径来源：`historical` 走累计模拟分钟，`realtime` 由墙钟换算；`resume()` 不清累加器（暂停前等了半分钟，恢复后要接上），换行止 / 换时区才清。存档 v2 必须带 `clock`，恢复时原样传回 `initializeTownSimulation`。
- `simulation/clock/`：SimulationTime（含可选 `calendar`）、CLOCK_SPEEDS（1/2/5/10/30/60）、暂停与快进、跨日事件；`startTotalMinutes` 让时钟直接开在之后的某一天（`?day=N` 走这条）。
- `simulation/residents/`：居民身份、姓名（seed 命名空间 `:resident-name`）、lifeStage 阈值、注册表。
- `simulation/households/`：家庭生成（SIZE_TABLE 权重）、住宅容量 `deriveHousingCapacity`（两条管线唯一的住宅真值；传 `HousingPlan` 时按楼面面积与 `DWELLING_SHARE` 计算多户容量（房间数按 `AVERAGE_HOUSEHOLD = 5` 估算），不传保持阶段 6 的一栋一户）。
- `simulation/occupations/`：职业定义、岗位生成、按工作点分组的轮次分配、`alignOpeningHours` 由排班反推营业时间。
- `simulation/schedules/`：13 个日程模板、地点槽位解析（含 `school` / `temple` 与 `studying` 活动）、香客到访改写（独立 seed 命名空间）、合家外出改写（`family-outings.ts`：整窗都在家闲暇的成员才成行，只改 activity 与 location，不动时段边界）、日程校验（重叠/空洞/越界/活动-地点/营业时间）。
- `simulation/activities/`（阶段 7）：把日程块变成「有座位的具体场所」。`VenueOccupancy` 记录每家茶坊 / 酒楼 / 寺庙的实时座位（容量来自 `simulation/venues/` 的 `VenueCapacity.guests`），`ActivityDirector` 以 `seed:venue:<resident>:<entry>` 的哈希起点在同类场所中选座、出发时才占座、换块即释放，向行人系统输出 `ActivityGoal` 与 `ActivitySummary`。学堂与官署不计量座位（学堂座位是训练数字，不是门禁）。纯数据，渲染层不得调用。
- `simulation/social/`（阶段 7）：对话实体。`SocialDirector` 每 5 个模拟分钟在停下的人里成局，五类关系（家人 / 街坊 / 同僚 / 店中接待 / 聚坐），时长 6–18 分钟、同时在场不超过候选人的 6%，散场后本人 45 分钟、同一对 180 分钟冷却；`SocialSummary` 同时给出现在与累计读数。只产出 `SocialInteraction` 与每人的 `SocialKind`，不碰经济、不改日程；渲染层只读 `transform.socialKind` 选说话姿势。
- `simulation/venues/`（阶段 6.5）：场所容量只读派生——员工 / 顾客（逐层座位 + 一层站位）/ 服务区域 / 楼层用途 / 入口通行人次；`buildVenueIndex` 按 buildingId 汇总，只供面板与测试消费，不入库存与交易。
- `simulation/runtime/`：活动解析（`travelState` 占位）、引擎、rAF 运行器（250ms 快照节流）、快照构建（含建筑活动统计与 `calendar` 日历快照）；`simulation-save.ts` 是确定性重放式存档——只存 seed / 尺寸 / 人口 / 起始与总分钟，恢复时重建城市并逐分钟 `fastForward`，解析上限 14 天，不 dump 任何对象图。
- 根文件：`population-world.ts`（一次装配：居民 → 家庭 → 职业 → 岗位 → 营业时间 → 日程 → 校验）、`simulation-context.ts`（按居民 id 索引日程）、`locations.ts`（地点 id 解析）、`initialize-town-simulation.ts`（引擎 + 运行器 + attach/dispose）。

模拟层禁止 import react / three / DOM；所有对外数据必须可 JSON 序列化。

## navigation / pedestrian 模块职责（Phase 4）

- `world/navigation/`：步行网络（节点 / 边 / 桥面 / 码头 / 绿地广场）、建筑入口生成、连通性与越水校验。产出 `WalkNetwork` / `BuildingEntrance` / `WalkNetworkDiagnostics`，纯数据。
- `simulation/navigation/`：A\*（`astar.ts`）、路径缓存（`path-cache.ts`，键含 networkVersion）、查询入口（`path-query.ts`）、地点 → 节点索引（`location-index.ts`）、路径对象构建（`route-builder.ts`）。
- `simulation/resident-travel/`：出行计划（按路线长度反推出发时刻）、出发调度（`DepartureScheduler`）、派发与受阻标记。
- `simulation/pedestrians/`：行人代理、折线采样移动（`PolylineCursor` 只前扫、必要时回卷一次）、朝向插值、确定性避让（迎面 / 跟随排队 / 同点让行）、整数键空间网格（`forEachNeighbour` 零分配、`countNeighbours`）、拥挤减速、分带刷新（`update-config.ts`：近 70 m / 中 180 m，0.2 / 0.5 / 1 分钟；远带只降频不冻结，仍沿路线前进）、系统（`PedestrianSystem implements PedestrianSource`，`setViewFocus` 接收相机地面点）；`crowd-stats.ts` 把相位 / 步行动态 / 社交合成为 `CrowdStats`，`PedestrianSystem.crowdStats()`、`gatherings()` 现算不缓存。
- `simulation/runtime/simulation-engine.ts`：持有 `PedestrianSource` 与小数行人时钟 `pedestrianMinute`；时间量纲唯一来源是 `SimulationClock`（1 实秒 = 1 模拟分钟）。
- `render/people/`：四级 LOD（`pedestrian-lod.ts`：近 45 / 中 110 / 远 260 / 上限 420 m）、15 个动作姿态库（`pedestrian-poses.ts`，姿态 0.35 s 交叉淡入）、L2 剪影与 L3 卡片（`pedestrian-far.ts`，按 15 / 8 Hz 降频、按档紧凑写入）、9 个 InstancedMesh 近景批次（`pedestrian-batches.ts` 只写 L0/L1 并按 slot 紧凑排列，`mesh.count` 截断；slot → 人物索引由 `personIndexAtSlot` 提供，拾取必须走它）、拾取注册表、路线渲染、调试图层、`CrowdHeatmap.tsx`（`crowd-heatmap.ts` 负责分箱与强度，纯函数可单测；实例缓冲常驻 512，只重写矩阵与颜色）。`pedestrian-batches.ts` 的 `update()` 接收相机而非位置：传 `PerspectiveCamera` 时逐人测锥（`CULL_MARGIN 1.25` / `CULL_NEAR 0.6`，被跟随者永不剔除，跳过者 `slotOf[i] = -1` 回收槽位），传 `Vector3` 时关闭剔除供基准脚本使用；`setRain(level)` 控制 `umbrella` 实例批（八棱伞面 + 伞杆合并，仅 `walking` 且雨强 > 0.15 显示）。禁止每帧新建 Geometry / Material，禁止在 `useFrame` 里写 React 状态，禁止给伞开第二个 draw call。
- `render/store/`：`useTownStore.ts` 解析全部启动参数——`?seed`、`?style=bianjing`、`?scale=stage6|stage7`、`?width` / `?depth`、`?population=1000|1200|1500`（写回 `TownConfig.population.targetPopulation`）、`?view`、`?focus=x,z,dist,angle`、`?at=HH:MM`、`?day=N`（1–360，配合 `?at` 开到第 N 天，配合 `?warmup` 在该日内推进）、`?warmup`（≤720 分钟）、`?pause=1`（warmup 后立即 `engine.pause()`，用于截图定格）、`?follow=res-NNNN`、`?layers=`、`?heat=1`、`?weather=clear|cloudy|overcast|light-rain|moderate-rain|heavy-rain|fog`（钉住一种天气，写进 `PopulationConfig.forcedWeather`）。新增参数必须在这里登记，并保持「先默认、后 URL 覆盖」的次序。

- `ui/`：`panels/NavigationInfoPanel`、`panels/ResidentMovementPanel`、`controls/FollowResidentControl`、`controls/RouteVisibilityControl`、`stores/pedestrian-ui-store.ts`（含 `showHeatmap`，`?heat=1` 可直开）、`city/CityLifePanel.tsx`（十一项人群计数 + 座位 + 职业分布 + 聚集点 + 性能四格；全部读快照与 `window.__ltPerf` / `__ltLod`，不自己估算）。

## transport / vehicle / waterway 模块职责（Phase 5）

- `world/transport/`：从 `WalkNetwork` 适配陆路运输网络（剔除入口连边、码头部映射成堆场）、通行限制（`usableWidth` = 边宽 − 1.4 m，桥面 − 2.6 m）、图与校验。产出 `TransportAssets`，纯数据。
- `world/waterway/`：航道中心线节点、桥入口、每码头一个 `DockingSlot`、右行车道偏移、越水与泊位校验。
- `world/vehicles/`、`world/boats/`：七类车与六类船的尺寸 / 速度 / 载重 / 桅高预设；模型参数不得决定路线或航行规则。
- `simulation/vehicle-navigation/`：车辆 A*（`vehicle-pathfinder.ts`，按 `allowedVehicleTypes` 与尺寸过滤弧）、缓存（键含 networkVersion + 车型 + 尺寸）、路线构建与校验。
- `simulation/vehicles/`：车辆代理、折线采样、转向速率、跟车间距、`VehicleSystem`（22 辆，含空驶回场）。
- `simulation/boats/`、`simulation/bridge-navigation/`：船只代理、航道寻路、靠泊吸附、桥孔净空（由三维桥体算出）、桅杆升降、单桥单船预约。`cruise(boatId, lanePoints, taskId)` 让空船沿任意折线上场（首点取船当前位置，不瞬移；载货船与跨桥线拒绝），`returnToHome` 回原泊位——节庆水上活动一律走这两个接口，不许另造动画船。
- `simulation/ports/`、`simulation/logistics/`：泊位占用、装卸公式、货物与任务状态机（created → queued → assigned → loading → in_transit → unloading → delivered）、仓储容量。
- `simulation/traffic/`：窄路方向占用、路口预约（已实现但未接线）、人车减速系数、河运统计。
- `simulation/transport-runtime.ts`：总装并实现 `TransportSource`，`advance(simMinutes, minute)` 按 ≤1 分钟分块，与行人并列由引擎驱动。
- `render/vehicles|boats|logistics|ports|traffic-effects/`：11 批车 / 7 批船 / 1 批货堆 / 泊位与航道覆盖层；共享几何与材质，禁止每帧新建。
- `ui/`：`panels/TransportPanel`、`VehicleDetailPanel`、`BoatDetailPanel`、`PortPanel`、`LogisticsPanel`、`TrafficStatisticsPanel`、`controls/TransportSceneControl`、`render/store/transport-ui-store.ts`。交通面板一律 500 ms 轮询，不订阅每帧数据。

## economy 模块职责（Phase 6）

- `simulation/economy/catalog/`：39 种商品定义、8 种单位、7 个类别；`GoodsCatalog` 只读查表，非法定义在构造期抛 `goods catalog invalid`。商品价格是模拟参数，不是史实。
- `data/economy/`：商品（`goods.ts`）、配方（`recipes.ts`）、业态预设（`business-presets.ts`）；沿用项目习惯用 TS 配置而非 JSON，理由见 docs/design/60 §3。
- `simulation/economy/inventory/`：库存记录 / 批次 / 预留 / 转移；数量不得为负，预留不得重复扣，容量同时看件数与重量。
- `simulation/economy/finance/`：账户（resident / household / business / warehouse / operator）、双向转账与借贷两条 `LedgerEntry`；货币单位「文」，全整数。
- `simulation/economy/business/`：`EconomyBusiness` 与阶段 3 `Business` 一对一（`businessId` 引用，不扩字段）；营业状态由时间 + 营业时间 + 在岗 + 库存共同决定，在岗用行人真实位置判定。
- `simulation/economy/market/`：加价系数（按业态）+ 稀缺系数（四档，夹在 ±15%），报价按成本基准定价；价格是整数文。
- `simulation/economy/transactions/`：事务式购买（验货 → 验钱 → 预留 → 转账 → 扣批 → 入买方库存），失败回滚且记一条 failed 交易；`transactionId` 唯一。
- `simulation/economy/production/`：配方占料 → 计时 → 入库；服务类输出不入库；失败不虚构产出。
- `simulation/economy/procurement/`：`RestockPlanner` → `ProcurementSystem`（批准只冻结资金，收货才钱货同步）→ `ExternalSupplySystem`（码头堆场 → 货栈，到货付款给 operator）。所有运输都走阶段 5 `LogisticsDispatcher.enqueueRestock` 与 `onDelivery`。出场与入场设施相同时（`MapSharedYards` 会让同街商户共享堆场）必须走 `handOverInYard`：就地消耗预留、收货、转账、记 `received`，**不得**建 `source === destination` 的运输任务——那会让 `assignQueued` 永远排不上并占住 `hasOpenOrder` 名额。
- `simulation/economy/demand/`：家庭需求概率表、商店评分（价格 + 真实步行距离 + 可用性 + 偏好，权重可配）、到店结算；服务类交易不带 `buyerInventoryId`。天气只经 `setWalkDistanceFactor` 改 `walk` 权重（雨里就近买），**不得改需求条数或金额**，否则雨天会凭空造出交易。
- `simulation/economy/economy-runtime.ts`：总装并实现 `EconomySource`；`advance(simMinutes, minute)` 把小数分钟存入 `pendingMinutes`，只在整分钟 `step`，保证实时与快进同终态。
- `ui/economy/`：十块只读面板，500 ms 轮询 `engine.economySnapshot()`；`controls/EconomySceneControl` 六个验收场景用 `fastForward(1)` 逐分钟扫描后暂停。商铺名录的搜索 / 状态过滤 / 业态分组是纯函数 `business-list-model.ts`（`filterBusinesses`、`groupBusinesses`），面板只做渲染；名录与「商铺经营」都按**在岗营业**（`resolveOperatingState`，无人值班即 `preparing`）报数与点亮圆点：`ui/panels/BusinessPanel.tsx` 用 `useEconomyPoll(readStates)` 读 `engine.economyBusinesses()`，挂牌营业时间只作括注。改口径时两处一起改，别只动一处。
- `render/compound/`（阶段 6.5）：组团与临河调试图层。`compound-overlay-data.ts` 是纯函数（可单测），`CompoundOverlay.tsx` 只用 1 个 InstancedMesh（≤256 地块/框条）+ 1 个 InstancedMesh（≤128 入口柱）+ 1 个 LineSegments（≤512 段）；子图层开关只在 `ui/stores/compound-ui-store.ts`，图层主开关走 `useTownStore` 的 `compounds` / `frontage`。禁止在叠加层里读模拟状态或每帧重建实例。
- `ui/compound/`（阶段 6.5）：「组团与临河」面板与 `computeCompoundStats` 纯函数（占地率 / 院内开敞按面积加权、建筑类型、房间构成、滨河连续性）。数字全部从 `TownWorld` 派生，不轮询模拟。
- `render/traditional-buildings/TraditionalBuildingRenderer` 的建筑拾取是 1 个透明 `InstancedMesh`（`building-picking-proxy`），单实例对应单栋建筑；禁止为一栋楼挂一个拾取 mesh。
- `render/crowd-bench/`（阶段 7）：Crowd Renderer 技术验证。同一套行人几何有三种提交方式——`parts`（生产渲染器的 9 个 InstancedMesh，CPU 摆姿态）、`gpu`（合并几何 + 顶点着色器摆四肢，1 次 draw call）、`impostor`（4 顶点 2 三角朝向相机卡片）；`crowd-bench-params.ts` 解析 `?bench=crowd&mode=&count=&dist=`，`App.tsx` 解析到它时短路整个城市界面。**只在 `bench=crowd` 时挂载，不得进入生产渲染路径**；基准代码同样禁止读模拟状态。
- `render/perf/`（阶段 7）：帧统计探针。`frame-stats.ts` 是纯类（900 帧环形窗口，输出 fps / 平均与 P95 帧时 / DrawCall / 三角形 / GPU 字符串），`PerfProbe.tsx` 每帧采样一次并把它挂到 `window.__ltPerf`；禁止在这里读模拟状态或触发 React 状态更新。
- `render/environment/WeatherRig.tsx`（阶段 8）：天气视觉的唯一入口。每 0.25 s 读一次 `engine.weather.stateAt(engine.clock.totalMinutes)`，用指数平滑推天空色、`scene.fog` 的色与近远距、日光与半球光强度；雨是 **1 个 InstancedMesh**（1,600 实例、1 次 draw call、`BoxGeometry(0.05, 0.62, 0.05)`），挂在相机前方 45 m 的体积里随相机移动，数量按强度缩放；湿地是 1 块 1200 × 1200 半透明平面（y = 0.04、`depthWrite: false`）。禁止每滴一个 Mesh，禁止在这里改模拟状态，禁止读 React 状态决定天气。降雨细节也在这里：`rain-details.ts` 按 seed 规划街面积水（每街 2 处、上限 64）与檐口滴水（40 栋 × 6 滴、上限 120），积水随雨强淡入、滴水按各自相位下落，雨停归零；行人伞由 `PedestrianRenderer` 每 0.25 s 读 `weather.stateAt` 调 `batches.setRain`，不要在 `WeatherRig` 里碰行人。
- `render/events/`（阶段 8）：事件装饰。`event-decorations.ts` 是纯计划函数（`planEventDecorations`），只认 `active` / `peak` / `winding-down`，输出灯笼 / 柱 / 幡 / 台四组锚点，上限 96 / 24 / 12 / 4，输入必须按 id 排序后再布局；`EventDecorations.tsx` 每 0.5 s 读一次 `simulation.events.all()` 与 `engine.stallSnapshot()` 重算矩阵，写进 4 个 `InstancedMesh`。**禁止为每盏灯一个 Mesh 或一盏点光源**；活动结束的那一分钟装饰必须整批消失，不留在场景里。灯笼光晕是第五组实例（64×64 程序化径向渐变贴图 + AdditiveBlending），始终面向相机、`opacity = 0.6 × (1 - daylightFactor)`，白天隐藏；**不要再叠一层全屏 Bloom**，UI 也会跟着泛光。
- `ui/events/`（阶段 8）：城市日历、城市事件与生态监控。`event-panel-model.ts` / `calendar-panel-model.ts` 是纯函数（计数分组、倒计时、进度、历史行、接下来 3 场），面板只读 `snapshot` 与引擎只读访问器，不自己算模拟；`debug-mode.ts` 用 `import.meta.env.DEV` 或 `?debug=1` 打开调试区，调试动作（排期 / 暂停 / 取消 / 强制天气）**不写存档**，重载回到日历排期。
- `ui/shell/`（阶段 8 V2.16）：界面外壳，唯一职责是布局与导航，不读模拟、不自己算数。`ui-shell-store.ts` 存模式、栏位与选中态（`mode` / `section` / `leftOpen` / `bottomOpen` / `topOpen` / `seasonPanelOpen` / `selection` / `activeContextTarget` / `detailOpen` / `anchor` / `anchorWorld`，`bottomOpen` 默认 false、`mode` 默认 `immersive`）；`nav-sections.ts` 是九节唯一来源；`InspectorHost.tsx` 按节渲染既有面板，点场景时把 `selectedBuildingId` / `selectedResidentId` 同步进 `SceneSelection`（**不要重复前置同一面板**）；未展开详情时只挂 `ObjectInfoCard.tsx`（对象锚定的透明小卡，`placeCard` 是纯函数），`detailOpen` 时才用 `.app-inspector-scrim` + `aside.app-inspector.is-detail`（role=dialog、Esc 先关详情再取消选中），**右侧栏与 `RightOverlayPanel` 已删除，不得复活**；`LeftContextRail.tsx` 已从 `App.tsx` 摘除（文件仍在仓库里，0 import，仅 `ui-shell-store` 的 `activeContextTarget` 仍被 3 处测试断言），`--rail`（216px / 折叠 60px）现在只服务左侧悬停导航；`TimelineConsole.tsx` 装历书看板（含十二时辰轴）、展开层里的节气盘、时钟与 24 h 事件轨道。切模式、切节、点选都**不得重建 `<Canvas>`**（R3F Canvas 只在 `App.tsx` 挂一次）；三列三行 grid 的宽度只由 CSS 变量控制，`ANALYSIS_LAYERS` 复用既有 `useTownStore.layers`，禁止另造渲染层。`SceneEventLabels.tsx` 用 drei `Html` 只画进行中的事件且 1 s 节流，不生成 Mesh。
- `render/selection/`（Stage 9）：`SelectionAnchorProjector.tsx` 是选中卡片唯一的锚点来源——`useFrame` 里把选中物体世界坐标投到屏幕（相机背后 `projected.z > 1` 置 null，位移小于 `THROTTLE_PX = 0.5` 不写 store），只写 `anchor` / `anchorWorld`，自己**不画任何 DOM**。屏幕坐标不得跨布局改动复用。
- `render/shopfronts/`（Stage 9）：铺面装饰。`plaque-atlas.ts` 把店名排进一张 1024² 图集（2 列 × 8 行、每格 512 × 128、UV 内缩 3 px、`PLAQUE_CELL_ASPECT = 4`），最多 16 个店名、同名共用一格，没有 DOM（测试 / 预渲染）时 `createPlaqueAtlas` 返回 null、招牌退回纯木色板面。`ShopfrontRenderer.tsx` 在 `board` / `trim` / `timber` / `cloth` 之外新增 `plaque` 批次：每块匾一枚带切片 UV 的四边形（宽取板宽 0.8、贴在 `z = 0.052`），仍然只多 1 个 draw call；**禁止为每块匾单独建材质或贴图**，也禁止把字画进 Canvas 之外的 DOM。竖招（`frontageWidth ≥ 3.2`）与幌子布面目前仍无字。
- `render/traditional-buildings/TraditionalBuildingRenderer.tsx`（Stage 8.1）：街屋的柱础（每根檐柱一块 0.44 × 0.22 × 0.44 石础）、敞口店面两级石阶、侧墙与后檐窗棂（三竖两横）、檐口瓦当与滴水瓦（`eaveTiles()` 生成、`mergeParts()` 合批）、店面槛框与板门、实墙门扇与门前石阶都在这一层生成；这些都是同一个 `GeoBatch` 里的盒体，不新增 draw call。瓦当密度按 0.42 m 与六棱控制，0.32 m 八棱会把三角形从 65.9 万推到 82.0 万。**不要为一扇窗或一级台阶单开 Mesh**。屋脊两端的脊头 / 翘尖也在这里生成。**博风板自 Stage 10 起不再内联**：它与椽、檩一起由 `roof-geometry.ts` 的 `planRoofRafters` / `planRoofPurlins` / `planRoofBargeBoards` 出计划，渲染器只负责 `roofMemberMatrix(member, bodyTop)` 落盒（`TraditionalBuildingRenderer.tsx:547-557`、`compound-layout.ts:548-556`）；椽檩进 `timber` 批次、博风进 `ridge` 批次，不新增批次。要改屋顶构件就改那三条纯计划，别在渲染器里另写矩阵。
- `render/water/`（V1.2.3 实验）：`planar-reflection.ts` 的 `planarReflectionEnabled` 只认 `?reflect=planar|1|true`；`PlanarReflection` 负责镜像相机、水面 oblique clip plane、`textureMatrix` 与半分辨率 RT，并在渲染时临时隐藏 `userData.reflectOccluder` 的地面层（否则地面背面会遮住城市）。**默认不构造该对象**，仅在开关打开时启用；`RiverRenderer.tsx` 通过 `#ifdef USE_PLANAR_REFLECTION` 注入采样，默认程序不增加 pass。
- `render/venues/`（阶段 8 V2.0）：`VenueDressing.tsx` 把 `planVenueDressing` 的计划画出来——1 个铺装 `InstancedMesh`（逐实例 setColorAt、`polygonOffset` 防 z-fighting、沟槽比石板高 1.5 cm）、`HistoricalPropRenderer` 的道具实例、以及 0–64 个 glow 球 + **最多 4 盏** `PointLight`。**禁止每盏灯笼一个点光**；夜灯亮度只由 `daylightFactor` 驱动，雨夜 ×1.25；只挂汴京风格。河面倒影是**一个** `InstancedMesh` 的加法混合平面（`renderOrder 3`、`depthWrite:false`、y = −0.22），白天整块隐藏；默认禁止引入 Reflector/后处理通道。唯一例外是 `?reflect=planar` 实验开关：`render/water/planar-reflection.ts` 每两帧用一张半分辨率 RT 和镜像相机渲染河面倒影，默认不创建；性能不达标或视觉不成立时保持默认关闭。
- `render/environment/day-night.ts`（阶段 8 V2.0）：纯函数 `dayPhase` / `daylightFactor` / `warmthFactor`（日出 05:30–07:00、黄昏 18:30–20:00 两段 smoothstep）。`WeatherRig` 是唯一光照所有者：日光 ×`0.2 + 0.8 × day`、环境光 ×`0.38 + 0.62 × day`，天空向 `#1b2733` 沉，日光向 `#8fa8cc` / `#ffb178` 偏。**禁止在组件里再单独改 sun/fill 强度或 scene.fog，否则昼夜、季节、天气三套系数会互相覆盖**。
- `render/boats/`（阶段 8.1）：`dragon-boat-plan.ts` 是纯函数（`planDragonBoats`，只装饰 `racingBoatIds()` 给出的参赛船，按 `BOAT_PRESETS` 取船长 / 船宽 / 吃水，上限 8 艘，未知船型跳过），`DragonBoats.tsx` 用 6 个 `InstancedMesh`（头 / 眼 / 尾 / 舷带 / 桨手 / 桨）画龙头、龙尾与八名同步划桨的桨手。**禁止每船一个 Mesh、禁止给龙舟加点光**；比赛结束名单清空的那一分钟装饰必须整批消失，船体与桅杆仍归 `BoatRenderer`。
- `ui/save/`（Stage 8.1）：城市记忆面板。存档只记配方 + 时钟（`captureSimulationSave`），载入时 `useTownStore.restoreSave` 用配方重建世界并把存档挂到 `pendingRestore`（一次性），新模拟以存档的 `startMinuteOfDay` 创建并**立即暂停**，再由 `useSimulationStore.replayTo` 每 240 分钟让出一次主线程重放到 `totalMinutes`。**禁止 dump 对象图存档、禁止在重放期间让时钟继续实时走**（会让重放终点漂移）；14 天上限由 `parseSimulationSave` 守，重放代价约 13.7 ms/分钟。
- `render/economy/`：七个地图图层（商业分布 / 库存 / 采购路线 / 生产区域 / 货物流向 / 顾客活动 / 缺货区域）。`economy-overlay-data.ts` 是纯函数（可单测），`EconomyOverlay.tsx` 只用 1 个 InstancedMesh（≤96 柱）+ 1 个 LineSegments（≤48 线）；柱体从屋顶以上起算，避免被实心建筑遮住；开关状态只在 `economy-ui-store`。

## 历史风格约束（Phase 2.5 起生效）

- 历史真实性优先于影视化装饰：禁止混入明清/清宫符号（琉璃瓦、通用庑殿、红墙金饰、装饰化飞檐）。
- 斗拱只用于楼店与客店上层（`TIMBER_SYSTEM.bracketArchetypes`），普通民居与商铺不得出现。
- 有争议的形制必须标注为「艺术化复原假设」，不得写成考据结论。
- 风格专属随机必须使用独立 seed 命名空间（如 `seed:northern-song:architecture`），同 seed + 同配置字节级一致。
- 改材质不得改变地块几何；改外观不得改变道路数据。

## 下阶段目标

Phase 6 已交付商业经营与商品流通（交付时 38 家商铺 / 39 种商品 / 7 天 1,417 笔成交 / 货币与货物守恒；阶段 2.5.4 增补三座四合院、阶段 2.5.5 增加沿河商业带后世界为 63 栋建筑 / 37 家店铺（33 家经营）/ 21 户 / 100 人，阶段 6 功能回归仍全绿）。阶段 7 待定；阶段 6 预留：`EconomySource.advance` 时间入口、`ShoppingSystem` 需求评分、`ProductionEngine` 配方、`ProcurementSystem` + `ExternalSupplySystem` 供应链、`PriceManager` 定价规则、十块 500 ms 轮询面板。

阶段 6 已知缺口：木作 / 客店 / 车作 / 货栈四类没有零售通道；服务类商品不入库存；价格只有 ±15% 稀缺调整；每日耗时随天数上升（需求与账本未窗口化）。

## 阶段 13：自然环境与城市氛围（V1.2，2026-11-27）

方案与读数见 `docs/stage-13/{audit-v12,sky-integration,night-lighting-plan,window-glow,tree-wind,ui-glass-and-base}.md`。

- **天空只有一个 owner**：`src/render/environment/sky/solar.ts`（`solarState(minuteOfDay, dayOfYear)`，34.8°N、Spencer 赤纬、月亮 29.53 天）出参数，`SkyDome.tsx` 出画面，`SkyDomeLive.tsx` 每 0.25 s 采样一次挂在 `BianjingScene`；太阳位置由 `WeatherRig` 按 `solarVector` 写到 220 m 处，天气只改强度与色温。**不要在别处再算一套太阳角度**，也不要把 `Lighting.tsx` 的固定位置改回来（阴影冻结依赖位置不变）。
- **天空着色器必须收色彩空间**：fragment 结尾要有 `#include <tonemapping_fragment>` + `#include <colorspace_fragment>`（uniform 经 `authoredColor` 线性化后直接写 `gl_FragColor` 会整片暗约 1.4 档）。日盘用 `mix` 进天空色、不要纯加法（亮天上会 clip 回白）；云要 ≥2 个八度旋转错开 + 域扭曲，单层格点噪声会出现矩形拼接。
- **夜间窗光只允许一个加法批**：`src/render/traditional-buildings/window-glow.ts`（`planWindowGlow` / `buildWindowGlowGeometry`）出 842 个 quad，渲染器里一份 `MeshBasicMaterial({ AdditiveBlending, depthWrite:false, opacity:0 })`：白天 **+0 dc / +0 tris**，夜间 **+2 dc / +3,368 tris**。**不要给窗加 PointLight**——4 盏 venue 点光白天关掉就值 12.9 fps。
- **植被风动是顶点属性**：`src/render/historical-props/prop-wind.ts` 的 `PROP_WIND_ATTRIBUTE = "wind"`（`vec2(weight, seed)`）是 shader 与 geometry 的唯一名字来源，`customProgramCacheKey = () => "prop-wind:v1"` 必填。权重按部件身份查 `PROP_WIND_PART_WEIGHTS`、**不按高度阈值**（灯柱与树冠共用 Icosahedron）。属性名不一致会静默失效（dc/tris 全对、无报错），改完必须验像素差。
- **玻璃只有一套 Tokens**：`.app-nav` / `.scene-card` / `.panel.pp-panel` 共用 `--glass-fill* / --glass-blur / --glass-saturate`（`src/styles/stage82-shell.css` 的 `:root`），各自带 `@supports not (backdrop-filter)` 兜底；**新面板不得自造纸底**，`.pp-panel` 内层仍用 `--pp-paper`（只动背板）。
- **地基是实体，不是纸片**：`src/render/town/GroundRenderer.tsx` 的 `PLATFORM_DROP = 10` / `PLATFORM_INSET = 2.5` 出四壁裙边（顶点色 `rim ×0.82` / `base ×0.42`），只沿外轮廓、不沿河道洞；改数值重拍 `platform-lowangle.png`（`.tmp/platform-angle.mjs`）。
- **「日」标签不许用 `time.day`**：它是绝对日序号（2026 年 ≈338,147），一律 `calendar.date.day`（农历日）；`hanNumber` 已有万/亿分组，仍须保证任何取值都不出 `undefined`。
- **穹顶晚绘、晴空跳过云噪声**：`src/render/environment/sky/SkyDome.tsx` 的 `<mesh renderOrder={1000}>` 让天空在城市之后绘制（`depthTest` 为真 ⇒ 被建筑覆盖的像素直接 z 拒绝），`uCloud ≤ 0.12` 时整段 `cloudField` 不执行（晴空是常态，云噪声是穹顶最贵的片元）。实测这两条把 V1.2 相对 V1.1 的 +3.8 ms 收回：paired A/B 中位 **22.91 vs 23.37 ms**。改 `renderOrder` 或云阈值后必须重拍 10:00 与 22:00 全城图。
- **离屏的 UI 不付合成费**：`.app-nav` 的 `backdrop-filter` 只在 `.app-root.left-open` 与 `:hover` 生效（`src/styles/stage82-shell.css`）；离屏时它被 `translateX(-102%)` 移出画布，模糊层什么都不遮。新增玻璃表面同样要按「可见才模糊」写。
- **天色与灯光同一个 owner**：穹顶 `uDay = smoothstep(sunElevationDeg, −7, 5)`、`sky = mix(daySky, nightSky, 1 − uDay)`；`WeatherRig` 的光束用同一条 `day`，环境光用更宽的 `fillDay = smoothstep(−13, 4)`。不要再按 `daylightFactor` 的固定时钟窗点灯——二月 19:20 太阳已在 −25.5°，时钟窗却给 43% 白昼，出过「暖光 + 橄榄天」（V12-7）。
- **性能口径（V1.2）**：白昼 **62 dc / 828,163 tris**（`docs/stage-13/sky-shots/city-1000.png`），夜间 **66 dc / 836,659 tris**（窗光 + 2 dc）。对照 V1.1 的 60 dc / 827,195 tris 属净增 2–6 dc。
- **入夜那一下已经预编译过**：`VenueDressing` 首帧把四盏 venue 灯临时置可见后 `gl.compile(scene, camera)` 再恢复，启动即 54 program、入夜只到 56（原为白昼 29 / 入夜 51）。跨夜实测帧时 23.5–27.1 ms、单帧峰值 92.5 ms。夜间照度地板按深夜程度渐入（`deep = smoothstep(solar.nightFactor, 0.62, 0.96)`），黄昏不会变成「被点亮的阴天」。长时驻留（600 s / 21 点）证明 `geometry` 与 `program` 在白昼恒定、`heap` 斜率 +0.19 MB·min⁻¹ 属分配锯齿。

## 阶段 10：《汴京图志》专项整改（2026-11-26）

任务书为《建筑构造、UI信息设计与工程优化专项整改任务书》V1.0，交付清单见 `docs/stage-10/delivery-checklist.md`（12 项状态、U1–U20 未解决项、7 条下一阶段建议）。

### 构造（建筑）

- 街屋与组团地标统一四层构造：主体结构（柱础/柱/额枋/楼层梁架）→ 围护（按洞口分段的墙/门框/窗洞）→ 屋顶（板/檐口条/瓦）→ 装饰（斗栱/勾栏/匾额）。**先定柱网、再按柱净空布门窗、墙按洞口分段**，不得先做整墙再插柱。
- 标高唯一来源：`eavePostTop = headAt(d/2-0.05) - 0.34`、`headAt(z) = min(roofUndersideAt(0,z), roofUndersideAt(±w/2,z))`。柱不落在 `bodyTop` 上（屋面板从 bodyTop 向内升，平头顶柱会脱空或穿板）。
- 纯函数在 `src/render/traditional-buildings/facade-structure.ts`：`planFacadeColumns`（含 jambInset）、`planFacadeWindowCenters`、`planFacadeWindowsBetweenColumns`、`wallSegmentsAroundOpenings`、`planDoorFrameClearance`、`planGablePosts`、`planStoreys`、`eaveLineLevels`，以及 `roof-geometry.ts` 的 `roofUndersideAt`。**禁止在渲染器里另写一套等分/取景算式。**
- **新加柱或梁必须同时进入窗洞柱位表与结构收集表**。同类错误踩过两次：S3 楼层边窗正好压在承托柱上（截图当场发现）、C-02 敞口店面中柱穿楼上窗洞（结构检查器抓出）。
- 组团（`compound-layout.ts`）用 `block()` 单一构造器（局部 +z 为正面）；院墙按门屋 `subtractSpans` 让口，宽度恒 0.06 m；屋面越过院墙按**竖向净空**判定（`clearsWallTop = bodyTop - ROOF_THICKNESS > wallTop + 0.02`），**不得按平面净距收檐**（会把披檐拆成干檐）。
- `src/render/traditional-buildings/structure-check.ts` 是九项结构检查器（0 violations 是硬约束，改渲染必须让它仍报 0）；`structure-report.ts` 只在 dev 挂 `window.__structureReport`，生产包命中必须为 0。

### UI

- 右侧固定栏已取消：`.app-root` 为两轨 `var(--rail) minmax(0,1fr)`，`.app-inspector` 不占栅格列、不预留宽度（五档 `--insp` 均为 0）。**不得再引入右侧常驻栏**。
- 选中详情是浮动信息卡（`.scene-card` + 朱色引线 `src/styles/stage9-shell.css:209-247`），锚点来自 `SelectionAnchorProjector`，投影失败退化右上角 dock。
- 字号只能走 `--type-*`（`src/styles/stage82-shell.css:28-34`：22/18/28/15/14/14）；六张表**字面 `font-size` 必须保持 0**；面板内用 `--pp-*`（`src/ui/shell/panel-system.css`，1,126 行 / 79 个选择器）。正文 ≥14px，`--ink-3` 对 `--paper-1` ≥4.5:1（现 5.97:1）。
- 面板一律四层结构：标题+副标题 / 2–4 个大数字图案状态 / 模块化主体 / 原生 `<details>` 展开层。缺数据写 `MISSING_*_DATA`，**不许造数**。
- 十二时辰轴自 Stage 10 起是底部看板自带的 `ui/time/ShichenStrip.tsx`（在 `TimelineConsole.tsx:157` 无条件渲染、折叠态与 ≤1100px 都保留），Stage 9 那条「折叠态与 ≤1100px 不渲染 `ShichenAxis`」只对抽屉里的旧轴有效，不要再按它删轴。节气盘的季节下拉 `.st-wheel__select` 也必须走 `var(--type-label)`（Stage 10 之前它吃浏览器默认 16px）。
- 无匾额建筑的对象卡标题必须带原型名（`普通民居 bldg-0109`），不允许退回裸 id：`ObjectInfoCard.tsx` 的 `BuildingFacts.archetypeLabel` 由 `InspectorHost` 从 `ARCHETYPE_LABELS` 填，缺它是 U-01 那类「小屏才暴露」的显示缺陷。

### 工程

- 面板走懒加载：`src/ui/shell/InspectorPanels.tsx`（`InspectorHost` 内 `lazy` + `Suspense`，骨架 `data-lazy-panel="loading"`，`FoldApply` 保证 chunk 未到时的折叠意图在挂载后生效）。
- 场地陈设清单（`planVenueDressing`，stage7 一次约 200 ms）按 world 实例缓存：**一律经 `src/world/venues/venue-plan-cache.ts` 的 `venueDressingFor(world)` 取**，渲染器与面板共用；直接再调 `planVenueDressing` 会让面板每次开节重付一次（实测 178–234 ms 的长任务就是这样来的）。同理，任何「面板打开就算一遍」的重活都先问一次「渲染器是不是已经算过」。
- 面板长列表用 `LazyDetails` + `.pp-*` 上的 `content-visibility: auto`／`contain-intrinsic-size`；新增行级原语要同时补这两条，否则展开态会把主线程卡回 100 ms 以上。
- 离线单文件由 `npm run build:share` 生成到 `dist-lite/`：入口**从 index.html 解析**并断言「没有异步 chunk」，不得用 `assets.find(endsWith('.js'))` 取首个文件（曾拿到 `CrowdBenchCanvas-*.js`，exit 0 但白屏）。
- 体量基线：首屏 JS 1,683,275 B（gzip 490,790）、首屏 CSS 93,638 B、面板 chunk 168,250 B、8 张 WebP 1,412,610 B、离线单文件 3,856,410 B。改这些数字必须更新 `docs/stage-10/bundle-report.md`。
- 性能口径：五档 × 7 指标与 5 个压力场景见 `docs/stage-10/sprint4-report.md`，**阶段 11 的分桶与逐项读数见 `docs/stage-11/perf-budget.md`**。现行基线 = `matrix-stage11-b`：**60 draw calls / 816,347 triangles / 1920×1080 41.5 FPS（24.08 ms、p95 38.5）**，1600 / 1366 / 1280 / 1024 分别是 53.5 / 60.1 / 60.1 / 59.9 FPS（后三档已顶 rAF 上限）；口径固定 `?seed=4242&pause=1&view=A&population=1200&weather=clear&at=10:00`（`?perf=1` 才挂 `window.__ltScene`）。换默认天气与时刻会得到 145 / 911,173 一类的数，**报数必须写明口径**。60 FPS @1080p 仍未达成，复跑用 `debug/perf/matrix.mjs tag=<名> port=<preview 端口>`。

## 阶段 11：性能专项（A 阶段，2026-11-26）

分桶方法与逐项读数见 `docs/stage-11/perf-budget.md`，道具合批见 `docs/stage-11/prop-batch.md`，椽檩分档见 `docs/stage-11/roof-lod.md`。A 阶段把 1920×1080 从 **24.9 → 38.9 FPS**（40.2 → 25.73 ms）、draw call **147 → 60**、三角形 900,539 → 816,347。

- **道具必须走合批计划**：`src/render/historical-props/prop-batch.ts` 的 `planPropBatches(props)` 出一个顶点色不透明批 + 每个 (部件色, emissive) 一批，`HistoricalPropRenderer.tsx` 只负责 `group.add`/dispose。不透明批材质恒 `color:'#ffffff'` + 顶点色；不要再回到「每 kind 每部件一个 InstancedMesh」（那是 62 个 draw call）。
- **椽檩按距离分档**：`roof-geometry.ts` 的 `ROOF_TIMBER_LOD`（`hideAbove 60` / `showBelow 44` / `birdEyeHeight 40` / `checkInterval 0.2`）与 `roofTimberVisible` / `nearestBuildingGap` 是纯函数；渲染器把它们放在 `roof-timber-lod` 组里，相机高于 40 m 且离最近建筑 > 60 m 时整组不画（滞回 44 m）。**不要把椽檩并回 `timber` 批次**，那会把这 84,192 个三角形锁死在远景里。
- **阴影贴图是冻结的**：太阳位置固定 `(60,90,40)`、`WeatherRig` 只改颜色与强度，所以 `Lighting.tsx` 设 `shadow.autoUpdate = false`，用 `useFrame` 每 1 s 补一次（船、市集、时序回溯重建都在一秒内跟上）。**不要让 `autoUpdate` 回到 true**：那等于每帧重画一张一模一样的 2048² 深度图，代价 ≈6 ms 且吃掉 p95（实测关阴影 p95 从 82 → 45 ms）。新增会移动的投影物就沿用这个 1 Hz 刷新，不要为它单独开一次渲染。
- **灯要按昼夜门控**：`VenueDressing.tsx` 的 4 盏 venue `PointLight` 白天 `visible = false`、夜里（`night > 0.08`，回滞 0.04）恢复。**`intensity = 0` 不等于免费**——three 仍会把每盏点光编进每个受光片元，实测白天关灯 37.2 → 25.13 ms（+12.9 fps）。注意开关灯会改灯数、触发一次着色器重建（`programs` 21 → 32），所以要有回滞、不要每帧抖。新增光源前先问：它白天真的需要存在吗。
- **分析图层一层一个 mesh**：`src/render/town/Overlays.tsx` 的 `mergeTintedPolygons` 把每个多边形三角化后写进同一份 `position` + `color` 缓冲，块 / 地块 / 分区三层各 1 个 draw call。**不要再回到「一个地块一个 mesh」**——七图层全开时会到 503 个 draw call（越过 500 预算），合批后 67。颜色走顶点色（与 `material.color` 同一条 sRGB→linear 路径），加新图层就往这个合并函数里塞色值。
- **门前石阶只从 `planEntranceSteps` 出**：`src/world/historical-buildings/entrance-steps.ts` 是唯一定义（敞口两级 / 实墙一级，数值与 Stage 10 内联几何逐位相同），`TraditionalBuildingRenderer.tsx` 落 `stone` 批次、`spatial-audit.ts` 的 `auditStairPlacement` 用同一份计划算 `stepBox`。**不要在渲染器里再写一套 `z = 半深 + 0.28`**，那会让审计重新看不见台阶（C 阶段之前 `stair-placement` 一直判不了就是这个原因）。容差 `STAIR_ROAD_TOLERANCE = 0.25` m 是有意的（人行道 + 排水沟），一栋只报一次。
- **取数入口**：`?perf=1`（或 dev）时 `PerfProbe.tsx` 挂 `window.__ltScene`，可以逐子树 `visible=false` 做消融；`window.__ltPerf` 给 fps / 帧时 / p95 / dc / tris。机器上别的进程会放大读数，**A/B 必须同一会话交错**。
- **花坛花簇也走合批**：`src/render/historical-props/prop-parts.ts` 的 `flower-bed` 先用 `mergeParts()` 把 6 根花茎、18 个错位花头分别合并成 6 个 part（石基 / 叶垫 / 茎 / 三组花头），整床仍进 `planPropBatches` 的唯一 opaque batch；`prop-batch.ts` 只让花头 index 3–5 随季节缩放调色，叶垫 / 茎走 `FLOWER_STEM_COLORS` 连续插值；`prop-wind.ts` 石基不摆、花头权重最高。禁止为花坛新增逐朵 Mesh 或逐花 draw call。

## 阶段 13 V1.2.5 Sprint 1（2026-11-29）

- 五夜窗口：`FestivalDefinition.displayWindows`（dayOffset/startMinuteOfDay/durationMinutes）是唯一多夜定义；`FestivalOccurrence.windows/displayStartMinute/displayEndMinute` 由 `festivalWindowsFor` 派生，`startMinute/endMinute` 仍是第一夜兼容字段。元宵五夜必须同一 `festivalId` 每晚一场，禁止 5×24h 单场，也禁止新增第二套节日 ID。
- 逐夜排期：`festival-scheduler.ts` 的 dedupe key 为 `festivalId:window.startMinute`；继续夜传 `{ preparationMinutes: 0 }`，避免五场同时进入筹备。`CityEvent.preparationMinutes/announcementMinutes` 是单场 override，`event-manager.ts` 优先读它，registry 定义仍是默认值。
- 月相单一源：`AlmanacSnapshot.moon`（phase / illumination / waxing）由 `lunar-astronomical.ts` 的 `moonStateOnDay` 给出；`solarState(minuteOfDay, dayOfYear, moonPhase?)` 接受覆盖，SkyDome / WeatherRig / RiverRenderer 都从 almanac 取相位。禁止再写第二套游戏月相；月光强度与水面 glint 必须乘同一 illumination。
- `src/simulation/events/festival-presentation.ts` 是纯 simulation 的节日表现契约（装饰种类 / 角色 / 灯光 / 市集 / 河运 / 生命周期），`FestivalPresentationController` 只读日历；禁止 import React / three / DOM。
- GLSL 字符串里必须是真实 JS 换行转义；不要写成双反斜杠加 n 的字面量，否则 three 编译报 `invalid character` / `undeclared identifier`，且只在浏览器暴露。

## 阶段 13 V1.2.5 Sprint 2（2026-11-29）

- 节庆氛围只走 `src/render/events/festival-atmosphere-plan.ts` 的纯 planner：门纸/河灯/孔明灯/焰火/爆竹/菊/赏月桌都从 active `FestivalPresentationState` 与**真实已预订 venue** 派生；上限 96/120/24/3/60/48/8。禁止在渲染器里再写一套节日位置或日期表。
- `FestivalAtmosphere.tsx` 只负责实例化几何：6 个 `InstancedMesh` + 2 个 `Points`，无逐灯 PointLight、无逐粒子 Mesh；河灯是 1 圆柱 + 8 花瓣合批，光晕是共享 CanvasTexture；菊花与盆、赏月桌与腿各合并为一份几何，孔明灯是单张灯笼 + 光晕贴图 billboard。无 active 时各 mesh `count=0`，material/geometry 必须 dispose。
- 河运单一策略：`river-operations.ts` 的优先级是冰 > 端午赛段 > 元宵河灯区 > profile 减班 > 夜间 0.45 > 常行；`BoatSystem.setNavigationClosed` 只召回普通船（跳过 `water-festival` / `return-home`），`returnToHome` 始终允许，船不得消失。
- 龙舟旗/鼓/鼓手是 `DragonBoats.tsx` 的实例批，船仍是 `BoatSystem` 的真实船；队色由 `teamVariant(boatId)` 稳定映射 4 色，禁止改成随机每帧。
- 中秋灯光让位：`EventDecorations` 用 `moonPriority` 算 `moonDim = 1 - 0.45 * moonPriority`，压暗灯笼/暖窗；月光与水面 glint 仍只从 `AlmanacSnapshot.moon` 来。
- 节庆证据口径必须带 `warmup=2`：不带 warmup 时 20:10 起跑，事件管理器尚未预订当晚活动，`FestivalAtmosphere` 会正确显示 0 实例；A/B 与截图都必须用 `?seed=4242&pause=1&population=1200&weather=clear&warmup=2&perf=1&view=A`。

## 阶段 13 V1.2.5 A 包（2026-11-29）

- 节庆行为单一映射在 `src/simulation/events/festival-activity.ts`：除夕守岁 `family_time/resident`、元日拜年 `visiting/visitor/householdVisits`、元宵观灯与端午观赛 `entertainment/spectator`、中秋赏月 `family_time/participant`、端午备粽 `crafting/participant`。`EventInvitation.activity` 由这里派生，`pedestrian-system.ts` 赴会不得再硬编码 `entertainment`。
- 元日户访只由 `src/simulation/events/festival-visits.ts` 的纯函数 `planHouseholdVisits` 配对：主家必须可用、有成年人、无 duty、自己不是访客；最多 `ceil(访客数 × 0.6)` 户；访客 `spotIndex = venueSpotCount + hostIndex`，必须真的走到主家家门。`festiveWake` 只对 `new-year` 开放，其他节庆仍受 `mayJoinFestival` 的睡眠限制。
- 端午备粽是独立事件 `festival:dragon-boat-prep`（60 分钟、waterway、容量 120、天气 ignore），由 `festival-scheduler.ts` 在主赛订成后按 `raceStart - 60` 预定；主赛已订而备粽被占时在窗口过期前逐 tick 重试；过期后必须停止，不得拿过去的开始时间反复 schedule。禁止把备粽做成龙舟赛的一个隐式阶段。
- `water-event-director.ts` 只认 `venueId === water:race-course` 且 `tags` 含 `water-race` 的事件；备粽窗口不得提前放船，也不得挡住主赛。
- `CityEventPanel` 的行为标签与 `节庆累计 ... 主家 N 户 · 走访 N 人` 读 `eventCrowd.stats()`；这些计数自模拟开始累计，必须写「累计」，不能伪装成本场读数。主家只从访客名单之外选，保证停留在家。夜间事件卡正文必须保持深色（`stage82-shell.css` 末尾的 `.event-card .panel-note` 覆盖），否则浅纸底上会出现夜间浅字。

## 阶段 13 V1.2.5 B 包（2026-11-29）

- 节令商品只追加进既有 `src/data/economy/goods.ts` 目录：`zongzi` 粽子、`mooncake` 月饼、`festival-lantern` 花灯、`peach-wood-charm` 桃符、`mugwort-bundle` 艾草。禁止另建商品表或第二套 goodsId；新商品必须同时补配方/店铺 `productIds`/`restock`，并让货栈覆盖全部可入库商品（`tests/economy/catalog/festival-goods.test.ts` 锁定）。
- `festivalMarketGoods(definitionId)`（`src/simulation/events/festival-presentation.ts`）是节庆特色货的唯一映射；摊位、家庭需求与事件卡都从这里读。`FestivalShoppingEffect` 只汇总该映射，普通市集不得凭空产生节令货。
- 摊位优先陈列 featured，且 featured 商品要提交现有库存（上限 24），普通商品仍只展示 25%；`stockedGoods` 不得再截断到前 3 种，否则低库存节令货会消失。摊位 `units` 不得超过商户真实库存。
- 家庭节庆需求在 `household-needs.ts` 用独立随机流 `seed:festival:<householdId>:<dayIndex>`，每户每天最多 1 件、75% 概率、priority 2；不得改变无节庆时的日常篮子序列。
- 商品价格继续遵守 `wholesalePrice <= basePrice`（`goods-catalog.ts:75`）；文档里旧的「批发价必须高于基础价」说法已纠正。事件卡「市货」显示 `GOODS_BY_ID` 中文名，无特色货时不显示。

## 阶段 13 V1.2.5 S3（2026-11-29）

- 月相只从 `AlmanacSnapshot.moon` 取；`SkyDome` 的 `uMoonFlip` 在 `phase < 0.5` 时为 `-1`、否则 `1`（`moonRight` 指向屏幕左，故上弦亮缘在右、下弦在左）。不得用公历日序号另算月相，也不得为了让月亮入画篡改天文方位。
- 河运五级闸门唯一源是 `river-operations.ts`：`ice`（>0.72）> `race-course` > `lantern-zone` > `reduced` 最小 factor > `normal`；夜间 22:00–05:00 为 0.45，恰好 0.72 不封。
- `water-race` 事件在 `event-manager.ts` 里必须受冰封门控：tags 含 `water-race` 且 `iceCoverage > 0.72` 时延期/取消，理由写「河冰封航」；街市节庆不得被河冰一刀切取消。
- 被推迟的活动只在新的 `scheduledStart` 再测天气，不能在原 `announcementMinutes` 提前量内立即重复推迟；否则 240 分钟公告的端午会在 3 分钟内耗尽两次推迟并取消。
- S3 证据口径：月相六帧用同一相机 `position (0,40,0)`、`fov 10`；河运真实日志只统计 `BoatSystem.dispatch` 的 `taskId === null` ambient 船，初始化后清零；冬季强制端午要跑到两次延期后的取消，不得只截单 tick。

## 阶段 13 V1.2.5 S4（2026-11-29）

- 五个次要节庆的 profile 只能进 `festival-presentation.ts` 的 `PROFILE_DATA`：清明 `willow-branch`、七夕灯串/月桌、中元河灯、重阳菊/月桌、冬至灯笼/市集。不得另建装饰或节日表；`market.goods` 必须是可入库商品（`festival-goods.test.ts` 会拒绝 `meal` 这类即食成品）。
- 清明柳枝只由 `festival-atmosphere-plan.ts` 的 `buildWillows` 在 `buildingCandidates` 入口生成，`WILLOW_LIMIT=64`；`FestivalAtmosphere` 只用一个 `InstancedMesh`，禁止逐棵 Mesh/PointLight。
- 五个行为映射在 `festival-activity.ts`：踏青/乞巧/放河灯/登高/贺冬；`event-panel-model.ts` 的中文标签与 `EventCrowd` 的 `activity` 都从这一处读。冬至贺冬是 visiting，不复制元日户访。
- `gatheringSpots` 遇到没有步行节点的场地（绿地、寺 yard）必须在 24 米内找最近路缘节点，最多 10 个；否则 `EventCrowd` 会因空 spot 拒绝所有邀请。中元定义用 `venueKind:"street"`（寺庙只有 16 席），不得改回 `temple`；中元窗口 07:00–22:00、重阳 08:00–20:00 是夜间河灯/月桌可见的必要长度。
- 岁时日历的“当前节庆”必须在 `SolarTermWheel` 之前；`moonViewingWindow` 跨午夜采样要用 `dayIndex + floor(minute/1440)`；面板没有点击定位，河运行显示全局 `snapshot.riverPolicy`，不要伪造成逐行独立状态。

## 阶段 13 V1.2.5 B 补强：多品类摊位（2026-11-29）

- `MarketStall` / `MarketStallSnapshot` 只能通过新增的 `goods` 数组表达一摊多货；`goodsId` 是首货、`units` / `capacity` 是全摊聚合，禁止把 `units` 改回单一货品以避免破坏旧读数。
- `stall-system.ts` 只取商户真实持有的 featured，最多 3 种；普通摊仍单件。`stall-trade.ts` 必须按 `goods` 行轮换成交，并同时递减该行与聚合 `units`；`stallHasStock` 仍看聚合。
- `MarketStalls.tsx` 的棚、柜、柱、多货箱共用一个 `market-stall-parts` InstancedMesh（单位盒 + 逐实例缩放/着色；每摊最多 3 个货箱），禁止逐摊 Mesh 或点光。V1.2.6 为过性能门限把原先 4 个批次并成 1 个。
- `market-stalls.test.ts` 锁定真实元宵灯市至少一摊 `goods.length > 1`，且每摊 `goods` 的 units/capacity 求和等于聚合值；新增货品不得绕过这条聚合不变量。

## 时间调整稳定性（2026-11-29）

- `useSimulationStore.travelTo` 重建引擎时必须把调用前的 `paused`/`speed` 传给 `startSimulation`，新引擎在 `runner.start()` 前恢复；调时不得擅自恢复运行或改速度。
- `solarTermsOfYear` 按「年 + UTC 偏移 + 历法锚点」缓存，最多 16 项；节气是纯函数，禁止在逐日循环里重复做牛顿迭代。
- 时间调整仍是整城重建，行人/船会从目标时刻重新初始化；不要把缓存当成动态状态保留。

## 阶段 13 V1.2.5 S5（2026-11-30）

- 时间回溯必须同时保留 `paused`/`speed` 与 `forcedWeather`：`travelTo` 把 `bootSimulation.forcedWeather` 传给 `startSimulation`，否则 `?weather=clear` 会在重建后丢失。
- 调时后不得用 `fastForward` 悄悄改变目标分钟；暂停态截图/探针需要市集时，由探针自己推进并在报告中说明。
- 性能 A/B 必须每轮重开 headless Chrome（不得复用 40 次加载的页面），同机位、120 帧、5 轮取中位数；V1.2.5 S5 中位数 +3.82%、P95 −10.0%，四场景均过门。
- 元宵五夜证据固定 20:10 同机位，第五夜后一晚 01:10 必须验证事件/摊位/河灯/孔明灯/门纸/月桌/柳枝全部归零，河运回到夜间 reduced。
- S5 交付物只写入 `docs/stage-13-v125/s5/`；不得覆盖 `release/汴京图志-东京梦华.html`，不得打 tag。

## 调时首帧（2026-11-30）

- `initializeTownSimulation` 必须在所有系统挂接完成后调用一次 `engine.refreshAtCurrentMinute()`；暂停开城和 `travelTo` 重建的首帧必须已经有当前分钟的预订、摊位与河运状态。
- `refreshAtCurrentMinute()` 只读当前 `pedestrianMinute`，不得推进时钟或调用 `fastForward`；它复用逐分钟 tick 的幂等预订/摊位逻辑。
- 任何测试要在冬季 06:00 测开放水域，必须在初始化后显式 `setIceCoverage(0)`；首帧刷新现在会应用真实冰情，不能把冰门误当桥孔。
- `festival-integration.test.ts` 锁定「在元宵正场初始化即有 active 事件和摊位」；不得用 `fastForward` 补偿来绕过首帧空场。
## 阶段 13 V1.2.6 开城迎宾与首屏体验（2026-11-30）

- `index.html` 的 `#boot-splash` 必须留在 module script 之前，品牌/题句/进度/错误层用 DOM，不得把文字或进度条烘焙进 `src/assets/splash-qingming.webp`；`?nosplash=1` 直接移除封面。
- BootProgress 只能由真实里程碑推进：`bootStage` 10/34/40/58/62/72/88，`mark("ui")` 与 `mark("frame")` 都到才 100%，禁止 `setInterval` 假进度；100% 后 580ms 淡出、640ms 移除。
- 默认开城为 `1101-02-04 10:00`（`DEFAULT_START_MINUTE_OF_DAY = 10 * 60`）、自然天气、无 warmup；不得再在 `build-share.mjs` 注入 `day=15&at=17:35&weather=clear&focus=...` 的 redirect。
- 默认机位由 `welcomeShot` 从 `world.bounds` 与 `landmarkBridge` 求解（yaw42°、distance 0.944·maxDim、height 0.472·maxDim、targetY −0.0556·maxDim、fov40），不得写死 seed 坐标；非汴京或无桥回退 A overview。
- `welcomeCamera` 只在没有显式 `?view`/`?focus` 时启用；用户选 A–L 或 focus 后必须关闭。窗口窄于 2.06:1 时 `welcomeFov` 按水平视场放大 fov（1024 约 49°），不得让 1024 宽裁掉地标。
- `FestivalAtmosphere` 的 plan 只在展示状态/事件/天气/分钟键变化时重建，动画仍每帧更新；不得把提前 `return` 放进 `useFrame`，否则河灯、孔明灯与焰火会停。
- `build-share.mjs` 必须内联 HTML `<img>` 与 CSS `url()` 的本地资源，产物不得含 `assets/` 外部引用或 `location.replace`；最终中文文件名 ZIP 用 Python `zipfile` 生成并校验 UTF-8 位 0x800，不用 PowerShell `Compress-Archive`。

## 阶段 13 V1.2.7 四时森林·汴京生态景观（2026-11-30）

- 汴京正式植被路径是 `TownScene -> BianjingScene -> HistoricalPropRenderer -> prop-parts/prop-batch`；`TreeRenderer` 只服务现代乡村分支，改它不会影响分享版。
- 树种必须存在 `TownProp.species`（`PLANT_SPECIES` 五种植被），渲染/物候按 `kind:${species}` 取轮廓与色板；不得用数组下标或 `variant` 决定常绿/物种。
- `treeParts` 的落叶乔木是两冠+一枝（80 tris/株），柏三层锥（66），桃花冠 `role:"bloom"`；冬季落叶树冠缩到 0.001，`partCollapsed` 跳过这些退化冠层不写顶点（雪夜 −43,760 tris），但保留 `treeBranch` 裸枝。全城 913 株乔木、32 株河岸垂柳。
- 公园树只落在 polygon 内，必须同时满足 `edge >= 2.8+1.5*scale`、`path >= 1.4+1.5*scale`、中心 7.6m 林窗；园路来自 `park-plan.ts`，不得把树压到环/十字路径上。
- 所有历史 props 仍合并为一个顶点色 opaque batch；`tests/render/prop-batch.test.ts` 锁定 37152 triangles。不要为增加树量新建第二套 InstancedMesh。
- 性能 A/B 以 V1.2.6 单文件为基线、1920×1080、四节庆场景、同机位、10 轮交替；`npm run build` 会清空 `dist/v126.html`，A/B 前必须从 `docs/stage-13-v126/delivery/汴京图志-东京梦华.html` 复制，A/B 期间不得 build。

## 阶段 13 V1.2.8 宋韵声景（2026-11-30）

- 所有音频必须由 `scripts/audio/generate-samples.py` 程序化原创合成，不引第三方采样/录音；`public/audio/audio-manifest.json` 的 `license=original-procedural`、`source=local-numpy-synthesis`，授权台账在 `docs/stage-13-v128/audio/audio-rights-register.csv`。
- 改 manifest 后必须 `npm run audio:sync` 生成 `src/audio/audio-manifest.ts`；运行时不得 fetch JSON（`file://` 必须可用）。17 条资产 = 14 BGM + 3 环境；`soundfile` 一次写 OGG 会得到 0 samples，生成器必须流式 65536 帧写。
- 只允许一个 `AudioContext`；播放统一 `HTMLAudioElement -> MediaElementAudioSourceNode -> GainNode -> bus -> master`，禁止整段 `decodeAudioData` 或 Base64 音频。未真实 click 不得创建/resume AudioContext。
- 封面 `#boot-sound`/`#boot-mute` 是唯一入城入口；有声点击在 click 栈内创建/恢复 `window.__ltAudioCtx` 并写 `lt-audio-intent-v1`；`?nosplash=1` 走面板 `.audio-start`，由 `primeAudioElement()` 在点击栈内预热。
- `AudioSystem` 只读 `useSimulationStore.snapshot` 的 `time/calendar/weather/activeFestivals`，不得 import 仿真内部；`planMusic` 必须先判 `minute < 05:00` 再判白昼，否则 02:00 会误选 `bgm-day`。节庆映射 newyear/lantern/dragonboat/midautumn，四季映射 season-*。
- 区域听觉位置用 OrbitControls `target`（不是相机 position）；森林 `forest-wind`、河岸 `river-flow`、市集/官署 `market-bed`（city bus）；天气只乘 `weatherGainFactor`，不得切 BGM。
- 五组音量默认 master1 / bgm.33 / ambience.45 / city.30 / events.48；模式 auto/ambience/music/manual/muted；静音必须 `stopAll`，恢复后从当前状态重建，偏好写 `lt-audio-settings-v1`。
- `build-share` 是目录产物：HTML 内联 JS/CSS/图片，`dist-lite/audio` 复制 `public/audio` 并逐条校验 manifest SHA-256；不得把 OGG 塞进 HTML Base64。最终 HTML 5,255,520 B / SHA `955A0CAD...`，audio 18 文件 / 19,153,124 B。
- 性能 A/B 以 V1.2.7 单文件为基线、1920×1080、四节庆场景、同机位、10 轮交替，current 必须走面板真实启动音频并等待 track `readyState=4`；`npm run build` 会清空 `dist/v127.html`，A/B 前从 `docs/stage-13-v127/delivery/汴京图志-东京梦华.html` 复制，A/B 期间不得 build。

