# 第 1 课 笔记：后处理管线基础 + 选择性 Bloom

> 实施日期 2026-12-08。代码落点：`src/render/postprocessing/`。

## 1. 管线结构（已落地）

```
scene ──RenderPass──► 主 composer readBuffer (half-float, MSAA 4)
                        │
   scene(layer 1) ──RenderPass──► bloom composer renderTarget2 (half-float)
                        │                 │
                        │      UnrealBloomPass(threshold, strength, radius)
                        ▼                 ▼
              LinearAdditivePass（两个纹理直接相加，在线性 HDR 空间）
                        │
                   OutputPass（唯一色调映射 + sRGB 编码）
```

加法必须发生在色调映射**之前**：它是在加光，不是往画面上贴一层灰雾。

## 2. 为什么是 Layers 法，而不是材质替换法

| | Layers 法（已采用） | 材质替换法 |
|---|---|---|
| 原理 | 相机 mask 只留第 1 层，渲一张发光图再叠回 | 把所有非发光材质换成黑色，渲一张再叠回 |
| 每帧成本 | 多一遍只含发光体的 draw call（本场景 ≈ 842 个四边形，1 个 draw call） | 多一遍**几乎全场景**的 draw call + 材质表遍历与替换 |
| 正确性风险 | 低：只读 `layers.mask`，不碰材质 | 高：三个 RenderPass 期间所有材质的 `userData` 备份/还原，任一处异常就留下错材质；与 `onBeforeCompile`（雪、湿面、`plaque-atlas`）交互脆弱 |
| 与既有代码的冲突 | 无 | 与 26 处逐材质 `toneMapped` 的语义冲突同类——材质级开关在后期通道里表达不出来 |
| 白天怎么办 | 发光体自己 `opacity → 0`，图层里就没有东西 | 同样依赖发光体自身，不占优势 |

结论：本项目的发光体都是**独立合批网格**（灯笼光晕 1 个 InstancedMesh、窗光 1 个合并 Mesh），天然适合按层分类；材质替换法用它的唯一场景是「发光体和普通体在同一个 mesh 里」，本项目没有。

## 3. 三个必须记住的坑

1. **`scene.background` 不受相机层控制。** three 渲进 render target 时先铺背景，`RenderPass` 的 `clearColor` 盖不住它。不置空的后果：整幅画面盖一层灰（实测天空 [33,48,58] → [95,105,115]）。修法是在发光通道里 `scene.background = null`，渲完还原。
2. **composer 的默认 render target 是 8-bit。** 8-bit 会把发光体的 HDR 值夹到 1.0，highpass 阈值就失去意义。必须显式 `new WebGLRenderTarget(…, { type: HalfFloatType })`。
3. **渲进 RT 时逐材质 `toneMapped` 一律失效**（three.module.js:6946-6952 只在 `currentRenderTarget === null` 时用 `renderer.toneMapping`）。所以「天空/UI 不想被 ACES 压」这类诉求必须在着色器里自己反演曲线，不能靠材质开关。

## 4. 参数与实测

- `threshold = 1.0`：窗光贴片是 HDR 的（线性值远超 1），天空与建筑墙面远低于 1，所以 1.0 能干净切开。实测 0.4 / 0.7 / 1.0 三档观感几乎一致——说明这个来源本来就亮过阈值，阈值不是靠它调亮的。
- `strength = 1.5`、`radius = 0.4`。强度定得比默认高，是因为合成只加**光晕**（见 §4.7）：旧写法把图层原图也加成了一次，那份“白送”的亮度没了，就得把强度补回来。
- 夜景 A/B（1600×900，`?at=22:00&weather=clear&pause=1&tour=0`）：全图差异 0.85%（12,178 px）；`ui` 区 0%（DOM 在 Canvas 外，天然不进 WebGL）；`sky` 区 0.02%、亮度 50.2 → 50.2（无灰雾）；`city` 区 2.6%、亮度 41.9 → 44.2。
- 正午 A/B：`city` 区 0.05%、亮度 156.7 不变 —— 白天窗光 `opacity = 0`，图层里没有东西，等于零成本零画面影响。

## 4.5 第 4 步：岸灯与河面灯影（实测教训）

把 `VenueDressing.tsx` 里的两块夜间加法网格也挂进第 1 层后，先量出来的结论是**「进层 ≠ 会发光」**：

