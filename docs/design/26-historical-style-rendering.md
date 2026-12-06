# 历史风格渲染

> 阶段 2.5 · 数据来源：`src/render/scene/BianjingScene.tsx`、`Lighting.tsx`、`src/data/styles/northern-song/material-config.ts`、`src/render/camera/CameraController.tsx`

这一层只做一件事：把已经算好的世界数据画成一张能在 1600×900 下读懂北宋汴河的图。它不决定城市长什么样，只决定长出来的东西看起来是什么材质、什么光、从哪个角度拍。

## 1. 一帧的构成

`TownCanvas`（`src/render/TownCanvas.tsx:10-18`）给出画布级参数：开阴影、`dpr [1, 2]`、初始机位 `[24, 22, 28]`、`fov 45`、开抗锯齿、不透明，清屏色 `#bcd3e6`（`:16`）。这个清屏色只在相机穿透场景时可见，正常情况下被天空色盖住。

`BianjingScene` 把场景拆成 10 个渲染组件 + 一组天空/雾，顺序即绘制依赖（`src/render/scene/BianjingScene.tsx:43-55`）：

| # | 组件 | 职责 |
|---|------|------|
| 1 | `<color>` / `<fog>` | 天空底色与远景雾（`:38-39`） |
| 2 | `Lighting` | 太阳平行光 + 半球补光（`:40`） |
| 3 | `GroundRenderer` | 一块带河道豁口的地面 |
| 4 | `RiverRenderer` | 水面 ribbon + 砾石岸带 + 石砌驳岸 + 压顶石 |
| 5 | `RoadRenderer` | 路面、人行道、中心线 |
| 6 | `ParkRenderer` | 每个公园块一片草地 |
| 7 | `TraditionalBuildingRenderer` | 62 栋建筑，8 个材质批 |
| 8 | `RainbowBridgeRenderer` | 两座桥，4 个材质批 |
| 9 | `ShopfrontRenderer` | 牌匾与幌子 |
| 10 | `HistoricalPropRenderer` | 366 件道具，instancing |
| 11 | `Overlays` | 街区/地块/功能区线框，默认关 |

顺序不能随便换：地面必须先画，否则草地会盖住河道豁口；建筑在道具之后，沿街的树与摊棚才能压住墙面下缘——层次靠前后关系，不靠光照。

路面与人行道色由 `HISTORICAL_ROAD_TONE` 固定为 `#8A7A5F` / `#AFA695`（`RoadRenderer.tsx:15`）；`kerbWidth` 只在 `market-main` 与 `bridge-approach` 两种街道上取人行道宽度，其余街道为 0（`:28-34`）——小巷没有规整路缘，这样交叉口不会出现一圈圈的台阶。

## 2. 天空、雾与光

| 项 | 值 | 位置 |
|----|-----|------|
| 天空色 | `#cfd9d4`（灰绿，阴天汴河） | `BianjingScene.tsx:18` |
| 雾 | near 190 / far 520 | `BianjingScene.tsx:39` |
| 太阳色 | `#fff5e6` | `Lighting.tsx:25` |
| 太阳位置 | `(60, 90, 40)` | `Lighting.tsx:26` |
| 阴影贴图 | 2048 × 2048 | `Lighting.tsx:29` |
| 正交范围 | ±`bounds`（汴京传 170） | `Lighting.tsx:31-34` |
| 阴影相机 | near 1 / far 400 | `Lighting.tsx:35-36` |
| 阴影偏移 | `bias -0.0012`、`normalBias 0.05` | `Lighting.tsx:38-39` |
| 半球光 | 天/地双色补光 | `Lighting.tsx:44-47` |

`Lighting` 自己的默认值是 `shadows=false / bounds=160 / sunIntensity=2.4`，汴京场景把它整体改写为 `shadows / bounds={170} / sunIntensity={1.95} / fillIntensity={1.55}`（`BianjingScene.tsx:40`）。三处改动的理由：170 m 的阴影范围要装下整座城，否则画面里会露出"阴影边界"；太阳压到 1.95 是因为天空色 `#cfd9d4` 本就偏亮，再叠 2.4 会把白墙过曝；半球光 1.55 负责把背光面从纯黑提到可读的灰。

## 3. 材质与色彩

### 3.1 调色板

`NORTHERN_SONG_MATERIALS`（`src/data/styles/northern-song/material-config.ts:22-37`）是全场景唯一的颜色来源，14 个槽：

