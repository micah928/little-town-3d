# 第 3 课笔记：GPU 粒子系统

## 1. 三种方案，先分清代价在哪

| 方案 | 每帧 CPU 干什么 | 能做什么 | 数量级 |
|---|---|---|---|
| InstancedMesh + CPU 更新（原来的雨/雪） | 每颗粒子算位置，`setMatrixAt`，再上传 instanceMatrix | 任意逻辑，能读模拟状态 | 10²–10³ |
| **顶点着色器驱动（本课）** | 只更新几个 uniform | 轨迹是**时间的纯函数** | 10⁵ |
| GPGPU（第 4 课） | 只更新 uniform | 粒子之间能互相影响、能碰撞 | 10⁵–10⁶ + 状态纹理 |

关键区别不是"谁的 GPU 快"，而是**状态存在哪**：CPU 方案的 2000 个矩阵在 JS 数组里，每帧要走一遍 JS 再拷上显存；顶点着色器方案一个位置都不存，`mod(startY - t*speed, height)` 就是它的全部历史。

## 2. 落地结构

```
src/render/particles/
  snow-mode.ts    ?snow=cpu 读开关（默认 gpu）
  GPUSnow.tsx     100,000 颗雪花，一个 <points>，一次 draw call
src/render/environment/WeatherRig.tsx
  仍然拥有天气决策：snowLevel / wind 写进 snowDrive.current
  JSX 里根据 SNOW_MODE 挂 <GPUSnow drive={snowDrive} /> 或旧的 instancedMesh
```

**所有权没有变**：天气归 WeatherRig（它读引擎、算光照、雾、湿度），粒子只负责把 `drive.current.level` 变成像素。这符合 AGENTS.md 的"render 不做业务决策"。

顶点着色器里每颗粒子只有两个属性：

- `position` = (x, startY, z)，出生点；
- `aMotion` = (下落速度, 世界尺寸, 摇摆相位)。

位置算完就直接投影，**没有任何 attribute 回写**。水平漂移是两条正弦（防止竖直下落的"雨帘感"），风是 `uWind * uTime` 的线性漂移。

## 3. 四个必须记住的坑

### 3.1 十万颗放在原来的盒子里 = 白屏

CPU 版是 2000 颗 / 62×30×62 的盒子（≈ 0.017 颗每立方米）。同样盒子塞 100,000 颗就是 0.87 颗每立方米——**五十倍密度**，第一版渲染出来整屏白（`D:/ltshots/snow-gpu.png`）。

所以预算买到的是**体积**，不是密度：盒子放大到 140×55×140，同时把每颗的世界尺寸压到 0.07–0.14。这是本课最反直觉的一条——"粒子多"不等于"看起来密"。

### 3.2 gl_PointSize 是像素，世界尺寸要自己换算

```glsl
gl_PointSize = clamp(aMotion.y * uScale / distance, 1.0, uMaxSize);
```

`uScale = 半屏高 / tan(fov/2)`，在 `useEffect` 里跟 `gl.domElement.height` 和相机 fov 一起更新。忘了这一步，粒子会随窗口大小整体变大变小。

`clamp` 的上限（11 px）是必须的：一颗贴在镜头前的雪花，不 clamp 就会变成一个直径几百像素的白盘子。

### 3.3 三种淡出，缺一个就有 popping

| 在哪里 | 判据 | 没有它会怎样 |
|---|---|---|
| 盒壁 | `smoothstep(halfBox*0.6, halfBox, max(|x|,|z|))` | 雪花在盒边凭空出现/消失 |
| 近处 | `smoothstep(1.2, 5.0, distance)` | 镜头穿过雪幕时糊一屏白，CPU 版那颗巨大白球就是缺这个 |
| 远处 | `1 - smoothstep(halfBox*0.55, halfBox*0.95, distance)` | 远处粒子挤成一团，密度看起来不均 |

盒子跟着相机走（`uCenter = 相机位置 + 前向 * REACH`），坐标再用 `mod` 折回盒内——这两件事合起来，相机移动时粒子只是"换了个位置"而不是"重新洗牌"，所以穿越雪幕不会 popping。

### 3.4 位置在着色器里算，包围球是假的

必须 `frustumCulled={false}`。three 用 `position` attribute 算包围球，而真实位置在顶点着色器里才出现，视锥剔除会把整片雪花裁掉。

密度也别改 `count`：`geometry.setDrawRange(0, round(FLAKE_COUNT * level))` 就够了，改 count 反而要重建 draw 信息。