- 河面灯影（`VenueWaterReflections`，加法平铺光带）线性峰值 < 1.0，`threshold = 1.0` 时被 highpass 全部拒掉。把阈值降到 0.35 水面只涨 3 个色阶（[73,81,82] → [76,83,83]），墙面却涨 9 个（[30,27,15] → [39,34,19]）——得不偿失，阈值保持 1.0。
- 岸灯灯泡（`VenueNightLights`）同理，`opacity ≈ 1.0` × `#ffd79a` 也只到线性 0.7。给材质乘一个 `LAMP_HDR_GAIN = 1.7` 把它顶过阈值后：`city` 区差异 2.62% → 2.72%，而**关掉 Bloom 的画面基本没变**（132 px / 全图 0.009%，来自水面涟漪与灯火抖动）——低端回退路径保住了。

所以「选择性 Bloom 的产量 = 来源的 HDR 余量」：窗光之所以在阈值 1.0 就亮，是因为 842 个加法四边形互相重叠、叠加值越过了 1；单层加法光面没有这个余量。想把单层光面也做成真泛光，正确做法是给它一枚只活在 layer 1 的「代理网格」（亮度乘系数，主通道看不见它），而不是把全局阈值压下来。

## 4.6 性能：泛光值多少毫秒

验收要求「< 3 ms @1080p」。端到端跨刷新比较测不出来：同一台机器（Intel UHD Graphics，集成显卡）连开四次，`frameMsAvg` 在 23 – 48 ms 之间乱跳，噪声远大于被测项。改用**同页交错 A/B**：`?bloomToggle=1` 打开运行时开关，浏览器里交替 5 秒 `window.__ltBloom = true/false`，每段 `__ltPerf.reset()` 后取 `summary()`，各取中位数。

| 分辨率 | Bloom 关 | Bloom 开 | 增量 |
|---|---|---|---|
| 1280×720 | 20.60 ms | 21.17 ms | **+0.57 ms** |
| 1920×1080 | 42.89 ms | 44.87 ms | **+1.98 ms** |

1080p 下不到 2 ms，验收通过。被测的是「发光通道整段」：一次只含第 1 层的场景渲染 + 5 级模糊金字塔，最后那次全屏加法永远都在，所以不进差值。

### 自己读帧时的三种办法

1. **面板**：左导航「居民」→「城市生活」面板里的「性能」格，每 1 秒刷新一次平均帧时。只看平均，不看尾延迟。
2. **控制台**：`__ltPerf.summary()` 一次给出 `fps / frameMsAvg / frameMsP95 / frameMsMax / drawCalls / triangles / programs / gpu`；要先清空就 `__ltPerf.reset()`，等 10 秒再读。
3. **同页 A/B**：地址加 `?bloomToggle=1`，控制台里 `window.__ltBloom = false` 对比 `true`，中间 `__ltPerf.reset()`。

> 陷阱：开了 composer 之后 `summary().drawCalls` 与 `triangles` 恒为 1 —— `gl.info.render` 记录的是**最后一次** `gl.render`，也就是 `OutputPass` 那一张全屏四边形。想读真实批次要把这两个字段当成「已失效」，或者临时看 `?post=0` 的直出路径。

## 4.7 缺陷复盘：墙体和屋面看起来半透明

上线后一处近景暴露出「能看穿前墙看到室内、屋面互相透出」。查下来是两个独立原因叠在一起，**都不是深度缓冲坏了**：

1. **Blend 取错了纹理（主因）**。合成 shader 取样 `bloomComposer.renderTarget2.texture` —— 那是「图层原图 **+** 光晕」：`RenderPass` 把第 1 层画进 readBuffer，`UnrealBloomPass` 再把光晕加性叠上去。于是每一块窗光四边形都以**原始 1.0 亮度**被重新画回主图一次，它并不做深度测试，就盖在了屋面上。屋顶上那些带窗棂格栅的白方块就是它。改成取 `bloomPass.renderTargetsHorizontal[0].texture`（`UnrealBloomPass` 内部那一层纯光晕缓冲，已经乘过 `strength`），主图就只加光晕。
2. **共面赢得临界深度**。窗光四边形贴在墙面平面上，`depthWrite: false` + 加性，靠 `LessEqual` 赢同深度 → 主通道里它会淡淡地压在邻近屋面上。实测同一点（近景裁切）：`?post=0` 84/74/62，composer 增益 1 时 189/165/119，增益 0.3 时 87/68/45。所以基础通道窗光乘 `WINDOW_GLOW_GAIN = 0.3`，而泛光交给只活在 layer 1 的代理网格（`window-glow-bloom`），代理保持满亮度。

