# 45 · 行人姿态与动画（Pedestrian Rig & Animation）

> 数据来源：`src/render/people/pedestrian-parts.ts`、`pedestrian-presets.ts`、`pedestrian-batches.ts`、`PedestrianRenderer.tsx`，以及 `src/simulation/pedestrians/pedestrian-system.ts`、`pedestrian-agent.ts`、`pedestrian-types.ts`。行号为当前工作区实测（three 0.180）。
>
> 范围：阶段 4 的人物比例、九个部件几何、八个视觉预设、步态相位与四种活动状态的外观差异。骨骼蒙皮、等候/寒暄姿态、GPU 姿态均未实现，见第 8 节。

## 1. 骨架：八个数就是全部

`PEDESTRIAN_RIG` 是全身唯一的比例真值（`pedestrian-parts.ts:6-15`），单位米，描述 1.0 倍身高：

| 常量 | 值 | 决定的部位 | 谁消费它 |
| --- | --- | --- | --- |
| `hemY` | 0.72 | 直裰下摆高度 | lathe 沿 Y 平移（`pedestrian-parts.ts:89`） |
| `sashY` | 1.02 | 束腰中心 | 圆柱平移（`:96`） |
| `headY` | 1.52 | 头球心 | 头部实例矩阵（`pedestrian-batches.ts:201`） |
| `headwearY` | 1.63 | 头饰底面 | 头饰实例矩阵（`:207`） |
| `shoulderX` | 0.3 | 左右肩点 X | 手臂枢轴（`:231`） |
| `shoulderY` | 1.34 | 肩点高度 | 手臂枢轴（`:231`） |
| `hipX` | 0.082 | 左右髋点 X | 腿与鞋的枢轴（`:225`） |
| `hipY` | 0.84 | 髋点高度 | 腿与鞋的枢轴（`:225`） |

由这八个数推出来的实际轮廓：头球半径 0.125、Y 向再乘 1.06（`pedestrian-parts.ts:112-113`），头顶约 1.6525 m；头饰空白件是 8 段圆台，高 0.09、底面平移到 1.63（`:121-122`），所以最高点约 1.72 m。预设文件把 1.0 倍身高称作「1.68 m 成人」（`pedestrian-presets.ts:7`），是取整说法，本文一律以 RIG 为准。直裰从 0.72 罩到约 1.5（lathe 轮廓 0.78 高，`:78-86`），小腿以下完全露在裙外——行走时最容易被看见的摆动就是腿与鞋。

RIG 只描述 1.0 倍。真正的实例矩阵把身高与体宽拆成两个轴（`pedestrian-batches.ts:186-192`）：Y 乘 `height`，X/Z 乘 `girth = height * build`。因此 `build` 只改横向胖瘦，不改身高；两者可独立调节，这是八个预设能拉开体型差的前提。

## 2. 九个部件

零件清单是模块级常量（`pedestrian-parts.ts:176-186`），几何在模块加载时构造一次，九个批次共用。三角形数是按 three 0.180 的几何生成规则逐件核算的（`LatheGeometry` / `CylinderGeometry` / `SphereGeometry` / `BoxGeometry` 的段数乘积），不是源码里的常量：

| 部件 id | 几何构造 | 每人实例 | 颜色槽 | 三角形 |
| --- | --- | --- | --- | --- |
| `body` | lathe 7 点轮廓 × 10 段，Z 压 0.68（`:77-91`） | 1 | `robe` | 120 |
| `sash` | 圆柱 r 0.262/0.268、高 0.085、10 段，Z 压 0.7（`:93-98`） | 1 | `sash` | 40 |
| `collar` | 两条 0.055×0.19×0.03 盒子，绕 Z ±0.62 rad（`:100-109`） | 1 | `trim` | 24 |
| `head` | 球 r 0.125（10×7）缩 0.92/1.06/0.96 + 鼻盒（`:111-117`） | 1 | `skin` | 132 |
| `headwear` | 8 段圆台 r 0.1/0.12、高 0.09（`:119-124`） | 1 | `headwear` | 32 |
| `arms` | 圆柱 r 0.075→0.15、长 0.5、6 段，原点在肩（`:126-131`） | 2 | `robe` | 48 |
| `legs` | 圆柱 r 0.072→0.055、长 0.84、6 段，原点在髋（`:133-138`） | 2 | `trousers` | 48 |
| `shoes` | 盒 0.115×0.075×0.23，下沉到腿底（`:140-145`） | 2 | `shoes` | 24 |
| `burden` | 扁担盒 1.25×0.05×0.05 + 2 绳 + 2 筐（`:147-162`） | 1 | `burden` | 100 |

