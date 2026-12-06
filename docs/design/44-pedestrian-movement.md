# 44 · 行人运动（Pedestrian Motion）

> 数据来源：`src/simulation/pedestrians/`（8 个文件）、`src/simulation/runtime/simulation-engine.ts`、`src/simulation/clock/simulation-clock.ts`、`src/render/people/`。行号为当前工作区实测。
>
> 范围：一个行人如何沿折线前进、如何转向与让路、位移为何有界。谁该出门、走哪条路由 `docs/design/43-resident-travel-system.md` 负责；时钟的暂停/快进语义见 `docs/design/30-city-time-engine.md`；人物几何与步态动画见 `docs/design/45-pedestrian-animation.md`。

## 1. 时间量纲

### 1.1 三层时间

| 层 | 单位 | 推进方式 | 代码 |
| --- | --- | --- | --- |
| 真实时间 | 毫秒 | `requestAnimationFrame` 的 `elapsed`，不裁剪 | `simulation-runner.ts:42-47` |
| 时钟 | 整模拟分钟 | `msPerMinute = 1000 / speed` 的累加器，凑满一分钟进一分钟 | `simulation-clock.ts:98-110`（第 102 行） |
| 行人 | 连续模拟分钟（小数） | `pedestrianMinute` 直接累加 `elapsedMs * speed / 1000` | `simulation-engine.ts:88-99`（第 93-94 行） |

语义锚点：时钟类注释写明「x1 speed means one simulated minute per real second」（`simulation-clock.ts:28-30`）。于是 1× 下 **1 实秒 = 1 模拟分钟 = 60 模拟秒的行走量**；60× 下 1 实秒 = 60 模拟分钟。

### 1.2 为什么行人要自己的累加器

时钟只在整分钟边界发 `clock-tick`（`simulation-clock.ts:134-144`），而行人需要亚分钟推进才能走成连续轨迹。引擎因此维护 `pedestrianMinute`（构造时等于 `clock.totalMinutes`，`simulation-engine.ts:57`），每帧：

```
simMinutes = elapsedMs * clock.speed / 1000      // 第 93 行
pedestrianMinute += simMinutes                    // 第 94 行
pedestrianSource?.advance(simMinutes, pedestrianMinute)  // 第 95 行
```

`fastForward` 走同一入口：引擎先把小数分钟累进 `clockRemainder`，够一分钟才 `clock.fastForward(whole)`，同时把**完整跨度**交给行人（`src/simulation/runtime/simulation-engine.ts:57-60`、`:106-120`）。所以连续 `fastForward(0.1)` 三百次不会让时钟冻在原点，这是阶段 4.1 修掉的一个真缺陷（修前 HUD 停在 05:23，行人已走了 30 模拟分钟）。

## 2. advance 的两件事

`PedestrianSystem.advance(simMinutes, atMinute)`（`pedestrian-system.ts:88-110`）：

1. 非法/零推进直接返回（第 91 行）；记录 `lastAtMinute` 与本次推进量到指标里（`92-93`）。
2. 计划节流：距上次计划 ≥ `PLAN_INTERVAL_MINUTES = 0.2` 模拟分钟才调用 `planTrips`（`95-98`，常数在 `41`）。计划用 `wrapMinute(atMinute)` 的日内分钟（第 94 行）。
3. 运动步进：`stepAgents(simMinutes, atMinute)`（第 99 行）——**每一帧都走**，不受计划节流影响。

## 3. 固定子步

### 3.1 切分规则

```
steps       = min(MAX_SUBSTEPS, max(1, ceil(simMinutes / 0.1)))   // 第 298 行，MAX_SUBSTEPS = 12（第 42 行）
stepMinutes = simMinutes / steps                                  // 第 299 行
```

目标是让单步不超过 0.1 模拟分钟（6 模拟秒）；超过 1.2 模拟分钟的推进一律被压成 12 步（`Math.ceil(1.2/0.1)=12` 是临界点）。每步都对所有行人执行一次 `stepAgent`（`300-303`）。

| 场景 | 单帧推进 `simMinutes` | 子步数 | 单步分钟 | 单步秒 | 成年人上界（1.2 m/s + 0.3 m） |
| --- | --- | --- | --- | --- | --- |
| 1×，100 ms 帧 | 0.1 | 1 | 0.1 | 6 | 7.5 m |
| 60×，16.7 ms 帧 | ≈1.0 | 10 | 0.1 | 6 | 7.5 m |
| 60×，100 ms 帧 | 6 | 12（截断） | 0.5 | 30 | 36.3 m |
| 60×，250 ms 帧 | 15 | 12（截断） | 1.25 | 75 | 90.3 m |

### 3.2 每步重建 8 m 空间网格

