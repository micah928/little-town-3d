# 调试开关总表（第 1–8 课新增，发布前过一遍）

全部通过 URL 查询参数读取，默认值即「正常观感」。这张表只列这几课亲手加过、并在这台机器上验证过的开关；
`at / day / warmup / pause / tour / follow / weather / seed / view / scale / width / layers` 这些是应用原有参数，不在这里重复。

## 质量档位（推荐入口，`src/render/quality.ts`）

| 参数 | 效果 |
| --- | --- |
| `?quality=low` | 平面反射**关**、浮沫**关**、泛光 mip 链 `0.35`、MSAA `2` |
| `?quality=medium` | 与 high 相同（保留档位给以后加中档） |
| `?quality=high` | 默认，等于第 7 课交付时的观感 |

显式参数永远压过档位：`?quality=low&reflect=on` 仍然是开反射。`?quality=low&foam=1` 仍然是开浮沫。

实测（1600×900，夜景，同轮）：

| | avg | P95 | max | draw call | 三角形 |
| --- | --- | --- | --- | --- | --- |
| high（默认） | 38.11 ms | 62.2 | 68.6 | 154 | 1,782,142 |
| `?quality=low` | **30.81 ms** | **51.0** | **56.4** | **85** | **891,509** |

平均 −7.3 ms（−19%）、P95 −11.2 ms、三角形 −50%。画面差异只有 1.42% 像素（`D:/ltshots/q-low.png` 对 `q-high.png`），
夜里肉眼几乎分不出——省下的是「第二次场景渲染」与「65k 粒子 + 计算 pass」。

---
## 渲染管线（`src/render/postprocessing/post-settings.ts`）

| 参数 | 作用 | 默认 | 发布建议 |
| --- | --- | --- | --- |
| `?post=0` | 整条 composer 关掉，回到直出 | 开 | **保留**：低端机救命开关 |
| `?bloom=0` | 只留 composer，不出泛光 | 开 | 保留（诊断） |
| `?bloomRes=` | 泛光 mip 链分辨率比例 | `0.5` | 保留（低端机可调） |
| `?msaa=` | 主渲染目标 MSAA 采样数 | `4` | 保留 |
| `?bloomT= ?bloomS= ?bloomR=` | 阈值 / 强度 / 半径 | `1 / 1.5 / 0.4` | 保留（美术调参） |
| `?bloomDebug=1\|2` | 直接看泛光缓冲 / 看未模糊的图层次 | 关 | 保留（诊断） |
| `?occ=0` | 泛光 pass 不再沿用场景深度 → 灯火会穿屋面（就是第 1 课那个缺陷） | 开 | 保留（A/B 用） |
| `?ao=1` | GTAO | **关** | 保留：默认关，真机打开要 +11–20 ms |
| `?aoDbg=1\|2` `?aoI= ?aoR= ?aoS=` | AO 可视化与参数 | — | 保留（学习用） |
| `?tm=agx` | 色调映射切 AgX | `aces` | 保留（实验） |

## 场景与美术

| 参数 | 作用 | 默认 | 发布建议 |
| --- | --- | --- | --- |
| `?reflect=off` | 关掉平面反射（省约 3.9 ms） | 开 | **保留**：低端机需要 |
| `?water=legacy` | 河面回到四层正弦波纹 | FBM | 保留（对照） |
| `?wall=off` | 墙面关掉砖缝/雨痕/苔藓 | 开 | 保留（对照） |
| `?sheen=0` | 雪夜微光关掉 | 开 | 保留（对照） |
| `?foam=0` | 河面浮沫关掉 | 开 | 保留（低端机） |
| `?csm=1` | 级联阴影（3 级 / 2048 / 近段 6.6 cm） | 关 | 保留（实验）；实测 +3.5–6.6 ms，见 lesson-05 |

## 性能测量（只影响读数字，不影响画面）

| 参数 | 作用 |
| --- | --- |
| `?perf=1` | 暴露 `window.__ltPerf` 与 `__ltCamera`，面板读 `frameMsAvg` |
| `?bloomToggle=1` `?aoToggle=1` `?snowToggle=1` `?foamToggle=1` | 同页交错 A/B，分别写 `__ltBloom / __ltAo / __ltSnow / __ltFoam` |

> 同页交错是这台机器的唯一可靠测法：跨载噪声 ±2 ms，单行差 < 2 ms 不当结论（lesson-06 §2）。

## 实验场（不进生产）

