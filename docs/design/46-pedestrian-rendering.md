# 46 · 行人批渲染与拾取（Batching & Picking）

> 数据来源：`src/render/people/pedestrian-batches.ts`、`PedestrianRenderer.tsx`、`pedestrian-picking.ts`、`pedestrian-parts.ts`、`ResidentRouteRenderer.tsx`、`NavigationDebugRenderer.tsx`、`src/ui/stores/pedestrian-ui-store.ts`、`src/simulation/pedestrians/pedestrian-system.ts`、`src/render/scene/BianjingScene.tsx`。行号为当前工作区实测（three 0.180）。
>
> 范围：九个实例化批次、容量与生命周期、每帧矩阵写入、超距处理、点击选中链路、绘制预算，以及路线图层与调试图层的职责边界。GPU 蒙皮、LOD、分块剔除未实现，见第 10 节。

## 1. 九个批次

一个行人拆成九件，每件一个 `InstancedMesh`（`pedestrian-batches.ts:82-101`），构造时按 `capacity × instancesPerPerson` 分配实例缓冲（`:83-87`）：

| 批次（`mesh.name`） | 几何来源 | 每人实例 | 颜色槽 | 三角形 |
| --- | --- | --- | --- | --- |
| `pedestrian-body` | lathe 直裰（`pedestrian-parts.ts:77-91`） | 1 | `robe` | 120 |
| `pedestrian-sash` | 束腰圆柱（`:93-98`） | 1 | `sash` | 40 |
| `pedestrian-collar` | 交领两条盒子（`:100-109`） | 1 | `trim` | 24 |
| `pedestrian-head` | 球 + 鼻盒（`:111-117`） | 1 | `skin` | 132 |
| `pedestrian-headwear` | 圆台帽坯（`:119-124`） | 1 | `headwear` | 32 |
| `pedestrian-arms` | 圆台 0.075→0.15（`:126-131`） | 2 | `robe` | 48 |
| `pedestrian-legs` | 圆台 0.072→0.055（`:133-138`） | 2 | `trousers` | 48 |
| `pedestrian-shoes` | 盒 0.115×0.075×0.23（`:140-145`） | 2 | `shoes` | 24 |
| `pedestrian-burden` | 扁担 + 2 绳 + 2 筐（`:147-162`） | 1 | `burden` | 100 |

每人合计 12 个实例槽、568 个三角形。九件只共用两样东西：几何和材质（第 2 节）；其余全部按批次独立——每批一份实例缓冲、一份颜色缓冲、一次 draw call。

## 2. 共享几何与单一材质

- **几何是模块级单例**：`PEDESTRIAN_PARTS` 在模块加载时构造九份 `BufferGeometry`（`pedestrian-parts.ts:176-186`），之后每个 `PedestrianBatches` 实例只是把它们交给新的 `InstancedMesh`。容量翻倍时重建的是批次对象，几何不重建、不重传。
- **材质也是单例**：`PEDESTRIAN_MATERIAL`（`:169-174`）为 `color: "#ffffff"`、`roughness: 0.88`、`metalness: 0`、`side: DoubleSide`。白色是硬要求：颜色全部写进 `instanceColor`（`:188-210` 生成调色板，`pedestrian-batches.ts:252-261` 逐实例写入），材质若自带颜色会与实例色相乘，在 sRGB 下二次相乘把表面压暗（理由写在 `pedestrian-parts.ts:164-168`，同样是 AGENTS.md 的硬约束）。`DoubleSide` 是为了 lathe 的开放下摆与颈部在俯视时不穿帮。
- **dispose 只释放实例数据**：`PedestrianBatches.dispose` 对九件只调 `mesh.dispose()`（`pedestrian-batches.ts:244-250`）。three 的 `InstancedMesh.dispose` 只派发 dispose 事件并释放 `morphTexture`（`node_modules/three/build/three.core.js:25967-25976`），实例缓冲由渲染器回收（`three.module.js:4397` 的 `attributes.remove(instancedMesh.instanceMatrix)`）；几何与材质不在其内。这正好是共享单例需要的语义——重建批次不会把全场的几何释放掉。

## 3. 容量与生命周期

