# 05 · 许可证评估

## 原项目许可证

- **LICENSE 文件**：MIT License，Copyright (c) 2026 yu021114 (褰ュ渐)。
- **package.json 的 license 字段**：空字符串（未声明，但仓库根有 MIT LICENSE 文件，以文件为准）。

MIT 许可证允许：使用、复制、修改、合并、发布、分发、再许可、销售。要求：保留版权声明和许可证文本。

**结论：** 原项目技术方案可以作为参考；我们不复制源码，仅借鉴设计思路，不构成许可证义务。即便未来直接引用片段，只需在 NOTICE 中保留原版权声明。

## 第三方依赖许可证

新项目当前依赖（以 package.json 为准）：

| 包 | 版本 | 许可证 | 用途 |
|---|---|---|---|
| three | ^0.180.0 | MIT | 3D 引擎 |
| @react-three/fiber | ^8.17.10 | MIT | React ↔ three.js 桥 |
| @react-three/drei | ^9.114.3 | MIT | R3F 组件库 |
| react / react-dom | ^18.3.1 | MIT | UI 框架 |
| zustand | ^5.0.1 | MIT | 状态管理 |
| vite | ^5.4.10 | MIT | 构建工具 |
| @vitejs/plugin-react | ^4.3.3 | MIT | Vite React 插件 |
| typescript | ^5.6.3 | Apache-2.0 | 类型检查 |
| vitest | ^2.1.4 | MIT | 单元测试 |
| @types/react / @types/react-dom / @types/three | — | MIT / Apache-2.0 | 类型声明 |

**所有依赖均为 MIT 或 Apache-2.0**，可商用、可修改、可分发，无传染性（非 GPL/AGPL）。

## 资源授权

- 原项目的 `data/*.json` 是作者手写数据，虽是 MIT，我们**不复用**，避免版权混淆。
- 新项目所有 3D 资源（建筑、人物、车辆）将**程序化生成**，不引入第三方模型文件。
- 未来若引入外部字体 / 贴图 / 模型，必须在此文件登记来源与许可证。

## 风险与注意事项

1. **three-mesh-bvh 弃用警告**：npm 安装时提示 `three-mesh-bvh@0.7.8` 已弃用（three.js 版本不匹配）。当前未直接使用该包（drei 间接依赖），Phase 2 若涉及射线检测需评估升级。
2. **.reference/ 不进版本库**：已加入 `.gitignore`，避免将原项目完整副本提交到新仓库。
3. **命名**：项目名 `little-town-3d` 与原项目 `yans_little_town` 不同；对外宣传时明确"参考自 yu021114/yans_little_town，独立实现"。
