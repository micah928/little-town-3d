# 第 6 课笔记：渲染架构与性能纪律

## 1. 先修工具：`gl.info` 在 composer 下是假数据

`WebGLRenderer.info` 在**每次 `render()` 开头清零**。composer 一帧要 render 好几次（RenderPass + 光晕 + 遮挡 + mip 链 + OutputPass），所以渲染完读一次 `info.render.calls` 永远得到 `1 call / 1 triangle`——那是最后那个全屏四边形。

修法（`src/render/perf/PerfProbe.tsx`）：

```ts
gl.info.autoReset = false;   // 不再自动清零
useFrame((_state, delta) => {
  frameStats.sample(delta * 1000, gl);  // 读上一帧累计
  gl.info.reset();                      // 采样后清
});
```

改完才看到真实数字：**96 draw call / 1,504,368 三角形**（1600×900，静止机位）。

## 2. 测量方法：矩阵扫描 + 噪声基线

脚本 `D:/deepseek中SU/profile-matrix.cjs`：JSON 数组给一组 `[tag, query]`，每条都加载 `?at=12:00&weather=clear&pause=1&tour=0&perf=1&<query>`，等首帧后 2.5 s，`__ltPerf.reset()`，再采 4 s，读 `__ltPerf.summary()`。**必须 `headless:false`**，否则是软件光栅（10 fps，读数没意义）。

先量噪声：同参数连开三次 base → 37.47 / 35.80 / 37.95 ms，即 ±1.1 ms。所以**单行差异小于 2 ms 不能当结论**；跨会话更糟，有一次 base 读到 42.79 ms（机器降频），那一轮所有 delta 都偏大。

## 3. 分解结果（1600×900，Intel UHD，静止机位，自洽的一轮）

| 变体 | 开关 | avg | Δavg | P95 | draw call | 三角形 |
| --- | --- | --- | --- | --- | --- | --- |
| 基线 | — | 36.74 | 0 | 63.7 | 96 | 1,504,368 |
| 关遮挡深度 pass | `?occ=0` | 34.62 | −2.12 | 61.8 | 87 | 891,510 |
| 关 Bloom（留 composer） | `?bloom=0` | 27.41 | −9.33 | 33.9 | 73 | 891,496 |
| 关整条 composer | `?post=0` | 24.77 | −11.97 | 30.7 | 72 | 891,495 |
| 关浮沫 | `?foam=0` | 35.89 | −0.85 | 59.8 | 94 | 1,504,367 |
| 关阴影 | `?shadow=0` | 33.82 | −2.92 | 48.6 | 96 | 1,504,368 |

读法：

- **composer 整条 12.0 ms**，其中 **Bloom 9.3 ms**，composer 自身（RenderPass + OutputPass + 两个全屏 pass）约 2.6 ms。
- **遮挡深度 pass 2.1 ms / 612,858 三角形**——占整帧 41% 的三角形，只为让泛光尊重墙。注意它在降频那轮读到 8.3 ms，说明它是几何瓶颈，机器一弱就爆。
- **阴影平均 2.9 ms，但 P95 从 63.7 掉到 48.6**：说明帧时间尖峰主要来自 1 Hz 的阴影刷新（那一帧要重画 146 个投射体）。`Lighting.tsx` 里已经写了 `autoUpdate=false` + 1 Hz，但没有把刷新摊开。
- **浮沫 0.85 ms**：跟第 4 课同页测到的 +1.27 ms（1080p）同量级，是这堆里最便宜的。
- 剩下的 ≈ 25 ms 是主场景渲染 + 模拟。72 draw call / 891k 三角形已经是合批做得不错的结果（GeoBatch + InstancedMesh）。

## 4. 三个候选优化（按 ROI 排）

1. **用深度比较替代遮挡几何 pass**（去 2.1 ms，且在弱机上能去 8 ms+）
   - composer 的主 RT 挂 `DepthTexture`，泛光 RT 也挂一张；在加法合成 pass 里比较两者深度，泛光表面在场景表面之后就把该像素的泛光乘 0。
   - 好处：整条几何 pass 消失，三角形从 1.50M 降到 0.89M。
   - 代价：两张深度纹理 + 合成里两次采样；半透明窗光的深度语义要重新确认（它 `depthWrite:false`，深度里可能没有它）。
2. **把 Bloom 的 mip 链砍一档**（预期 −2～3 ms）
   - `UnrealBloomPass` 默认 5 级 mip、每级 2 个 pass。降到 4 级或把光晕源渲到半分辨率，观感损失需要截图确认。