合计每人 12 个实例、568 个三角形。注意 `burden` 那一行永远计入：没有挑担的预设只是把这一件停到屏幕外，几何照样在批次里（见 46 文档第 5 节）。

### 2.1 直裰 / 束腰 / 交领

`body` 用 `LatheGeometry` 而不是圆柱，是为了三处宋式轮廓（`pedestrian-parts.ts:76-91`）：下摆 0.3 → 0.335 的外撇、0.3 m 处收到 0.27 的腰、0.78 处收到 0.175 的肩斜；Z 向压到 0.68，人才是扁的而不是桶。`sash` 是箍在 1.02 的窄圆柱，半径 0.262/0.268 略大于袍身同高处，压 0.7 后成为束腰。`collar` 两条盒子在 y=1.3、z=0.152 处交叉成 V（`:100-109`），即交领右衽的示意；它只有 24 个三角形，是整套里最省的一件，但决定了正面识别度。

### 2.2 头与头饰

头是球加鼻盒，鼻盒在球心下方 0.012、前方 0.122（`:114-115`），只负责给出朝向暗示。头饰是一块「空白帽坯」，预设用 `headwearScale` 把它拉成幞头状小帽（cap）、发髻（bun）或斗笠（hat）——三种都只是同一圆台的不同缩放，没有独立几何。`bun` 的颜色走 `hair` 而不是 `headwearColor`（`:196`），避免发髻被染成帽子的颜色。

### 2.3 四肢与鞋

手臂与腿都是单段圆台，原点放在关节而不是几何中心：手臂向上平移到肩后圆柱中心在 -0.25（`:129`），腿平移到髋后中心在 -0.42（`:136`）。这样实例矩阵只需「平移到关节 + 绕 X 旋转」就能摆动，无需再补偏移。鞋是唯一不单独设枢轴的部件：它的盒子中心在 -0.8025、前移 0.045（`:143`），与腿共用同一个矩阵（`pedestrian-batches.ts:227-228`），所以脚永远跟着小腿走，不额外做踝关节。

### 2.4 挑担

扁担横杆在 y=1.42、z=-0.12（`:150-151`），两端各挂一根 0.24 长的绳与一只 r 0.17/0.14 的筐（`:153-160`），筐心在 y=1.08、x=±0.52。整件在人的背后（负 Z），所以从正面看是两根扁担头露在肩外。只有 `porter` 的 `burden` 为 true（`pedestrian-presets.ts:134`），其余七个预设把这一件停在 `HIDDEN_MATRIX`（`pedestrian-batches.ts:197-198`）。

### 2.5 一个材质

九个部件共用一个 `MeshStandardMaterial`（`pedestrian-parts.ts:169-174`）：`color: "#ffffff"`、`roughness: 0.88`、`metalness: 0`、`side: THREE.DoubleSide`。白色不是省事，而是必须：颜色全部由 `instanceColor` 提供，材质自带颜色会在 sRGB 下二次相乘把表面压暗（注释写在 `:164-168`，同一条约束见 AGENTS.md「Three.js 开发规范」）。`DoubleSide` 是因为 lathe 的下摆与颈部是开放面，单面会在俯视时穿帮。

## 3. 八个视觉预设

预设是纯数据（`pedestrian-presets.ts:39-168`），四项比例 + 八种颜色 + 三类头饰 + 一个挑担开关：

