# 56 · 桥孔净空与降桅（Bridge Clearance and Mast）

> 数据来源：`src/simulation/bridge-navigation/bridge-clearance.ts`（56 行）、`mast-control.ts`（77 行）、`boat-bridge-scheduler.ts`（61 行）、`bridge-traffic-zone.ts`（21 行）、`src/world/bridges/rainbow-bridge-generator.ts`（97 行）、`src/render/bridges/bridge-geometry.ts`（237 行）、`src/simulation/boats/boat-agent.ts`（286 行）。行号为当前工作区实测。
> 范围：船怎么知道"过不去"、怎么排队、桅杆怎么升怎么降。航道与泊位见 54，船型见 55。

## 1. 设计目标与边界

### 1.1 目标

- 净空**从三维几何算出**，不是手写常量：改桥高、改河宽、改桥厚，船的限制自动跟着变。
- 大船过桥要"减速—降桅—等预约—穿桥—升桅"，这一串动作在画面上看得见，而不是一帧瞬移。
- 一座桥同一时刻只允许一艘船穿洞，两船对撞不可能发生。
- 桅杆只受"船此刻真正所在的那座桥"支配，不会全程抖动。

### 1.2 不做什么

1. 不做真实流体与桥墩绕行：桥孔内没有横向避让，只有"进 / 不进"。
2. 不做桥面与船的时间耦合（桥上有车时船不用等，反之亦然）。
3. 不做开启式桥、闸门、纤道、拉纤过桥。
4. 不做桅杆与桥面碰撞的物理检测，只有高度不等式。
5. 不做多船并行穿洞（即便桥孔 22 m 宽，也只放一艘）。

## 2. 数据结构

### 2.1 BridgeClearanceConfig

| 字段 | 类型 | 语义 | 代码行 |
| --- | --- | --- | --- |
| `bridgeId` / `name` | `string` | 桥身份 | `bridge-clearance.ts:16-17` |
| `waterLevel` | `number` | 水面标高，当前恒为 0 | `:18` |
| `deckCrownY` | `number` | 桥面顶点标高 | `:19` |
| `deckUndersideY` | `number` | 桥底标高 | `:20` |
| `openingWidth` | `number` | 桥孔净宽（沿河方向） | `:21` |
| `openingHeight` | `number` | 桥孔净高（水面到桥底） | `:22` |
| `approachDistance` | `number` | 引航道长度，预约区半径 | `:23` |
| `clearanceSafetyMargin` | `number` | 桅顶富余 | `:24` |

### 2.2 MastStatus 与状态机

`MastStatus { state: "raised" | "lowering" | "lowered" | "raising"; extension: number }`（`mast-control.ts:6`）；`MastController`（`:15`）持 `raisedSeconds/loweringSeconds` 与当前 `extension ∈ [0,1]`。

| 方法/属性 | 语义 | 代码行 |
| --- | --- | --- |
| `request(raised)` | 幂等切换目标；已在目标态不重启动画 | `:38-46` |
| `advance(seconds)` | `extension -= seconds / max(1, loweringSeconds)`；升桅同构 | `:51,:57` |
| `isDown` | `lowered` 或（`lowering` 且 `extension ≤ 0.02`） | `:69-71` |
| `fitsUnder(openingHeight)` | `mastHeight * extension + margin ≤ openingHeight` | `:74-76` |
| `isBusy` | 正在升降 | `:66` |

`Math.max(1, …)` 是兜底：`loweringSeconds` 为 0 时不会除零，最慢按 1 秒算。

### 2.3 过桥预约

`BoatBridgeScheduler`（`boat-bridge-scheduler.ts:9`）每座桥一份 `Reservation { boatId, expiresAt }`：`canEnter` 允许"空 / 本人 / 已过期"三种情况（`:18-23`），`enter` 写入 `minute + holdMinutes`（`:25`），`release` 只删自己持有的那份（`:29-32`），`prune(liveBoats)` 清掉已消失的船（`:39-48`）。默认 `defaultHoldMinutes = 4`（`:13,16`）。