3. **摊开阴影刷新**（改善 P95，不改均值）
   - 把 146 个投射体分到 4 帧刷新，或改成「有变化才刷」（船/市集/重建）。P95 63.7 → 目标 < 50。

## 5. 验收对照

计划要求「1080p 稳定 60 fps，或明确记录为什么达不到」。现在 1080p 整帧约 63 ms（约 16 fps），差 4 倍。已经量清楚的四条原因：Bloom 9.3、遮挡 pass 2.1（弱机 8+）、阴影尖峰 15、浮沫 0.9；剩下 25 ms 在主场景本身（891k 三角形、72 draw call、Intel UHD 集显）。

要真正到 60 fps，得同时动 Bloom 架构和主场景三角形预算，单靠一项优化不够——这条结论本身就是本课的产出。

## 6. 新增开关

| 参数 | 作用 |
| --- | --- |
| `?shadow=0` | 关掉太阳阴影（`BianjingScene.tsx` 的 `SHADOWS_ENABLED`） |
| `?occ=0` | 关掉泛光的遮挡深度 pass（第 1 课就有） |
## 7. 落地：用深度测试替代遮挡几何 pass（采纳方案①）

原实现为了「泛光要尊重墙」在 bloom 前后又画了一遍建筑：`scene.overrideMaterial = OCCLUDER_MATERIAL`、`camera.layers.set(OCCLUDER_LAYER)`、`colorWrite:false`。那是 612,858 个三角形和 2.1 ms（降频机上 8.3 ms）。

现在改成：

1. 主 composer 的 target 挂一张 `DepthTexture`。three 会在解析 MSAA 时把**深度一起 blit 出来**（`three.module.js:12292` 的 `resolveDepthBuffer` 分支），所以 4× MSAA 不用放弃。
2. 同一个 `DepthTexture` 实例同时挂在 bloom target 上——不做拷贝。泛光 pass 于是直接用上一帧主 pass 留下的场景深度做 `depthTest`。
3. 泛光 pass 只清颜色：`gl.autoClearColor = true; gl.autoClearDepth = false;`（`RenderPass` 的清屏用的是 `renderer.autoClearColor/Depth/Stencil` 这三个开关）。

为什么能共享一张深度纹理：发光网格全是 `depthWrite:false`，它们只读深度、不写深度，所以主 pass 留下的深度在泛光 pass 结束后仍然有效，下一帧主 pass 再清掉重画。

**代价（诚实记录）**：泛光用的是**上一帧**的深度。相机快速平移时，被墙挡住的灯可能漏一帧光晕；静止或慢速转动时看不出来。

### 结果（1600×900，同一轮，同一台机）

| 指标 | 优化前 | 优化后 |
| --- | --- | --- |
| frameMsAvg | 36.74 | **33.91** |
| frameMsP95 | 63.7 | 60.3 |
| draw call | 96 | **87** |
| 三角形 | 1,504,368 | **891,510**（−41%） |
| `?occ=0` 的差 | −2.12 ms | **−0.04 ms**（已经不花钱了） |

### 视觉确认

`D:/ltshots/occ-ab.png`（左 `?occ=0` 即不测深度、右默认）：窗光贴片与墙面共面、偏移量小于深度精度，所以仍然通过深度测试——**该亮的地方没变暗**；差别只在被屋面挡住的灯不再出晕。

### 遗留

`src/render/postprocessing/bloom-layer.ts` 的 `OCCLUDER_LAYER` 与 `TraditionalBuildingRenderer.tsx` 里的 `layers.enable(OCCLUDER_LAYER)` 现在没有任何消费者了。留着是为了万一要回退到几何 pass，但它是死代码，已在 §8.5 删除。
## 8. 第二轮：Bloom 半分辨率、阴影降档，以及一个没解决的尖峰

### 8.1 先把尖峰定位到谁头上

1600×900 同一轮：`base 38.06 / ?shadow=0 33.72（P95 63.3）/ ?bloom=0 28.27（P95 35.5）/ ?post=0 25.71`。
平均值的钱花在后期（−12.35），**P95 的钱花在 bloom 与阴影**（关掉后 P95 从 60+ 掉到 35–63）。

### 8.2 Bloom：不能减 mip，只能降整条链的分辨率