`stepAgents` 在每步开头调用 `rebuildGrid`（第 301 行）：清空并按当前 `transform.position` 重新插入所有行人（`346-351`）。网格实例是 `new PedestrianSpatialGrid(8)`（第 63 行），即 **8 m 单元格**（`pedestrian-spatial-grid.ts:14` 的 `cellSize = 8`，`range = 512` 把索引夹在 ±4096 m，`49-51`）。

代价是每子步 O(N) 次 `Map` 插入；收益是查询只看邻格——2.2 m 半径只需扫 1 格（`cellsToScan = max(1, ceil(radius/cellSize))`，`pedestrian-spatial-grid.ts:32`），命中后按 id 排序返回（第 45 行），因此同输入的邻居顺序确定。

## 4. 折线取样：position 只来自路径

`sampleAtDistance(points, distance)`（`pedestrian-movement.ts:19-39`）：

- 空/单点折线有专门返回值（`20-21`），不抛异常。
- 从 0 累加各段长度，走到 `distance` 落在哪段就在那段内线性插值（`22-35`）；`t` 被夹在 `[0,1]`（第 28 行），`distance` 本身先 `Math.max(0, distance)`（第 22 行）——负距离不会反向外插。
- 朝向 `heading = Math.atan2(b.x - a.x, b.z - a.z)`（第 31 行）：**以 +Z 为前、绕 Y 轴的方位角**，与 Three.js 的 `rotation.y` 同向。
- 返回 `segmentIndex = i - 1`（第 32 行），供运行时的 `currentPointIndex` 使用。
- 超出总长时返回最后一点（`37-38`），不会越界。

因为 `y` 也参与插值（第 30 行），桥面坡度会自然体现在高度上——行人没有单独的「上桥」逻辑。

## 5. 朝向：转角是弧不是折

`turnToward(current, target, simSeconds, rate = 3.2)`（`pedestrian-orientation.ts:13-18`）：

1. `angleDelta` 取 `(-PI, PI]` 的最短有符号差（`2-7`）。
2. 每模拟秒最多转 `rate = 3.2` 弧度；差值不足一步就直达目标（第 16 行），否则只走 `sign(delta) * rate * simSeconds`（第 17 行）。

90°（1.571 rad）转角需要 `1.571 / 3.2 ≈ 0.49` 模拟秒，即约 0.008 模拟分钟——60× 下远小于一帧，所以正常速度下看到的是瞬间完成的小弧；1× 下则明显可见。`simSeconds` 来自 `stepMinutes * 60`（`pedestrian-system.ts:317`），所以倍速不会改变「每秒转多少度」，只会让每帧转更多。

## 6. 避让与人群降速

### 6.1 laneSign 由 id 哈希决定

`laneOf(residentId)`：`hash = (hash * 31 + charCodeAt(i)) | 0`，取 `(hash & 1) === 0 ? 1 : -1`（`pedestrian-avoidance.ts:46-50`）。同一居民永远走同一侧，不需要存储；测试断言 60 个 id 里两侧都出现（`tests/navigation/pedestrian-avoidance.test.ts:78-96`）。

### 6.2 横向推挤有 0.3 m 硬上限

`resolveAvoidance(residentId, position, heading, grid)`（`pedestrian-avoidance.ts:18-44`）：

1. 取 2.2 m 内的邻居并排除自己（第 25 行）。
2. 距离 ≤ `PERSONAL_SPACE = 1.1`（第 11 行）的人计入 `close`，并按 `laneSign * (1.1 - distance) * 0.25` 累加 `push`（`28-33`，第 32 行）。
3. 横向偏移 `lateral = clamp(laneSign * 0.16 + push, -0.3, 0.3)`（第 34 行，`MAX_LATERAL = 0.3` 在第 10 行）。
4. 沿朝向的**左法线**偏移：`x + cos(heading) * lateral`、`z - sin(heading) * lateral`（`38-40`）。
5. `speedFactor`：`close >= 3 → 0.72`，`close >= 1 → 0.9`，否则 1（第 35 行）。

0.3 m 的上限不是审美选择：注释写明它要留在最窄步行边（2.4 m）之内（`14-16`）。测试同时断言「独行时偏移恰为 0.16 m」与「人群中不超过 0.3 m」（`tests/navigation/pedestrian-avoidance.test.ts:50-66`）。

### 6.3 crowdSpeedFactor：又一层局部降速

`crowdSpeedFactor(grid, position, residentId)` 统计 1.6 m 内的人数（排除自己）：`>=5 → 0.55`、`>=3 → 0.75`、`>=1 → 0.9`、否则 1（`pedestrian-crowd-control.ts:8-16`）。它是纯局部判断，没有全局通行能力模型。

两层因子相乘后（`pedestrian-system.ts:323`）：

