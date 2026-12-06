# 阶段 4 验收记录：居民寻路与动态行人

本文件记录阶段 4 的实际验收命令、实测数据与已知限制。所有数字均来自本机实测，不是设计目标值。

## 1. 验收命令

| 命令 | 结果 |
| --- | --- |
| `npm run typecheck`（tsc -b） | 0 错误 |
| `npm run test -- --run` | 45 文件 / 341 用例全部通过（4.53 s） |
| `npm run build` | 通过，`dist/assets/index-9ORVD8Jx.js` 1,186.65 kB（gzip 337.32 kB），CSS 12.47 kB |
| `npm run dev` | 5199 端口启动，控制台无报错（仅 favicon 404） |

阶段 4 新增测试 12 文件 / 99 用例，逐文件实测：

| 文件 | 用例 | 覆盖 |
| --- | --- | --- |
| walk-network.test.ts | 12 | 节点/边完整性、边端点与节点重合 < 0.05 m、宽度区间、单一连通分量 |
| astar.test.ts | 10 | 最短路、启发式可采纳、cost 含 perKind、失败原因、同点路径 |
| path-cache.test.ts | 10 | 命中率、返回副本不改缓存、networkVersion 参与键 |
| route-builder.test.ts | 9 | 路径标识自增、剩余折线裁剪、预计时间换算 |
| building-connectors.test.ts | 9 | 每栋建筑有入口、门外在立面外侧、入口节点接入网络 |
| river-crossing.test.ts | 6 | 删掉桥边后南北岸不连通、只有 bridge 边可跨水 |
| travel-planner.test.ts | 7 | 按距离反推出发时间、目标已过时 late 判定 |
| pedestrian-movement.test.ts | 8 | 折线采样、按模拟秒推进、步长与速度一致 |
| pedestrian-arrival.test.ts | 5 | 到站吸附终点、位置不瞬移（相邻位移 ≤ 速度 × 步长 + 0.5 m） |
| pedestrian-avoidance.test.ts | 8 | 确定性横向偏移、上限 0.3 m、不离开走廊 |
| pedestrian-orientation.test.ts | 9 | 最短角差、插值不瞬转、角度归一到 π |
| integration.test.ts | 6 | 初始化 → 推进 → 到站 → 地图快照字段完整 |

## 2. 步行网络实测（seed little-town-001，汴京风格）

| 指标 | 数值 |
| --- | --- |
| 节点 / 边 | 239 / 269 |
| 建筑入口 | 62（每栋建筑 1 个） |
| 入口连接边 | 62 |
| 桥面边 | 2（虹桥 30.6 m、东便桥 29.0 m） |
| 河岸边 | 33 |
| 码头连接边 | 15 |
| 孤立节点 / 无入口建筑 | 0 / 0 |
| 非桥边越水（riverCrossingEdgeIds） | 0 |
| 连通分量 | 1 |
| `validateWalkNetwork` | valid = true，errors = [] |

边类型分布：street 110、alley 40、riverside 33、plaza 7、dock-connector 15、entrance-connector 62、bridge 2（合计 269）。
节点类型分布：street 90、riverside 35、alley 30、bridge 4、dock 15、entrance 62、plaza 3（合计 239）。
边宽均值 4.97 m；`validateWalkNetwork` 实测 `valid: true`、0 error、0 warning；`networkVersion = little-town-001:walk:239:269`。

现代小镇管线同样可用：84 节点 / 89 边、31 座建筑、0 桥边，校验通过。

## 3. 路径与出行实测

300 模拟分钟（06:00 起，`advanceRealMs(100)` 步进 1800 次）后：

| 指标 | 数值 |
| --- | --- |
| 出行请求 / 命中 / 未命中 | 119 / 34 / 85 |
| 平均寻路耗时 | 0.084 ms |
| 已规划 / 已出发行程 | 119 / 102 |
| 走过路的居民 | 75 / 100 |
| 单时刻在途峰值 / 均值 | 13 / 1.22 |
| 相邻帧最大位移 | 7.5 m（= 1.2 m/s × 6 模拟秒 × 避让系数，一帧一步） |
| 受阻居民（最终） | 0 |

只要没有可达路径，行人会停在原地并把状态标为 `blocked`，不会瞬移或伪造到达。

## 4. 出行时间反推

`src/simulation/resident-travel/travel-planner.ts` 用 `departureMinuteOfDay = wrapMinute(target - travelSeconds / 60)` 反推出发时刻，`late` 由 `remaining = max(0, min(1440, target - now))` 判定（目标已过即成 late，不再回绕）。日程原始数据不被改写。

## 5. 人物与动画