排除法记录（都被数据否掉，别再试一遍）：

- **MSAA**：`?msaa=0` 与 4 结论相同；**显式深度纹理** `?dtex=1` 完全相同；**降到 8-bit** 反而更糟 —— 渲染目标配置不是原因。
- **`polygonOffset` 往后推**：`factor/units = 4` 能让屋面上的白块消失，但同一张图里墙面本该亮的窗**也一起灭掉**（四边形与墙面共面，往后推就一起输给墙面）。不可用。
- **改触发源颜色**（蓝/绿/实心）**只在修好 blend 之后**才有意义：修之前那些像素对 `color` 完全不响应，因为它们是「原图重绘」而非材质颜色。

另一处同源补偿：线性空间的加性混合比旧的 sRGB 空间更亮。夜间加法层（`NightRiverSample.tsx`）实测 composer 47.3 vs 直出 38.2，乘 `LINEAR_ADDITIVE_GAIN = 0.65` 后 38.4，两条路径对齐。

修完的实测（1600×900 夜景总览，`?at=22:00&weather=clear&pause=1&tour=0`）：bloom 开/关差异 0.10%（改之前 8.4%）；`sky` 0.03%、`ui` 0%；近景屋面上的白格子消失，灯与窗只留柔光晕。正午 bloom 开/关 0.03%（图层里没东西）。

> 教训：排查期间出现「改了代码画面一点没变」，最后发现是 **Vite 服务的是旧的 transform**（模块体是旧的、import 是新的），页面还报 `readPostSettings is not defined`。改完怀疑没生效时，先重启 dev server，再用 `curl -s http://localhost:5199/src/... | grep <新符号>` 确认服务端真的给了新代码。

### 4.7.1 第三个原因（最容易误判成「半透明」的那一个）

修完上面两条，近景里**墙面和屋面上仍有成排的亮方块**，看起来像「另一面的灯透了过来」。它既不是后处理，也不是深度：是 1.0 就有的 `night-river-windows` 层。

`src/render/night/night-sample-plan.ts` 的 `addOrdinaryBuilding` 会给每栋河边楼在墙面前 **0.085** 处画一套**假窗、假门、假招牌**（原 263–278 行，`addWindow` 辅助函数）。这些楼其实已经由 `TraditionalBuildingRenderer` 画了真实窗框和窗光，两套东西位置、大小都不一致，于是假窗落在窗框之间的墙皮上、并因 `renderOrder=4` + `polygonOffset -2` 在掠射角下盖住邻近的檐口与屋面。

判据（两次都是「隐藏单个 mesh 后同一个盒子变暗」这条路线）：

- `bisect3.cjs` 在近景上逐个隐藏 16 个透明 mesh，测量箱子 `{x:640,y:470,w:120,h:80}` 的均值：基线 30.3，隐藏 `night-river-windows` 后 19.7（−10.6），第二名 `night-river-surfaces` 只有 −5.5，其余 ≤0.1。
- 用「隐藏 `window-glow` 前后的可见像素足迹」量化两条路径的差异：直出 5358 px、composer 6047 px（暗表面上 4898 vs 4583）——**足迹基本相同**，证明窗光没有被 composer 多画出来，之前「红/蓝着色计数差 12.5 倍」是被亮度阈值骗了。

修法（已确认采用）：删掉假窗/假门/假招牌四边形与 `addWindow`，墙面渐变、腰线、柱、屋檐光全部保留。河边建筑的出光改由真实窗光 + 选择性 Bloom 负责。

### 4.7.2 第四个原因：泛光缓冲里没有遮挡体

前三条修完，屋面上那几团**柔和的**暖光还在。它不是几何、也不是深度：是 Bloom 自己的光晕。

原因：bloom composer 只渲 `BLOOM_LAYER`（发光体），**一个遮挡体都不渲**。缓冲里没有深度，被屋面挡住的窗光、被楼挡住的岸灯照样在里面成像，模糊之后自然从屋面、墙上渗出来。选择性 Bloom 的这个结构性缺陷，在远景小图上不明显，镜头一拉近就很刺眼。

修法：泛光准备**两段式**——先补一遍遮挡深度，再渲发光体。

