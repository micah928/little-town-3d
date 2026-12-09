# 第 4 课笔记：GPU 粒子（二）— 河面浮沫（GPGPU 版）

## 1. 结构

- `src/render/particles/river-field.ts`：把 `riverRings(river)` 烘成两张 1 行浮点纹理——`center`（cx, cz, nx, nz）与 `tangent`（tx, tz, arc/total, 1），`RGBAFormat + FloatType + NearestFilter`。浮点纹理在 WebGL2 里不能线性过滤，相邻两环在着色器里自己 `mix`（`ringAt()`）。
- `src/render/particles/GPGPURiver.tsx`：`SIZE = 256` 的状态纹理，每纹素一颗浮沫，通道是 `(arc, lateral, foam, phase)`。`GPUComputationRenderer` 每帧双缓冲 ping-pong 一次计算 pass，渲染用的 `Points` 只有 65,536 个顶点，位置在顶点着色器里从状态纹理现算。
- `src/render/environment/daylight-signal.ts`：`{ value }`，由 `WeatherRig` 写（它本来就算 `day`）。不受光的装饰层读它。
- 挂载在 `src/render/scene/BianjingScene.tsx`，紧跟 `<RiverRenderer>`。

## 2. 计算 pass 每帧做什么

1. `arc = fract(arc + dt * flow / length)`——顺流推进，`fract` 直接绕回上游。
2. 回落：`foam = max(foam * exp(-dt * decay), ambient)`，`ambient = 0.22 + 0.45 * fract(phase * 13.7)`。
3. 尾迹：取 `uWake[6]`（位置 xy + 方向与强度 zw），把状态转成世界坐标后算 `halo = exp(-dot(delta, delta) / 26.0)`，既抬 `foam`，也把 `lateral` 顺着推力推一点。

尾迹采样直接复用 `RiverRenderer` 的做法：`engine.boatTransforms()` → `{ position, heading, speed }`，`strength = min(1, 0.24 + speed / 2)`，写 `(x - dx*2.2, z - dz*2.2, dx*strength, dz*strength)`，每 0.5 s 采一次。**不要另写一套船遍历**——两份采样迟早会不同步。

## 3. 三个坑

### 3.1 `textureState` 不能自己声明

`GPUComputationRenderer` 会给每个依赖自动注入 `uniform sampler2D textureState;`。手写一遍就是重复声明，编译失败，表现为「页面无报错但缓冲全黑」——着色器错误只在 console 里出现一次，容易被截图脚本的过滤条件吃掉。

### 3.2 `far` 淡出必须按真实观看距离写

`far = 1.0 - smoothstep(160.0, 420.0, depth)`。第一版写的是 60–150 m，那是贴着水面看才成立的距离；这座城的默认机位离河 40–400 m，于是每颗都被淡到 0，浮沫「画了但看不见」。

判定方法（值得记住）：在页面里换材质，而不是改源码重载——同一份几何配 `PointsMaterial` 能看见 ⇒ 几何与挂载没问题；把我的顶点着色器配不透明纯红片段着色器能看见 ⇒ 顶点着色器没问题；换回半透明就消失 ⇒ 只剩 `vAlpha` 可查。

### 3.3 `ambient` 地板调了三个数量级

| ambient | 结果 | 同页 A/B |
| --- | --- | --- |
| `0.18 + 0.42 * frac` | 整条河糊成白纸 | city luma 大幅上升 |
| `0.05 + 0.18 * frac` | 几乎看不见 | luma 156.7 → 156.8，ratio 0.0003 |
| `0.22 + 0.45 * frac` | 细密浪花、局部可见 | luma 156.7 → 156.9，ratio 0.0015 |

搭配的渲染侧参数：`flake = uSize * (0.6 + 0.5 * phase)`、`uSize = 0.34`、`uMaxPx = 6`、`vAlpha = uAlpha * bank * far * (0.25 + 0.75 * foam) * (0.5 + 0.5 * phase)`、`uAlpha = 0.62 * (0.35 + 0.65 * day)`。

## 4. 成本（Intel UHD，同页 A/B，8 段取中位数）

| 分辨率 | 开 | 关 | 增量 |
| --- | --- | --- | --- |
| 1280×720 | 50.03 ms | 50.12 ms | **−0.09 ms**（噪声内） |
| 1920×1080 | 64.83 ms | 63.56 ms | **+1.27 ms** |

注意这张表只切换渲染那一半（`?foamToggle=1` + `window.__ltFoam` 只改 `points.visible`），计算 pass 每帧照跑，所以它算在「开」和「关」两边。真要单独量计算 pass，只能整组件关掉（跨页测，噪声 ±2 ms）。

对照：解析式版本是 720p +1.07 ms / 1080p +1.87 ms。GPGPU 版在 1080p 反而更便宜，因为单颗尺寸与 alpha 都被状态纹理压住了。

## 5. 验收

- `D:/ltshots/foam-gpu-day5.png`：白天正午河面有细密浮沫；同页 `?foam=0`（`D:/ltshots/foam-gpu-off.png`）对比。
- `D:/ltshots/move-a.png` / `move-b.png`：同一机位相隔 2 s，`region-diff` city ratio 0.0673，浪花形态在动（船也在动）。
- 尾迹：船尾附近能看到比周围更密的白点（`D:/ltshots/move-a.png` 右侧近岸），属于定性确认，没有单独做 halo 的可视化开关。

## 6. 开关

| 参数 | 作用 |
| --- | --- |
| `?foam=0` | 整组件不挂载 |
| `?foamToggle=1` | 暴露 `window.__ltFoam`，同页 A/B 渲染那一半 |

## 7. 还没做的

- 尾迹没有可视化开关（`?foamWakeDebug=1` 之类），现在只能靠眼睛判断。
- 计算 pass 没有真正用过速度场：`lateral` 的推力是「方向 × 强度 × 常数」，没有惯性。要做真正的流固耦合，得把 `foam` 换成一维 advection 的浓度场并在尾迹里注入涡量。
- 状态纹理固定 256×256；要更高密度得配合 `setDrawRange`，否则填充率先撞墙。