- 9 个 InstancedMesh 批次（body / sash / collar / head / headwear / arms / legs / shoes / burden），每批 1 次 draw call，阴影 pass 再 9 次。
- 每人 12 个实例，所有几何与材质模块级共享，运行期不新建几何。
- 8 种预设：普通居民 / 商人 / 店铺伙计 / 木匠 / 船夫 / 挑夫 / 儿童 / 老人；速度 1.2 / 1.2 / 1.2 / 1.2 / 1.2 / 0.8 / 0.9 / 0.85 m/s。
- 行走相位 `animationPhase` 与模拟时间同步推进；暂停时相位冻结，动画与运动状态分离。
- 超过 `PEDESTRIAN_HIDE_DISTANCE`（340 m）的实例写入零矩阵，不参与渲染。

## 6. 交互与调试图层

| 功能 | 实现位置 | 实测 |
| --- | --- | --- |
| 点击人物选中 | `src/render/people/pedestrian-picking.ts` | body/head 两个批次可拾取，instanceId → residentId 稳定 |
| 跟随与取消 | `src/ui/controls/FollowResidentControl.tsx` + `CameraController` | 8 方向候选 + 遮挡检测选机位，实测可用（截图 07） |
| 路线可视化 | `src/render/people/ResidentRouteRenderer.tsx` | 已走/剩余双色折线 + 起终点标记，仅选中居民显示 |
| 调试图层 | `src/render/people/NavigationDebugRenderer.tsx` | 步行网络 / 建筑入口 / 当前路径三开关，默认全关（截图 08） |
| 出行导航面板 | `src/ui/panels/NavigationInfoPanel.tsx` | 13.4 全部字段 |
| 行人统计面板 | `src/ui/panels/ResidentMovementPanel.tsx` | 六统计块 + 缓存命中率 + 平均寻路耗时 |

## 7. 截图

| 文件 | 内容 |
| --- | --- |
| `docs/screenshots/stage-4/01-street-overview.png` | 全城鸟瞰 |
| `02-commercial-street.png` | C 机位商业街 |
| `03-rainbow-bridge.png` | 虹桥与桥面 |
| `04-riverbank.png` | 河岸与驳岸 |
| `05-dock.png` | 码头与木船 |
| `06-pedestrian-detail.png` | 居民详情面板 + 场景中的人物 |
| `07-follow.png` | 跟随居民（相机遮挡候选已生效） |
| `08-debug-network.png` | 步行网络与建筑入口调试图层 |

## 8. 已知限制

1. 行人密度是真实的：任一时刻在途人数个位数到十几人（居民多数时间在自家或店内，行程多为 3 分钟短途），街道截面常常看不到人，这不是渲染缺失。
2. 引擎状态里的 `travelState` 仍由日程解析器写入，行人系统不回写引擎状态；对外快照在 `simulation-snapshot.ts` 的 `reconcileState` 里按行人运行时折叠（`moving/requested/planning` → `pending-navigation`），因此面板显示与身体位置一致，但 `engine.stateOf()` 的原始值仍是日程口径。
3. 跟随相机是 8 方向候选 + 单射线遮挡检测，居民站在屋檐下时仍可能被前景栏杆或柱挡住；没有做完整的相机碰撞体积。
4. `FAST_WALKER_SPEED`（1.35 m/s）尚无调用方，快走行为未接入日程。
5. 步行网络 `version` 只含种子与节点/边数量，同数量不同几何的改变会命中旧缓存（同一次运行内不会发生）。
6. headless + swiftshader 下实测帧率 2–5 FPS，无法用于 FPS 报告；draw call 数据由代码结构推算（9 + 9），不是硬件实测。
7. 现代小镇管线有 72 名居民，行人系统同样接入，但没有专门的商业层，出行目的地以住宅与绿地为主。

## 9. 教训

- 时间量纲必须只在一个地方定义：模拟时钟按「1 实秒 = 1 模拟分钟」推进，行人曾按 1/60000 换算，导致行人比时钟慢 60 倍。修法是在引擎里维护小数行人时钟并复用同一换算。
- 路径点顺序错误会伪装成「瞬移」：A* 反向遍历时没有翻转 `points`，折线来回折返，到站吸附时出现百米跳跃。断言应直接检查折返，而不只看总长度。
- 节点合并半径小于子边丢弃阈值时会产生孤岛：0.5 m 量化让相邻切入点分成两个节点，中间 0.4 m 子边被丢弃，整栋建筑的居民永久 blocked。合并半径必须大于丢弃阈值。

## 10. 阶段 4.1：三个验收场景

