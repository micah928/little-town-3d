# 现代小镇 × 汴京：既有世界管线审计

> 阶段 2.5 · 数据来源：`src/world/generation.ts`、`src/world/historical-generation/bianjing-generator.ts`、`src/world/types/index.ts`

## 1. 审计结论

汴京不是把现代小镇"改"出来的，而是在同一个 `TownWorld` 契约旁挂了第二条生成管线。三条判据：

| 判据 | 结论 | 证据 |
| --- | --- | --- |
| 入口 | 一个 `generateTown`，按 `stylePreset` 早退分派 | `src/world/generation.ts:33` |
| 契约 | 历史数据全部是可选项，现代世界不写这些键 | `src/world/types/index.ts:161-166` |
| 表现 | 既有渲染组件的默认参数即现代观感，历史观感靠显式 props 打开 | `src/render/scene/BianjingScene.tsx:43-47` |

因此本次审计的重点不是"改了多少文件"，而是**共享契约的每一处放宽是否都有对应的守卫**。第 5、6 节给出正向证据，第 7 节给出仍然存在的债。

## 2. 复用清单

| 复用的既有能力 | 位置 | 汴京管线的用法 |
| --- | --- | --- |
| 确定性随机 | `src/core/random.ts` | `buildStreetLayout` 用 `seededRandom(\`${seed}:northern-song:streets\`)`（`src/world/historical-streets/road-layout.ts:54`） |
| 坐标系与几何工具 | `src/world/coordinates/` | `RiverSystem.centerline` 直接使用 `WorldPoint2`（`src/world/types/historical.ts:1,15`）；街区用 `pointInPolygon` |
| 道路/街区/地块/建筑类型 | `src/world/types/index.ts` | `RoadEdge`/`TownBlock`/`Parcel`/`Building` 原样复用，只加可选字段 |
| 世界主结构 | `TownWorld`（`src/world/types/index.ts:150-167`） | 历史层追加 `river/bridges/docks/shops`，主体字段形状不变 |
| 世界校验 | `validateWorld`（`src/world/validation.ts`） | 汴京世界同样跑通用校验（`tests/historical/bianjing-world.test.ts:95-99`） |
| R3F 场景骨架 | `src/render/scene/TownScene.tsx` | 在同一 Canvas 内切换场景内容（`TownScene.tsx:17-19`） |
| Zustand UI store | `src/render/store/useTownStore.ts` | 增加 `river/bridges/shops` 图层与风格切换（`useTownStore.ts:14-16,97-107`） |
| 建筑信息面板 | `src/ui/BuildingInfoPanel.tsx` | 在既有字段下追加历史行（`BuildingInfoPanel.tsx:79-87`） |

复用不是"零成本"：`PropKind` 是共享联合类型，历史道具新增 15 种取值后，现代渲染器必须显式过滤（见第 4 节）。

## 3. 新增接口与向后兼容

### 3.1 入口分派

```ts
if (config.stylePreset === "northern-song-bianjing") return generateBianjingTown(config);
```

该行位于 `src/world/generation.ts:33`，是函数体里唯一与历史风格有关的语句；其后的现代管线（`generation.ts:34-81`）保持原样。分派是"早退"而不是"分支合并"：命中的世界不会经过现代的路网、分区、建筑生成。

### 3.2 `TownConfig.stylePreset`

```ts
/** Generation profile. Absent means the original modern town. */
stylePreset?: "northern-song-bianjing";
```

定义在 `src/world/config.ts:17-18`。省略即现代小镇，默认配置 `DEFAULT_TOWN_CONFIG` 不含该键（`src/world/config.ts:42-80`），所以所有既有调用点、存档和测试无需改动。

### 3.3 `TownWorld` 的新增可选字段

| 字段 | 类型 | 生产者 | 现代世界取值 |
| --- | --- | --- | --- |
| `stylePreset` | `string` | `bianjing-generator.ts:77` | `undefined` |
| `river` | `RiverSystem` | `bianjing-generator.ts:78` | `undefined` |
| `bridges` | `Bridge[]` | `bianjing-generator.ts:79` | `undefined` |
| `docks` | `RiverDock[]` | `bianjing-generator.ts:80` | `undefined` |
| `shops` | `Storefront[]` | `bianjing-generator.ts:81` | `undefined` |

