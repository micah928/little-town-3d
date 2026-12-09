# 第 7 课：着色器进阶（水面重写）

> 落地对象选河面而不是墙面：计划的验收条件「近景有细节、远景不闪」直接对应对水的观察，
> 而且风险局限在 `RiverRenderer` 的一个材质里（墙面是合并批次 + 顶点色，动它回退成本高）。
> 问过一次没等到回答，按推荐项执行，记在这里。

## 1. 改写前的状况

`src/render/town/RiverRenderer.tsx` 的河面是 `MeshPhysicalMaterial` + `onBeforeCompile`，
波形是**四层解析正弦**叠加（`RIPPLE_LEGACY`，现在保留在文件里当 A/B 对照）：

```glsl
float c1 = cos(qa * 0.42 - t * 1.15 + qc * 0.13 + 1.7);
float dAlong = c1 * 0.42 * 0.30 + c2 * 1.25 * 0.12 + c3 * 2.70 * 0.05 + c4 * 5.90 * 0.02;
```

问题有两个，都能从截图看出来：

1. **方向性太强**：四层正弦都在同一组方向上，远远看过去是一条条平行的「沙丘」。
2. **没有 LOD**：高频那一层（5.9 的波数）在远处一个像素跨好几个波长，直接走样成闪点。

## 2. 换成 value-noise FBM

`RIPPLE_NOISE`（注入 `#include <common>`，即文件作用域）+ `RIPPLE_FRAGMENT`（注入 `main` 内）：

- `hash21` → `valueNoise`：四角 hash + `f*f*(3-2f)` 插值，值域 `[-1,1]`。
- **domain warping**：先用两个低频 noise 位移采样点，波峰才会弯曲；这是「FBM 体系」里最容易出效果的一步。
- 三个八度，`freq *= 2.17`、`amp *= 0.58`，用**中心差分**求斜率而不是解析求导：

```glsl
float wavelength = 1.0 / freq;
float fade = 1.0 - smoothstep(wavelength * 0.20, wavelength * 0.65, footprint);
if (fade > 0.001) {
  float eps = wavelength * 0.12;
  dAlong += (hR - hL) / (2.0 * eps) * amp * fade;
}
```

其中 `float footprint = max(fwidth(along), fwidth(across)) + 1e-5;`——**一像素在流向上覆盖多少米**。
某个八度的波长掉到 footprint 的 0.2–0.65 倍时把它淡出，远处就不会再有解不出来的高频。
这就是「远景不闪」的全部机制，比手动乘距离衰减准确得多（`fwidth` 知道透视、视场角和分辨率）。

## 3. 坑：GLSL 函数不能写在 main 里

第一版把 `hash21`/`valueNoise` 和波形体一起放进 `RIPPLE_FRAGMENT`，注入点是
`#include <normal_fragment_begin>`——它在 `main()` **内部**，于是编译报

```
ERROR: 0:1615: 'float' : syntax error
float hash21(vec2 p) {
```

函数的定义必须落到文件作用域，所以拆成两个常量：`RIPPLE_NOISE` 注入 `#include <common>`，
`RIPPLE_FRAGMENT` 注入 main 内。改完立刻正常。

## 4. 菲涅尔：从 pow-3 换成 Schlick

原来：`float riverFresnel = pow(1.0 - clamp(riverView.y, 0.0, 1.0), 3.0);`

现在：

```glsl
float riverCos = clamp(riverView.y, 0.0, 1.0);
float riverFresnel = 0.02 + 0.98 * pow(1.0 - riverCos, 5.0);   // 水的 F0 ≈ 0.02
```

用它的两处权重也按物理形状重排（近看偏水色、掠射偏天空/反射）：

| 用途 | 改前 | 改后 |
| --- | --- | --- |
| 天空色混合 | `0.16 + 0.5 * fres` | `0.16 + 0.55 * fres` |
| 平面反射权重 | `0.52 + 0.30 * fres` | `0.42 + 0.62 * fres` |

旧公式在俯视（本项目默认机位）时给出 0.2–0.35，比物理值大一个数量级——它是「手调好看」的权重。
新公式掠射时接近 1（反射更强、更真实），俯视时接近 0，所以常数项 0.42 保留了原来的水色底子。

## 5. 实测

机位 `D:/deepseek中SU/probe-water.cjs`（读水网格包围盒，自动把相机放到水面上方 6.5 m 沿河看，`?at=11:00&foam=0`）：

- 近景 `D:/ltshots/w-near2-ab.png`（左 `?water=legacy` 正弦、右 FBM）：左边是长条「沙丘」，右边是不规则、大小混合的碎浪。
- 远景 `D:/ltshots/w-far2-ab.png`：右边远处干净不出闪点，左边仍有大条带。
- 菲涅尔前后 `D:/ltshots/w-fres-ab.png`：近处偏水色，掠射段更亮。