- 最小容量 `MIN_CAPACITY = 256`（`PedestrianRenderer.tsx:9`），`nextCapacity` 按 2 倍向上取整（`:12-17`），注释给出理由：城镇长大时只重分配几次（`:12`）。
- 容量输入是 `state.rows.length + 1`（`:25-26`）——居民总数，不是视野内人数；`useMemo` 依赖 capacity（`:27`），只有跨过下一个 2 的幂才重建九件批次。`+1` 保证 `count` 一定装得下全部变换（`pedestrian-batches.ts:128`）。
- `retain()/release()` 是引用计数（`pedestrian-batches.ts:104-120`）：组件挂载时 retain（`PedestrianRenderer.tsx:29-32`），卸载时 release 并用 `setTimeout(…, 0)` 延迟到下一个宏任务才真正 dispose（`pedestrian-batches.ts:113-120`）。React 18 StrictMode 的「挂载-卸载-再挂载」因此不会把刚建好的批次销毁。
- 规模换算（1024 容量）：1 实例批次各 1024 个矩阵，`arms/legs/shoes` 各 2048，合计 12,288 个实例槽。`instanceMatrix` 每槽 `Float32Array(count × 16)`（`three.core.js:25644`），约 0.75 MB；`instanceColor` 每槽 3 个 float，约 0.14 MB。缓冲区只在容量跳档时重新分配。
- 场景里由 `group name="pedestrians"` 包住九个 `<primitive>`，并显式 `dispose={null}`（`PedestrianRenderer.tsx:57-63`），把销毁权留给 `release()`，避免 R3F 卸载时与引用计数打架。

## 4. 每帧写矩阵

`PedestrianBatches.update`（`pedestrian-batches.ts:122-242`）是唯一写实例数据的地方，顺序固定：

1. 先把拾取注册表对齐到本帧数组（`:129`），再按 `min(transforms.length, capacity)` 设置九个批次的 `mesh.count = count × instancesPerPerson`（`:128-134`）；`count === 0` 直接 return（`:135`），连 `needsUpdate` 都不发，空城时行人是 0 次 draw call。
2. 逐人：仅当预设变了才重写该人的实例颜色（`:152-156`，`colorize` 在 `:252-261`），这是每帧最容易被误以为昂贵的部分，实际只在换装/换人时发生。
3. 判距（`:158-170`）、算摆幅（`:172-177`）、算相位与起伏（`:179-184`）。
4. 组根矩阵：`compose(位置 + bob, 绕 UP 的 yaw, (girth, height, girth))`（`:186-192`）。
5. 写单实例件：`body/sash/collar` 直接用根矩阵（`:194-196`），`burden` 有挑担才用根矩阵、否则写 `HIDDEN_MATRIX`（`:197-198`）。
6. 写头部与头饰：`root × local`，local 依次做「平移到 `headY`/`headwearY`」和「按预设缩放」（`:200-216`）。
7. 写腿/臂：腿循环两次，`makeRotationX(±legAngle)` + 平移到髋（`:218-228`），鞋共用同一个矩阵（`:228`）；手臂 `makeRotationX(∓armAngle)` + 平移到肩（`:230-233`）。
8. 收尾统一置 `instanceMatrix.needsUpdate = true`，只有本帧改过颜色才置 `instanceColor.needsUpdate`（`:237-241`）。

**循环体内不新建对象**：`root`、`local`、`out` 三个 `Matrix4`，`position`、`scale` 两个 `Vector3`，`quaternion` 一个 `Quaternion`，以及 `UP` 常量，全部是实例字段或模块常量（`:15,69-74`）。每个部件都是「改 local → `multiplyMatrices` 到 out → `setMatrixAt`」，没有 clone、没有 `new Vector3`。

批次级配置同样是写死的：`instanceMatrix.setUsage(THREE.DynamicDrawUsage)`（`:89`）声明每帧上传；`frustumCulled = false`（`:91`）因为基础几何的包围盒对散布全场的实例毫无意义；`castShadow = true`、`receiveShadow = false`（`:92-93`）——行人投影到地面，自己不接收别人投来的阴影；`mesh.name` 拼成 `"pedestrian-" + id`（`:94`），配合外层 group 名可在场景树与 devtools 里直接定位。

## 5. 超距：搬到地下，不是不画

`PEDESTRIAN_HIDE_DISTANCE = 340`（`pedestrian-parts.ts:18`）是唯一的距离阈值。每帧每人算一次与相机的平方距离（`pedestrian-batches.ts:142,158-161`），超过 340 m 时不跳过人，而是把该人全部 12 个实例写成 `HIDDEN_MATRIX`——一个平移到 `(0, -1000, 0)` 的矩阵（`:17,166`）。注释说明了为什么不缩放到 0（`:16`）：缩放 0 会让法线退化。