| 预设 | height | build | head | 头饰（缩放） | 挑担 | 身份线索 |
| --- | --- | --- | --- | --- | --- | --- |
| `resident` | 1.00 | 1.00 | 1.00 | cap（1.02/1.05/1.02） | 否 | 麻褐本色 + 深褐束腰，最中性的底稿（`:40-55`） |
| `merchant` | 1.02 | 1.08 | 1.02 | cap（1.06/1.10/1.06） | 否 | 唯一的暖土黄袍 `#A07C55`，体宽 1.08，帽略大（`:56-71`） |
| `assistant` | 0.99 | 0.97 | 1.00 | cap（1/1/1） | 否 | 最素的灰绿 `#7D8478`，略瘦，店主帮工（`:72-87`） |
| `carpenter` | 1.03 | 1.06 | 1.00 | bun（0.50/0.85/0.50） | 否 | 最高，木褐袍，发髻缩小成髻（`:88-103`） |
| `boatman` | 1.00 | 1.04 | 1.00 | hat（1.85/1.35/1.85） | 否 | 唯一斗笠，宽出檐，青灰衣 `#6E7C79`（`:104-119`） |
| `porter` | 0.99 | 1.18 | 1.01 | cap（0.98/0.95/0.98） | 是 | 体宽 1.18 最壮，挑担，帽压得最低（`:120-135`） |
| `child` | 0.60 | 0.92 | 1.18 | bun（0.55/0.90/0.55） | 否 | 身高 0.6、头放大 1.18，避免读成「缩小的大人」（`:136-151`） |
| `elder` | 0.92 | 0.97 | 1.01 | cap（1/1/1） | 否 | 最矮，发色转灰 `#4A453E`，灰袍（`:152-167`） |

识别线索只靠四件事：身高、体宽、头身比、头饰轮廓。没有换装、没有道具、没有第二套几何。头饰枚举只有 `cap | bun | hat` 三种（`pedestrian-presets.ts:3`），注释明确写了取材边界——「No Qing queue and no opera headdress」（`:35-38`），即不出现辫发、不出现戏曲行头/冠盔。这是历史风格约束（AGENTS.md「历史风格约束」）在人物侧的唯一落点，靠的是「只有三种头饰」而不是靠事后审查。

颜色分工是固定的七个槽（`pedestrian-parts.ts:31-39`）：袍、束腰、领缘、裤、鞋、肤色、头饰；挑担筐是例外，恒为柳条褐 `#8A6B45`（`:50,197`），不随预设变化，所以两个挑夫的筐一定同色。肤色在八个预设间只动了三次（`#C9A183` / `#C49C7E` / `#BC9271` / `#BE9573` / `#CFA886` / `#C3A088`），差异刻意压得很小——宋代的街景不该是调色盘。

## 4. 预设从哪来：模拟侧的身份投影

服装不是随机抽的。`seedAgents` 在装配时给每个居民算一次预设（`pedestrian-system.ts:176-190`），判断顺序写死在 `presetFor`（`:378-387`）：

| 条件（按顺序短路） | 预设 | 行 |
| --- | --- | --- |
| `lifeStage === "child"` | `child` | `:379` |
| `lifeStage === "elder"` | `elder` | `:380` |
| 没有工作点 | `resident` | `:381` |
| 工作点 `dock` | `boatman` | `:382` |
| 工作点 `workshop` | `carpenter` | `:383` |
| 工作点 `street` | `porter` | `:384` |
| 是该商号的店主 | `merchant` | `:385` |
| 其余 | `assistant` | `:386` |

所以「码头上站着的都是斗笠、作坊里都是发髻」是数据决定的，不是摆放时手调的。速度也挂在预设上（`pedestrian-types.ts:20-29`）：五类 1.2 m/s，挑夫 0.8、孩童 0.9、老者 0.85。慢的人摆幅也小，因为摆幅目标由速度算出来（见第 6 节），两件事自然耦合。

## 5. 动画时钟：一个渲染时钟，一个模拟相位

`PedestrianAnimationClock`（`pedestrian-batches.ts:26-47`）只有三个状态：`scaleValue`、`elapsedSeconds`，以及每次推进的单帧上限 `MAX_STEP_SECONDS = 0.1`（`:18`）：