任务书把「行人穿越虹桥 / 商业街人流 / 船夫前往码头」列为比人数更能检验工程质量的三条验收线。控制台为此新增一组按钮（`src/ui/controls/SceneControl.tsx`，挂在右侧「居民」页签的人口概览之后），每个按钮自行跳到事件真实发生的那一分钟、把镜头安置到现场并暂停时钟，因此截图停在一个可复核的状态上。

| 场景 | 实测时刻 | 人物 | 画面证据 | 面板证据 |
| --- | --- | --- | --- | --- |
| 过虹桥 | DAY 02 05:50 | res-0076 秦小满（店铺掌柜） | 人物站在虹桥拱面中段，两侧勾栏与桥下水面同时可见；下一活动 05:53 当值，目标地点 店铺永乐香铺 | 出行状态 待出行；24 小时时间轴停在起居→当值的过渡带 |
| 商业街人流 | DAY 02 11:57 | res-0061 冯婉娘、res-0076 钱晓、res-0084 周阿蛮 等 | 路口 3 人 + 街心 2 人，两侧店铺带摊棚与桌案 | 总居民 100 / 行走中 14 / 等待 22 / 已到达 64；路径缓存命中 56.4%，平均寻路 0.10 ms，请求 619 / 命中 349 |
| 船夫上码头 | DAY 02 05:24 | res-0050 冯小乙（船主） | 人物沿河岸走向码头，画面顶部可见河面、木箱与系船木杆 | 目标地点 码头 #001；下一活动 05:26 当值（06:02 起为「当值 码头 #001」的连续工作段） |

三张截图入库为 `docs/screenshots/stage-4/scene-01-bridge.png`、`scene-02-market.png`、`scene-03-boatman.png`（1600×900，seed little-town-001）。

### 10.1 为场景达标本轮修掉的三处缺陷

1. **子分钟快进不推进时钟**：`SimulationClock.fastForward` 内部 `Math.floor`，场景三连续 300 次 `engine.fastForward(0.1)` 时时钟一分钟都没走，行人却已经走了 30 模拟分钟（HUD 冻在 05:23、面板活动停在「起居」）。修法：`SimulationEngine` 维护 `clockRemainder` 累积小数，攒够整分钟才推时钟，完整跨度交给行人层。
2. **大步长被 `MAX_SUBSTEPS` 截断**：`fastForward(180)` 一次到达时，`stepAgents` 的步数上限 12 会让每人只走 1.2 模拟分钟的路。修法：`PedestrianSystem.advance` 按 `ADVANCE_CHUNK_MINUTES = 1` 分块重放，一次大跳跃与 180 次一分钟步进的落点一致。
3. **在途状态不进快照**：`reconcileState` 只折叠 `arrived`，正在走的人面板仍显示「目标 民居 / 无需出行」。修法：`moving/requested/planning` 折叠成 `pending-navigation` 并带 `destinationLocationId`。

### 10.2 为让人流真实出现所做的日程调整

`src/simulation/schedules/schedule-generator.ts` 的 `applyErrands` 把一部分「在自家完成」的 `eating / family_time / resting / socializing` 时段改到 150 m 内的茶坊与酒楼（时间不变，seed 命名空间 `<seed>:errand:<residentId>`（`schedule-generator.ts:98`），儿童不参与，`ERRAND_CHANCE = 0.55`、`ERRAND_MIN_MINUTES = 45`、`ERRAND_MAX_PER_RESIDENT = 2`、`ERRAND_MAX_METRES = 150`（`:71-74`））。这是商业街在走人数从 9 升到 14 的真实来源，不是人为塞人。

### 10.3 密度上限（如实记录）

当前住宅容量（`deriveHousingCapacity`，4–7 人/宅）把 seed little-town-001 的人口卡在 100 人 / 24 户，`targetResidents` 传 100 或 160 都得到同样的 100 人。本轮扫到的峰值画面是 14 人在走（DAY 02 11:57，见上表），单机位画面里通常能同时看到 3–5 人。要显著提高街面密度必须先增加民居数量，属世界生成范围，不在本阶段伪造。

### 10.4 一个渲染教训

`PedestrianRenderer` / `ResidentRouteRenderer` 曾给 `<primitive>` 挂 `dispose={null}`，而二者持有的是模块级共享几何与材质——世界重建后旧对象被 R3F 卸载，共享资源被一并释放，下一次重建就没有行人。已移除 `dispose={null}` 并用「过虹桥 → 重新生成 → 再过虹桥」验证行人仍正常渲染。

### 10.5 本轮回归

`npm run typecheck` 0 错误；`npm run test -- --run` 45 文件 / 341 用例全过（四个临时探针已删除，探针存在时为 49 / 345）。
