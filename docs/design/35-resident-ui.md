# 35 · 居民与城市面板（Resident UI）

> 数据来源：`src/app/App.tsx`、`src/ui/panels/`（8 个面板 + index）、`src/ui/BuildingInfoPanel.tsx`、`src/ui/stores/resident-ui-store.ts`、`src/render/store/useSimulationStore.ts`、`src/render/store/useTownStore.ts`、`src/render/camera/CameraController.tsx`。行号为当前工作区实测。
>
> 范围：阶段 3 已有的面板、状态归属与交互链路。居民 3D 表现、跟随镜头、点选居民均未实现，见第 7 节。

## 1. 布局与数据流

`App.tsx` 只做三段式布局与系统挂载（`src/app/App.tsx:29-73`）：左侧 `ControlPanel`（31-33），中间 `TownCanvas` + 左下角 `SimulationClockPanel`（34-40），右侧标签栏与面板（42-70）。右栏当前 tab 存在 `useResidentUiStore`（20-22），不是组件本地状态——场景点选需要跨组件切换到建筑 tab（24-27）。

数据流只有一条主路：`SimulationRunner` 每 250ms 发布一次快照 → `useSimulationStore` 写入 `snapshot` / `rows` → 面板用选择器读。两个例外直接查引擎：

| 例外 | 原因 | 代码 |
| --- | --- | --- |
| 居民详情 | 快照不含选中居民，单查才能与时钟同帧 | `src/ui/panels/ResidentDetailPanel.tsx:41-44` |
| 建筑面板 | 需要任意建筑的统计，快照只带商业快照 | `src/ui/BuildingInfoPanel.tsx:61` |

这两个例外都只读，不写引擎状态，因此没有破坏「UI 不做业务决策」的约束。

## 2. 三个 store 的分界

| store | 文件 | 存什么 | 写入方 |
| --- | --- | --- | --- |
| `useSimulationStore` | `src/render/store/useSimulationStore.ts:11-26` | 模拟实例、快照、居民列表行、`selectedResidentId`、`paused`、`speed`、`error` | `runner.subscribe`（92-99）、面板动作 |
| `useResidentUiStore` | `src/ui/stores/resident-ui-store.ts:10-19` | `rightTab`、`search`、`occupationFilter`、`activityFilter` | 面板与 App |
| `useTownStore` | `src/render/store/useTownStore.ts:28-43` | world/config、选中建筑、图层、机位预设、`focusRequest` | ControlPanel、场景点选、`focusBuilding` |
| `useAppStore` | `src/ui/stores/useAppStore.ts:1-5` | 已废弃：文件头注明全仓零引用，界面状态真实归属 `useTownStore` | 无 |

三条判断规则：

- **选中居民放在 `useSimulationStore`**，因为它不只是高亮：`refresh` 把它当作 `engine.snapshot()` 的参数（`useSimulationStore.ts:72`），`selectResident` 也会立即刷新一次（42-45）。放进纯 UI store 会让「查询参数」和「展示状态」分家。
- **筛选条件放在 `useResidentUiStore`**，因为它们只影响列表渲染，不进引擎：居民列表按姓名/ID、职业名、活动三重过滤（`ResidentListPanel.tsx:36-44`），职业面板点行只是设置 `occupationFilter`（`OccupationPanel.tsx:38`）。
- **`focusBuilding` 是跨 store 的组合动作**：先按 id 找建筑，再 `selectBuilding`（town store），再 `focusOn` 入场点，最后把右栏切到建筑 tab（`resident-ui-store.ts:40-49`）。它放在 UI store 里，因为它表达的是「用户意图」，不是模拟状态。

## 3. 面板清单

`src/ui/panels/index.ts` 汇总 8 个面板；第 9 个面板 `BuildingInfoPanel` 不在 `panels/` 目录，由 `App` 直接引用（`App.tsx:58-60`）。