帧时（1600×900，Intel UHD，`profile-matrix.cjs` 同轮）：

| 版本 | avg | p95 | draw call | triangles |
| --- | --- | --- | --- | --- |
| FBM（新） | 33.56 | 56.6 | 85 | 891,509 |
| 正弦（`?water=legacy`） | 33.78 | 58.6 | 85 | 891,509 |

**九个 noise 采样（3 八度 × 3 次求值）没有可测代价**：水面屏幕占比小，且 `if (fade > 0.001)` 让远处直接跳过整个八度。

## 6. 开关

| 参数 | 作用 |
| --- | --- |
| `?water=legacy` | 换回四层正弦，用于同构建 A/B |
| `?foam=0` | 关掉 GPGPU 浮沫，单看水体质感 |
| `?reflect=planar` | 打开平面反射（此时菲涅尔权重才真正起作用） |

`WATER_PROGRAM_KEY` 升到 `river-water-flow-v4`，缓存键里也带上了 `fbm`/`legacy`，避免两种波形共用一份编译结果。

## 7. 还没做的

- 八度可以按距离再拆一档（现在三档够用），以及把 `valueNoise` 换成 simplex 看是否有可见提升——没有测量手段前不动。
- 墙面程序化材质（砖缝/风化/苔藓）是这一课的另一条路，留作以后。
---

## 8. 第二条落地：墙面程序化材质

目标：砖缝、风化、苔藓，用噪声驱动，不改几何、不加贴图。

### 8.1 难点：合并批次没有 UV

`batches.plaster` / `batches.brick` 是把几十栋楼的墙面合并成一份几何（`GeoBatch`），
墙材质是 `MeshLambertMaterial({ color: palette.wallPlaster })`——**没有 map、没有 UV、也没有顶点色**。
所以程序化图案只能靠**世界坐标**：

```glsl
// 顶点：
vWallWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWallNormal = normalize(mat3(modelMatrix) * normal);
```

### 8.2 三项图案，各自对应一种物理原因

| 项 | 驱动 | 物理意义 |
| --- | --- | --- |
| 竖向条痕 | `wallFbm(vec2((x + z) * 0.85, y * 0.16))` | 雨水带着灰尘沿墙面往下流，所以采样在 Y 方向被**拉长**（0.16 对 0.85） |
| 抹灰斑驳 | `wallFbm(vec2(x, z) * 4.0)` 的 ±9% 明度 | 手抹石灰的不均匀，低频 |
| 苔藓 | `smoothstep(3.4, 0.5, y)` × `smoothstep(0.34, 0.74, fbm)` | 潮气只在地面附近，而且成片不成线——**高度门控 + 噪声门控**两个都要，只留高度门控会刷出一条绿色踢脚线 |

### 8.3 砖缝：合并几何上的「二轴投影」

```glsl
vec3 wallAbsNormal = abs(vWallNormal);
vec2 wallCourse = wallAbsNormal.x > wallAbsNormal.z ? vec2(vWallWorld.z, vWallWorld.y) : vec2(vWallWorld.x, vWallWorld.y);
vec2 wallGrid = wallCourse * vec2(3.4, 7.6);          // 每米 3.4 块横向、7.6 层
float wallJoint = smoothstep(0.40, 0.50, max(wallInCell.x, wallInCell.y));
```

用法线的主导轴挑投影平面（真正的 triplanar 会三条轴加权混合，这里只分两轴，够用且便宜）。

距离衰减照抄水面的做法：

```glsl
float wallJointFade = 1.0 - smoothstep(0.35, 0.9, length(fwidth(wallGrid)));
diffuseColor.rgb *= mix(1.0, mix(1.0, 0.78, wallJoint), wallJointFade);
```

### 8.4 两个坑

1. **函数还是不能写在 main 里**：`wallHash`/`wallNoise`/`wallFbm` 同样注入 `#include <common>`。
   水面上刚踩过一次，这里直接照做没有复发。
2. **第一次调得太轻，等于没做**：初版 `0.16 * smoothstep(...)`、`±5%` 斑驳、苔藓只到 2.1 m，
   同机位 A/B 只有 0.26% 像素变化、luma 差 0.1——肉眼完全看不出来。
   改成 `0.30`、`±9%`、苔藓抬到 3.4 m 之后才有可见的层次。

### 8.5 实测