`UnrealBloomPass` 的 `nMips` 在构造时就写死为 5，composite 着色器硬编码采样 `blurTexture1..5`（`UnrealBloomPass.js:101/175/477-481`），没有运行时减层数的接口。
所以做法是把**整条 mip 链**按比例缩小：`?bloomRes=0.5`（默认）让 5 级模糊跑在半分辨率上。

- `post-settings.ts`：`readonly bloomScale: number` ← `readNumber(params, "bloomRes", DEFAULT_BLOOM_SCALE)`，`DEFAULT_BLOOM_SCALE = 0.5`，`?bloomRes=1` 还原。
- `BloomComposer.tsx`：rig 暴露 `bloomPass`，在 composer 的 `setSize` 之后**再**调一次 `rig.bloomPass?.setSize(w * bloomScale, h * bloomScale)`——composer 刚把它按全分辨率设回去，必须覆盖。

效果：光晕几乎一致（`D:/ltshots/bloom-res-ab.png`，左 `?bloomRes=1`、右默认，右边略柔），代价 `base 35.77 / ?bloomRes=1 36.84` ⇒ **只省约 1 ms**。

为什么省得少：bloom 关掉是 `?bloom=0` 29.66（−6.11），说明整条链约 6 ms，但其中大头是**发光图层那次场景 pass**（三角形多 17 万），不是模糊的填充率。半分辨率只砍到填充率那部分。

### 8.3 阴影：降档只砍掉一半尖峰

`src/render/scene/Lighting.tsx` 两处改动：

- `SHADOW_REFRESH_SECONDS` 1 → **2**（地图冻结，靠 `needsUpdate` 定时刷新，唯一的动态投射体是龙舟）。
- `SHADOW_MAP_SIZE` **1024**（原 2048）。340 m 城 ≈ 0.33 m/texel，屋檐会软一点。

实测：`base 34.79 / P95 62.4 / max 75.9`，`?shadow=0` `32.0 / 46.2 / 52.1` ⇒ **阴影仍给 P95 加约 16 ms**。

结论：尖峰不是纹素填充，而是**刷新那一帧要重画 ~146 个投射体**的几何与程序切换。降分辨率、降频率都只在「多久卡一次」上起作用，不在「卡多深」上。

真正的两条出路（这轮没做，留给下一轮决策）：

1. **冻结地图 + 放弃动态投射体**：把龙舟从 `castShadow` 里摘掉，地图就只依赖静态城与太阳方向，可以彻底不刷新——零尖峰，代价是船没有影子。
2. **夜间关阴影**：夜里阴影几乎不可见（见第 3 课雪夜那节的反向证据），夜间直接 `shadows={false}`，白天再开。

### 8.4 本次的净结果

| 项目 | 数值 |
| --- | --- |
| frameMsAvg（1600×900） | 36.74 → **33.9 – 34.8** |
| P95 | 63.7 → **62.4**（几乎没动，尖峰仍在） |
| max | — → 75.9（就是阴影刷新那一帧） |
| 三角形 | 1,504,368 → **891,510** |
| draw call | 96 → **87** |
| bloom 半分辨率 | −1.07 ms（视觉几乎无损，保留默认） |
| 阴影 1024 + 2 s | 总均值与尖峰频率下降，深度未解 |

**离 60 fps 还有多远**：这台 Intel UHD 上 1600×900 是 ~29 fps，1080p 更低。剩下的钱在场景本身（891,510 三角形 / 87 draw call）与后期（bloom 6 ms + OutputPass），这两项都不是小手术；如实记录，不假装达标。

### 8.5 死代码清理

`OCCLUDER_LAYER` 及其在 `TraditionalBuildingRenderer.tsx` 里的 `layers.enable` 遍历已删除（深度遮挡接管后没有消费者）。删前删后同一机位 `city ratio 0.0002`、luma 40.6 不变，确认是纯死代码。
### 8.6 阴影尖峰的三个「以为会有效」的旋钮，都没效

按「尖峰是刷新那一帧」的假设做过三轮实验，全部失败，记录在这里以免下次重做：

| 试验 | 期望 | 实测（1600×900，同轮 base vs noShadow） |
| --- | --- | --- |
| 地图 2048→1024、刷新 1 s→2 s | 尖峰变浅 | base 34.79 / P95 62.4，`?shadow=0` P95 46.2 ⇒ 差仍是 16 ms |
| 把龙舟从 `castShadow` 摘掉 + 刷新周期改 20 s（地图几乎永久冻结） | 尖峰消失 | base 34.36 / P95 60.5，`?shadow=0` P95 42.6 ⇒ 差仍是 18 ms |
| 刷新周期设成 1e9（永不刷新） | 尖峰彻底消失 | base 36.48 / P95 64.8 ⇒ 没变化，说明**尖峰根本不是刷新** |
| `shadows="percentage"`（PCFShadowMap 代替 PCFSoftShadowMap） | 采样变便宜 | base 34.93 / P95 62.4 ⇒ 噪声内，且阴影变硬，已回退 |