| 面板 | 主要输入 | 用户动作 | 行数 | 关键行 |
| --- | --- | --- | --- | --- |
| `SimulationClockPanel` | `snapshot.time`、`paused`、`speed`、`error` | 暂停/继续、六档倍速 | 57 | 12-17、24、28-50 |
| `PopulationPanel` | 总数、户数、在工作、在休息、外出、待出行、就业 | 只读 | 51 | 5-12、35、41-48 |
| `ActivitySummaryPanel` | `activityCounts` + `activityFilter` | 点行设置筛选、清除筛选 | 84 | 9-27、31-33、44-48、54-58、66-68 |
| `ResidentListPanel` | `rows`、`selectedResidentId`、三个筛选 | 搜索、筛选、选中居民 | 98 | 10、14-22、36-46、51-77、85-89 |
| `ResidentDetailPanel` | 选中 id、`engine.residentSnapshot`、`businessStats` | 定位住宅/工作地点/目标、切换家人 | 200 | 41-52、77-84、100-141、143-174、176-197 |
| `HouseholdPanel` | `rows` 按户名分组 | 选户、选成员 | 72 | 10、13-19、21-41、55-65 |
| `OccupationPanel` | `rows`、`employed`、`occupationFilter` | 点职业行筛选 | 52 | 7-18、26-38、49 |
| `BusinessPanel` | `businessStats` | 点行定位商铺 | 60 | 5、11、30-33、45-48、52 |
| `BuildingInfoPanel` | 选中建筑、`engine.buildingStatsFor`、`businessStats` | 清除选择、定位 | 120 | 38-62、77-88、91-116 |

列表侧有两个刻意的截断：居民列表只渲染前 50 行（`ResidentListPanel.tsx:10,46`），住户面板只显示 6 户且选中户置顶（`HouseholdPanel.tsx:10,36-41`）。它们都不是虚拟滚动，只是把 DOM 数量压住。

## 4. 时间条

| 控件 | 行为 | 代码 |
| --- | --- | --- |
| 时刻标签 | `DAY <n>` + `HH:MM`，来自 `formatClockTime` | `SimulationClockPanel.tsx:28-31` |
| 当日进度 | `minuteOfDay / 1440 * 100` 的百分比条 | `24`、`51-54` |
| 暂停 / 继续 | 调 `togglePause` → 引擎 `pause` / `resume` | `32-38`；`useSimulationStore.ts:46-53` |
| 六档倍速 | 直接遍历 `CLOCK_SPEEDS`，当前档高亮 | `39-50`；`clock/clock-types.ts:17` |
| 错误条 | 装配失败时显示 `error` | `19-21` |

| 截图（1600×900） | 对应状态 |
| --- | --- |
| `docs/screenshots/stage-3/ui-clock.png` | 默认 06:00、1×、未暂停 |
| `docs/screenshots/stage-3/ui-speed60.png` | 60× 运行中（与 `ui-clock` 对照可见时间推进） |
| `docs/screenshots/stage-3/ui-paused.png` | 暂停态，时间冻结 |
| `docs/screenshots/stage-3/ui-bianjing-clock.png` | 汴京风格下的同一时间条 + 右侧人口概览 |

实测：1× 跑 3 秒推进 3 分钟（06:04 → 06:07）；60× 跑 3 秒推进 191 分钟（07:40 → 10:51）；暂停 2.5 秒时间不变（11:08 → 11:08）。来源 `docs/qa/stage-3-acceptance.md:56-58`。

## 5. 右栏双 tab 与场景点选