`BridgeCrossingPlan { bridge, clearance, enterAt, holdMinutes }`（`:55`）是这条协议的对外形状。

### 2.4 桥区几何判定

| 函数 | 判据 | 代码行 |
| --- | --- | --- |
| `bridgeZoneOffset(position, bridge)` | `position.x − bridge.center.x`（河沿 x 轴走） | `bridge-traffic-zone.ts:5-7` |
| `isInBridgeZone` | `\|offset\| ≤ approachDistance + margin`（调用传 6） | `:9-11` |
| `isUnderArch` | `\|offset\| ≤ openingWidth / 2` | `:14-16` |
| `isPastBridge` | `offset × sign(direction) > openingWidth / 2` | `:18-21` |

## 3. 公式

### 3.1 净空四步（三维模型 → 数字）

1. **桥面拱线**：`bridgeDeckHeight(bridge, t) = 0.55 + archRise × 4t(1−t)`（`rainbow-bridge-generator.ts:62-67`）。虹桥 `archRise = clamp(2.6 + width × 0.12, 3, 6.5)`，河宽 24 → **5.48**；平桥 `archRise = max(2.4, depth + 0.7)`，河深 2.6 → **3.30**（`:30-44`）。
2. **桥面顶点**：`t = 0.5` 处 → 虹桥 `0.55 + 5.48 = 6.03`，东便桥 `0.55 + 3.30 = 3.85`。
3. **桥底**：`deckUndersideY = deckCrownY − DECK_THICKNESS − ARCH_DROP = crown − 0.24 − 0.42`（`bridge-clearance.ts:32`）→ 虹桥 **5.37**，东便桥 **3.19**。这两个常数与渲染层同值（`bridge-geometry.ts:8,10`），注释里写明是"镜像"，改一处必须改两处（`bridge-clearance.ts:5-9`）。
4. **桥孔净宽**：`openingWidth = min(max(4, river.width − 2), max(4, bridge.span − ABUTMENT_INSET × 2))`（`:34`），两侧都得 22 m：河宽 24 − 2 = 22，桥跨 28 − 2×2 = 24 → 取小 22。

于是：虹桥 `deckCrownY 6.03 / deckUndersideY 5.37 / openingWidth 22 / openingHeight 5.37`；东便桥 `3.85 / 3.19 / 22 / 3.19`。

### 3.2 逐型判据（`mast + 0.35 > openingHeight` 才必须降）

| 船型 | 桅高 | +0.35 | 虹桥 5.37 | 东便桥 3.19 |
| --- | --- | --- | --- | --- |
| 漕船 | 13.5 | 13.85 | 必须降桅 | 必须降桅 |
| 货船 | 11.0 | 11.35 | 必须降桅 | 必须降桅 |
| 客船 | 9.0 | 9.35 | 必须降桅 | 必须降桅 |
| 客货两用 | 10.0 | 10.35 | 必须降桅 | 必须降桅 |
| 游船 | 5.0 | 5.35 | **可直过** | 必须降桅 |
| 小船 | 3.2 | 3.55 | **可直过** | 必须降桅 |

`maxPassingHeight = openingHeight − 0.35`（`:54-56`）给出的是"不降桅能过的最大桅高"：虹桥 5.02 m、东便桥 2.84 m。任务书原话"六型桅高全部高于虹桥 5.37 m"与代码不符——游船 5.0 m 与小船 3.2 m 都低于 5.37 m，在虹桥下无需降桅；只有东便桥（3.19 m）才让六型全降。本表是逐型算过后的结论，请以本表为准。

### 3.3 预约时长

`estimateCrossingMinutes = max(1, ceil((openingWidth + 12) / max(0.4, speed) / 60) + 1)`（`boat-agent.ts:205-208`）：漕船 1.6 m/s → `ceil(34/1.6/60)+1 = 2` 分钟；游船 2.1 m/s → 2 分钟；小船 1.3 m/s → `ceil(34/1.3/60)+1 = 2`。恒 ≥1 分钟，避免"进桥即过期"的抖动。