声明见 `src/world/types/index.ts:161-166`。注意 `stylePreset` 在 `TownWorld` 上是宽泛的 `string`，而在 `TownConfig` 上是单值字面量；这一不对称是第 7 节的技术债之一。

### 3.4 既有实体上的可选字段

| 实体 | 新字段 | 声明 | 写入者 |
| --- | --- | --- | --- |
| `RoadEdge` | `streetClass?` | `types/index.ts:56` | `historical-road-generator.ts`（按 5 类街标注） |
| `TownBlock` | `frontageRoadIds?` | `types/index.ts:73` | `historical-block-generator.ts`（临街优先级） |
| `Parcel` | `frontageRoadId?` | `types/index.ts:86` | `historical-parcel-generator.ts` |
| `Building` | `historical?` | `types/index.ts:105` | `historical-building-generator.ts` |
| `TownProp` | `variant?` | `types/index.ts:147` | 历史道具（单批几何的色差） |
| `PropKind` | 新增 15 种取值 | `types/index.ts:116-138` | 商业/河道/桥头道具 |

这些字段全部可选，且现代生成器从不赋值。消费端必须以"字段存在"为前提：`StreetFurnitureRenderer.tsx:45` 用白名单跳过非现代道具，`BuildingInfoPanel.tsx:79-87` 只在 `building.historical` 存在时渲染历史行，`ControlPanel.tsx:145-147` 在现代模式下隐藏 `river/bridges/shops` 图层。

### 3.5 新增历史类型

`src/world/types/historical.ts` 定义了五个专用接口：`RiverSystem`（12-22）、`RiverDock`（24-34）、`Bridge`（39-61）、`Storefront`（63-77）、`HistoricalBuildingData`（79-101）。其中 `frontageSide` 用 `0=+Z, 1=+X, 2=-Z, 3=-X` 编码朝向（`historical.ts:98-99`），与 `BuildingInfoPanel.tsx:33` 的"南(+Z)/东(+X)/北(−Z)/西(−X)"标签一致。

## 4. 被改动的既有渲染组件

| 组件 | 改动 | 原因 | 现代默认值 |
| --- | --- | --- | --- |
| `TownScene.tsx` | 按 `stylePreset` 选择场景内容（17-19） | 两套城市共享 Canvas | 无 `stylePreset` 走现代分支 |
| `Lighting.tsx` | 光照参数 props 化，新增阴影（9-23、27-40） | 汴京需要更低的日照角与暖灰环境光 | `sunIntensity=2.4`、`shadows=false` |
| `GroundRenderer.tsx` | 新增 `color` 与 `hole`（9-19、32-38） | 土色地面 + 给河道挖洞 | `#cdd8c6`、`hole=null` |
| `ParkRenderer.tsx` | 新增 `color`（14） | 汴京绿地偏灰绿 | `#a8c49a` |
| `RoadRenderer.tsx` | 新增 `tone`/`kerbWidth`（5-24、47） | 夯土路面、仅主街保留石牙 | `MODERN_ROAD_TONE`（14） |
| `StreetFurnitureRenderer.tsx` | 现代道具白名单（6、44-45） | 历史道具由专用渲染器绘制 | 白名单仍是 `bush/lamp/bench/bin/sign` |
| `CameraController.tsx` | 增加 B/C 机位与按风格重建（19-48、122） | 虹桥与街市需要固定取景 | 默认 A 机位公式未变（19-22） |

改动模式可以一句话概括：**组件只接受"参数"，不读取"风格"**。真正按风格分支的只有 `TownScene`（选择内容）和 `CameraController`（选择机位）；其余组件在现代调用点传入默认值，行为等价于改动前。

## 5. "现代路径零改动"的证据