| 环节 | 行为 | 代码 |
| --- | --- | --- |
| 场景点建筑 | `onClick` 阻止冒泡后 `onSelect(b.id)` | `src/render/town/BuildingRenderer.tsx:71`；传统建筑 `TraditionalBuildingRenderer.tsx:226` |
| 写入选中 | `selectBuilding(id)` 写 town store | `src/render/town/BuildingRenderer.tsx:120,129` |
| 自动切 tab | `selectedBuildingId` 变化即 `setRightTab("building")` | `src/app/App.tsx:24-27` |
| 默认 tab | 居民（`rightTab` 初值） | `resident-ui-store.ts:25-34` |
| 定位按钮 | 住宅 / 工作地点 / 目标地点 → `focusBuilding(buildingId)` | `ResidentDetailPanel.tsx:109,118,134` |
| 组合动作 | 找建筑 → 选中 → `focusOn(entrance, { distance: 22, height: 14 })` → 切建筑 tab | `resident-ui-store.ts:40-49` |
| 相机请求 | `focusOn` 写入 `focusRequest`（key 自增）与相机位置 | `useTownStore.ts:108-119` |
| 相机执行 | effect 一次性设置相机位置与 orbit target，之后交还用户 | `src/render/camera/CameraController.tsx:126-137` |

`focusOn` 的公式是 `[x + distance*0.62, height, z + distance*0.78]`，默认 `distance = 26`、`height = 18`、`target.y = 1.2`（`useTownStore.ts:108-119`）；`focusBuilding` 显式传 `22 / 14 / entrance.y`，是「贴近看这栋楼」的近景，和通用定位的默认值不同。`CameraController` 挂载在 `src/render/scene/TownScene.tsx:29` 与 `BianjingScene.tsx:41`，两种风格共用一套定位逻辑。

同一条链条也服务商业面板：点一行商铺 → `focusBuilding(stat.buildingId)`（`BusinessPanel.tsx:45`），所以「从商业列表进店」和「从居民详情看工作地点」走的是同一段代码。截图：`ui-locate.png`（住宅）、`ui-locate-workplace.png`（工作地点）、`ui-shop.png`（商业面板）。

## 6. 建筑活动统计

| 面板上的数 | 来源字段 | 口径 | 代码 |
| --- | --- | --- | --- |
| 计划活动 | `plannedPeople` | 目的地是本建筑的人数；住宅取 `max(人数, householdSize)` | `simulation-snapshot.ts:171-174,183,186` |
| 在岗人数 / 员工数 | `onDutyCount` / `staffCount` | 只算 `working`、`selling`、`crafting` | `145-148,175-178` |
| 当前在场 | `occupied` + `residentIds.length` | `occupied = 有计划人数 或 有员工 或 有住户` | `190-191`；`BuildingInfoPanel.tsx:88` |
| 营业状态 | `statusLabel` + 当班比 | `openingStatus`：暂停 → 营业中 → 将开张（≤30 分钟）→ 未开门 | `business-types.ts:38-44`；`simulation-snapshot.ts:150` |
| 下一活动 | `nextActivityMinute` | 相关居民 `nextActivityTime` 的最小值 | `179-182` |

两处容易误读的口径：

- **「当前在场」不是空间在场**。阶段 3 没有居民坐标与移动（见 33 篇第 5 节、34 篇第 6 节），`residentIds` 是「计划来这栋楼的人」，`occupied` 还把住户与员工算进来，所以一栋没人的住宅也会显示「有人」。
- **「在岗」比「在工作」少一类**：顶部人口概览的「在工作」含 `transporting_goods`（`simulation-snapshot.ts:202-204`），建筑面板的「在岗」不含（145-148）。码头搬运工因此计入前者、不计入后者。

`BuildingInfoPanel` 在渲染时直查引擎（`BuildingInfoPanel.tsx:61`），没有走快照；它随 `snapshot` 选择器重渲染（41 行），所以刷新频率仍是 250ms 一次，只是数据新鲜度比快照更高。

## 7. 未实现 / 留待阶段 4