### 3.4 一帧内的判定顺序（`updateBridge`，`boat-agent.ts:129-210`）

1. `mast.advance(seconds)` 推进桅杆动画。
2. 若已有目标泊位且剩余 ≤ `BERTH_APPROACH`（26 m），直接返回"不拦"，先靠泊（`:134-141`）。这条注释写明：否则船会在已经穿过的桥下死等。
3. 离开桥区但未穿桥 → 释放预约（`:145-152`）。
4. 无航线 → 请求升桅并放行。
5. 找出"真正把船包住的那座桥"（`:163-167`）。注释解释了为什么不能遍历所有桥：否则桅杆整趟航次上下抖动。
6. `mustLower = needsMastLowering(mastHeight, active.clearance) || river === undefined`（`:175`）：有桥必降；没有河（图纸上没河的世界）也降，保持行为一致。
7. 未降到位 → `state = "waiting"`、`waitingForBridge` 记桥名，返回"拦"。
8. `scheduler.canEnter` 不通过 → 同样等待。
9. 进桥洞且未登记 → `enter(hold = estimateCrossingMinutes)`；`isPastBridge` → `release`。

## 4. 决策与理由

### 4.1 为什么净空要算，而不是写死 5.37

写死一个数最省事，但桥高是 `archRise` 的函数，`archRise` 又是河宽的函数（`2.6 + width × 0.12`）。河宽从 24 改到 30，桥面就抬高 0.72 m，写死的净空立刻变成谎话，而且这种谎话只在视觉上看得出来（船穿进桥面）——最难查的一类 bug。代价是 6 行公式与两处常数镜像；收益是"改世界不用改常量"。

### 4.2 为什么桅杆是连续 `extension`，不是布尔

布尔最简单，但画面上桅杆会一帧折断。`extension ∈ [0,1]` 让渲染能每帧线性插值，也让 `fitsUnder` 可以在升降过程中判"已经够低了"（`mast + margin ≤ openingHeight`），而不必等动画彻底结束。`isDown` 用 `extension ≤ 0.02` 而不是 `=== 0`，是为了避免浮点永远差一点、船永远等下去。

### 4.3 为什么一座桥只放一艘船

桥孔 22 m 宽，理论上并排三艘漕船都够。但"进桥洞"这件事真正约束的是一段**唯一的通道**：两船在洞里互让没有横向自由度（没有 `laneOffset` 车道概念，见 54），一旦撞上就是永久互锁。用预约把通道当临界区，代价是排队（实测等桥 860.5 分钟），收益是"不可能出现两船卡在洞里"这个性质——在无人工干预的模拟里，这个性质比吞吐重要。

### 4.4 为什么只有"所在桥"能驱动桅杆

第一版遍历所有桥取最严净空，结果是船在河中央就开始降桅、过了桥又升、再降——桅杆全程抖动，且降桅次数被算成过桥次数的数倍。改成 `passes.find(在区域内 || 在洞下)` 后，桅杆只在真正要穿的那座桥附近动。这条修正写在 `boat-agent.ts:161-162` 的注释里。

### 4.5 与阶段 4 步行网络的取舍

桥在阶段 4 已经有了：`WalkEdge` 带 `bridgeId`、`layer` 把桥面高度与地面分开、桥面边宽 6 m。水运这一层**没有重建桥**，而是：

- 桥的几何继续来自 `world/bridges`（`BridgeSpan`），净空模块只读 `bridge.span / river.width / river.depth`；
- 桥的通行权继续由 `WalkEdge.bridgeId` 与车辆网 `TransportEdge.bridgeId` 承担（见 50 的桥边 `te-0205`/`te-0206`）；
- 船只额外拿到"桥下这条路"：`waterway-generator.ts:105-142` 为每座桥造两个 `bridge-approach` 节点（南/北），带 `bridgeId` 与 `maxSpeed 1.6`、`costFactor 1.15`。