1. **入口层**：`generation.ts:33` 是唯一新增语句，现代管线函数体 `generation.ts:34-81` 未被重排或条件化。
2. **默认值层**：第 4 节表格的"现代默认值"列全部来自组件默认参数，现代调用点（`TownScene.tsx` 的现代分支）不传风格参数。
3. **行为断言**：`tests/historical/bianjing-world.test.ts:101-110` 用默认配置生成现代世界，断言 `stylePreset/river/bridges/shops` 全为 `undefined`，且 `validateWorld(modern).valid === true`。
4. **回归层**：20 个测试文件、146 个用例全绿（现代 10 文件 + 历史 10 文件），说明现代断言未被历史分支改写。
5. **渲染层**：`StreetFurnitureRenderer.tsx:45` 的 `if (!(kind in KIND_SPECS)) continue;` 让历史道具在现代场景中自然消失，无需在数据侧删除。

## 6. "历史路径不污染现代数据"的边界

| 边界 | 机制 | 证据 |
| --- | --- | --- |
| 模块边界 | 历史生成器只被 `bianjing-generator.ts` 组合，现代管线不 import 它们 | `bianjing-generator.ts:31-64` |
| 数据边界 | 历史字段全部可选，现代世界序列化后不含这些键 | `types/index.ts:161-166`；`bianjing-world.test.ts:33-39` |
| 校验边界 | 两类世界共用 `validateWorld`，历史引用闭合另行断言 | `bianjing-world.test.ts:54-82,95-99` |
| UI 边界 | 现代模式隐藏历史图层与统计 | `ControlPanel.tsx:145-147,164-171` |
| 重建边界 | 切换风格时整世界重建，不叠加 | `useTownStore.ts:97-107` |

仍有一个"软边界"：`PropKind` 是共享联合类型，历史道具的取值在现代类型系统中同样合法。真正阻止误渲染的是白名单，而不是类型。若未来新增历史道具，必须同步检查 `StreetFurnitureRenderer.tsx:6` 的白名单是否仍然完整。

## 7. 风险与技术债

| 级别 | 问题 | 证据 | 建议 |
| --- | --- | --- | --- |
| 高 | 两个 store 并存，容易接错 | 真 store 是 `src/render/store/useTownStore.ts`；`src/ui/stores/useAppStore.ts` 全仓仅自引用（grep 只命中自身 :17） | **已处理**：`useAppStore.ts:1-5` 加了 `@deprecated` 文件头，禁止新增引用；阶段 3 前删除或迁移 |
| 中 | 根目录 `screenshot-stage2.png` 是修复布局前的坏界面 | 仓库根唯一 png；按交接说明该图早于布局修复 | **已处理**：已用阶段 2.5 的现代风格回归截图（布局正确）整体替换 |
| 中 | `TownWorld.stylePreset` 为 `string`，`TownConfig.stylePreset` 为字面量 | `types/index.ts:162` 对比 `config.ts:18` | 抽出 `StylePreset` 联合类型，两处共用 |
| 中 | 共享 `PropKind` 无风格归属 | `types/index.ts:116-138` | 后续可拆 `ModernPropKind`/`HistoricalPropKind`，或在类型层做 discriminated union |
| 低 | 河岸街道位置由河道极值推导，改河道会整体移动沿河街 | `road-layout.ts:55-68` | 把该耦合写进 `river-config.ts` 注释，调参时连带回归 |
| 低 | 建筑按材质合并 mesh，历史材质种类增加会推高 draw call | `TraditionalBuildingRenderer.tsx:209` | 新增材质前先对照 AGENTS.md 的 <500 draw call 预算 |

交接清单里的“architecture.md 目录清单过期”已复核为**不成立**：该文件已随阶段 2.5 重写，现 `:1-56` 是双管线架构图、`:58-68` 是分层规则、`:70-103` 是分派与随机命名空间，不再包含 Phase 1 的 `world/terrain`、`roads/`、`buildings/`、`environment/` 目录清单。

## 8. 本阶段未做 / 后续预留

- 现代管线不消费 `streetClass`/`historical` 字段，也没有"历史→现代"的降级转换器；两种风格不能混生。
- 除通用 `validateWorld` 外，没有按风格拆分的校验入口；历史专属断言目前放在测试里。
- 没有存档迁移逻辑：旧存档缺少历史字段时按"现代世界"读取，缺少 `stylePreset` 时不会补默认值。
- 上述技术债不阻塞阶段 2.5 交付，但第 1、2 项应在下一次文档/清理窗口处理。
