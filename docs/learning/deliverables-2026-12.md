# 2026-12 进阶课交付索引

八节 Three.js 进阶课的全部产出：学到的结论、代码落点、笔记、证据与开关。
新同学从这份索引进入，细节都在对应的 `lesson-0N-notes.md` 里。

## 一、结论速查

| 课 | 主题 | 最关键的一条结论 | 笔记 |
| --- | --- | --- | --- |
| 1 | 后处理管线 + 选择性 Bloom | 泛光缓冲必须自带遮挡深度，否则灯会穿过屋面；渲进 RT 时逐材质 `toneMapped` 全部失效 | `lesson-01-notes.md` |
| 2 | 环境光遮蔽与色调映射 | GTAO 的钱花在「重画整城」的法线预通道上（+8.6 ms），不在分辨率 | `lesson-02-notes.md` |
| 3 | GPU 粒子（十万雪花） | 预算买的是体积不是密度；缺一档淡出就 popping | `lesson-03-notes.md` |
| 4 | GPGPU（河面浮沫） | `GPUComputationRenderer` 自己注入 `textureState`，手写声明必编译失败 | `lesson-04-notes.md` |
| 5 | 级联阴影 CSM | 冻结阴影图必须跟相机移动绑定，否则灯与图错位 | `lesson-05-notes.md` |
| 6 | 渲染架构与性能纪律 | 阴影开销全在接收端采样；SMAA 替 4x MSAA 省 8.1 ms；`gl.info` 在 composer 下会骗人 | `lesson-06-notes.md` |
| 7 | 着色器进阶 | 水面那几条等距横线来自四条世界空间正弦，换沿流拉伸噪声；`fwidth` 做频带衰减 | `lesson-07-notes.md` |
| 8 | WebGPU / TSL | TSL 的价值是后端无关：同一节点图编译成 GLSL 照跑 | `lesson-08-notes.md` |

开关总表见 `dev-switches.md`（渲染管线 / 场景美术 / 测量三类）。

## 二、代码落点

| 目录 | 内容 |
| --- | --- |
| `src/render/postprocessing/` | `BloomComposer.tsx` 双 composer 选择性泛光 + 深度遮挡；`post-settings.ts` 参数与开关；`grade-lut.ts` 现场生成的 32 立方调色 LUT；`background-guard-pass.ts`；`bloom-layer.ts` |
| `src/render/scene/` | `CsmSun.tsx`；`shadow-range.ts` + `ShadowRangeDriver.tsx`；`SceneCompileGate.tsx`；`Lighting.tsx`；`BianjingScene.tsx` |
| `src/render/particles/` | `GPUSnow.tsx` 十万雪花；`GPGPURiver.tsx` 浮沫状态纹理；`river-field.ts` 河流查找表；`snow-mode.ts` 回退开关 |
| `src/render/water/` | `planar-reflection.ts` 平面反射（默认开，`?reflect=off` 回退） |
| `src/render/environment/` | `snow-light.ts` 雪夜微光；`daylight-signal.ts` 昼夜共享信号 |
| `src/render/` | `quality.ts` / `quality-runtime.ts` / `quality-governor.ts` / `QualityGovernor.tsx` 三档 + 自适应 |
| `src/labs/` + 根 `webgpu-lab.html` | 第 8 课实验场，不是 Vite 入口，不进生产包 |

被这几课改造过的既有文件：`TraditionalBuildingRenderer.tsx`（窗光拆基础/代理、墙面 patina）、`RiverRenderer.tsx`（FBM 波纹、菲涅尔、反射权重）、`VenueDressing.tsx`、`EventDecorations.tsx`、`TreeRenderer.tsx`、`GroundRenderer.tsx`、`SkyDome.tsx`（逆 ACES/AgX 反演）、`night-sample-plan.ts`、`NightRiverSample.tsx`、`surface-snow.ts`、`PerfProbe.tsx`、`physics-runtime.ts`、`vite.config.ts`、`SceneEventLabels.tsx`。

## 三、验证

- `npx tsc -b` / `npx vitest run`（250 文件 / 1617 例）/ `npx vite build`。
- 新增测试：`tests/render/` 下的 `planar-reflection`、`quality`、`quality-governor`、`shadow-range`、`snow-mode`。

## 四、测量工具与证据

- `D:/deepseek中SU/`：116 个脚本。`probe-*.cjs`（72 个）用来把相机/网格/材质/缓冲翻出来看；`perf-*.cjs` 与 `profile-matrix.cjs` 做同页交错 A/B；`region-diff.cjs`、`crop-ab.cjs` 做分区与像素判读。
- `D:/ltshots/`：每课的前后对照截图，文件名按课编号。
- 复现一次测量的标准姿势：同一页面、交错采样、取中位数、报告 delta；跨页比较只用于量级判断。

## 五、刻意没做的事

- 不做 BatchedMesh：每千三角形约 5.5 微秒，砍一半收益上限约 3 ms，而代价是重建整条批处理管线。
- 不默认开 GTAO / CSM：前者 +8.6 ms，后者近段 texel 6.6 cm 且 +3.5 ms。
- 不迁移到 WebGPU：本机没有适配器，瓶颈在集显填充率而不是 API。
- 阴影 P95 的那 15 ms 没有便宜的旋钮了（四个都试过，见 `lesson-06-notes.md` 第 8.6 节）。
