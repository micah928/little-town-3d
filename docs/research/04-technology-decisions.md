# 04 · 技术选型决策

> 相比原项目（纯 JS + 零依赖 + 原生 DOM），新项目选择了 **TypeScript + React + R3F + Zustand + Vite + Vitest**。以下是每项选择的理由。

## TypeScript

**为什么：** 原项目是纯 JS，1175 居民 × 28 天日程 × 路网 × 交通的数据结构全靠注释和约定维护。新项目要走向 **程序化城市 + 数据驱动居民 + 复杂交通**，必须靠类型系统约束数据契约。

- `EntityId`、`Vec3`、`Transform` 等基础类型强制一致（见 `src/core/types/index.ts`）。
- strict mode + noUnusedLocals 在编译期拦截大部分错误。
- IDE 跳转/补全在大型 codebase 是刚需。

**代价：** 构建链多一步 `tsc -b`；少量类型体操成本。值得。

## React + React Three Fiber

**为什么：** 
1. UI 层（HUD、面板、控制台、居民查询）天然是声明式组件，React 是当前最成熟方案。
2. R3F 把 three.js 场景图映射为 React 组件树，让场景逻辑与 UI 逻辑共享组件模型和生命周期。
3. 原项目 UI 是原生 DOM 直接操作，扩展成本高。

**代价：** 引入 React 运行时 + reconciler；R3F 学习曲线。换来的是 UI/场景同构 + 生态（drei）。

**关键约束：** 我们不在 Zustand 里塞每帧实体坐标，高频数据走 `useFrame` 直读模拟系统（详见 AGENTS.md）。

## Drei

**为什么：** 现成的 `OrbitControls`、`useTexture`、`Instances`、`Environment` 等组件库，省去重复造轮子。Phase 1 用了 `OrbitControls`。

## Zustand

**为什么：** 
1. 体积极小（~1KB），无样板代码。
2. 按需订阅，不触发全树 re-render。
3. 支持 React 外访问 store（未来 simulation 引擎在 Node 端也能读写 UI 状态）。

**为什么不 Redux / Jotai：** Redux 样板代码重；Jotai 原子化模型不适合「选中 ID + 暂停 + 倍速」这种少量扁平状态。

## Vite

**为什么：** 
- 原生 ESM dev server，启动快。
- HMR 一等公民。
- 生产构建走 Rollup，treeshaking 可靠。
- 对 R3F / three.js 开箱即用。

## Vitest

**为什么：** 与 Vite 共享配置和 transform pipeline，不用维护两套构建。Jest 在 ESM + Vite 项目里配置麻烦。

## 与原项目的差异总结

| 维度 | 原项目 | 新项目 | 理由 |
|---|---|---|---|
| 语言 | JS | TS | 数据契约强制 |
| UI | 原生 DOM | React | 组件化 + 生态 |
| 场景管理 | 手写 | R3F | 声明式 + 生命周期 |
| 状态管理 | 模块级变量 | Zustand（UI）+ 模块级（模拟）| 解耦 UI 与模拟 |
| 构建 | 无 | Vite | TS + HMR + 生产优化 |
| 测试 | node:test | Vitest | 与 Vite 共享 pipeline |
| 依赖数 | 0 | ~10 | 接受合理依赖换开发效率 |

## 保留原项目的核心原则

- **确定性随机**：见 `src/core/random/index.ts`（FNV-1a + mulberry32）。
- **分层严格**：Core 不依赖 Render；Simulation 不操作 Mesh（同原项目 `core/` 不 import `render/`）。
- **渲染数据驱动**：Render 消费模拟数据，不做业务决策。
