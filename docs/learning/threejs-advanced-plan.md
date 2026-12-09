# Three.js 进阶学习计划 — 以 Little Town 3D 为例

> **用法**：另开对话时把本文件路径发给 AI：
> `D:\deepseek中three.js项目\现代千人小镇\little-town-3d\docs\learning\threejs-advanced-plan.md`
> 然后说"按这份计划开始学第 N 课"。每课都有明确的目标、代码落点和验收标准。
>
> **前提**：你已掌握 three.js 基础（场景/相机/材质/InstancedMesh/自定义 Shader/R3F）。
> 本计划不重复基础，直奔"让你的小镇画面质变 + 性能跃迁"的硬核内容。
>
> **总时长**：约 8–10 周，每周 1 课，每课 3–5 小时（含动手）。

---

## 学习路线总览

```
第 1–2 课：后处理管线（画面质变）
第 3–4 课：GPU 粒子与 GPGPU（性能跃迁）
第 5 课：  阴影系统深化（大场景必备）
第 6 课：  渲染架构与性能纪律（内功）
第 7 课：  着色器进阶（从会写到写好）
第 8 课：  WebGPU 前瞻（可选）
```

每课结构：**为什么学 → 核心概念 → 在小镇里落地 → 验收标准**。

---

## 第 1 课：后处理管线基础 + 选择性 Bloom

**为什么**：你的夜景已经有灯笼光晕、窗光、河面倒影，但都是"贴片式"发光。
加上 Bloom 后会有物理感光晕，画面质感直接上一个台阶。
你 AGENTS.md 里禁止全屏 Bloom（UI 会跟着泛光），所以必须学**选择性 Bloom**。

**核心概念**：
- `EffectComposer` 管线：RenderPass → 多个 Pass → OutputPass
- RenderTarget 与分辨率管理（half-float RT、resize 处理）
- 选择性 Bloom 两种方案：
  - A. **Layers 法**：发光物体放 layer 1，用独立相机渲染到 bloom RT
  - B. **材质替换法**：渲染两遍场景，第二遍非发光物体替换成黑材质
- UnrealBloomPass 参数：threshold / strength / radius

**在小镇里落地**：
- 新建 `src/render/postprocessing/Composer.tsx`
- 把灯笼（`render/events/EventDecorations.tsx`）、窗光（`window-glow.ts`）、
  岸灯倒影（`VenueDressing.tsx`）的发光部分标记到 layer 1
- 夜景时 bloom strength 按 `1 - daylightFactor` 渐入
- **保留你现在的"贴片光晕"作为低端回退**（移动端/低性能模式）

**验收**：
- 夜景截图对比：灯笼周围有自然光晕，UI 完全不泛光
- 性能：bloom pass 增量 < 3ms（1080p）
- 文档：记录为什么选 Layers 法还是材质替换法

**参考**：three.js 官方 `webgl_postprocessing_unreal_bloom` 示例

---

## 第 2 课：SSAO 与色调映射

**为什么**：你的建筑群（尤其是巷道和组团内部）缺乏接触阴影，
物体看起来"浮"在地上。SSAO 能补上这一层体积感。

**核心概念**：
- SSAO 原理：屏幕空间采样深度，估算环境光遮蔽
- `SSAOPass` vs `GTAOPass`（r160+ 推荐 GTAO，质量更好）
- 深度/normal 预通道的成本
- 色调映射：ACES Filmic（你已用）vs AgX（r160+ 新增，更现代）
- 色彩空间链路：linear → tone mapping → sRGB output

**在小镇里落地**：
- 在 Composer 里加 GTAO Pass（half resolution + blur）
- 只对近景建筑启用（远处 SSAO 无意义，省性能）
- 对比 ACES vs AgX 在你的汴京色调下的表现，选一个

**验收**：
- 巷道/四合院内部截图对比：接触处有明显暗角
- 性能：GTAO 增量 < 4ms
- 建筑群不再"贴片感"

**参考**：`webgl_postprocessing_gtao` 示例

---

## 第 3 课：GPU 粒子系统

**为什么**：你现在的雨是 1600 个实例的 InstancedMesh（CPU 摆矩阵）。
GPU 粒子能把数量推到十万级，且 CPU 零负担——雪、河面浮沫、
市集炊烟、节日烟花都能用这套。

