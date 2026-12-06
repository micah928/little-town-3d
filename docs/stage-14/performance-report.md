# Stage 14 · 10 分钟运行与生活事件性能报告

## 1. 目的

对应 T14-11：连续运行 10 分钟，验证没有 console error、没有单调内存增长，并观察门请求、生活事件、音频上下文和空间音频是否保持有界。

## 2. 方法

- 脚本：`.tmp/stage14-performance-600.mjs`
- 页面：`http://127.0.0.1:5217/little-town-3d.html?perf=1&view=A&weather=heavy-rain&at=10:00&life-test=1`
- 浏览器：headless Chrome，1280×800，冷缓存；真实点击 `.sound-chip-main` 启动音频；
- AudioContext 构造钩子计数 `window.__acCount`；
- 每 10 s 采样一次，共 61 个采样（t=0…600）；
- 每 20 s 在 5 个机位间切换：`[40,-16]`、`[10,120]`、`[-141,-15.6]`、`[-134,-119]`、`[0,-300]`；
- 采样字段：`fps`、`heapMb`、`drawCalls`、`spatialSources`、`dynamicActive`、`oneShotVoices`、`emitters`、`trackCount`、`musicCount`、`contexts`、`contextState`、`life {minute, agents, moving, requests, events, active}`、lifecycle、pools；
- 结果 JSON：`.tmp/stage14-performance-600-results.json`；日志：`.tmp/stage14-performance-600.log`。

## 3. 结果

| 指标 | 结果 |
| --- | --- |
| 采样 | 61 个，t=0…600 s，10 s 间隔 |
| console error / page error | 0 条 |
| AudioContext | 1 个；contextState 全程 `running` |
| 音频轨道 | 全程 2 条，其中音乐 1 条 |
| FPS 首帧 | 35.7（shader/场景预热） |
| FPS 预热后最低 | 32.8 |
| FPS 预热后均值 | 54.5 |
| FPS 末次 | 60.1 |
| Heap 首次 | 302.8 MB |
| Heap 最低 | 278.4 MB |
| Heap 最高 | 665.1 MB |
| Heap 末次 | 299.0 MB |
| Heap 变化 | 60 个相邻采样中 37 次上升、23 次下降；末次低于首次，最高点后回落 |
| Draw calls | 36–102 |
| 空间源 | 0–4 |
| 动态建筑活跃 slot | 0–3（池上限 4） |
| one-shot 活跃 voice | 0–2 |
| 节庆 emitter | 0–5 |
| agent 数 | 恒定 1200 |
| 行走中 agent | 0–235 |
| 门请求 | 29 → 6737（累计） |
| 有门请求的建筑 | 17 → 111（累计） |
| 同 trip 去重 | 48 → 27848（累计） |
| 快照生活事件 | `recent` 固定 12 条 |

### 3.1 分段采样

| t (s) | FPS | Heap (MB) | 门请求累计 |
| --- | --- | --- | --- |
| 0 | 35.7 | 302.8 | 29 |
| 60 | 59.3 | 545.6 | 188 |
| 120 | 54.8 | 302.7 | 864 |
| 180 | 60.0 | 319.1 | 1251 |
| 240 | 59.0 | 369.9 | 1872 |
| 300 | 45.9 | 308.9 | 2747 |
| 360 | 58.5 | 354.1 | 3365 |
| 420 | 45.0 | 382.9 | 3899 |
| 480 | 55.7 | 303.2 | 5001 |
| 540 | 59.0 | 375.4 | 5712 |
| 600 | 60.1 | 299.0 | 6737 |

## 4. 判读

- T14-11 通过：10 分钟无 console error；Heap 在 665.1 MB 后回落到 299.0 MB，末次低于首次，不构成单调增长。
- AudioContext 只有 1 个，轨道数全程 2 条，空间源 0–4、动态池 0–3、one-shot 0–2、节庆 emitter 0–5，均在既有上限内。
- 门请求从 29 增长到 6737，建筑覆盖从 17 增长到 111，说明 NPC 门事件持续产生；`recent` 固定 12 条，快照没有随累计请求增长。
- FPS 预热后均值 54.5，最低 32.8；低点与相机切换/跨区移动同段出现，不把首帧 35.7 当作稳定帧率。
- 本次 URL 未带 `audio-test=1`，因此 `__ltDoorDebug` 为 null，未在本探针内记录门事件总数；门事件总数由 `.tmp/stage14-close-tests2.mjs` 与 `.tmp/audio-events-results.json` 单独覆盖。
- 本探针的 `performance` 资源条目为 0（页面从缓存读取），不用于请求数结论；冷请求证据使用 `.tmp/audio-request-results.json` 的 25/25 unique、6,839,817 B encoded、6,847,317 B transfer。

## 5. 如实保留

- 这是单一机器、单次 10 分钟样本，不是多机种矩阵；
- 采样间隔 10 s，不能捕捉采样点之间的瞬时尖峰；
- 相机每 20 s 切换一次，FPS 低点与跨区移动/实例重建有关；
- Heap 是 Chrome `performance.memory.usedJSHeapSize`，不是精确 RSS；
- 本轮不重复 Stage 13.5.1 的 607 s 音频性能矩阵；音频源码零改动。