**结论**：阴影那 3 ms 均值 / 15–18 ms 尾部的钱花在**每个 receiveShadow 片元的采样上**，与地图分辨率、刷新策略、PCF 变体都无关。要拿回这部分只能减少接收者数量、减少阴影面积，或者不开方向光阴影。

冻结地图 + 龙舟不投影这两条改动仍然保留：它们没能压 P95，但把「每秒重画 146 个投射体」这件事本身消掉了，而且让地图语义变干净（静态城 = 静态地图）。代价是龙舟没有影子，夜里本来看不出来。
---

## 9. 打包体积：把 Rapier 挪出关键路径

起始状态：一次 `npx vite build` 只产出一个 `index-*.js` = **6,422 kB（gzip 2,272 kB）**，一行警告盖住真实结构。加 `manualChunks` 把 vendor 拆开后，才看清楚钱花在哪：

| chunk | 体积 | gzip | 说明 |
| --- | --- | --- | --- |
| `rapier-*.js` | 4,336 kB | 1,645 kB | `@dimforge/rapier3d-compat`，wasm 以 base64 内嵌 |
| `three-*.js` | 1,076 kB | 295 kB | three + examples |
| `index-*.js` | 1,006 kB | 326 kB | 应用代码 + 数据 |

结论很直接：**一个物理引擎占了整包的 68%**，而它只在桥头（bridgehead）那套场景里用得到。

改法（`src/simulation/bridgehead-physics/`）：

- `physics-runtime.ts` 不再静态 `import RAPIER`，改成 `initRapier()` 里的 `import("@dimforge/rapier3d-compat")`，并提供 `export function rapier()` 访问器；
- 四个使用点（`physics-runtime` / `cargo-carry` / `river-boat` / `static-colliders`）把 `RAPIER.X` 改成 `rapier().X`。初始化顺序是安全的：`BridgeheadSimulation.create()` 先 `await initRapier()`，再 `new BridgeheadSimulation()`（构造函数里才 `new rapier().World(...)`）。

实测（`vite preview` + puppeteer 记录请求）：

| | 启动时下载 |
| --- | --- |
| 改前 | `index` 6,422 kB（gzip 2,272 kB） |
| 改后 | `index` 1,006 kB + `three` 1,076 kB = **2,082 kB（gzip ≈ 621 kB）**；`rapier` 只在桥头物理初始化时才取 |

关键路径 **−67.6%（gzip −72.7%）**。默认视图里等 12 s 都看不到 `rapier-*.js` 的请求，说明它确实离了关键路径，而且没触发任何 console 错误。离线单文件构建（`npm run build:share`）仍正常：`inlineDynamicImports` 会把它折回一个 HTML。

另外：`vite.config.ts` 加了 `manualChunks`（three / r3f / rapier / react 分开）与 `chunkSizeWarningLimit: 1200`——three 是不可再拆的 vendor chunk，而 rapier 虽然 4.3 MB 但已惰性化，警告线留在 500 kB 只会天天响。仍然剩一条警告，它只点名 `rapier-*.js` 这一块；如果哪天它点名 `index` 或 `three`，那才是真回退。
## 10. 「只给近处建筑投阴影」：先证伪，再换位置下手

### 10.1 前提是错的

页内把 55 个投射体的 `castShadow` 全部置 false（保留 `receiveShadow`），同页四段采样：

| 配置 | avg | P95 |
| --- | --- | --- |
| 全部投射体 | 40.3 ms | 50.1 ms |
| 无投射体（两次） | 40.25 / 39.83 ms | 50.6 / 49.1 ms |

**没有差别。** 这同时解释了此前四个失败的旋钮：`mapSize` 2048→1024、刷新 1 s→20 s、关掉船只投影、把 CSM 换成单图——都不动帧时。
阴影的稳定开销不在投射体，也不在深度 pass，而在**每个受光片元对阴影贴图的那次采样**。

### 10.2 为什么不能按物件切

