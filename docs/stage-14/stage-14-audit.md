# Stage 14 · 城市生活事件闭环审计

- 基线：V1.2.8.15 / `bfafff9`
- 目标版本：V1.3.0
- 日期：2026-12-05
- 原则：音频子系统保持冻结；本轮只改渲染门控、行人事件与生活事件快照，不改 `src/audio/` 与音频资产。

## 1. 本轮目标

把“有人在街上走”推进到“有人在开门、进店、赶集、离开”的可观察闭环：

1. NPC 走到实体门时派发开门请求，门状态机驱动门扇；离开后自动关门。
2. 鼠标点击门仍然可用，且与 NPC 共用同一条渲染请求链路。
3. 酒楼、茶坊、学堂、寺庙等建筑的到访/离开进入生活事件。
4. 市场道路停留产生“逛市”事件。
5. 事件进入快照，并在市井面板“市井动态”中显示。
6. 门声继续只由 `lt-door-event` 触发，音频端不区分 NPC 与点击。

## 2. 事件契约

### `lt-door-request`（simulation → renderer）

```ts
interface DoorRequestDetail {
  buildingId: string;
  action: "open" | "close";
  source: "npc" | "click";
  position?: [number, number, number];
}
```

- 行人系统只派发 `open`；`close` 由门状态机按保持时间自动完成。
- renderer 只接受有实体门扇的 buildingId；没有门扇的建筑直接忽略。
- renderer 不直接派发 `lt-door-event`，避免“无声开门”。

### `lt-door-event`（renderer → audio，保持原样）

```ts
{ buildingId: string; action: "open" | "close"; position: [number, number, number] }
```

- 只在门扇真正开始打开/开始关闭时派发。
- 音频侧 30 m 距离门与每建筑 1.5 s 冷却不变。

### `TownSimulationSnapshot.lifeEvents`

```ts
type LifeEventKind = "door-open" | "door-close" | "visit-enter" | "visit-leave" | "market-browse";
interface LifeEvent {
  id: string;
  kind: LifeEventKind;
  atMinute: number;
  residentId?: string;
  buildingId?: string;
  locationId?: string;
  label: string;
}
```

- 环形缓冲最多 80 条；默认快照取最近 12 条。
- `label` 在模拟层生成，UI 不做二次映射。
- 事件只读，不改变日程、座位、经济或音频。

## 3. 修改清单

| 文件 | 作用 |
| --- | --- |
| `src/render/traditional-buildings/door-controller.ts` | 纯状态机：closed/opening/open/closing、独立门、单次回调 |
| `src/render/traditional-buildings/TraditionalBuildingRenderer.tsx` | 实体门扇实例、点击命中、`lt-door-request` 监听、`lt-door-event` 派发、`__ltDoorDebug` |
| `src/simulation/pedestrians/pedestrian-system.ts` | NPC 门请求、门指标、到访/离开/逛市/关门事件 |
| `src/simulation/pedestrians/pedestrian-types.ts` | `PedestrianDoorRequest`、`PedestrianDoorMetrics` 等类型 |
| `src/simulation/life/life-event-log.ts` | 80 条环形缓冲、JSON 安全事件 |
| `src/simulation/initialize-town-simulation.ts` | 注入门接收器与生活事件日志 |
| `src/simulation/runtime/simulation-engine.ts` | 把生活事件接入快照源 |
| `src/simulation/runtime/simulation-snapshot.ts` | 快照写入 `lifeEvents` |
| `src/simulation/runtime/simulation-snapshot-types.ts` | 快照类型 |
| `src/ui/city/CityLifePanel.tsx` | “市井动态”最近 6 条生活事件 |
| `src/render/life/LifeDebugProbe.tsx` | 测试专用 `__ltLifeDebug` |
| `src/render/scene/BianjingScene.tsx` | 挂载 `LifeDebugProbe`，把 renderer 的 `onDoorClose` 接到 `noteDoorClosed` |
| `tests/render/door-controller.test.ts` | T14-01/02/03，5 个状态机测试 |
| `tests/simulation/life/life-event-log.test.ts` | 环形缓冲、顺序、JSON 安全 |
| `tests/simulation/life/npc-door-events.test.ts` | 真实城镇 NPC 门请求、去重、无 entrance、快照 |

`src/audio/` 零改动：`git diff --stat -- src/audio` 为空。

## 4. 验收矩阵

| 编号 | 验收 | 状态 | 证据 |
| --- | --- | --- | --- |
| T14-01 | 门状态机五阶段 | PASS | `tests/render/door-controller.test.ts` 第 1 例 |
| T14-02 | 多扇门并行互不阻塞 | PASS | 第 2 例，a 关门时 b 仍 open |
| T14-03 | 完整开合只回调一次 | PASS | 第 3 例；重复 open/close 不重复回调 |
| T14-04 | 点击门仍能开合 | PASS | 浏览器 bldg-0036，open 8421.9 ms / close 9994.5 ms |
| T14-05 | NPC 到访真实建筑触发开门 | PASS | 浏览器 10 min，144 次请求 / 72 栋；bldg-0037 真实打开 |
| T14-06 | 同一 trip 不重复派发 | PASS | 浏览器 suppressed 93；单测同样断言 |
| T14-07 | 无 entrance 的地点不派发 | PASS | 新增单测，`bldg-missing` 请求前后 metrics 不变 |
| T14-08 | 门声仍只由 `lt-door-event` 触发 | PASS | 浏览器音频 doorEvents open/close 各一次，cue `amb-wooden-door` played |
| T14-09 | 生活事件进入快照且可 JSON 序列化 | PASS | 浏览器 07:20 后 49 条 market-browse，真实门 close 写 life-1 door-close；单测 JSON round-trip |
| T14-10 | 市井面板显示最近事件 | PASS | DOM 点击“丙 人物百态”：08:00 样本看到到访条目；07:20+20 min 样本看到“逛市 西便桥 / 逛市 街巷 edge-014” |
| T14-11 | 10 分钟无 console error、无单调内存增长 | PASS | 600 s / 61 采样：logs 0；Heap 302.8→最高 665.1→末次 299.0 MB，37 升 23 降 |
| T14-12 | `src/audio/` 零改动、音频回归通过 | PASS | `git diff -- src/audio public/audio assets/audio` 为空；240 files / 1568 tests passed |

## 5. 已知边界

- 实体门扇 54 樘，但 NPC 可请求的建筑 72 栋；开敞店面/院落没有门扇，事件仍进入音频与生活事件，只是没有门扇动画。
- 门保持时间由状态机负责；行人系统不派发 close。
- 门声距离 30 m 与 1.5 s 冷却沿用 Stage 13.5.1 的实现；本轮浏览器验证的是近距离真实门，不是 30 m 外点击。
- 生活事件环形缓冲 80 条，面板只显示最近 6 条；长时段回放时早期“逛市”会被后续门/到访事件挤出。
- 本轮不做完整室内、不改夜景/移动端/旁白。

## 6. 门禁

```text
npm run typecheck     exit 0
npm test              240 files / 1568 tests passed（36.66 s）
npm run build:share   exit 0（1075 modules；5,397,371 B；SHA-256 32E7F0DB…ED9A）
npm run audio:sync    exit 0（39 assets / 24 groups）
git diff -- src/audio public/audio assets/audio   空
```