| 槽 | 色值 | 用在 |
|----|------|------|
| `roofTile` | `#626B69` | 屋面（经筒瓦贴图） |
| `roofRidge` | `#4A5350` | 正脊、檐口压边 |
| `timberDark` | `#76553B` | 深褐木构 |
| `timberWarm` | `#A67D52` | 暖木构 |
| `wallPlaster` | `#DED5C2` | 抹灰墙 |
| `wallBrick` | `#928B7D` | 砖墙 |
| `water` | `#718E91` | 汴河水面 |
| `groundEarth` | `#BFAE8C` | 夯土地面 |
| `bannerOchre` | `#9D634A` | 幌子布 |
| `foliage` | `#65785D` | 树冠与灌木 |
| `stoneBank` | `#9A9488` | 石砌驳岸、台基 |
| `deckPlank` | `#8E6B47` | 桥面、码头跳板、船板 |
| `signboardWood` | `#5C4430` | 牌匾底板 |
| `canopyCloth` | `#C4B49A` | 摊棚遮阳布 |

整套色是低饱和的灰绿—土黄—褐，没有任何一个饱和度接近纯色。这是刻意的：宋画的绢本设色本来就比明清彩画克制，街景一旦出现高饱和红金就会立刻跳到另一个朝代（AGENTS.md「历史风格约束」）。

### 3.2 八批建筑材质

`TraditionalBuildingRenderer.tsx:183-200` 建 8 个 `MeshStandardMaterial`，roughness 分三档：

| 批 | roughness | 备注 |
|----|-----------|------|
| `stone` | 0.95 | 石作几乎全漫反射 |
| `plaster` | 0.95 | 抹灰墙同样粗糙 |
| `brick` | 0.95 | 砖墙 |
| `timberDark` | 0.85 | 木略有一点高光 |
| `timberWarm` | 0.8 | 暖木最"润" |
| `roof` | 0.85 | 叠筒瓦贴图，`DoubleSide` |
| `ridge` | 0.8 | 压顶 |
| `interior` | 1 | 纯黑内里，完全无高光 |

屋面是唯一带 map 的材质：`color: "#ffffff"` + `map: tileTexture(palette.roofTile)`（`:191-196`）。贴图本身已带色，**材质 color 必须是白色**，否则 sRGB 两次相乘会把屋顶压成近黑——24 号文档有详细记录。

### 3.3 水与岸

`RiverRenderer`（`src/render/town/RiverRenderer.tsx`）：

- 水面 `roughness 0.16 / metalness 0.2`（`:36-40`）——全场景唯一的低粗糙度表面，靠这一点把"水"和"石头"分开，没有反射探针也没有法线动画；
- 砾石岸带 `roughness 0.95`（`:44`）；
- 石砌驳岸 `DoubleSide` + 0.95（`:52`），因为驳岸是一张竖面，从河对岸看会看到背面；
- 四条 ribbon：水面、岸带、驳岸、压顶石各一个 mesh（`:68-71`）。压顶石外扩 `COPING_WIDTH = 0.6`、顶面高 `COPING_Y = 0.2`（`river-ribbon.ts:7-8`），岸带内缘因此从 `half + COPING_WIDTH` 起（`:100-103`）；驳岸 ×0.88、压顶 ×1.06 与岸带拉开明度差。

河道走廊通过 `riverHolePolygon(river)`（`:8-25`）挖进地面，所以水面不是浮在草地上，而是嵌进地形里。

### 3.4 道具与店招

道具材质统一 `roughness 0.9`（`HistoricalPropRenderer.tsx:36-40`）；店招用 `signboardWood` 0.85、幌子布 `bannerOchre` 0.95 `DoubleSide`（两侧都要能看）、挑杆 `timberDark` 0.9。

## 4. 机位系统

`resolveCameraShot(world, preset)`（`src/render/camera/CameraController.tsx:18-48`）把"作者机位"写成纯函数，输入世界与预设，输出 `{ position, target }`。三种预设：

**A 全景**——汴京走兜底分支：`position [112, 96, 128]`、`target [0, 0, 6]`（`:47`）。这是斜 45° 的等距鸟瞰，一次装下 240×200 m 的城。现代小镇不用这个分支，它按 `r = max(width, depth) * 0.75` 自动套一个比例机位（`:19-21`）。