**核心概念**：
- 方案对比：InstancedMesh + CPU 更新（你现在）vs 顶点着色器驱动 vs GPGPU
- **顶点着色器驱动**（本课重点）：粒子轨迹是时间的纯函数，
  位置在 vertex shader 里算，CPU 只传一个 `uTime`
- 粒子生命周期：出生 → 运动 → 消亡，用 `mod(time, lifetime)` 循环
- 软粒子（soft particles）：读深度缓冲，粒子接近地面时淡出

**在小镇里落地**：
- 新建 `src/render/particles/GPUSnow.tsx`：十万级雪花
  - 每个粒子一个随机 seed 属性
  - vertex shader：`y = startY - mod(uTime * fallSpeed + seed, height)`
  - 水平漂移用 sin/cos 叠加
- 替换或并存现有雨系统（雨天用 GPU 雨，对比性能）

**验收**：
- 100,000 雪花，帧时增量 < 2ms
- 雪花有自然的大小/速度/透明度差异
- 相机穿过雪幕时无 popping

**参考**：`webgl_points_dynamic`、`webgl_gpu_particle_system` 示例

---

## 第 4 课：GPGPU — 把模拟搬进 GPU

**为什么**：顶点着色器驱动适合"轨迹可解析"的粒子，
但真正的模拟（粒子间交互、鼠标扰动、流体）需要**状态存储**。
GPGPU 用 RenderTarget 存状态，每帧读上帧写本帧——你在液态海报
项目里已经用过这个模式（双 RT 波高图），这课把它推广到粒子。

**核心概念**：
- 状态纹理：position RT + velocity RT（RGBA = xyz + life）
- `GPUComputationRenderer`（three 官方 GPGPU 工具类）
- 双缓冲 ping-pong：读 prev → 写 next → swap
- 在 fragment shader 里更新物理，在 vertex shader 里读位置渲染

**在小镇里落地**：
- 新建 `src/render/particles/GPGPURiver.tsx`：河面浮沫
  - 浮木有速度场（沿河道流动 + 随机涡旋）
  - 与船尾迹交互（船经过时浮沫被推开）
- 或者：把液态海报的水波纹技术移植到小镇的河面（你已有 planar reflection，
  加一层可交互的波高图会让河面真正"活"起来）

**验收**：
- 浮沫数量 ≥ 50,000，GPU 模拟帧时 < 1ms
- 浮沫沿河道流动方向正确（读你的 `riverFlow` 数据）
- 船经过有可见的扰动

**参考**：`webgl_gpgpu_birds` 示例（经典中的经典）

---

## 第 5 课：阴影系统深化

**为什么**：你的 360×300 城市用单张方向光阴影贴图，
近处模糊远处浪费。CSM（级联阴影）是大场景的标配。

**核心概念**：
- 阴影贴图原理回顾：深度从光源视角渲染
- **CSM（Cascaded Shadow Maps）**：把视锥分成 3–4 段，
  每段一张阴影贴图，近段分辨率高
- PCF vs PCSS：软阴影的两条路
- 阴影 acne / peter-panning 的成因与 bias 调优

**在小镇里落地**：
- 引入 `three/examples/jsm/csm/CSM.js`
- 替换 `render/scene/Lighting.tsx` 的方向光阴影
- 配置 3 级级联：近 50m / 中 150m / 远 400m
- **注意**：CSM 与 R3F 的集成需要手动处理相机更新

**验收**：
- 近处建筑阴影边缘清晰（texel 大小 < 5cm）
- 远处仍有阴影（不是直接消失）
- 性能：阴影渲染增量 < 5ms（3 张 RT 的代价）

**参考**：`webgl_shadowmap_csm` 示例

---

## 第 6 课：渲染架构与性能纪律

**为什么**：你已经有 `render/perf/frame-stats.ts` 探针和 draw call 预算，
这课把"零散的优化技巧"变成"系统的方法论"。