## 4. 实测

Intel UHD（集显），1280×720，同页交错 8 段、每段 2 s，取中位数（`D:/deepseek中SU/perf-snow-toggle.cjs`，靠 `?snowToggle=1` 暴露 `window.__ltSnow`）：

| | frameMsAvg |
|---|---|
| 100,000 颗（默认） | 49.11 ms |
| 0 颗（关掉） | 48.38 ms |
| **增量** | **+0.73 ms** |

验收线是 2 ms。这个 +0.73 还在噪声里（±1 ms），也就是说十万颗雪花比这个场景本身的抖动还便宜。

对照：旧 CPU 版 2000 颗在同一场景约 33 ms 级（`perf-snow.cjs` 三次：33.0 vs 32.6），差别同样在噪声内——**2000 → 100,000 没有变贵**，这才是本课要拿到的结论。

## 5. 开关

| 参数 | 作用 |
|---|---|
| `?snow=cpu` | 回到旧的 instancedMesh（低端回退） |
| `?snowToggle=1` | 暴露 `window.__ltSnow`，同页 A/B 帧时 |
| `?weather=snow` | 强制下雪（截图与测试用） |

## 6. 雪夜微光：为什么「积雪看不见」不是模拟 bug

模拟层一直是对的。`engine.weather.climateFor(totalMinutes).surfaces[...].coverage` 驱动全部积雪：路面 `road`、院子 `courtyard`、屋面 `roof-sun`/`roof-shade`、树冠 `canopy`。白天 `?at=10:00&weather=snow` 拍一张，街道、屋顶、树冠全白。

夜里看不见的原因是**材质全是 lit-only**：`MeshLambertMaterial` / `MeshStandardMaterial`，而夜景光照地板只有 0.06–0.16。白色 0.94 × 0.1 的光 ≈ 灰石色，`opacity 0.4` 叠上去和原来的深色屋面几乎没差别。探针也印证了这一点：`name === "roof-snow"` 的 `material.opacity` 在 warmup 0 / 25 / 720 三种情况下都是 **0.406**，渲染层一直认为积雪在，只是凹进夜里。

修法：`src/render/environment/snow-light.ts`

```ts
export const SNOW_SHEEN = new Color("#93aecb");
export function snowSheenIntensity(minuteOfDay: number, level: number): number {
  const night = 1 - daylightFactor(minuteOfDay);
  return level * (0.03 + 0.32 * night);
}
```

三处积雪材质接 `emissive: SNOW_SHEEN.clone()` + 每帧 `emissiveIntensity = snowSheenIntensity(...)`：屋面（`TraditionalBuildingRenderer` 的 `roof-snow`）、地面与院子（`GroundRenderer` 的 `snowMaterial` / `courtyardMaterial`）、树冠（`TreeRenderer` 的 `canopyMat`，系数 0.6，树比地轻）。雪越厚越亮，夏天 `level = 0` 时严格为 0，不会在无雪时发蓝光。

同参数（`?at=22:00&weather=snow&warmup=90`）A/B：`?sheen=0` 时 city luma **63.6**，开 sheen **73.2**（+15%），30.8% 的像素变化；`?sheen=0` 是给低端机与对照截图留的回退开关。

## 6.5 顺带修的一处：新雪太慢

`src/simulation/weather/surface-snow.ts` 原来是 `coverage += (max - coverage) * min(0.45, gain * accumulation * slopeLoss * 2.2)`，按分钟步进。默认气候下雪第一小时覆盖率仍接近 0——用户看到的就是「下着雪但地上一点没有」。

加了新雪爆发项：`const burst = 1 + 6 * (1 - coverage);`，乘进速率。首批几十分钟就铺满，长期稳态与融化不变。`tests/simulation/weather/surface-snow.test.ts` 4 例全绿（测试用 `>` 比较与 10 分钟步长，没钉死速率）。

## 7. 和下一课的分界

顶点着色器只能算**纯函数**：位置只依赖 (seed, time)。一旦需要"雪花落地后堆起来""被风吹出的涡流反馈给别的粒子""船走过之后的尾迹"，就需要粒子之间读彼此的状态——那就是第 4 课的 GPGPU（状态存进浮点纹理，用 ping-pong 迭代）。

现在的边界很清楚：`GPUSnow` 里没有一行业务逻辑，所以第 4 课要换成 GPGPU 时，`WeatherRig` 那一侧（`snowDrive`）一行都不用改。