| 项目 | 当前状态 | 证据 |
| --- | --- | --- |
| 居民 3D 表现 | 无。`src/render` 里的 `resident` 只出现在 store 名与颜色常量上 | 全仓无居民渲染器 |
| 跟随镜头 | 无。只有 A/B/C 机位预设与一次性 `focusRequest` | `CameraController.tsx:109-137` |
| 点击场景中的居民 | 无。场景 pick 只处理建筑 | `BuildingRenderer.tsx:71` |
| 快进按钮 | store 有 `fastForward`，无组件调用 | `useSimulationStore.ts:62-67` |
| 日程违规提示 | `scheduleIssues` 已生成，无面板读取 | `population-world.ts:35-47` |
| 列表虚拟滚动 | 无。居民列表截断到 50 行 | `ResidentListPanel.tsx:10,46` |
| 时间轴缩放 / 拖拽选时 | 无。时间轴只读展示 24 小时 | `ResidentDetailPanel.tsx:143-174` |

## 8. 验收

- `npm run typecheck` 0 错误；`npm run test -- --run` 33 个文件 / 242 个用例全过；`npm run build` 4.61s，`dist/assets/index-C_Rr7ZmD.js` 1,123.32 kB（gzip 316.64 kB）、CSS 11.23 kB。
- 汴京默认配置：100 居民 / 24 户 / 就业 45 / 商业 38 家；现代管线 72 居民 / 17 户 / 就业 0（无商业层，属预期）。
- 10 张 1600×900 截图在 `docs/screenshots/stage-3/`，与 `docs/qa/stage-3-acceptance.md:72-85` 的 UI 验收清单逐项对应。

## 9. 阶段 4 补充：行人相关的 UI 面

阶段 4 在既有八个面板之外新增四个界面件，全部只读模拟层、只写界面状态：

| 文件 | 作用 | 数据来源 |
| --- | --- | --- |
| `src/ui/panels/ResidentMovementPanel.tsx` | 总居民 / 行走中 / 等待 / 站立 / 已到达 / 导航受阻 六格，加路径缓存命中率与平均寻路耗时 | `engine.pedestrianSummary()`、`engine.pathfindingStats()` |
| `src/ui/panels/NavigationInfoPanel.tsx` | 选中居民的导航全字段（出发地 / 目的地 / 路线长度 / 已走 / 预计时间 / 导航状态 / 进度 / 受阻原因） | `engine.navigationView(id)` + `engine.residentSnapshot(id)` |
| `src/ui/controls/FollowResidentControl.tsx` | 跟随该居民 / 取消跟随 / 回到城市视角 | `usePedestrianUiStore.setFollowResident` + `useTownStore.focusOn` |
| `src/ui/controls/RouteVisibilityControl.tsx` | 路线可见与三个调试图层（步行网络 / 建筑入口 / 寻路折线），默认关 | `usePedestrianUiStore` |

### 9.1 三个验收场景按钮

`src/ui/controls/SceneControl.tsx` 挂在「居民」页签的人口概览之后，三个按钮各自跳到事件真实发生的那一分钟、摆放镜头并暂停时钟：

| 按钮 | 判定条件 | 实测落点 |
| --- | --- | --- |
| 过虹桥 | 在桥边（`kind === "bridge"`）上行走、`currentPoint.y > 1`、距桥中心 ≤ 16 m、剩余 > 12 m | DAY 02 05:50，res-0076 秦小满在虹桥拱面 |
| 商业街人流 | 扫 720 分钟，取「market-main 上正在走的人」聚类得分（邻近人数×2 + 附近店铺数）最高的一分钟 | DAY 02 11:57，14 人在走，画面里路口 3 人 + 街心 2 人 |
| 船夫上码头 | 职业为 `boat-owner` / `boatman`，`path.targetLocationId` 以 `dock-` 开头且进度在 0.6–0.88 | DAY 02 05:24，res-0050 冯小乙走向码头 #001 |

### 9.2 URL 直达参数

`src/render/store/useTownStore.ts` 的 `readBootState` 在模块加载时读取查询串，供截图与复现使用：`seed`、`style=bianjing`、`view=A|B|C`、`focus=x,z[,distance]`、`at=HH:MM|分钟数`、`warmup=0..720`、`follow=res-XXXX`。`useSimulationStore` 首次 attach 时消费 `at` / `warmup` / `follow`。