代价要写清楚：这是**视觉剔除**，不是渲染剔除。实例数不变、draw call 不变、顶点着色照跑，只是最终落在视锥外被裁掉；`frustumCulled = false` 也意味着没有 CPU 侧整体剔除。真正的收益是「远处的人不会在 500 m 外作为一个像素点闪动」，不是性能。

## 6. useFrame 的数据路径

`PedestrianRenderer` 的每帧只有三行实质代码（`PedestrianRenderer.tsx:51-55`）：

```text
const transforms = useSimulationStore.getState().simulation?.engine.pedestrianTransforms() ?? NO_TRANSFORMS;
const seconds = pedestrianAnimationClock.advance(delta);
batches.update(transforms, state.camera.position, seconds, delta);
```

- 用 `getState()` 直接读，不订阅选择器：位置变化不会触发 React 重渲染，符合 AGENTS.md 「UI 不管理每帧实体坐标」。组件里唯一的订阅是 `state.rows.length`（`:25`），它只在居民总数变化时变。
- 没有模拟时回落到模块常量 `NO_TRANSFORMS`（`:10`），零分配。
- 相机位置直接取 `state.camera.position`（`:54`），不复制：批次只读其 `x/y/z` 三个分量（`pedestrian-batches.ts:143-145`）。
- 组件不持有变换数组的副本，也不把它们放进 state/props；批次只把矩阵写进 `InstancedMesh`。

需要点明的一处分配：`pedestrianTransforms()` 每次调用都会「展开 Map → 按 `residentId` 排序 → map 出 transform」（`pedestrian-system.ts:102-106`），因此每帧至少三次分配与一次 `O(n log n)` 排序。批次内部省下的对象分配，被这一层抵消了一部分（见第 10 节）。

## 7. 拾取链路

- **只有两批挂点击**：`body` 与 `head`（`PedestrianRenderer.tsx:34-49`）。注释给了理由——R3F 每次指针事件会对所有带 handler 的对象做 raycast，两批（2 × 实活实例数）比九批便宜得多（`:34-36`）。
- **命中处理**：`event.stopPropagation()`，`event.instanceId` 必须存在（`:42-43`），随后 `selectPedestrianAt(event.instanceId, part.instancesPerPerson)`（`:44`）。
- **实例号 → 居民号**：`personIndex = Math.floor(instanceId / Math.max(1, instancesPerPerson))`（`pedestrian-picking.ts:53`）→ `pedestrianInstanceRegistry.residentAt(personIndex)`（`:54`）→ `useSimulationStore.getState().selectResident(residentId)`（`:56`），并把 id 返回给调用方（`:57`）。
- **注册表怎么对齐**：`transforms()` 已按 `residentId` 排序（`pedestrian-system.ts:103-105`），`sync` 每帧比较长度与逐项 id，只有真的变了才重建数组（`pedestrian-picking.ts:20-33`）。稳定帧里 sync 返回 false、零分配；一旦有人进出，实例下标整体重排，注册表随之重建，所以点击不会串人。
- **选中副作用**：`selectResident` 同时调 `refresh()` 重建快照（`useSimulationStore.ts:42-45`），右侧面板随即换成该居民；点击本身不写回模拟状态，是纯读操作。
- `body`/`head` 都是每人 1 实例，所以实际上实例号就等于人序号；传 `instancesPerPerson` 的除法是为将来把手臂/腿也接上点击留的余量——目前第 39-47 行的三元只放行这两个 id，其它批次拿到的是 `undefined`。

## 8. 绘制预算

| 项目 | 数值 | 依据 |
| --- | --- | --- |
| 行人基础 draw call | 9 | 九个 `InstancedMesh`，每帧各一次 |
| 阴影 draw call | +9 | `castShadow = true`（`pedestrian-batches.ts:92`）+ 场景主光开阴影（`BianjingScene.tsx:45`） |
| 三角形 / 人 | 568 | 九件几何合计（第 1 节） |
| 实例槽 / 人 | 12 | 1×6 + 2×3 |
| 1024 人三角形 | 581,632 | 568 × 1024；含无挑担者被停到 -1000 的 `burden` |
| 项目预算 | < 500 calls / < 2M tris | AGENTS.md「性能要求」 |
| 验收实测（含场景其余部分） | calls 109 / tris 110,658 | 外部探针采集，仓库内无计数器 |

两个口径不能直接相加，必须分开读：9～18 个 call 是行人侧的贡献，568 × N 才是行人的三角形。若那次实测发生在 1000 人场景，568,000 就已经超过 110,658，两者不自洽——说明采集点的人口或挂载状态与阶段 4 的默认场景不同。本文给出算式而不是替实测值编一个分解，复核入口见第 10 节第 5 条。