- 机位 `D:/deepseek中SU/probe-water.cjs`（`?at=11:00&foam=0`）。
- `D:/ltshots/wall-ab5.png`（左 `?wall=off`、右默认）：右侧砖墙出现横向砖缝与竖向雨痕，抹灰墙有低频明暗起伏。
- 全图 `city ratio 0.29%`、luma 116.7 → 116.4 —— 刻意克制：这是低多边形平涂风格，脏得太狠会破坏美术方向。
- 夜景无影响（墙面在夜里本来就暗），未做额外处理。

### 8.6 开关

| 参数 | 作用 |
| --- | --- |
| `?wall=off` | 关掉墙面程序化材质，回到纯平涂 |

`customProgramCacheKey` 里带上了强度与 `-joints`，并且**即使关掉也照样设置**——
否则调试脚本无法通过材质键找到墙批次（第一次 A/B 就栽在这上面，`wall=off` 那一张其实是总览图）。
---

## 9. 水面三个具体毛病的修法

用户看完第 7 课水面后给了一句话：「水面的问题怎么解决？」。把「不好看」拆成三条可量的：

1. 像灰白塑料——没有倒影；
2. 白点像撒盐——浮沫 ambient 太高；
3. 波纹糊——看不出流动。

### 9.1 没有倒影：平面反射从「实验开关」变成默认

`src/render/water/planar-reflection.ts` 的 `planarReflectionEnabled()` 原来是白名单（只有 `?reflect=planar` 为真），
注释写着「发布包保持单 pass」。这句话是对的——平面反射就是**第二次场景渲染**，但水没有倒影时，
再多的波纹也只是一张贴图。改成默认开、`?reflect=off` 回退：

```ts
return value !== "off" && value !== "0" && value !== "false";
```

已有的成本控制没动：`REFLECTION_SCALE = 0.5`（半分辨率）、`FRAME_INTERVAL = 2`（隔帧渲染）。

### 9.2 权重：从「一直很亮」到「掠射才亮」

| 项 | 改前 | 改后 |
| --- | --- | --- |
| 天空混合 | `0.16 + 0.55 * fresnel` | `0.12 + 0.42 * fresnel` |
| 平面反射权重 | `0.42 + 0.62 * fresnel` | `0.22 + 0.55 * fresnel` |
| 反射 UV 扰动 | `0.003` | `0.0015` |

再加一层岸边淡出，因为水带几何在岸边就断了，硬贴反射会在岸线拉出长条：

```glsl
float planarShore = 1.0 - smoothstep(0.72, 0.98, abs(vRiverFlow.y) / uHalfWidth);
float planarWeight = uReflectStrength * (0.22 + 0.55 * riverFresnel) * planarShore;
```

### 9.3 撒盐感：浮沫的「底噪」减半

`GPGPURiver.tsx` 每个粒子有一份不依赖尾迹的 ambient 浮沫，它决定整条河有多少白点：

```glsl
float ambient = 0.10 + 0.26 * fract(state.w * 13.7);   // 原 0.22 + 0.45
```

透明度基底也从 `0.25 + 0.75 * foam` 改成 `0.16 + 0.84 * foam`：让「有没有船经过」重新变成亮度差异的主要来源。

### 9.4 波纹糊：斜率整体抬一档

`amp 0.52 → 0.82`、法线系数 `0.55 → 0.75`。这是唯一没有物理依据的一档，纯粹是「这个尺度看得见」的观感值；
超过 1.0 就开始出现锯齿状的高光。

### 9.5 代价（必须记住）

`D:/deepseek中SU/profile-matrix.cjs`，1600×900，同轮：

| 项 | avg | P95 | draw call |
| --- | --- | --- | --- |
| 默认（平面反射开） | 44.50 ms | 79.9 ms | 96 |
| `?reflect=off` | 40.64 ms | 67.0 ms | 95 |

**+3.9 ms 平均、+13 ms P95**。这是第 7 课里最贵的一次改动，也是唯一一次用「第二次渲染整个场景」换观感。
集成显卡上 1080p 会更贵；低端机型请带 `?reflect=off`。

### 9.6 证据

- `D:/ltshots/water-fix1-ab.png`：左改前、右改后（顺流视角，`?at=11:00&foam=0`）——右侧保留了对岸与桥的镜像，长条拖影消失。
- `D:/ltshots/foam-ab-fix.png`：左旧浮沫、右新浮沫——水面从「铺满细盐」回到「有明暗结构的水面」。
- `D:/ltshots/near-fix.png`：近水面，能看到灯柱的倒影与更清晰的波纹层次。

### 9.7 开关

| 参数 | 作用 |
| --- | --- |
| `?reflect=off` | 关掉平面反射（回到单 pass 假倒影），省 3.9 ms |
| `?water=legacy` | 回到四层正弦波纹 |
| `?foam=0` | 关掉浮沫 |
---

## 10. 水面横向条纹：四条正弦波，不是噪声