1. `advance(delta)` 先把 delta 钳到 [0, 0.1]，再乘 `timeScale` 累加（`:42-46`）。标签页切回、断点恢复时不会把几十秒一次性补进动画。
2. `setTimeScale` 只接受有限值并钳到 ≥0（`:30-32`），非有限值回落到 1。
3. 模块级单例 `pedestrianAnimationClock`（`:49`）由 `PedestrianRenderer` 的 useFrame 每帧推进一次，然后把 `seconds` 与原始 delta 一起交给批次（`PedestrianRenderer.tsx:53-54`）。

真正驱动姿态的是两个不同来源的量，必须分开说：

| 量 | 来源 | 驱动什么 | 暂停时 |
| --- | --- | --- | --- |
| `seconds` | 渲染帧 delta 累计（`pedestrian-batches.ts:42-46`） | 站立呼吸、摆幅平滑 | 继续增长 |
| `animationPhase` | 模拟按米累加（`pedestrian-system.ts:340`） | 步态相位 `sin(phase)`（`pedestrian-batches.ts:179-180`） | 冻结 |
| `timeScale` | 无人调用 `setTimeScale`：全仓只有定义与读取（`pedestrian-batches.ts:30,140-141,179`） | 缩放相位与平滑 | 恒为 1 |

因此准确的说法是：**暂停冻结步态，但不冻结呼吸。** 暂停时引擎不再把时间交给行人层（`simulation-engine.ts:88-96` 的 `paused === false` 判断），`metres` 不再累加，相位停在最后一帧，四肢角度不动；而 `seconds` 由渲染循环继续推进，站立者的胸廓起伏照旧（`pedestrian-batches.ts:182-184`，幅度仅 0.006 m）。暂停瞬间若某人的摆幅还在爬升，振幅会按平滑系数收敛到目标（`:139-141,174-177`），表现为一次很小的静态收敛，不是抖动。

行人的推进节奏也值得写下来：引擎用 `elapsedMs * speed / 1000` 折算成连续模拟分钟（`simulation-engine.ts:93-95`），与整分钟时钟解耦。所以倍速档会直接放大步频——60× 时相位速率约 151 rad/s，腿会走样。这是外观不收敛，不是模拟错误（见第 8 节）。

## 6. 步态：相位按米累加

`STRIDE_PHASE_PER_METRE = 2.1`（`pedestrian-system.ts:46`）定义「走一米，相位前进 2.1 弧度」，在 `stepAgent` 里与位移同步累加（`:340`），位移本身是 `speed × 秒数 × 避让系数 × 人流系数`（`:318`）。由此可推：一个完整摆动周期 `2π / 2.1 ≈ 2.99 m`；1.2 m/s 的成年人相位速率 2.52 rad/s、周期约 2.49 s。相位是「距离」的函数而不是「秒」的函数，所以走快了腿自然加快，不需要额外配速。

渲染侧每帧把它还原成角度（`pedestrian-batches.ts:172-184`）：

```text
target   = walking ? min(1, 0.4 + velocity * 0.5) : 0        // :173
amplitude += (target - amplitude) * (1 - exp(-step * timeScale * 9))   // :141,174-175
swing    = sin(animationPhase * timeScale) * amplitude        // :179-180
legAngle = swing * 0.55                                       // :218
armAngle = swing * 0.45                                       // :219
```

三个细节决定了观感：

- **摆幅随速度**：`0.4 + velocity * 0.5` 在 1.2 m/s 处饱和为 1，挑夫 0.8 m/s 只有 0.8，慢走的人自然迈得小。振幅低于 `1e-4` 时直接置 0（`:176`），避免站立时留下肉眼看不见但仍在算的残余摆动。
- **同侧腿臂反相**：腿用 `direction * legAngle`（`:224`），臂用 `-direction * armAngle`（`:230`）。左腿前摆时左臂后摆，与真人步态一致。
- **两种起伏**：行走时 `|sin(phase)| * 0.028 * amplitude`，每个摆动周期两次起伏（`:182-183`）；站立时 `sin(seconds * 1.7 + i * 2.1) * 0.006`（`:184`），相位里带实例下标 `i`，一条街上的人不会同步呼吸。

