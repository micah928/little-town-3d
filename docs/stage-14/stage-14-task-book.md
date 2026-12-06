# Stage 14 · 城市生活事件闭环任务书

- 基线：V1.2.8.15 / `bfafff9`
- 目标版本：V1.3.0
- 日期：2026-12-05
- 原则：音频子系统保持冻结；本轮只改渲染门控、行人事件与生活事件快照，不改 `src/audio/` 与音频资产。

## 1. 目标

让城市从“有声音的静态场景”变成“有人在开门、进店、赶集、上学的可观察生活系统”：

1. NPC 走到实体门时自动开门，离开后自动关门；鼠标点击仍可用。
2. 酒楼、茶坊、学堂、寺庙的到访与离开变成可见的生活事件。
3. 市集停留产生“逛市”事件；事件进入快照并在市井面板显示。
4. 门事件继续复用 `lt-door-event`，音频端不需要知道事件来自 NPC 还是点击。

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

- 只由行人系统派发 `open`；`close` 由门状态机按保持时间自动完成。
- renderer 收到请求后驱动门扇；没有对应门扇的 buildingId 直接忽略。
- 不直接派发 `lt-door-event`，避免无声开门。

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

- 环形缓冲最多 80 条，快照取最近 12 条。
- `label` 在模拟层生成，UI 不做二次映射。

## 3. 门状态机

- 状态：closed / opening / open / closing。
- 开门 0.45 s，保持 1.1 s，关门 0.45 s，最大角 1.35 rad。
- `open` 请求：closed → opening；open → 延长保持；closing → 反向或重开，必须只发一次新的 open 事件。
- `close` 请求：open/opening → closing；closed 忽略。
- 每扇门独立；多栋建筑可同时开合，互不阻塞。
- `onOpen` / `onClose` 每次完整开合只回调一次。

## 4. 行人触发

- 目的建筑有 entrance 且带实体门时，行至入口 3.0 m 内派发 `open`。
- 从建筑出发时，在起点入口派发 `open`。
- 同一 resident 同一 trip 只派发一次，避免每帧重复。
- 门保持由状态机负责；行人系统不直接派发 close。
- 没有 entrance 的道路/码头/绿地不触发门。

## 5. 生活事件

- 到访建筑：`visit-enter`，标签如“到访 茶坊”。
- 离开建筑开始下一段行程：`visit-leave`，标签如“离开 酒楼”。
- 到访市场道路：`market-browse`，标签如“逛市 商业主街”。
- 门开合：`door-open` / `door-close`，只进调试与最近事件，不强制全部显示。
- 事件只读快照，不改变日程、座位、经济或音频。

## 6. 验收

| 编号 | 验收 | 证据 |
| --- | --- | --- |
| T14-01 | 门状态机 closed→opening→open→closing→closed | 单测 |
| T14-02 | 多扇门并行动画互不阻塞 | 单测 |
| T14-03 | open/close 回调每次完整开合只一次 | 单测 |
| T14-04 | 点击门仍能开合 | 浏览器 |
| T14-05 | NPC 到访真实建筑触发开门 | 浏览器/集成测试 |
| T14-06 | 同一 trip 不重复派发 | 集成测试 |
| T14-07 | 无 entrance 的地点不派发 | 集成测试 |
| T14-08 | 门声仍只由 `lt-door-event` 触发 | 浏览器/现有音频日志 |
| T14-09 | 生活事件进入快照且可 JSON 序列化 | 单测/快照测试 |
| T14-10 | 市井面板显示最近事件 | 浏览器 |
| T14-11 | 10 分钟运行无 console error、无单调内存增长 | 性能探针 |
| T14-12 | `src/audio/` 零改动，音频 T01–T38 回归通过 | git diff + 全量测试 |

## 7. 非目标

- 不改音频源码、音频资产、总线、HRTF、空间池。
- 不做完整室内建模；NPC 到门口即视为到访。
- 不做夜景光照、烟花倒影、移动端专属布局。
- 不新增旁白或语音资产。

## 8. 交付

- `Stage-14-Delivery/`：DELIVERY.json、README、SHA256SUMS、source、docs、logs、release。
- 必含：门状态机单测、生活事件单测、NPC 门事件浏览器日志、10 分钟性能日志、`src/audio` 零改动证明。