用户截图里河面是一排排等间距横线，像瓦楞铁。查下来答案是**水面着色器里有四条独立的世界空间正弦**，全部垂直于水流方向：

| 位置 | 表达式 | 周期 | 何时可见 |
| --- | --- | --- | --- |
| `lampWave` | `sin(vRiverFlow.x * 1.9 - uTime * uFlow * 2.1 + vRiverFlow.y * 0.7)` | ≈ 3.3 m | 夜间、岸边 |
| `windowStreak` | `sin(vRiverFlow.x * 0.9 + vRiverFlow.y * 0.12 - uTime * 0.4)` | ≈ 7 m | 夜间、岸边 |
| `reflectWave` | `sin(vRiverWorld.x * 0.16 - uTime * uFlow * 1.8 + vRiverWorld.z * 0.8)` | ≈ 39 m | 全天 |
| `dithering` 后叠加 | `sin(vRiverWorld.x * 0.14 - ... + vRiverWorld.z * 0.9)` | ≈ 45 m | 黄昏/夜间 |

四条都是（1）周期固定、（2）相位只跟世界坐标线性相关、（3）加法混合，于是低角度看过去就是一组等距平行线。真实水面上的灯影不是横线，而是**顺着水流被拉长的光斑**——因为光在水面上被波纹沿视线方向拉丝。

改法（`src/render/town/RiverRenderer.tsx`）：

- 删掉 `dithering` 后那层整幅叠加（`reflWave` 那条 45 m 正弦直接移除，平面反射已经提供了真实内容）。
- `lampWave` / `windowStreak` 换成两个**沿水流拉伸的噪声**：

```glsl
float streakCoarse = valueNoise(vec2(vRiverFlow.x * 0.22 - uTime * uFlow * 0.4, vRiverFlow.y * 1.5));
float streakFine   = valueNoise(vec2(vRiverFlow.x * 0.85 - uTime * uFlow * 1.2, vRiverFlow.y * 4.0));
```

  沿流向的频率远低于横向频率（0.22 vs 1.5），得到的是「一束束顺着河走的光带」，不再有横向对齐。
- `reflectWave` 换成低频噪声 `valueNoise(vec2(vRiverWorld.x * 0.045, vRiverWorld.z * 0.35 + 11.7))`。
- 顺带给平面反射加了视锥外淡出：

```glsl
float uvMask = smoothstep(0.0, 0.05, reflectUv.x) * (1.0 - smoothstep(0.95, 1.0, reflectUv.x))
  * smoothstep(0.0, 0.05, reflectUv.y) * (1.0 - smoothstep(0.95, 1.0, reflectUv.y));
```

  之前只有 `clamp(reflectUv, ...)`，视锥外的采样被拉到边缘像素，整块拉成一片——这才是「倒影像一块贴上去的板子」的来源。

**结论：程序化水面里最贵的不是噪声，是正弦。** 任何「周期固定 + 世界坐标线性相位」的加法层，在掠射角下都会变成栅栏；要么用噪声，要么用按视线拉伸的贴图。

对照：`D:/ltshots/gz2-base.png`（改后掠射夜景，条纹消失、只剩纹理状起伏）对 `D:/ltshots/wq-base.png`。
### 10.1 倒影里的 V 形暗块：水面照到自己

条纹清掉之后还剩一个问题：桥拱正下方有一块 V 形暗区。做了一次「在页面里把候选物体标成 `reflectOccluder`，只从镜面 pass 里隐藏」的对照：

| 隐藏对象 | 结果 |
| --- | --- |
| 天空穹顶 | 与不改**完全相同**（不是它） |
| 水面自身 | V 形消失，但水面整体变亮、泡沫颗粒变得刺眼 |

结论：水面网格正好躺在镜面上，被自己的镜像采样到了——半进半出，于是拉出一块糊掉的暗片。

两处修法（都保留）：

1. **给裁剪面加偏置**（`src/render/water/planar-reflection.ts`）：`planePoint.set(0, waterY - CLIP_BIAS, 0)`，`CLIP_BIAS = 0.06`。斜裁剪投影（Reflector 同款）会把水面整个裁出镜面 pass，V 形消失，而岸线、船、桥都还在水面之上，不受影响。这等价于 three `Reflector` 的 `clipBias`。
2. **夜间压低倒影**（`RiverRenderer.tsx`）：`planarColor *= mix(0.45, 1.0, uDaylight)`。裁掉水面后，倒影里换成了夜空，直接把水面提亮成「白天的湖」——夜里水本来就该更暗，所以倒影强度也跟着日光走。

（顺带：`planarWeight` 的基础项从 `0.22` 降到 `0.12`，掠射角仍由菲涅尔主导 `0.12 + 0.62 * fresnel`。）