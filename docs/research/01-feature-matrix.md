# 01 · 功能对照表（原项目 vs 新项目）

> 每行"原项目实现"均基于源码验证，证据路径见 [02-source-code-map.md](02-source-code-map.md)。

| 系统 | 原项目实现 | 我们的实现计划 | 优先级 | 当前状态 |
|---|---|---|---|---|
| 城市地图 | 596×552 网格，6 南北×7 东西大道，运河贯穿；数据在 `data/places.json`，构建逻辑在 `src/core/world/build.js` | 程序化城市生成器（坐标系 + 地块划分 + 道路网 + 建筑填充） | P0 | Phase 2 启动 |
| 建筑生成 | 程序化 BufferGeometry，按 `data/furniture.json` 规则生成内部家具 | 参数化建筑生成器（地块 → 体量 → 立面 → 屋顶） | P0 | 未开始 |
| 时间系统 | `src/core/sim/clock.js`，确定性秒级推进，支持倍速与暂停 | `src/simulation/clock`（已完成 Phase 1）| P1 | ✅ 已完成 |
| 居民身份 | `data/people.json` 静态数据 + ID 哈希派生性格/偏好 | 数据驱动 schema + 程序化生成居民族 | P1 | 未开始 |
| 居民日程 | 28 天模板 `data/schedules.json`，按 ID 哈希分配到具体居民 | 确定性日程引擎（按 ID + day 生成时间表） | P1 | 未开始 |
| 步行系统 | 逐门 Dijkstra 树缓存（CSR + 二叉堆），`src/core/street/network.js` | A* / Dijkstra 寻路 + 缓存 | P1 | 未开始 |
| 社交关系 | `data/relations.json`，2591 条关系，家庭 + 朋友 | 关系图数据结构（家庭 + 朋友 + 同事） | P2 | 未开始 |
| 交通系统 | Gipps 跟车 + BPR 拥堵 + 预约交叉口 + 自适应信号，`src/core/street/traffic.js` (56KB) | 独立交通模拟（跟车 + 信号 + 行人避让） | P2 | 未开始 |
| 公交/出租 | `src/core/street/transit.js` 路线 + 班次 + 停靠 | 公交路线 + 班次表 + 车辆实体 | P2 | 未开始 |
| 大规模人群 | GPU skinning + float DataTexture 骨骼，整城 = 1 draw call，`src/render/people/build.js` (32KB) | InstancedMesh 起步，规模化时升级到 GPU skinning | P2 | 未开始 |
| 昼夜系统 | 1024² 俯视 lightmap 烘焙夜灯，光照等级变化时重绘 | 逐时太阳角度 + 路灯 lightmap | P2 | 未开始 |
| UI 系统 | 原生 DOM 面板 + 点击拾取 + 居民信息查询 | React 控制台（选中、暂停、倍速、居民查询） | P1 | ✅ Phase 1 Shell 完成 |
| 测试体系 | Node 内置 `node:test` + `npm run check` | Vitest（`tests/core/*` + `tests/simulation/*`）| P1 | ✅ 基础完成 |

## 未确认 / 待研究项

- 原项目的 `createTravel` 与 `createTrips` 如何把 28 天日程展开为具体出发时刻 — 需读 `src/core/people/timeline.js`。
- 原项目的建筑内部家具摆放（`planFurniture`）具体规则 — Phase 2 需参考。
- 树木、路灯等装饰物的生成方式 — 优先级较低。
