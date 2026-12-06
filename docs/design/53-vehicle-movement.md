# 53 · 车辆运动（Vehicle Movement）

> 数据来源：`src/simulation/vehicles/vehicle-movement.ts`（75 行）、`vehicle-steering.ts`（29 行）、`vehicle-agent.ts`（192 行）、`vehicle-following.ts`（41 行）、`src/simulation/traffic/*`、`src/simulation/transport-runtime.ts`。行号为当前工作区实测。
> 范围：车沿 52 算出的折线怎么动、怎么让、怎么死锁后自救。装卸与任务见 58，跨桥与船闸见 56。

## 1. 设计目标与边界

### 1.1 目标

- 每台车是一个**沿折线前进的点**，位置、朝向、轮转角、状态都由当步的 `(seconds, speedFactor)` 决定，可重放、无随机。
- 让行不是特例：对向窄道、前车、行人三者用同一套"当前速度 → 有效速度"的乘法降速链。
- 任何降速链都不能产生永久死锁；真卡住了要有可观测的自救行为。

### 1.2 不做什么

1. 不做车辆动力学：没有加速曲线、没有惯性、没有轴距与转向几何，朝向直接由折线切线加最大角速度限制得到。
2. 不做碰撞解算：不推挤、不弹开、不重新规划绕行，只在速度上退让。
3. 不做车道级定位：车沿折线中心行进，没有左侧/右侧偏移（`laneOffset` 只有船有，见 54）。
4. 不做倒车与多段掉头：转角靠 `turnHeading` 限速，不做三点掉头。
5. 不做人身交互：行人不会被撞、不会被推开，只让车减速。

## 2. 数据结构与公式

### 2.1 状态机

`VehicleMovementState` 共 10 态（`vehicle-types.ts`）：`idle`、`loading`、`ready`、`moving`、`slowing`、`waiting`、`turning`、`unloading`、`blocked`、`arrived`。每帧只写一次状态（`vehicle-agent.ts:172`）：转角附近 `turning`、前车 < 6 m `slowing`、其余 `moving`；让行写 `waiting`，无路可走写 `blocked`。

### 2.2 折线采样

`sampleVehiclePolyline(points, distance, turnRadius = 2.5)`（`vehicle-movement.ts:29`）返回 `{ position, heading, segmentIndex, nearCorner }`：

- 位置按累计弧长在折线上插值；朝向取所在段的切线（`:50`）。
- `nearCorner` 的判据是"距任一拐点的剩余距离 < `turnRadius`"（`:49`），即 2.5 m 外开始减速、过弯后再放开。
- 折线走完时吸附到末点并把朝向保留为最后一段切线（`:56`），避免到站瞬间朝向跳变。

### 2.3 速度合成

`effectiveSpeed`（`:60-75`）是一串**顺序相乘**，顺序有语义：

```
speed = min(baseSpeed, speedCap)
if nearCorner:        speed ×= 0.62
if pedestrianAhead>0: speed ×= (pedestrianAhead > 2 ? 0.15 : 0.45)
safeGap = 2.2 + vehicleLength × 0.5
if gapAhead < safeGap:          speed ×= 0.25
if gapAhead < safeGap × 0.55:   speed = 0
speed = max(0, speed)
```

- `baseSpeed` 是预设速度（见 51），`speedCap` 是本次路线所有边 `maxSpeed` 的最小值（`vehicle-system.ts:154-159`）——只要路线含一条巷子，全程都按巷速上限跑。
- 行人因子只有两档（`>0` 与 `>2`，`:70`），不做连续插值；探针点在车头前方 `length × 0.5 + 1.4` 处，半径 2.6 m（`vehicle-system.ts:195`）。
- 前车安全距随车长变化（`:71`），所以驼队（7.5 m）比独轮车（1.5 m）留出更大的净空。
- 两个前车阈值是**乘 0.25 与归零**，不是线性刹车：这是刻意的，折线运动没有惯性，线性减速会让车在最后一厘米磨蹭。

### 2.4 转向与轮转

- `MAX_YAW_RATE = 1.1 rad/s`（`vehicle-steering.ts:2`），`turnHeading` 每步最多转 `rate × seconds`（`:11-16`），永远走最短符号角（`angleDelta`，`:4`）。
- `advanceWheelAngle(current, metres, radius) = metres / radius`（`:26-29`），轮转角只用于渲染；车辆代理传固定半径 0.42（`vehicle-agent.ts:187`），不读预设的 `wheelRadius`。

### 2.5 跟车与让行

`gapAheadOf`（`vehicle-following.ts:13-29`）在 14 m 视野内找同向最近车：`along > 0` 且 ≤ 14，横向偏差 > `(w1 + w2) / 2 + 0.35` 的忽略，距离扣掉两车半长。`reserveSpace`（`:32-41`）沿前方三个采样点、以 `radius + width × 0.6` 判占用，用于出院子前确认不会顶到人。

`NarrowRoadControl`（`src/simulation/traffic/narrow-road-control.ts:13-22`）按边发一张令牌：同向共享、异向则后来者记一次 `waits` 并进 `waiting` 集合。`TrafficController.update`（`traffic-controller.ts:64-72`）**每分钟**按 id 升序重算一次占用，因此低 id 车稳定优先，结果不随帧率抖动。

