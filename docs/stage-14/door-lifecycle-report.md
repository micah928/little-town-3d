# Stage 14 · 门状态机与 NPC 开门报告

## 1. 改造前

Stage 13.5.1 已经有 `lt-door-event` 音频消费者，但渲染端只有“点击建筑”的拾取，没有门扇，也没有事件生产者。结果是：

- 门声只能靠合成事件演示；
- 普通行人停步不会被可靠地当成开门；
- 音频端无法判断事件来自 NPC 还是点击。

本轮把“门”做成真实的渲染对象与事件源，音频契约保持不变。

## 2. 实现

### 2.1 门扇实例

`TraditionalBuildingRenderer.tsx` 把临街实体门从静态木门板改为可旋转的门扇实例：

- 共享 `BoxGeometry(1, 1, 1)`，平移原点到铰链；
- 每樘门记录 `buildingId / hinge / rotation / width / height / depth / eventPosition`；
- 深色与暖色两组 InstancedMesh；
- 只有临街实体门生成门扇，开敞店面与院落保持原状；
- 当前城镇共 54 樘门扇。

### 2.2 状态机

`door-controller.ts` 是不依赖 Three.js 的纯状态机：

```ts
DOOR_OPEN_SECONDS = 0.45
DOOR_HOLD_SECONDS = 1.1
DOOR_CLOSE_SECONDS = 0.45
DOOR_MAX_ANGLE = 1.35
```

- 状态：`closed → opening → open → closing → closed`；
- 每扇门独立 `Map` 状态；
- 缓动 `smoothstep`；
- `open` 请求：closed 开始开；opening/open 延长保持；closing 反向重开并重新派发一次 open；
- `close` 请求：open/opening 开始关；closed/closing 忽略；
- `onOpen` 每次完整开门只一次；`onClose` 每次完整关门只一次；
- `update(nowMs)` 返回所有活动门的姿态；渲染器只负责写实例矩阵。

### 2.3 请求链路

```text
点击门 / NPC 到入口
  → lt-door-request { buildingId, action, source }
  → renderer 校验该 buildingId 是否有门扇
  → DoorController.request
  → 开始 opening
  → renderer 派发 lt-door-event { buildingId, action, position }
  → AudioSystem 现有 30 m / 1.5 s 冷却处理
```

- `lt-door-request` 只由行人系统派发 `open`；close 由状态机自动完成。
- 点击也走同一条请求链路，source 为 `click`。
- 没有门扇的 buildingId 直接忽略，不产生 `lt-door-event`。

### 2.4 NPC 触发

`pedestrian-system.ts` 的 `maybeRequestDoor`：

1. 必须有当前 `pathId` 与 `destinationLocationId`；
2. 同一 resident 同一 trip 已开过门则 `suppressed += 1` 并返回；
3. 目的地必须有 entrance；
4. 行人距 entrance 不超过 `DOOR_APPROACH_METRES = 3.0`；
5. 记录该 trip 已开门，调用 `issueDoor`。

`issueDoor` 生成 `PedestrianDoorRequest { source: "npc", position: [x, 1.4, z], residentId }`，同时写一条 `door-open 开门 <label>` 生活事件。

### 2.5 调试

测试专用 `__ltDoorDebug`（`import.meta.env.DEV || ?audio-test=1`）暴露：

```ts
events, last, openBuildingId, angle, leaves, doors, clicks, requests, sources, active, states
```

`__ltLifeDebug` 同时暴露门指标与最近生活事件。

## 3. 证据

### 3.1 单测

`tests/render/door-controller.test.ts` 5/5：

- closed→opening→open→closing→closed；
- 两扇门并行，a 关门时 b 仍 open；
- 重复 open/close 不重复回调；
- closing 时重开产生新的 open；
- 未知建筑 / dispose 后忽略。

`tests/simulation/life/npc-door-events.test.ts` 新增第 4 例：`bldg-missing` 没有 entrance，调用前后 `doorMetrics().requests` 与 `.buildings` 不变。

### 3.2 浏览器真实点击

- 页面：`http://127.0.0.1:5217/little-town-3d.html?perf=1&view=A&pause=1&weather=clear&at=08:00&audio-test=1&life-test=1`
- 场景内 54 樘门扇。
- 点 bldg-0036 门体（屏幕 640,400）：
  - `open` 事件 8421.9 ms，`source: click`；
  - 开门角 `1.1654`，随后到 `1.35`；
  - `close` 事件 9994.5 ms，`source: auto`；
  - 门声 `doorEvents` open/close 各一次，cue `amb-wooden-door` 两次 `played`。
- 停步 2.2 s：`__ltDoorDebug.events` 保持 2，不因行人停步增加。

### 3.3 浏览器 NPC

同一页面 `setPaused(false)` + `advanceMinutes(10)`：

- 门请求 144 次；
- 覆盖 72 栋建筑；
- 同 trip 去重 93 次；
- 最后一条 bldg-0120，位置 `[164.636, 1.4, 74.876]`，resident `res-0016`；
- renderer `sources: { click: 1, npc: 40 }`；
- 生活事件 21 条；
- bldg-0037 实测由 NPC 打开；
- 音频仍只收到 `lt-door-event`，没有直接调用音频。

### 3.4 close 生活事件

同一门 bldg-0036 由状态机关闭时，`onClose` 调用 `PedestrianSystem.noteDoorClosed`，`__ltLifeDebug.events` 写入：

```json
{"id":"life-1","kind":"door-close","atMinute":480,"buildingId":"bldg-0036","locationId":"bldg-0036","label":"关门 民居 bldg-0036"}
```

音频侧同时收到 `lt-door-event` close，二者独立：生活事件记录“城市发生了什么”，音频记录“该不该出声”。

## 4. 验收

| 编号 | 结论 | 说明 |
| --- | --- | --- |
| T14-01 | PASS | 五阶段单测 |
| T14-02 | PASS | 并行门单测 |
| T14-03 | PASS | 单次回调单测 |
| T14-04 | PASS | 点击 bldg-0036 开/关 |
| T14-05 | PASS | NPC 打开 bldg-0037 |
| T14-06 | PASS | suppressed 93 |
| T14-07 | PASS | 无 entrance 单测 |
| T14-08 | PASS | 门声两次 played，事件源为 lt-door-event |

## 5. 如实保留

- 72 栋建筑会被 NPC 请求，但只有 54 樘实体门；开敞店面与院落没有门扇动画，音频与生活事件仍可能发生。
- 点击验证是近距离真实点击；30 m 距离门与 1.5 s 冷却沿用上一阶段实现，本轮没有在 30 m 外真实点击门体验证。
- NPC 开门是“到入口”触发，不做室内碰撞、门扇阻挡或人流排队。
- 门扇动画只影响视觉，不改变行人路径。