**B 虹桥**——取 `world.bridges` 里第一座 `landmark` 桥（没有就取第一座），机位 `[cx + 24, 8.5, cz + 30]`，视点抬到 `archRise * 0.55 + 0.6`（`:24-33`）。`archRise` 是桥拱高（实测 5.48 m），所以视点跟着拱顶走——换一座更平的桥，镜头会自动降低，不需要重新调参。

**C 街市**——`busiestShopStreet(world)` 先挑出"最热闹的商业街"（`:63-95`）：只在 `market-main` 与 `bridge-approach` 两种等级里找，长度必须 ≥ 24 m，横向偏移 ≤ 11 m，得分 = 沿街店铺数。然后：

```
camAlong  = clamp01((shopMean - 26) / length) * length
lookAlong = min(length, camAlong + 44)
position  = [origin + dir * camAlong, 5.6, ...]
target    = [origin + dir * lookAlong, 2.2, ...]
```

（`:38-43`）`shopMean` 是店铺沿街位置的平均值，所以相机会停在"店铺最密的那一段之前 26 m"，朝前看 44 m。机位高 5.6 m（略高于两层楼的檐口），视点高 2.2 m（人眼高度略上）——这是一个站在街心往街里看的角度，不是俯视图。

### 4.1 只在必要时重置视角

`CameraController` 把 `world` 放进 `worldRef`（`:104-105`），effect 的依赖列表是 `[camera, controls, preset, style, size.width, size.height]`（`:123`）——**不含 world**。

结果是：改 seed 重新生成城市，镜头不动，你还在原地看新城市；只有切机位、切风格、或窗口尺寸变化才会重新套机位。这是刻意的产品决定——点"重新生成"时突然被扔回全景是最烦人的交互之一。

其余的相机细节：`far = max(600, max(width, depth) * 6)`（`:112`），保证雾的远端 520 在视锥内；`OrbitControls` 限制 `maxPolarAngle = π/2 - 0.04`（不能钻到地面以下）、`minDistance 3`、`maxDistance 620`、阻尼 0.08（`:126-134`）。

## 5. URL 直达参数

`readBootState()`（`src/render/store/useTownStore.ts:48-63`）在 store 初始化时读一次 URL：

| 参数 | 作用 | 行 |
|------|------|-----|
| `?seed=…` | 覆盖 `config.seed` | `:53-54` |
| `?style=bianjing` | 切到 `northern-song-bianjing` | `:55` |
| `?width=…` / `?depth=…` | 覆盖地形尺寸（仅正数生效） | `:56-59` |
| `?view=A|B|C` | 直接进某一机位 | `:60-61` |

例：`http://127.0.0.1:5173/?seed=bianjing-002&style=bianjing&view=C`。源码注释把用途写明了：给截图与 QA 复现用，不必手动点过去（`:44-47`）。`view` 的初始值会写进 `cameraPreset`（`:83`），而 `layers` 的 `grid` 初始值取 `!stylePreset`（`:78`）——汴京风格默认不显示网格。

## 6. UI

三段式布局：左栏控制面板、中栏画布 + 重新生成条、右栏建筑信息（`src/app/App.tsx:8-21`），CSS 是 `grid-template-columns: 280px 1fr 300px`（`src/styles/index.css:19`）。

**风格切换**——两个按钮："现代小镇"与"汴京汴河"（`ControlPanel.tsx:39-54`）。`setStyle`（`useTownStore.ts:97-107`）会重建世界、把机位重置为 A、并在历史风格下关掉网格图层。

**视点**——三个按钮对应 A/B/C，标签"全景 / 虹桥 / 街市"（`ControlPanel.tsx:16-20`）。

**图层**——10 个开关（`ControlPanel.tsx:3-14`）：道路、建筑、绿地、街区、地块、功能区、网格、河道、桥梁、店铺。默认只开道路、建筑、绿地、河道、桥梁、店铺（`useTownStore.ts:71-82`）。非汴京风格时，河道、桥梁、店铺三个开关整排隐藏（`ControlPanel.tsx:146`）——现代世界没有这三类数据，留着开关只会让人点了没反应。

**建筑信息面板**（`BuildingInfoPanel.tsx`）在选中建筑后给 16 行，历史字段的映射：

| 面板字段 | 数据来源 | 行 |
|----------|----------|-----|
| 类型 | `historic.archetype` → `ARCHETYPE_LABELS` | `:68` |
| 店铺 | `world.shops` 里同 `buildingId` 的 `board（mark）` | `:70` |
| 屋顶 | `historic.roof.form` → `ROOF_LABELS` | `:77` |
| 瓦作 | `historic.roof.tileStyle`（恒为"青灰筒瓦"） | `:81` |
| 木构 | `historic.structure.material`（"深褐木构"/"暖木构"） | `:82` |
| 开间柱距 | `historic.structure.columnSpacing` | `:83` |
| 临街面 | `historic.frontageSide` → `SIDE_LABELS` | `:84` |
| 院落 | `historic.courtyard` → "有后院"/"无后院" | `:85` |