旋转轴也要分清：整体朝向是绕世界 `UP` 的四元数（`pedestrian-batches.ts:190`），四肢摆动是绕各自局部 X 轴（`:224,230`）。腿与鞋共用同一个矩阵（`:226-228`），手臂只有一段，所以膝盖、肘、踝都不会弯——这是刚性部件的上限，不是漏做。

## 7. 站立 / 行走 / 等待 / 到达

模拟侧有四个明显的活动状态，落成 transform 上的字段差异（`pedestrian-agent.ts`）：

| 状态 | transform 字段 | 屏幕上的样子 | 代码 |
| --- | --- | --- | --- |
| 站立（idle） | `walking: false`、`velocity: 0`、`movementState: "standing"` | 摆幅衰减到 0，只剩呼吸起伏 | `:91-95` |
| 行走（moving） | `walking: true`、`velocity = speed × 避让 × 人流`、`movementState: "walking"` | 摆幅目标 0.4+v×0.5，四肢摆动 + 双倍频起伏 | `pedestrian-system.ts:337-340` |
| 等待（blocked） | `walking: false`、`velocity: 0`、`movementState: "waiting"` | 与站立完全相同 | `pedestrian-agent.ts:80-89` |
| 到达（arrived） | `walking: false`、`velocity: 0`、`movementState: "standing"`，位置贴到最后路径点 | 与站立完全相同 | `:66-78` |

关键事实要说透：渲染层只读 `position`、`rotation`、`walking`、`velocity`、`animationPhase`、`characterPreset`（`pedestrian-batches.ts:149-184`），从不读 `movementState`——在 `src/render` 里检索该字段零命中。所以「等待」与「站立」在屏幕上不可区分，区别只在面板文案。计划中的 `requested`/`planning` 也不改 transform，被取消时会显式 `standStill`（`pedestrian-system.ts:287-294`）。

## 8. 未实现 / 已知限制

1. **没有骨骼与蒙皮**：九个部件各自一个刚体矩阵，膝盖、肘、踝、腰都不弯；每人每帧 12 次矩阵写入全在 CPU 上完成（`pedestrian-batches.ts:148-235`）。源码注释已写明将来迁到 GPU 的路径（实例属性 + `onBeforeCompile` uniform，`:20-25`），尚未实现。
2. **等待与到达没有专属姿态**：`waiting` 被写入 transform 却无人消费（第 7 节），挑夫在路上被堵住时与在家门口站着一样。
3. **`setTimeScale` 没有接线**：全仓无调用方，`timeScale` 恒为 1；而且相位是相乘缩放（`:179`），若将来真的设 0，相位会归零、腿会瞬间并拢，而不是停在当前姿势。接暂停应当冻结 `advance`，不要缩放相位。
4. **暂停不冻结呼吸**：`seconds` 走渲染时钟（`:182-184`），暂停期间站立者仍有轻微起伏；要彻底静帧必须同时停钟。
5. **摆幅按实例下标而不是 residentId**：`amplitude` 与 `presetAt` 都是按下标存（`:67-68,174-177`），而变换数组每帧按 `residentId` 排序（`pedestrian-system.ts:103-105`）。有人进出时下标整体漂移，某个行人会短暂继承上一个人的摆幅并平滑过去。
6. **没有头部独立动作**：头与头饰只吃根矩阵 + 各自的缩放（`pedestrian-batches.ts:200-216`），不会转头看人、不会点头。
7. **高低速档共用一套步频**：相位按模拟位移累加，60× 下真实时间里的摆腿频率被放大 60 倍（`simulation-engine.ts:93-95` + `pedestrian-system.ts:340`），视觉上接近频闪；没有按倍速降采样或切换简化姿态。
8. **没有 LOD**：远近都是同一套 12 实例 / 568 三角形，超距者只是被搬到屏幕外（`pedestrian-batches.ts:161-170`），代价见 46 文档第 5、10 节。