| 组合 | 因子 | 成年 1.2 m/s 实际 | 挑担 0.8 m/s 实际 |
| --- | --- | --- | --- |
| 无人 | 1 | 1.2 | 0.8 |
| 仅人群 1–2 人 | 0.9 | 1.08 | 0.72 |
| 近身 3+ 且人群 3–4 | 0.72 × 0.75 = 0.54 | 0.648 | 0.432 |
| 最坏（近身 3+ 且人群 5+） | 0.72 × 0.55 = 0.396 | 0.475 | 0.317 |

所以拥挤时最慢可降到标称速度的四成，但**永远不会停**——没有 0 因子，也没有排队/让行等待。

## 7. 速度表与角色预设

`WALK_SPEEDS`（`pedestrian-types.ts:20-29`，米每秒）：`resident`/`merchant`/`assistant`/`carpenter`/`boatman` = **1.2**，`child` = **0.9**，`elder` = **0.85**，`porter`（挑担）= **0.8**。

预设由 `presetFor(resident, workplace, business)` 决定（`pedestrian-system.ts:383-392`）：`lifeStage === "child"` → `child`；`"elder"` → `elder`；无岗位 → `resident`；码头 → `boatman`；作坊 → `carpenter`；街面 → `porter`；店主 → `merchant`；其余 `assistant`。速度在建人时一次性写入 `agent.speed`（第 192 行），全程不变。

`FAST_WALKER_SPEED = 1.35`（`pedestrian-types.ts:31`）**当前无调用方**：全仓 grep 只命中定义处；它只被测试当作位移上界的保守系数使用（`tests/navigation/pedestrian-arrival.test.ts:15`）。

## 8. 为什么不会瞬移

### 8.1 位置每步重算，不做增量积分

`stepAgent`（`pedestrian-system.ts:311-349`）的顺序是：

1. 非 `moving` 或没有路径 → `standStill` 并返回（`308-311`）。
2. `here = sampleAtDistance(path.points, agent.travelled)`（第 315 行）——**先看当前位置**，注释写明「the position must follow the polyline, never the previous frame, or the arrival snap becomes a teleport」（`313-314`）。
3. `metres = agent.speed * seconds * avoidance.speedFactor * crowd`（第 318 行），`travelled += metres`（第 324 行）。
4. 到终点则 `finishTrip`（`326-330`）；否则 `next = sampleAtDistance(..., travelled)`（第 332 行），再把 `next.position` 加上避让的横向偏移写进 `transform.position`（`333-335`）。

关键点：`transform.position` 永远是「折线上的点 + 有界横向偏移」，不是「上一帧位置 + 速度 × 时间」。数值误差不会累积，穿墙/穿水由路径保证（路径只在步行网络上）。

### 8.2 位移上界

```
|Δposition| ≤ speed × stepMinutes × 60 + MAX_LATERAL
            = 1.2 × 6 + 0.3 = 7.5 m        （0.1 模拟分钟子步、成年速度）
```

实测单步最大位移 **7.5 m**，恰好等于「成年 1.2 m/s × 0.1 模拟分钟（6 模拟秒）+ 0.3 m 横向偏移」，说明该次运行的帧间隔让子步落在 6 秒附近（见 3.1 的倍速表：帧越粗，子步越大，上界随之升高）。测试用更保守的系数设阈值 `1.35 × 6 + 0.5 = 8.6` m，并断言 200 步内无一次越界（`tests/navigation/pedestrian-arrival.test.ts:46,121-126`），同时断言 `travelledDistance` 从不回退（`128-131`，实现处 `pedestrian-system.ts:329`）。

### 8.3 到站吸附

`finishTrip` 把状态置 `arrived`、`travelledDistance = totalDistance`，并把位置吸附到路径最后一点（`pedestrian-agent.ts:66-78`，第 74-77 行）。吸附距离 ≤ 该步位移上界；20 分钟场景的测试断言吸附后的位置与路径末点距离 < 0.5 m（`tests/navigation/pedestrian-arrival.test.ts:133-149`），因为 `travelled` 一旦越过总长就立即结束，超出的部分最多一步。

### 8.4 唯一的「位置跳变」场景

新行程开始时 `beginTrip` 把 `travelled` 归零（`pedestrian-agent.ts:50`），首帧位置就是新路径的起点（第 320 行）。若起点节点与上一落点不同，这一步会跨过两点间距。通常二者相同：建筑地点被解析到入口节点（`location-index.ts:24-27`），到达时人正站在该节点上，而下一段的起点又取 `runtime.currentLocationId`（到达时被设成目的地，`pedestrian-agent.ts:69`；读取见 `pedestrian-system.ts:238`）。测试只在 `moving` 段比较相邻采样（`tests/navigation/pedestrian-arrival.test.ts:81-84`），因此**起步跳变不在断言范围内**——这是断言盲区，不是已证明的不存在。

## 9. 到站与状态

