# 第 2 课笔记：GTAO 与色调映射

## 1. 这一步做了什么

把 `GTAOPass` 接进后期管线，放在 RenderPass 之后、Bloom 光晕加法之前：AO 是乘在"实体颜色"上的，必须先乘、再叠光，否则它会把灯光一起压暗。

顺序：

```
RenderPass → [BackgroundGuardedPass → GTAOPass] → 光晕加法 → OutputPass
```

- `src/render/postprocessing/background-guard-pass.ts`：GTAOPass 会**重渲一遍场景**去拿 normal/depth，而 three 画任何东西都会先铺 `scene.background`。不挡住它，天空色就会变成一块巨大的平面塞进法线缓冲，地平线出现假暗带。这个包装 pass 只在内部 pass 前后把 `scene.background` 置空/还原，一次属性写，零分配。
- 开关全在 `post-settings.ts`：`?ao=1` 打开（默认关）、`?aoI=` 强度、`?aoR=` 半径（世界单位）、`?aoS=` 采样数、`?aoScale=` 分辨率倍率、`?aoDbg=1|2` 直接看 AO 缓冲、`?aoToggle=1` 让 `window.__ltAo` 在同页开关。

## 2. 最重要的发现：贵的不是 AO，是那一遍 G-buffer

Intel UHD + `perf-toggle-ao.cjs`（同页交错 8 段取中位数）：

| 配置 | 720p | 1080p |
|---|---|---|
| 半分辨率（0.5）+ 16 采样 | +11.24 ms | **+19.84 ms** |
| 四分之一（0.25）+ 8 采样 | — | **+16.46 ms** |

把分辨率降到 1/4、采样从 16 砍到 8，只省下 3.4 ms —— 说明**瓶颈不在像素也不在 AO 着色器**，而在 `GTAOPass._renderOverride()` 把整座城再画一遍的 draw call。这条正好回答了计划里"深度/normal 预通道的成本"那一问：SSAO 家族的真实代价是预通道，不是遮蔽计算。

结论：**默认关，`?ao=1` 打开**。这台机器上它买不起 60 fps；机器更强的用户可以直接开。

## 3. 参数怎么调（实测）

同一街道机位（相机放在塔基旁，`D:/deepseek中SU/probe-lane.cjs`）：

- **半径 0.9**：太小。半分辨率下大量采样落在自身近场，AO 缓冲整片 ~0.85 而不是 1.0，画面变成"整体压暗 8%"，暗角反而不明显。判据：总览图 city luma 40.6 → 37.3。
- **半径 1.5 + 强度 1.2**（现在默认）：屋檐下、墙脚、转角有明确暗角，整体只暗一点。
- **半径 3 / 8**：更平滑但发散了，近景接触处的锐度丢失（总览 luma 反而回到 39.5 / 39.8，因为大半径下近场自遮蔽样本变少）。
- 强度是线性的：`?aoI=0 / 0.5 / 1` 对应总览 city luma 40.6 / 39.1 / 37.3。

## 4. 判据：直接看 AO 缓冲

`?aoDbg=1` 看原始 AO、`?aoDbg=2` 看降噪后。正确的结果是"开阔处接近 1、缝隙处明显变暗"。如果整片偏灰而不是接近白，就是半径太小/自遮蔽，别去调强度。

注意：AO 缓冲过 `OutputPass` 后被 ACES 压缩，0.7 和 1.0 在屏幕上几乎一样白，肉眼判读很不可靠——要配数值（`region-diff.cjs` / `sample-px.cjs`）一起看。

## 5. ACES vs AgX（`?tm=agx`）

### 5.1 唯一的开关在哪

色调映射的所有者只有一个：`renderer.toneMapping`。

- `src/render/TownCanvas.tsx` 的 Canvas `gl` 属性里设 `toneMapping: postSettings.toneMapping === "agx" ? AgXToneMapping : ACESFilmicToneMapping`；
- `OutputPass` 每帧读 `renderer.toneMapping` 重建它自己的 defines（第 1 课already 确认过它是色调映射与色彩空间的唯一所有者）；
- `SkyDome.tsx` 通过 `state.gl.toneMapping` 把 `uToneMode` uniform 同步给着色器。

**不要**在三处分别设死。第 1 课的天空返工就是"两套色调映射各自为政"的后果。

### 5.2 天空的反演必须跟着换曲线

`skyInverseToneMap()` 是"把已经按显示值调好的天空配色，反推成色调映射之前的辐照度"。反演手段是通用的（8 次阻尼乘法迭代），但**被反演的那条曲线必须换**：

```glsl
if (uToneMode == 1) return skyAgxToneMap(color);
```

AgX 与 ACES 的差别不只是形状，还有色彩空间：AgX 要在 Rec2020 里做，所以 `skyAgxToneMap()` 里先 `SKY_SRGB_TO_REC2020`、最后 `SKY_REC2020_TO_SRGB` 转回来，末了还有一次 `pow(2.2)`。这几步少一步，天空就偏色。

实测：换 AgX 后天空 luma 50.2→50.6（夜景）、201.2→201.1（正午），说明反演成功了，比对的是城而不是被带偏的天。

### 5.3 结论：这个项目该用 ACES

| | 夜景 city luma | 正午 city luma | 观感 |
|---|---|---|---|
| ACES（默认） | 40.6 | 156.7 | 夜色压得住，灯火的金黄保得住 |
| AgX（`?tm=agx`） | 50.2 | 155.0 | 中间调整体抬亮，暖色被去饱和，夜景发灰 |

AgX 的价值在**高动态范围素材**：给它一片过曝的天空/窗外的日光，它能把高光滚降得漂亮，同时保住色相。而本项目的夜景是**低动态范围**的深色画面，AgX 抬中间调、去饱和，正好把它最值钱的两样东西——夜色和灯火——同时削掉。

所以：`?tm=agx` 作为实验开关保留（两处代码，随时可比），默认仍是 ACES。这也是第 2 课真正要带走的一条判断：**色调映射不是"更现代就更好"，要看素材的直方图落在哪**。

### 5.4 复现命令

```bash
# 夜景对照
node shot-one.cjs "http://localhost:5199/?at=22:00&weather=clear&pause=1&tour=0"        D:/ltshots/tm-aces.png
node shot-one.cjs "http://localhost:5199/?at=22:00&weather=clear&pause=1&tour=0&tm=agx" D:/ltshots/tm-agx.png
# 正午对照
node shot-one.cjs "http://localhost:5199/?at=12:00&weather=clear&pause=1&tour=0"        D:/ltshots/tm-noon-aces.png
node shot-one.cjs "http://localhost:5199/?at=12:00&weather=clear&pause=1&tour=0&tm=agx" D:/ltshots/tm-noon-agx.png
node region-diff.cjs D:/ltshots/tm-aces.png D:/ltshots/tm-agx.png
```