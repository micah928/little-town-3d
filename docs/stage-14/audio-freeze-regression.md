# Stage 14 · 音频冻结与回归证明

## 1. 冻结边界

Stage 13.5.1 结束时声音子系统冻结在：

- 版本：V1.2.8.15
- 提交：`bfafff9b3a40a17fe64e937be91bd2ef881495e7`
- 标签：`v1.2.8.15`
- 交付：`Stage-13.5.1-Delivery/`
- 冻结文档：`Stage-13.5.1-Delivery/docs/audio-freeze.md`

冻结范围：`src/audio/`、`public/audio/`、音频资产清单、总线、HRTF、空间池、节庆 emitter、AudioManager。

## 2. 本轮零改动

```text
git diff --stat -- src/audio public/audio assets/audio
（无输出）
```

Stage 14 的所有改动都在：

- `src/render/traditional-buildings/`：门扇、点击命中、门状态机接入；
- `src/simulation/pedestrians/`：NPC 门请求与生活事件；
- `src/simulation/life/`：生活事件环形缓冲；
- `src/simulation/runtime/`：快照字段；
- `src/ui/city/CityLifePanel.tsx`：市井动态；
- `src/render/scene/BianjingScene.tsx`、`src/render/life/LifeDebugProbe.tsx`：挂载与调试；
- `src/render/traditional-buildings/door-controller.ts`：纯状态机。

没有新增音频文件，没有改音频调度，没有改 `AudioManager`，没有新增 AudioContext。

## 3. 门声仍走原契约

T14-08 浏览器证据：

- 真实门 bldg-0036 由门状态机打开/关闭；
- `__ltAudioDebug.doorEvents()` 收到 `open`（source click）与 `close`（source auto）；
- cue `amb-wooden-door` 两次 `played`；
- 音频侧仍只监听 `lt-door-event`，不区分 NPC/点击；
- 30 m 距离门与 1.5 s 每建筑冷却未改。

## 4. 回归口径

- Stage 13.5.1 基线：237 files / 1555 tests passed；
- Stage 14 新增 3 个测试文件、13 个测试，最终预期 240 files / 1568 tests；
- 全量测试包含原有音频运行时与动态建筑池测试，音频测试不得回退；
- `npm run typecheck` 必须 exit 0；
- `npm run build:share` 必须 exit 0，且 `dist-lite/audio` 仍是 39 assets / 24 groups / 41 files / 45,309,978 B；
- `npm run audio:sync` 必须仍为 39 assets / 24 groups。

## 5. 如实保留

- 本轮没有重跑 607 s 音频性能探针；音频性能结论沿用 Stage 13.5.1 的 61 采样证据。
- 本轮没有重新做 T01–T38 全部浏览器场景；以音频源码零改动 + 全量单测 + 原有 Stage 13.5.1 交付证据作为回归依据。
- 门声新增的是“生产者”，不是新的音频实现。