**核心概念**：
- **帧预算分解**：16.6ms 里 CPU 模拟 / CPU 提交 / GPU 渲染各占多少
- Draw call 的真正成本：状态切换 > 顶点处理
- 材质排序与合批策略（你的 GeoBatch 已经做得很好，这课讲为什么）
- **剔除三件套**：视锥剔除（你已做）、遮挡剔除（进阶）、距离剔除
- LOD 系统设计（你的行人四级 LOD 是范本，推广到建筑/道具）
- Chrome DevTools Performance 面板 + WebGL Insights

**在小镇里落地**：
- 用 `window.__ltPerf` 数据做一次完整的性能剖析报告
- 找出当前帧时的 top 3 瓶颈
- 针对性优化一项，量化收益

**验收**：
- 一份性能报告：当前基线 → 瓶颈分析 → 优化措施 → 量化结果
- 1080p 下稳定 60fps（或明确记录为什么达不到）

---

## 第 7 课：着色器进阶

**为什么**：你已经会写 ShaderMaterial（水面、天空、窗光），
这课讲"怎么写好"——从能跑到跑得美、跑得快。

**核心概念**：
- **噪声函数体系**：value noise / Perlin / simplex / FBM / domain warping
  （你天空着色器已经用了云噪声，这课系统化）
- **光照模型**：Lambert → Blinn-Phong → PBR 的演进逻辑
  （理解 three 内置材质的着色器在算什么）
- **常见陷阱**：
  - 色彩空间（你踩过 `#include <colorspace_fragment>` 的坑）
  - 精度问题（highp vs mediump，移动端尤其重要）
  - 分支与性能（GPU 不喜欢 if，用 mix/step 替代）
- **调试技巧**：把中间量输出为颜色、逐步注释法

**在小镇里落地**：
- 重写水面着色器：加入 FBM 噪声的多级波纹 + 基于菲涅尔的反射强度
- 或者：给建筑墙面加程序化材质（砖缝、风化、苔藓——用噪声驱动）

**验收**：
- 水面在近景有细节、远景不闪（mipmap/LOD 处理）
- 着色器代码有注释说明每个项的物理意义

---

## 第 8 课（可选）：WebGPU 与 TSL 前瞻

**为什么**：WebGPU 是 three.js 的未来方向。TSL（Three Shading Language）
让你用 JavaScript 写着色器，同时编译到 GLSL 和 WGSL。

**核心概念**：
- WebGPU vs WebGL：compute shader、更好的资源管理、更低的 CPU 开销
- TSL：用 JS 函数组合着色器节点，替代手写 GLSL
- `three/webgpu` 入口与 `WebGPURenderer`
- 迁移策略：不是全换，而是新功能用 TSL 写

**在小镇里落地**：
- 新建一个实验分支，用 `WebGPURenderer` 跑一个简化场景
- 用 TSL 重写水面着色器，对比 GLSL 版本
- **不进生产**，纯学习

**验收**：
- 理解 TSL 的节点组合模型
- 知道什么时候该考虑迁移、什么时候留在 WebGL

---

## 附录：学习资源清单

| 资源 | 用途 |
|---|---|
| three.js 官方 examples | 每课对应的具体示例已标注 |
| `three.js src/renderers/` 源码 | 第 6 课深入阅读 |
| [Shadertoy](https://www.shadertoy.com) | 第 7 课找着色器灵感 |
| [The Book of Shaders](https://thebookofshaders.com/) | 第 7 课噪声与图案 |
| [three.js Journey](https://threejs-journey.com/)（付费） | 系统化补充，尤其后处理和粒子章节 |
| 本目录下你已有的 demo | `dist/fireworks.js`（粒子时间线）、`dist/liquid.js`（双 RT）是最好的预习材料 |

## 附录：新对话开场白模板

> 我在学习 Three.js 进阶，学习计划在这里：
> `D:\deepseek中three.js项目\现代千人小镇\little-town-3d\docs\learning\threejs-advanced-plan.md`
> 我的项目是同一目录下的小镇模拟（React + R3F + TypeScript）。
> 请带我学**第 N 课**，要求：
> 1. 先讲清楚核心概念（配合源码/图示）
> 2. 然后在我的项目里实际落地，改真实代码
> 3. 遵守 AGENTS.md 的分层约束和性能预算
> 4. 每次改动后验证（typecheck + 截图对比）