场景里 47 个 `receiveShadow` 网格全是**整城合批**：`ground-top` 包围球半径 234 m、`prop-batch-opaque` 223 m、建筑批次 196–198 m。
一个 mesh 覆盖全城，`mesh.receiveShadow` 是整片开关，颗粒度不对。所以「近处」只能逐片元判定。

### 10.3 实现：往 `lights_fragment_begin` 里塞一个距离门

`src/render/scene/shadow-range.ts` 导出共享 uniform 对象 `SHADOW_RANGE = { value: 0 }` 与 `applyShadowRange(material)`：

- 链式接管 `onBeforeCompile`（墙面 patina、雪夜微光、水面都靠它，绝不能被顶掉），把 `uShadowRange` 指向**同一个**对象，所以一帧写一次就够全城生效，不重编译。
- 在 `#include <common>` 后注入 `uniform float uShadowRange;` 与 `bool shadowInRange( vec3 viewPosition ) { return uShadowRange <= 0.0 || length( viewPosition ) < uShadowRange; }`。
- 把方向光那行改成 `( directLight.visible && receiveShadow && shadowInRange( vViewPosition ) ) ? getShadow( ... ) : 1.0`。

**关键坑**：`onBeforeCompile` 拿到的着色器里 `#include` **还没展开**，直接替换 chunk 里的代码是无效的（第一版就是这么静默失败的：tcs 干净、页面无错、数字不动）。
正确做法是替换 `#include <lights_fragment_begin>` 本身，替换用的文本从 `THREE.ShaderChunk.lights_fragment_begin` 读一次再改——这样 CSM 之类的全局 chunk 改写也一起带上。

### 10.4 参数：单位是「离相机的米数」，不是「城的范围」

这个场景的默认机位离城约 200 m，所以第一版照直觉写的 90 m 直接**把全城阴影都关掉**（1 / 12 / 90 m 三档截图像素完全一致，这点就是证据）。
最终 `DEFAULT_SHADOW_RANGE = 220`：前景街巷与屋面保留投影，只丢掉雾里的后半城。

### 10.5 结果（1600×900，同页交错）

| 配置 | avg | P95 | max | draw call | 三角形 |
| --- | --- | --- | --- | --- | --- |
| `?shadowRange=0`（全范围） | 40.04 ms | 63.4 ms | 72.1 ms | 154 | 1,782,142 |
| 默认 220 m | **37.61 ms** | **60.2 ms** | 69.6 ms | 154 | 1,782,142 |

**−2.43 ms 平均（−6.1%）、P95 −3.2 ms**，draw call 与三角形一个没少——省的正是片元采样。

视觉：白天 city 分区只差 2.48% 像素、luma 155.6→156.6（近景裁切对比看不出差别）；**夜里差 0.0000%**（月光投影本来就看不见）。

### 10.6 开关

| 参数 | 作用 |
| --- | --- |
| `?shadowRange=<米>` | 阴影采样半径，默认 220 |
| `?shadowRange=0` | 关掉距离门，恢复 three 原生行为 |

`src/render/scene/ShadowRangeDriver.tsx` 挂在 `TownCanvas`，每 60 帧扫一次新材质、每帧写 `SHADOW_RANGE.value`。
测试 `tests/render/shadow-range.test.ts` 覆盖默认值、显式值、0 与非法值三种情况。
## 11. 自适应画质（tier governor）

### 11.1 为什么要它

静态的 `?quality=low` 早就有了（浮沫关、平面反射关、泛光 mip 0.35、MSAA 2：1600×900 从 38.11 ms 掉到 30.81 ms，−19%）。问题是要用户自己知道该切。
这台 Intel UHD 上 1600×900 的基线是 37–40 ms / P95 60 ms，也就是 25 fps 上下——**给一台机器固定的档位注定是错的**：同一台机器白天夜景差 10 ms，开个面板再差几毫秒。

### 11.2 结构（三层，责任分开）

| 文件 | 职责 |
| --- | --- |
| `src/render/quality.ts` | 静态默认值（`readQuality()`、`defaultBloomScale/Msaa/PlanarReflection/Foam`），模块加载时读 URL |
| `src/render/quality-runtime.ts` | 运行时档位：`qualityTier()`、`setQualityTier()`、`subscribeQuality()`、`useQualityTier()`（`useSyncExternalStore`） |
| `src/render/quality-governor.ts` | 纯函数 `governorStep(state, avgMs, options)` + `readGovernorOptions(search)`，不碰 GPU/React |
| `src/render/QualityGovernor.tsx` | 收帧时样本、每窗口调一次纯函数、写 store、把读数挂到 `window.__ltQuality` |