### 2.6 僵局自救

`vehicle-agent.ts:162-164`：当目标速度为 0、已停滞超过 90 秒、且车头前没有任何行人时，以 `min(0.35, maxSpeed × 0.3)` 缓慢挤过。注释写明了原因——两台对向车互把对方判为"前方有车"会永久冻结。这是一处**故意违反让行规则**的补丁，代价记在 5.3。正常前进时 `stallSeconds` 归零（`:189`）。

## 3. 决策与理由

### 3.1 为什么不做真正的车辆运动学

本作有 22 台车与 1000+ 居民，瓶颈在每帧的代理更新与渲染批次，不在转向精度。折线采样 + 角速度上限已经能让转弯"看起来像在转弯"，而真正的运动学（轴距、最小转弯半径、侧滑）需要每车每步解一次约束，收益是偶尔更真实的倒车姿态。YAGNI。

### 3.2 为什么让行用乘法降速而不是排队模型

乘法降速是**无状态**的：只要知道当前速度、前车距、行人数量就能算，不需要维护队列、预约与超时。22 台车的场景里排队模型带来的是"更真实的等待感"，代价是一整套容易死锁的状态机。当前选择把复杂度留给了窄道令牌与僵局补丁这两处局部机制。

### 3.3 为什么窄道令牌按分钟而不是按帧

按帧判定会让两台车在相邻帧互相夺锁，产生高频抖动；按分钟重算（`traffic-controller.ts:64-72`）让同一分钟内的占用保持稳定，且 id 升序保证确定性——同样的 sim 输入，锁的归属完全可复现。

### 3.4 与阶段 4 步行网络的关系

车辆折线直接来自 50 的边 `points`，而边的 `points` 继承自阶段 4 的步行网络折线。复用这份几何意味着车与行人踩在同一条线上：**不需要两套坐标系、不需要重新采样、不需要额外的地形适配**。代价是车辆无法拥有"更顺滑的车道曲线"——折线有多少个拐点，车就得转多少次。若重造一张车行图，第一件要做的事就是把步行折线重采样成平滑曲线，而这一步会让桥头与巷口的连接点与步行网错开，进而使 57 的泊位与 50 的装卸区失去共享坐标。

## 4. 实测数字

`little-town-001`，450 模拟分钟（05:00–12:30，900 步）：

| 指标 | 值 |
| --- | --- |
| 在途车辆均值 | 8.47 |
| 在途峰值 | 17 |
| 总里程 | 1726.7 m（`totalDistance` 1726.664） |
| `blocked` 车辆 | 0（全程） |
| 终局状态 | moving 6、turning 4、waiting 5、ready 3、unloading 4 |
| 终局均速 | 0.22 m/s（含装卸与等待的 12 台在册车） |
| 窄道占用 / 等待 | 0 次 / 0 次（`narrowClaims` / `narrowWaits`） |
| 行人让行计数 | 0（`pedestrianYields`） |
| 等桥车辆 | 4（`bridgeWaiting`，终局快照） |

窄道锁一次都没触发，说明 35 条窄边上的车流始终没有出现对向冲突——车少、且装卸区分布让对向相遇概率很低。这个数字同时也是"当前不需要排队模型"的证据（3.2）。

## 5. 已知限制与艺术化复原假设

1. **没有加速与惯性**：车从静止到满速是一帧内完成（除低因子扣减），视觉上会有"弹射"感。
2. **轮转角半径写死 0.42 m**（`vehicle-agent.ts:187`），与预设里 0.34–0.5 m 的 `wheelRadius` 不一致，轮子转速与车长不完全匹配。
3. **僵局补丁会穿模**：挤过时不做碰撞检测，两车可能短暂重叠。
4. **行人让行因子只有两档**，且 `pedestrian-vehicle-interaction.ts:16` 的 `vehicleYieldFactor`（1 / 0.45 / 0.25 / 0.12）在 `src/` 里未被调用——它是与 `effectiveSpeed` 重复的第二套阶梯，当前是死代码。
5. **窄道令牌只按边，不按整条街**：连续三条窄街要连抢三次锁，中间可能被插队。
6. **`isNarrow` 与 `needsPassingSpace` 两套概念并存**：前者是边的几何属性，后者是车辆的行为属性，当前没有任何一处把二者关联起来（`needsPassingSpace` 未参与判定）。
7. **没有坡度与路面抓地**：虹桥拱面与平地同速，只有 `bridge` 类型的 `maxSpeed` 折扣在起作用。

## 6. 验证位置

- `tests/transport/vehicle-movement.test.ts` 折线采样、转角判定与速度合成的各分支。
- `tests/transport/vehicle-steering.test.ts:11` 角速度上限；`:25` 按上限转而不是瞬转；`:54` 轮转按 `metres / radius`。
- `tests/transport/vehicle-following.test.ts` 前方车检测的视野、横向阈值与半长扣减。
- `tests/transport/pedestrian-interaction.test.ts:26-56` 行人计数与 `vehicleYieldFactor` 的单调性（注意 5.4 的未调用事实）。
- `tests/transport/integration/end-to-end-transport.test.ts` 让 22 台车同场推进，第 4 节的在途均值、峰值与总里程可在该用例的 450 分钟版本里复现。