## 9. 路线图层与调试图层的边界

两者都在场景里常驻（`BianjingScene.tsx:58-60`、`TownScene.tsx:44-46`），但职责完全不同：

| | `ResidentRouteRenderer` | `NavigationDebugRenderer` |
| --- | --- | --- |
| 显示对象 | 仅当前选中居民的一条路线 | 全步行网络、全部建筑入口、全部在途路线、每条行走朝向 |
| 默认状态 | `routeVisible` 默认 `true`（`pedestrian-ui-store.ts:32`） | 三个开关默认全 `false`（`:19-23`） |
| 数据来源 | `engine.navigationPathFor` + `engine.navigationView`（`:94-95`） | `assets`（静态）+ `engine.pedestrianTransforms`（动态，`:137`） |
| 刷新策略 | 每帧按 `progress` 重写两段线；只有 `path.id` 变化才重算端点标记（`:103-118`） | 动态层 400 ms 节流（`:14,121-125`） |
| 缓冲 | 512 点预分配 `Float32Array`（`:7`） | 路径 4096 段 / 朝向 2048 段（`:15-16`） |

路线图层的细节：已走段用赭色 `#8a5a2b`、剩余段用蓝 `#3f6f8f`，起点球 `#6d7f5a`、终点球 `#a4482f`（`:8-11`）；线整体抬高 0.06（`:50`），球抬高 0.3 / 0.4（`:108-109`）避免与地面 z-fighting。路径变化时只重算端点位置与整条剩余线（`:103-112`），随后每帧把 `progress` 换算成切分下标、分别填两段（`:114-118`）——写的是预分配数组，不新建几何。路径消失或点数不足 2 时四个对象全部隐藏（`:97-101`），卸载时逐件 dispose 几何与材质（`:78-87`）。

调试图层的细节：静态几何在 `assets` 变化时构建一次并在卸载时 dispose（`:84-102`）；动态缓冲容量写死，超出即停止写入而不是扩容（`:140,153` 的 cursor 条件），所以路径数量爆炸时只会截断，不会掉帧；绘制只在 `showPaths` 为真时挂载（`:175-184`），关闭时连对象都不在场景里。

两者的共同约束：都只调用引擎的只读查询（`simulation-engine.ts:132-138`），不改模拟状态。跟随机位不在这里，由 `src/render/camera/CameraController.tsx:116-158` 负责。

## 10. 未实现 / 已知限制

1. **每帧三处分配没有消除**：`pedestrianTransforms()` 展开 + 排序 + map（`pedestrian-system.ts:102-106`）是每帧固定开销；批次内部的矩阵复用（第 4 节）抵不掉它。1000 人时每帧一次 `O(n log n)` 排序。
2. **超距不省 draw call**：`HIDDEN_MATRIX` 只是移出视野（第 5 节），批次仍提交、实例仍变换；没有 LOD、没有按距离分层的批次、没有分块剔除，也没有把远人降级成面片。
3. **没有 GPU 姿态**：每人每帧 12 次矩阵写入在 CPU 主线程上完成（`pedestrian-batches.ts:148-235`）；源码注释已写明迁移方向（实例属性 + `onBeforeCompile` uniform，`:20-25`），未实现。
4. **只有 body/head 可拾取**：手臂、挑担、鞋都点不中（`PedestrianRenderer.tsx:39-47`）；也没有 hover 高亮、框选或按职业筛选拾取。
5. **没有渲染统计入口**：`renderer.info` 未被任何代码读取（全仓检索 `info.render` 零命中），calls/tris 只能靠外部探针，文档无法自证；建议在验收时加一个开发态 HUD，或把第 8 节的算式写进验收记录。
6. **行人不受阴影影响**：`receiveShadow = false`（`pedestrian-batches.ts:93`），站在屋檐下不会被建筑的影子压暗，只有 `castShadow` 一层贡献。
7. **容量只增不减**：capacity 跟着 `rows.length` 走 2 的幂（`PedestrianRenderer.tsx:12-17`），人口从 1000 掉到 200 仍保留 1024 的缓冲；没有缩容路径。
8. **九批里有一批永远在画空实例**：非挑夫把 `burden` 停到 -1000（`pedestrian-batches.ts:197-198`），几何与三角形仍计入（第 1、8 节）；若要省，需要按 `burden` 单独维护人数并重排实例下标，代价是拾取映射变复杂。