| 入口 | 作用 |
| --- | --- |
| `webgpu-lab.html` | 第 8 课：`WebGPURenderer` + TSL 水面，HUD 显示实际后端 |

它不是 Vite 的构建入口，`npm run build` 不会打包它。

## 发布前要做的三件事

1. `?occ`、`?water`、`?wall`、`?sheen`、`?tm`、`?csm` 这六个「对照/实验」开关，要么保留并在文档里写清楚，
   要么删掉分支——不要留既没文档也没人用的死开关。
2. 低端 profile 需要把 `?reflect=off` 与 `?bloomRes=0.35` 变成代码里的默认，而不是靠用户改 URL。
3. `webgpu-lab.html` 与 `src/labs/` 留在仓库没问题（不打包），但要确保它们不 import 生产模块。
---

## 对照开关的去留判定（已定）

发布前逐个判过一遍，判据只有一条：**它是否还提供「删除后会失去的能力」**。只是复现某个更旧观感、证据已经进笔记截图的，删；能当回退或美术基线的，留。

| 开关 | 判定 | 理由 |
| --- | --- | --- |
| `?water=legacy` | **已删** | 只是第 7 课改写前的旧正弦 GLSL 块，对照截图已在 `lesson-07-notes.md`；留着等于长期维护两份水面着色器。删除前后夜景分区差异 `city ratio 0.0000`，默认观感零变化。 |
| `?wall=off` | 留 | 它是「关掉程序化墙面」这一档美术基线，用来判断 patina 是否过火（本轮就是从 0.55/0.35 调到 0.7/0.5 才看出来）。成本是一个 boolean 加一次提前 return。 |
| `?sheen=0` | 留 | 雪夜微光是加在 lit 材质上的 emissive 项；低端设备或偏好冷白雪面时可关，且是唯一能验证「关掉后夜里雪消失」的对照。成本 3 行。 |
| `?tm=agx` | 留（实验） | AgX 的落地不只是 `renderer.toneMapping`，还包括 `SkyDome.tsx` 里 `uToneMode` + `skyAgxToneMap()` 一整套反演曲线；删掉会让天空反演只剩一条路径、也丢掉第 2 课可复现的对照。标为实验开关，不进 UI。 |
| `?occ=0` | 留 | 泛光的遮挡是「共享主 pass 的深度纹理」实现的（`BloomComposer.tsx:203`）。某些 GPU/驱动上若出现光晕穿墙，这是唯一的现场回退，且不需要重新构建。 |
| `?csm=1` | 留（opt-in） | 第 5 课成果：近段 texel 6.6 cm（原 33 cm），代价 +3.5 ms 稳定窗口。默认不开，因为它对默认取景性价比不高（大多数建筑落在中/远级联），但需要精细近景时可一键切。 |

原则：留下的开关都必须是「切换后仍在维护的一条路径」，不是化石。删掉的那个（`?water=legacy`）是唯一只服务历史对照的分支。

## 阴影采样半径

| 参数 | 作用 | 默认 |
| --- | --- | --- |
| `?shadowRange=<米>` | 只有离相机这么近的片元才采样阴影贴图 | 220 |
| `?shadowRange=0` | 关掉距离门，恢复 three 原生行为 | — |

实现见 `src/render/scene/shadow-range.ts`（逐片元门，不是逐物件）；代价与证据见 `docs/learning/lesson-06-notes.md` §10。

## 阴影本身

## 自适应画质

| 参数 | 作用 |
| --- | --- |
| 无 | 自动在 high / low 之间切换 |
| `?quality=high` / `?quality=low` | 钉死档位，关闭自动切换 |
| `?adaptive=0` | 保留启动档位但不自动切 |
| `?adaptiveFps=<fps>` | 按目标帧率推算阈值（测试用） |

判定规则与实测见 `docs/learning/lesson-06-notes.md` §11；纯函数在 `src/render/quality-governor.ts`，运行时档位在 `src/render/quality-runtime.ts`。

| `?compile=1` | 首帧前用 `renderer.compileAsync` 预编译全部着色器（实测耗 1.8 s，需要加载页配合） |

| `?aa=msaa` | 抗锯齿回到 4× MSAA（默认是 SMAA，实测 SMAA 快 8.1 ms） |

| `?grade=warm\|cool\|film` | 在色调映射之后套一张现场生成的 32³ 3D LUT（默认 `none`，实测 ≈0 成本） |