### 11.3 判定规则（滞回）

- 高档：平均 > `downMs`（默认 34 ms ≈ 29 fps）连续 **2** 个窗口 → 降到低档。
- 低档：平均 < `upMs`（默认 21 ms ≈ 48 fps）连续 **6** 个窗口 → 升回高档。
- 中间地带（21–34 ms）保持不动 —— 这是防止抖动的死区。
- **窗口按秒不按帧**（2 s）：15 fps 的机器不能因为「帧数窗口」要等 4 倍时间才降档，那正是最需要降的时候。单帧样本上限 250 ms，避免一次卡顿主导平均。

### 11.4 降档时到底关了什么

| 消费者 | high | low | 依据 |
| --- | --- | --- | --- |
| `GPGPURiver` | 6.5 万浮沫点 + 每帧 compute | 直接 `visible=false` 并跳过 `gpu.compute()` | 最便宜可丢的一项 |
| `RiverRenderer` | 每两帧一次半分辨率镜面 pass | 跳过 `planar.render()`，`uReflectStrength=0` 退回假倒影 | 实测 +3.9 ms avg |
| `BloomComposer` | mip 链 0.5 屏 | 0.35 屏 | `UnrealBloomPass` 十来个全屏 pass |
| `ShadowRangeDriver` | 220 m 采样半径 | 150 m | 片元采样是阴影的全部开销 |
| MSAA | 4 | 2 | **只在启动时生效**，运行时切档不动它（目标尺寸已分配） |

### 11.5 开关与验证

| 参数 | 作用 |
| --- | --- |
| 无 | 自适应开（默认） |
| `?quality=high` / `low` | 钉死档位，自动 adapt 关闭 |
| `?adaptive=0` | 保留启动档位，但不再自动切换 |
| `?adaptiveFps=<fps>` | 把阈值按该帧率推算（测试用：`200` 会让这台机器几秒内降档） |

实测：`?adaptiveFps=200` 8 秒后 `window.__ltQuality = { tier: "low", avgMs: 49.9, adaptive: true }`，截图里河面倒影与浮沫消失；`?quality=high` 时 `{ tier: "high", adaptive: false }` 不动。

`npx vitest run tests/render/quality-governor.test.ts` 7 例：两窗才降、一窗舒适就清零、六窗才升、中间地带不动、阈值从 fps 推算、非法参数忽略。
### 11.6 预热窗口（一个容易忽略的细节）

第一版没跳过热身：启动那 2 秒里有着色器编译、贴图上传、首帧尖峰，平均 82 ms，于是**每次打开都直接降到低档**——用户会以为画面本来就这么素。
现在前 **2 个窗口（约 4 s）只采样不判定**，之后再开始决策。同一台机器实测：

| 时刻 | tier | 本窗 avg | 面板 p95 |
| --- | --- | --- | --- |
| t=3 s（预热中） | high | — | 128.9 ms |
| t=7 s | **low** | 45.5 ms | 59.3 ms |
| t=13 s | low | 39.9 ms | 52.8 ms |
| t=19 s | low | 43.9 ms | 55.8 ms |

降档后没有回振（中间地带 21–34 ms 是死区），`streak` 一直是 0 说明这台机器确实低于高档阈值。
## 12. `renderer.compileAsync()` 的实测：不是白捡的

### 12.1 想法

启动那 2 秒的尖峰一直是着色器编译。three 从 r152 起提供 `renderer.compileAsync(scene, camera)`（`node_modules/three/src/renderers/WebGLRenderer.js:1408`），理论上可以把它从「渲染中途卡顿」挪到「首帧之前一次性做完」。做出来的是 `src/render/scene/SceneCompileGate.tsx`：挂载后第 2 帧调用一次，把耗时写到 `window.__ltCompiledAt`。

### 12.2 实测

| 配置 | 编译耗时 | t≈2 s avg | t≈5 s avg | t≈9 s avg |
| --- | --- | --- | --- | --- |
| 不开（默认，边渲染边编译） | — | 101.77 ms | 51.16 ms | 51.49 ms |
| `?compile=1` | **1807 ms** | 117.42 ms | 51.02 ms | 50.18 ms |

**编译本身要 1.8 秒**（93 个 program × 约 19 ms，ANGLE 在这台机器上把 GLSL 翻成 HLSL/D3D 不便宜），而稳态帧时一点没变。也就是说：这份工作不会消失，只能决定「什么时候付」。

### 12.3 结论