| 事件 | 动作 | 代码 |
| --- | --- | --- |
| 出发 | `moving`、`departedAt = atMinute`、`estimatedArrivalAt = atMinute + seconds/60` | `pedestrian-agent.ts:48-64`（第 59-60 行） |
| 到站 | `arrived`、`currentLocationId = 目的地`、站定、吸附末点 | `66-78` |
| 到站迟到标记 | `lateArrival ||= atMinute > estimatedArrivalAt + 0.01` | `pedestrian-system.ts:331-336`（第 333 行） |
| 受阻 | `blocked`、清空到达估计、`waiting` | `pedestrian-agent.ts:80-89` |
| 站定 | 清 `walking/velocity`，`blocked` 时保留 `waiting` | `91-95` |

`lateArrival` 有两个来源：出发时 `plan.late`（`navigation-dispatcher.ts:5-8`），以及到站时按**实际**到达分钟与预算比较（第 328 行）。后者会覆盖避让造成的慢行，所以「计划准时、实际晚到」也能被记下。

## 10. 渲染侧如何消费

- `PedestrianRenderer` 在 `useFrame` 里每帧取 `engine.pedestrianTransforms()`（`src/render/people/PedestrianRenderer.tsx:51-55`，第 52 行），交给实例化批次；位置不进 React 状态。
- `CameraController` 用 `engine.pedestrianTransform(followResidentId)` 跟随单个居民（`src/render/camera/CameraController.tsx:158`）。
- `NavigationInfoPanel` 用 `engine.navigationView(selectedId)` 显示进度与剩余距离（`src/ui/panels/NavigationInfoPanel.tsx:63`）；`navigationView` 用 `travelled / totalDistance` 算进度并夹住 `travelled`（`pedestrian-system.ts:128-143`）。
- `animationPhase` 按 `metres * STRIDE_PHASE_PER_METRE` 累加（常数 2.1，`pedestrian-system.ts:46,345`）——步频由**走过的米数**驱动，所以慢行时步子自然变慢，不需要另做动画状态机。

## 11. 未实现 / 已知限制

1. **大跳跃按一分钟重放**：`advance` 把任意跨度切成 ≤1 分钟的块，每块先跑一次 `planTrips`（间隔 0.2 分钟）再 `stepAgents`（`ADVANCE_CHUNK_MINUTES = 1`，`pedestrian-system.ts:41-44`、`:87-110`），因此 `fastForward(180)` 与 180 次 `fastForward(1)` 落点一致；块内仍受 `MAX_SUBSTEPS = 12` 限制，单块位移上限约 12 × 6 秒 × 1.2 m/s ≈ 43 m，到站吸附不会跨街。
2. **起步跳变不在测试范围内**：见 8.4；同一节点时无感，不同节点时是一步跨过。
3. **无路径重规划**：`moving` 期间不会因拥堵改道（计划侧见 `pedestrian-system.ts:214`），也没有 `cancelled` 的实际写入方。
4. **没有排队与让行**：最慢因子 0.396（6.3），永远前进；没有「前面有人就停」的分支，也没有路口信号、门洞容量、上下桥瓶颈。
5. **避让只有横向一步**：不预测对方走向、不做时间上的避碰，两人对撞时靠 laneSign 分侧与 0.3 m 上限硬扛。
6. **网格范围固定**：索引夹在 ±4096 m（`pedestrian-spatial-grid.ts:49-51`），超出后所有点落进边缘格——对本镇 240×200 m 无影响，但不是通用解。
7. **`FAST_WALKER_SPEED` 未接线**（第 7 节）；**`animationPhase` 无回绕**（第 345 行只加不减），长时间运行会累积成大浮点数。
8. **高度只跟折线**：`y` 来自插值（`pedestrian-movement.ts:30`），没有台阶/门槛/落水判定。

## 12. 验证入口

| 断言 | 位置 |
| --- | --- |
| 单步位移 ≤ 1.35 × 6 s + 0.5 m，且 `travelled` 不回退 | `tests/navigation/pedestrian-arrival.test.ts:46,121-131` |
| 到站位置与路径末点 < 0.5 m、`travelled == totalDistance` | `tests/navigation/pedestrian-arrival.test.ts:133-149` |
| 避让：独行 0.16 m、人群 ≤ 0.3 m、因子 ≥ 0.72、垂直于朝向 | `tests/navigation/pedestrian-avoidance.test.ts:50-76` |
| laneSign 同 id 稳定、两侧都出现 | `tests/navigation/pedestrian-avoidance.test.ts:78-96,119-129` |
| 折线取样的端点夹取与朝向（纯函数） | `tests/navigation/pedestrian-movement.test.ts` |
| 转向速率与最短角差 | `tests/navigation/pedestrian-orientation.test.ts` |
| 整镇 300 / 60 分钟运行：无人 blocked、有到达、桥被走过 | `tests/navigation/integration.test.ts:86-100` |
