# Stage 14 · 最终验收

- 产品：汴京图志·东京梦华
- 版本：V1.3.0
- 基线：V1.2.8.15 / `bfafff9`
- 阶段：Stage 14 城市生活事件闭环
- 结论：PASS（T14-01…T14-12 全部通过；已知边界见第 6 节）

## 1. 交付范围

本轮把行人、门扇、生活事件与市井面板接成闭环：

1. NPC 到建筑入口 3.0 m 内派发一次开门请求，门状态机驱动门扇，关闭由状态机完成；
2. 鼠标点击门仍可开合，与 NPC 共用 `lt-door-request`；
3. 到访、离开、逛市、门开、门关写入 `lifeEvents`，快照取最近 12 条；
4. 市井面板新增“市井动态”，显示最近 6 条到访/离开/逛市；
5. 音频子系统保持冻结：`src/audio/`、`public/audio/`、`assets/audio/` 零改动，门声仍只由 `lt-door-event` 触发。

## 2. 验收矩阵

| 编号 | 结论 | 证据 |
| --- | --- | --- |
| T14-01 | PASS | 单测：closed→opening→open→closing→closed |
| T14-02 | PASS | 单测：两扇门并行，互不阻塞 |
| T14-03 | PASS | 单测：完整开合只回调一次 |
| T14-04 | PASS | 浏览器：bldg-0036 点击 open 8421.9 ms、close 9994.5 ms |
| T14-05 | PASS | 浏览器：10 min 144 次请求 / 72 栋建筑；bldg-0037 真实打开 |
| T14-06 | PASS | 浏览器 suppressed 93；单测断言同 trip 不重复 |
| T14-07 | PASS | 单测：`bldg-missing` 无 entrance，请求前后 metrics 不变 |
| T14-08 | PASS | 浏览器：真实 open/close 各一次，`amb-wooden-door` played |
| T14-09 | PASS | 浏览器：door-open / door-close / visit-enter / visit-leave / market-browse；JSON round-trip 单测 |
| T14-10 | PASS | 浏览器 DOM 点击“丙 人物百态”：到访条目与“逛市 西便桥 / 逛市 街巷 edge-014” |
| T14-11 | PASS | 600 s / 61 采样：logs 0；Heap 302.8→最高 665.1→末次 299.0 MB，37 升 23 降 |
| T14-12 | PASS | 音频 diff 为空；240 files / 1568 tests passed |

## 3. 门禁

```text
npm run typecheck     exit 0
npm test              240 files / 1568 tests passed（36.66 s）
npm run build:share   exit 0（1075 modules）
npm run audio:sync    exit 0（39 assets / 24 groups）
git diff -- src/audio public/audio assets/audio   空
```

## 4. 产物

| 项 | 值 |
| --- | --- |
| HTML | `dist-lite/little-town-3d.html` / 5,397,371 B |
| SHA-256 | `32E7F0DB8B1ED86FC064DD9508FD0CCD22AF3F8F3FBE2353D45539714C98ED9A` |
| 主 JS | 4,004,093 B |
| CSS | 135,190 B |
| 图片 | 9 个 |
| 音频 | 39 assets / 24 groups / 41 files / 45,309,978 B |

## 5. 运行证据

- `.tmp/stage14-browser-results.json`：点击门、NPC 门、生活事件快照；
- `.tmp/stage14-panel-results2.json`、`.tmp/stage14-panel-market2.log`：市井面板；
- `.tmp/stage14-market-results.json`：07:20 市场窗口与逛市事件；
- `.tmp/stage14-close2.log`：门关生活事件；
- `.tmp/stage14-performance-600-results.json`：600 s 性能；
- `.tmp/tests-final.log`、`.tmp/typecheck-final.log`、`.tmp/build-stage14.log`、`.tmp/audio-sync-final.log`：门禁日志。

## 6. 已知边界（如实保留）

- 实体门扇 54 樘，但 NPC 可请求的建筑 72 栋；开敞店面/院落没有门扇，事件仍进入音频和生活事件，只是没有门扇动画；
- 门声 30 m 距离门限与 1.5 s 每建筑冷却沿用 Stage 13.5.1；本轮浏览器验证的是近距离真实门，不是 30 m 外点击；
- T14-07、门关生活事件是单测级；点击门与 NPC 开门是浏览器级；
- 600 s 性能是单机、单次、10 s 采样；Heap 为 `performance.memory`，不是 RSS；
- 生活事件环形缓冲 80 条、快照 12 条、面板 6 条；长时段早期“逛市”会被后续事件挤出；
- 未做完整室内、夜景、移动端、旁白；未改音频源码与资产。

## 7. 验收决定

Stage 14 城市生活事件闭环通过本轮验收。门、NPC、生活事件、市井面板与音频冻结契约均有可复现证据；上述边界不阻塞交付。