- 没有 loading 覆盖层之前，把它挪到首帧前只是把卡顿换成更长的白屏——**默认关闭**。
- 开关保留为 `?compile=1`，等真做了加载页（首帧前有东西可看）再打开。
- 真正的杠杆不是 `compileAsync`，而是**减少 program 数量**：墙面 patina、雪夜微光、水面、阴影距离门各自都带 `customProgramCacheKey`，每多一个变体就多一次编译。现在 93 个已经在可控区间，但任何新特效都该先问「它会不会新增 program」。
- 质量 governor 的两个预热窗口因此继续保留（§11.6）。
## 13. BatchedMesh 可行性实验：结论是「不做」

### 13.1 先量几何账

场景里 141 个可绘制对象、**1,071,406** 个三角形（`info.render.triangles` 是 1,781,278，因为阴影、反射、泛光三个 pass 会各自重画）。最大的单个网格 274,584 个、其次 132,108、`prop-batch-opaque` 111,496、82,800、55,018 —— **没有独大的批次**，是「很多中等批次」的形状。

这个形状很关键：整个城是按材质**预合并**成几个大 mesh 的（`mergeGeometries` 在 4 个文件里），每个 mesh 的包围球覆盖全城（196–234 m），所以视觉上在画布外的建筑也照样提交顶点。

### 13.2 BatchedMesh 能给什么

`BatchedMesh` 的价值是「一个 draw call 里放很多小几何体，同时保留逐实例的视锥剔除」。它要求**逐对象几何体**，而我们的管线在构建期就把对象合并掉了 —— 要用它，得把 R3F 场景的重心从「按材质合并」改成「按实例提交」，这是一次架构级重写。

所以先回答另一个问题：三角形少了，帧时会降多少？

### 13.3 三角形敏感度（1600×900，headless:false，同页四秒窗口）

| 配置 | 渲染三角形 | 平均 | P95 | draw call |
| --- | --- | --- | --- | --- |
| 基准 | 1,782,142 | 55.51 ms | 67.1 | 154 |
| 隐藏最大网格（274,584） | 1,232,974 | 52.56 ms | 63.1 | 152 |
| 再隐藏三个（合计 600,988） | 580,166 | 48.86 ms | 60.6 | 146 |

三点线性拟合：**每 1000 个三角形约 5.5 µs**。也就是说，即使视锥剔除能砍掉一半三角形（约 890k），收益上限也只有 **约 3 ms（5%）**；砍掉三分之二也只有 6.6 ms。

这和之前的分解一致：帧时的钱花在**填充**上（泛光链 9.8 ms、平面反射 3.9 ms、阴影采样 2.4 ms），不在顶点提交上。

### 13.4 那「按空间分块合并」行不行

不用 BatchedMesh，把每类批次按网格切成几十块，让 `frustumCulled` 自动生效，同样能拿到那 3 ms。但它把 draw call 从 154 抬到几百，而 draw call 在我们的管线里要乘三（主 pass + 阴影 + 反射）。本环境对「纯 draw call 开销」的单独测量没做干净（克隆网格必然连带三角形变化），所以这一条**没有可靠数字**，只有定性判断：用确定的 draw call 增长去换最多 3 ms 的顶点节省，不划算。

### 13.5 结论

- **不做 BatchedMesh**。收益上限 3 ms，代价是重建整个批处理管线，并且它擅长的场景形状（很多小物件）和我们相反（少量大合并体）。
- **也不做空间分块合并**，除非将来 draw call 成本被证明很低。
- 真要再压帧时，方向仍然是「少一个整屏 pass」：SMAA/TAA 替 4×MSAA、LUT 替部分调色运算。
- 这条实验的价值是把「要不要重构几何管线」这个悬了很久的问题**用 20 分钟关掉了**，而不是又开一个坑。
## 14. SMAA 替掉 4× MSAA：−8.1 ms，这是这几轮最大的一笔

### 14.1 为什么 4× MSAA 这么贵

composer 的主目标一直带 `samples: 4`。**MSAA 的成本不是只加在场景 pass 上**：任何往这个目标里写的 pass 都要按 4× 采样解析——泛光加法、GTAO、平面反射合成，全都跟着涨。而且 iGPU 的带宽本来就紧。

SMAA 是另一个思路：目标 `samples: 0`，在**色调映射之后**用两遍全屏 pass 做边缘检测 + 混合。它只处理最终图像，跟 pass 数量无关。

### 14.2 落地