也就是说：**桥面上是车与人的路，桥洞下是船的路，两者共用同一份桥的几何，但不共用通行数据**。这是"适配而非重造"在水陆交界处的具体做法——如果船这一层自己再算一遍桥高，就会出现"车能过、船说不能过"的双份真值。

## 5. 实测数字

- 桥孔（本阶段验收实测）：虹桥 `openingWidth 22 / openingHeight 5.37 / deckCrownY 6.03 / deckUndersideY 5.37`；东便桥 `22 / 3.19 / 3.85 / 3.19`。
- 450 模拟分钟（本阶段验收实测）：虹桥通行 **221** 次（末次持有者 `bt-000`）、东便桥 **9** 次；两者共 230 次。
- 降桅 **524** 次、等桥合计 **860.5** 分钟（12 艘船、450 分钟）。降桅计数在"由升桅/静止转入降桅"时 +1（`boat-agent.ts:107-111`），同一桥区反复请求不重复计；524 ≈ 230 次的 2.3 倍，差额来自返程、巡游与"靠近后又离开"的航次。
- 平均每次过桥的等待 = 860.5 / 230 ≈ **3.74 分钟**，其中降桅本身约 0.5–0.67 分钟（30–40 s），其余是排队与降桅期间停船。
- 实时交通快照：`bridgeWaiting 4`、`blockedVehicles 0`；船终局 `sailing 1 / waiting 4 / docked 2 / unloading 5 / blocked 0`。
- 桥孔对通行量的分布极不对称：**虹桥 221 : 东便桥 9**。原因在陆侧——东便桥桥面可用宽 1.4 m，只放独轮车/人力车/轿子（见 50 的 `te-0206`），所以过桥的船绝大多数走虹桥这一路。

## 6. 已知限制与艺术化假设

1. **净空只看高度**：不检查船宽与桥孔宽度的斜穿间隙、不检查桅杆倾斜后的水平投影。`openingWidth 22 m` 远大于最宽船 4.6 m，当前从未触发。
2. **`ARCH_DROP` 与 `DECK_THICKNESS` 是两处硬编码的镜像**（`bridge-geometry.ts:8,10` 与 `bridge-clearance.ts:10-11`）。注释已写明，但没有编译期约束；改一处忘另一处会让船"穿桥面"或"无谓等待"。
3. **一次只有一艘船穿洞**，吞吐被预约串行化；真实汴河是全城最堵的水道，本作反而偏保守。
4. **预约过期靠 4 分钟兜底**：船若卡在桥区不动，4 分钟后别的船可以进来，此时洞内可能已有两条船（`canEnter` 只看时间戳，不看洞内实际占位）。实测未发生，但这是设计上的漏洞。
5. **没有声音与视觉提示**：降桅只有几何动画，没有号子、没有船工跑动（`boat-parts.ts` 的船员站位是常量）。
6. **降桅耗时是玩法参数**：40 s（漕船）是让船在 34 m 引航道内完成动作的取值，图像材料只能证明"要降"，不能证明"降多久"。
7. **未实现**：桥面与船的互锁、闸门、纤道、夜间闭桥。

## 7. 验证位置

- `tests/transport/bridge/bridge-clearance.test.ts`：两座桥的 `clearance` 推导与本文件 3.2 的逐型判据（`:58-63,73-81`）。
- `tests/transport/bridge/mast-control.test.ts`：`MastController` 的升降、`isDown` 与 `fitsUnder`（`:18-112`）。
- `tests/transport/bridge/boat-bridge-crossing.test.ts`：`BoatBridgeScheduler` 的放行条件与单船过桥时间线（`:33-147`）。
- `mastLowerings 524`、`waitingMinutes 860.5`、每桥 `crossings` 为 450 分钟验收实测。
- 桥几何：`src/render/bridges/bridge-geometry.ts:49`（拱线与桥面同线）、`:230`（合批入口）。