1. `src/render/postprocessing/bloom-layer.ts` 新增 `export const OCCLUDER_LAYER = 2;`
2. `TraditionalBuildingRenderer.tsx` 用一个 `occludersRef` 把实墙/屋面/木构那几批合并网格标进 `OCCLUDER_LAYER`（**只标不透明的**：透明贴片与墙面共面，写进深度会把想留的发光体自己挡掉）
3. `BloomComposer.tsx` 的 `useFrame` 里，先 `camera.layers.set(OCCLUDER_LAYER)` + `scene.overrideMaterial = OCCLUDER_MATERIAL`（`new MeshBasicMaterial({ color: 0x000000, colorWrite: false, fog: false })`）渲一遍拿深度，再把 `bloomRenderPass.clear = false` 渲发光体——这一遍不能清深度

三个必须记住的细节：

- `OCCLUDER_MATERIAL` 必须 `fog: false`。带雾时它会被雾涂成亮蓝，实测整块缓冲直接变成一片惨白（`D:/ltshots/occ-raw.png`）。
- 遮挡 pass 只能拿不透明几何。让透明贴片也写深度，`raw-occ1` 那张缓冲几乎是全黑的——墙面把窗光自己挡死了。
- 遮挡 set 越小越省。全场景当遮挡：720p +5.0 ms / 1080p +4.46 ms；只标建筑壳：**720p +2.97 ms / 1080p +3.92 ms**（Intel UHD，`D:/deepseek中SU/perf-toggle.cjs` 同页交错 8 段取中位数）。

判据：`?bloomDebug=2` 看泛光缓冲——修前是整片排列整齐的窗格，修后只剩**当前视角真能看见**的那几十个亮点（`D:/ltshots/raw-occ0.png` vs `D:/ltshots/raw-layer.png`）。

## 5. 开关与调试

| 参数 | 作用 |
|---|---|
| `?post=0` | 整个后期管线关掉，回到直出（用于回归对照） |
| `?bloom=0` | 只关 Bloom，主轴仍在 |
| `?bloomT=` / `?bloomS=` / `?bloomR=` | 覆盖阈值 / 强度 / 光晕扩散半径 |
| `?msaa=` | 主轴渲染目标的 MSAA 采样数（默认 4；0 = 关） |
| `?occ=0` | 跳过遮挡深度 pass（对照用；低端机回退） |
| `?bloomDebug=1` | 把 Bloom 结果 ×8 直接铺屏，看发光通道到底抓到了什么 |
| `?bloomDebug=2` | 同上但跳过模糊，看**未处理**的图层原图 |
| `?bloomToggle=1` | 让 `window.__ltBloom` 在运行时开关发光通道，用于同页 A/B 计时 |

## 5.5 帧时账（Intel UHD，同页交错 8 段取中位数）

| 版本 | 720p | 1080p |
|---|---|---|
| 空 composer（第 1 步） | +0.00 ms | +0.00 ms |
| 只有 Bloom，无遮挡 | +0.57 ms | +1.98 ms |
| Bloom + 全场景遮挡 | +5.00 ms | +4.46 ms |
| Bloom + 建筑壳遮挡（现在） | **+2.97 ms** | **+3.92 ms** |

1080p 这一档超出了第 1 步定的「< 3 ms」验收线。取舍写在这里：这是「灯光穿屋面」能不能修好的唯一代价，视觉上换掉的是整栋楼后面所有发光体造成的假光晕。机器更强时这一档会明显下降；确实吃不消就用 `?occ=0` 回到无遮挡版本。

## 6. 一个内容前提（不是 bug）

1101 年立春那一夜**没有集市/节庆**，`planEventDecorations` 返回 0 盏灯笼，所以这一版的选择性 Bloom 用**窗光**（842 个加法四边形合批成 1 个 mesh）做验收源。灯笼光晕已经挂在第 1 层，等真有市集的那一晚自己会亮，代码不用改。

排查痕迹：`?bloomDebug=2` 全黑 → 探针发现 13 个装饰 mesh 除光晕外 `count = 0`、`instanceMatrix.version = 0`（矩阵从未写过）→ `window.__ltFestivalDecorDebug` 全部计数为 0，确认是「没有事件」而不是「管线坏了」。

## 7. 回退

加法贴片光晕（`EventDecorations.tsx` 的灯笼光晕、`window-glow.ts`）**全部保留**。低端设备用 `?post=0` 一键回到无后期路径，观感差异只有「光晕边缘硬一点」。