`src/render/postprocessing/post-settings.ts` 新增 `antialias: "smaa" | "msaa"`，默认 `smaa`，`?aa=msaa` 回到旧行为。`BloomComposer.tsx`：

- 主目标 `samples: antialias === "smaa" ? 0 : msaaSamples`；
- `new OutputPass()` 之后 `if (antialias === "smaa") finalComposer.addPass(new SMAAPass())`——**SMAA 必须是最后一个 pass**，它读的是已经编码成 sRGB 的图像。

### 14.3 实测（1600×900，`quality=high&adaptive=0`，同页交错）

| 抗锯齿 | 平均 | P95 | max | draw call | 三角形 |
| --- | --- | --- | --- | --- | --- |
| 4× MSAA | 36.32 ms | 58.8 | 66.2 | 154 | 1,782,142 |
| **SMAA（新默认）** | **28.21 ms** | **40.1** | **45.2** | 154 | 1,782,142 |

**−8.1 ms 平均（−22%）、P95 −18.7 ms、max −21 ms**，draw call 与三角形一个没变——省的全是填充带宽。夜景同样干净：`D:/ltshots/aa-night-smaa.png`，屋脊、桥栏、灯笼边缘都平滑，没有 SMAA 常见的细线闪烁。

### 14.4 判断

- 默认改成 SMAA。这是我们**第一次让「稳定 60 fps」这个目标变得可谈**：28 ms ≈ 36 fps（1600×900，Intel UHD），而之前是 26 fps。
- 代价是 SMAA 对**高对比细线**（比如远处栏杆）不如 4× MSAA 稳，本项目的线状物少、且都离相机较远，实测看不出来。真出现闪烁可 `?aa=msaa` 单独回退。
- `?quality=low` 的 `defaultMsaa = 2` 现在只在 `?aa=msaa` 下有意义；用 SMAA 时低档与高档的差别只剩泛光 mip、反射、浮沫、阴影距离。
## 15. LUT 调色：一个 pass，几乎免费

### 15.1 为什么用 3D LUT

观感调整最容易失控的地方是「散在材质里」：每个材质各调一点对比度、饱和度，最后没人说得清画面为什么是这样。3D LUT 把所有调色收进**一张表**，在色调映射之后一次性应用——改风格只改表，不动任何材质着色器。

### 15.2 落地

`src/render/postprocessing/grade-lut.ts`：

- 四个参数描述一套风格：`contrast`（绕中灰）、`lift`（抬阴影）、`gain`（通道增益/色温）、`saturation`；
- `buildGradeLut(preset)` 现场生成 32³ `Data3DTexture`（RGBA8，线性过滤，ClampToEdge），不引入任何外部 `.cube`/`.3dl` 资源；
- 预设 `warm` / `cool` / `film`，默认 `none`（生成恒等表但不挂 pass，图形一点不变）。

`BloomComposer.tsx` 把「尾部」收成一个 `finish()`：**调色在 `OutputPass` 之后**（LUT 读的是 LDR 图像），**SMAA 在最后**（它必须是把结果写进屏幕的那个 pass）。两条分支（有泛光/无泛光）共用这一段，避免以后漂移。

### 15.3 实测

带反射与浮沫时，两次采样会落在「隔帧反射」的不同奇偶上（draw call 91 与 157 交替），所以隔离测量时把它们关掉：

| 配置 | 平均 | P95 | call | 纹理 | program |
| --- | --- | --- | --- | --- | --- |
| 无调色 | 27.38 ms | 47.2 | 88 | 25 | 92 |
| `?grade=film` | 27.04 ms | 45.4 | 89 | 26 | 93 |

**一个全屏 pass + 一次 3D 纹理采样，噪音内（−0.34 ms）**。夜景对照：`D:/ltshots/grade-warm-ab.png`（左原图、右 warm，暖调更浓、灯笼更金黄）、`D:/ltshots/grade-film-ab.png`（film 压暗、暗部抬灰、对比更硬）。

### 15.4 一个测量教训

`planar.render()` 是**隔帧**执行（`FRAME_INTERVAL = 2`），所以同一场景两次采样可能一次落在「有反射」的帧、一次落在「没反射」的帧：draw call 91 ↔ 157、三角形 891k ↔ 1.78M 来回跳。之前几轮对比里凡是两边 call/三角形相等的才算干净；今后看到这类整倍跳变，先怀疑奇偶，不要当成画质档位变了。

### 15.5 现状

默认 `none`（不改画面）。三个预设都在，选哪个是美术决定，不是技术决定。