面板同时显示层数、檐高、占地、街区/地块与地块面积，都是世界数据里的原值，不做二次计算。

## 7. 性能

合批清单（详见 `docs/architecture.md:180`）：

- 建筑：62 栋 → **8 个材质批**（`TraditionalBuildingRenderer.tsx:30-40`、`:206-210`）；
- 桥：2 座 → **4 个材质批**（`plank` / `timber` / `arch` / `stone`；`arch` 用 `timberWarm`、roughness 0.82、`emissive × 0.16`，`RainbowBridgeRenderer.tsx:16-23`）；
- 道具：366 件 → **31 个 InstancedMesh**（`HistoricalPropRenderer.tsx:33-57` + `prop-parts.ts`）；
- 水面 / 岸带 / 驳岸 / 压顶石各 1 个 mesh（`RiverRenderer.tsx:68-71`）；
- 道路 3 个 mesh（路面、人行道、中心线，`RoadRenderer.tsx:84/89/94`）；
- 地面 1 个（`GroundRenderer.tsx:47`）、每个公园块 1 个（`ParkRenderer.tsx:29`，本世界 3 块）。

构建产物：`index-*.js` 1,067.45 kB（gzip 299.36 kB），CSS 3,426 B。Vite 的 >500 kB 警告从阶段 2 起就存在，阶段 2.5 没有处理——目前是"能跑、但每次 build 都会念一遍"的状态。

后续可做的分割点，按性价比排：

1. `three` 单独 vendor chunk——它占了产物的大头，且几乎不会变，缓存收益最高；
2. `@react-three/drei` 与 R3F 拆开——两者版本推进节奏不同于业务代码；
3. 风格配置包（`data/styles/northern-song/*`）改成动态 `import()`——只有切到汴京时才加载，现代小镇的首次加载可以少一批常量。

现在不做的理由：只有一个风格包、一个入口，拆了省不下首屏字节，只是换了个文件。

## 8. 视觉验证

单测覆盖数据（20 文件 / 146 用例），但**覆盖不了画面**。所以阶段 2.5 的验收方式是抓图：

- 工具：Chrome headless + `puppeteer-core`（`docs/architecture.md:186`）；
- 参数：1600 × 900、SwiftShader 软件渲染（无 GPU 的机器也能复现同一张图）；
- 组合：3 组 seed × 3 个机位 = **9 张**；
- 入库文件：`docs/screenshots/stage-2.5/stage25-<seed>-<A|B|C>.png`，即 `stage25-little-town-001-A|B|C.png`、`stage25-bianjing-002-A|B|C.png`、`stage25-bianjing-003-A|B|C.png`

（抓图工作目录 `D:\dsh-shots\` 里还留有同内容的 `final-*` 副本与阶段 2 的 `before/after.png`，入库只保留 `stage25-*` 一套。脚本用第 5 节的 URL 参数直达机位。）

**为什么必须抓图**：阶段 2 出过一次纯 CSS 的 grid 布局塌陷——三栏变成一栏、画布被挤到 0 高——而当时 65 个用例全绿。没有任何一个单测会去读 `.app-root` 的 `grid-template-columns`（`src/styles/index.css:19`），因为那是浏览器算的，不是 JS 算的。这个教训现在写进了 AGENTS.md：布局与视觉没有测试覆盖的部分，改动后必须抓截图对比。

## 9. 已知边界

- **没有后处理，也没有级联阴影**：`gl` 只开了 `antialias`（`TownCanvas.tsx:14`），无 bloom 与色调映射；单张 2048 阴影贴图覆盖 ±170 m，栏杆、幌子杆这类细构件在阴影里分辨率有限。
- **没有 LOD**：62 栋建筑全量绘制，没有按距离切换简模；阶段 3 引入居民前必须先做实例化与 LOD（`docs/architecture.md:181`）。
- **水面是静态材质**：没有波纹动画、没有反射、没有流向，`roughness 0.16` 只是让它看起来"湿"。
- **没有天空盒与云**：天空是一个纯色 `<color>`，雾负责遮挡远端边界。
