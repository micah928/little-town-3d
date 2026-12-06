# 汴京总平面：阶段 2.5 实现版

> 阶段 2.5 · 数据来源：`src/data/styles/northern-song/street-config.ts`、`src/data/styles/northern-song/river-config.ts`、`src/world/historical-generation/bianjing-generator.ts`

## 1. 读法

本文交代"代码真的能生成出来的那座城"，不是历史汴京的复原图。凡是只有文献依据、代码里没有对应实体的内容，统一放在第 10 节「未实现」，不混进正文。所有数字都来自默认配置（`src/world/config.ts:42-80`）与 seed `little-town-001` 的实测；坐标方向依据 `docs/design/11-coordinate-system.md:5-7`：**+X 为东、+Z 为南、原点在城中心**。

## 2. 城框

| 项 | 值 | 来源 |
| --- | --- | --- |
| 城框尺寸 | 240 m（东西）× 200 m（南北） | `src/world/config.ts:45-46` |
| 世界坐标范围 | X ∈ [−120, 120]、Z ∈ [−100, 100] | `src/world/config.ts:45-46`；`bianjing-generator.ts:24-29` |
| 街区边界内缩 | 2 m | `historical-block-generator.ts:10` |

240×200 m 是"可走完的城"，不是北宋东京外城的真实尺度。这个尺度让 62 栋建筑、36 家店铺和 366 件道具在 60 FPS 预算内可读（性能目标见 `AGENTS.md`）。

## 3. 汴河

汴河横贯东西，是整座城的生成主轴：街道、街区、桥、码头都从河道数据推导，而不是各自写死。

| 参数 | 值 | 来源 |
| --- | --- | --- |
| 水面宽 | 24 m | `river-config.ts:21` |
| 河深 | 2.6 m | `river-config.ts:22` |
| 岸带宽 | 6 m | `river-config.ts:23` |
| 中心线基准 z | 14 m | `river-config.ts:24` |
| 摆动振幅 | 5 m | `river-config.ts:25` |
| 摆动波长系数 | 0.55 | `river-config.ts:26` |
| 中心线采样点 | 33 | `river-config.ts:27` |
| 码头间距 | 26 m | `river-config.ts:28` |
| 河道走廊半宽 | 18 m（12 + 6） | `river-geometry.ts:52-54` |

中心线公式（`river-generator.ts:16-22`）：

```text
t  = i / (samples − 1)               // i = 0..32
x  = −120 + t × 240
z  = 14 + sin(t × 2π × 0.55) × 5
```

由此得到 z ∈ [12.46, 19.00]：河心最低点在东端（x = 120），最高点约在 x = −11。河道走廊（水面 + 两岸各 6 m）再向外扩 1.5 m 作为道路截断余量（`road-layout.ts:26,83`）。

两条沿河街不写在固定坐标表里，而是从河道走廊的极值外推（`road-layout.ts:55-68`），因此永远贴着走廊外缘：

```text
northRiversideZ = min(z − 18) − 4.8/2 − 0.6 ≈ −8.55
southRiversideZ = max(z + 18) + 4.8/2 + 0.6 ≈ +39.99
```

## 4. 桥

| 桥 | 类型 | x | 跨度 | 拱高 | 桥面宽 | 梁数 | landmark | 道路 id |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bridge-rainbow 虹桥 | 编木拱 rainbow | −12 | 28 m | 5.48 m | 9 m | 14 | true | edge-bridge |
| bridge-east 东便桥 | 平桥 flat | +26 | 28 m | 3.30 m | 6 m | 0 | false | edge-east-bridge |

数据来自 `bianjing-generator.ts:35-38` 与 `rainbow-bridge-generator.ts:5,27-52`：

- 跨度 = 河宽 24 + 两侧桥台内缩 `ABUTMENT_INSET` 2 × 2 = 28 m（`rainbow-bridge-generator.ts:5,27-31`）。
- 虹桥拱高 = clamp(2.6 + 24 × 0.12, 3, 6.5) = 5.48 m（`rainbow-bridge-generator.ts:30`）。
- 两桥都不设水中桥墩（`Bridge.piers` 为空，`tests/historical/rainbow-bridge.test.ts:23-28`）。
- 桥面曲线 `bridgeDeckHeight` 在两端为 0.55 m、中央抬起（`rainbow-bridge-generator.ts:66`）；冠部净空必须大于"河深 + 0.8 m"（`tests/historical/rainbow-bridge.test.ts:85-96`）。
- 桥与街的关系不是"桥接在街旁"，而是每条桥在自己的 x 处补一条 `streetClass: "bridge-approach"` 的桥面道路边（`historical-road-generator.ts:105-122`），因此桥面本身就是街网的一部分。

桥头处理：每座 landmark 桥的两端各立 2 根"表木"，共 4 根，`kind: "signpost"`、scale 2.4、variant 1（`bianjing-generator.ts:101-121`）。几何是立杆（0.09–0.13 × 3.2 m）+ 斜撑 + 顶部横木（1.85 m）+ 赭红幡（0.42 × 0.95 m）（`prop-parts.ts:90-103`），读作汴京街口的市门标帜，既不是电线杆，也不是牌楼。

## 5. 街网

5 类街的道路断面（`street-config.ts:20-26`）：

| streetClass | 中文 | 车行宽 | 人行道 | 临街进深 | 商铺密度 | 树密度 | 摊棚密度 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| market-main | 商业主街 | 10 | 2.2 | 9 | 0.9 | 0.25 | 0.7 |
| bridge-approach | 桥头大街 | 11 | 2.4 | 11 | 1.0 | 0.15 | 0.95 |
| riverside | 沿河街 | 4.8 | 0.6 | 8 | 0.8 | 0.5 | 0.5 |
| connector | 次级街巷 | 6 | 1.4 | 7 | 0.5 | 0.4 | 0.25 |
| alley | 生活巷道 | 4 | 0.9 | 6 | 0.2 | 0.45 | 0.1 |

12 条固定街（`BIANJING_LAYOUT`，`street-config.ts:43-59`）加上 2 条沿河街，共 14 条线：

| 方向 | 坐标 | streetClass | jitter |
| --- | --- | --- | --- |
| 南北 | −86 | connector | 1.2 |
| 南北 | −48 | alley | 1.6 |
| 南北 | −12 | bridge-approach | 0 |
| 南北 | +26 | market-main | 0.8 |
| 南北 | +62 | alley | 1.8 |
| 南北 | +94 | connector | 1.0 |
| 东西 | −86 | connector | 1.2 |
| 东西 | −62 | connector | 1.4 |
| 东西 | −36 | market-main | 0.8 |
| 东西 | +44 | alley | 1.5 |
| 东西 | +70 | connector | 1.4 |
| 东西 | +90 | alley | 1.5 |
| 东西 | ≈ −8.55 | riverside | 0（推导） |
| 东西 | ≈ +39.99 | riverside | 0（推导） |

实测路网：43 个节点，22 条边，按 `streetClass` 分布为 market-main 3 / bridge-approach 4 / riverside 2 / connector 7 / alley 6。沥青等级映射到既有 `RoadType`：market-main 与 bridge-approach → arterial，riverside 与 connector → collector，alley → local（`historical-road-generator.ts:8-14`）。抖动在 ±jitter/2 内取值，桥头大街为 0，因为桥的 x 必须精确对齐（`road-layout.ts:54,70-78`）。

## 6. 街区与地块

| 规则 | 值/阈值 | 来源 |
| --- | --- | --- |
| 街区最小边长 | 8 m | `historical-block-generator.ts:9` |
| 街区边界内缩 | 2 m | `historical-block-generator.ts:10` |
| 河走廊清空 | 河道半宽 + 4 = 22 m | `historical-block-generator.ts:40,69` |
| 桥头清空 | 桥心 13 m 内不出街区 | `historical-block-generator.ts:14,72` |
| 保底公园 | 3 块 | `historical-block-generator.ts:12,99-105` |
| 桥头商业半径 | 26 m | `street-config.ts:63`；`historical-block-generator.ts:146-170` |
| 中心商业核半径 | 42 m | `street-config.ts:64`；`historical-block-generator.ts:146-170` |

分区判定按优先级叠加（`historical-block-generator.ts:146-170`），先命中先返回：

1. 距任一桥头 < 26 m → `commercial`；
2. 临 `market-main` 或 `bridge-approach` → `commercial`；
3. 临 `riverside` → 70% `commercial`，其余继续；
4. 距城心 < 42 m → 45% 概率 `mixed`，其余继续；
5. 面积 > 900 m² → 12% `park`；
6. 临 `connector` → 30% `civic`；
7. 其余 → `residential`。

公园另有一轮保底：在"非商业且面积 ≥ 400 m²"的街区里取面积最大的 3 块改为 `park`（`historical-block-generator.ts:99-105`），所以实测恰好 3 块绿地公园，而不是概率的偶然结果。

地块沿临街面向内切条（`historical-parcel-generator.ts`）：

| 参数 | 值 | 来源 |
| --- | --- | --- |
| 最小条宽 `MIN_STRIP` | 5.6 m | `:9` |
| 最大条宽 `MAX_STRIP` | 8.4 m | `:10` |
| 条数 | `max(1, floor(临街长度 / 8.4))` | `:44` |
| 最小保留宽度 | 4.2 m（不足则丢弃） | `:49` |
| 退线 setback | 1.2 m | `:75` |
| 进深 | 贯穿整个街区 | `:75` 起切条逻辑 |

临街面的选择有明确优先级：`bridge-approach` 5 > `market-main` 4 > `riverside` 3 > `connector` 2 > `alley` 1（`historical-block-generator.ts:130-136`）。实测 35 个街区、71 个地块。

## 7. 建筑规模与配比

`ARCHETYPE_TARGET` 是生成配额（`historical-building-generator.ts:33-42`），实际落位还要经过主循环、补位（`:182-193`）与临街面筛选（`:218-222`），所以实测分布与配额不必逐项相等：

| 原型 | 配额 | 实测 | 层数 | 开间×进深（m） | 可用屋顶 |
| --- | --- | --- | --- | --- | --- |
| house 普通民居 | 22 | 24 | 1–2 | 7–11 × 7–10 | 人字坡 / 悬山 |
| storefront 临街商铺 | 18 | 20 | 1–2 | 6–10 × 7–11 | 人字坡 / 棚顶遮檐 |
| teahouse 茶坊 | 5 | 4 | 1–2 | 9–13 × 9–13 | 人字坡 / 悬山 |
| restaurant 酒楼 | 3 | 3 | 2–3 | 11–16 × 12–18 | 歇山 / 人字坡 |
| pharmacy 医馆药铺 | 4 | 3 | 1–2 | 7–10 × 8–11 | 人字坡 |
| workshop 手工作坊 | 5 | 4 | 1 | 8–12 × 8–13 | 棚顶遮檐 / 人字坡 |
| inn 客店脚店 | 2 | 2 | 2 | 12–17 × 13–19 | 人字坡 / 歇山 |
| warehouse 仓储货栈 | 3 | 2 | 1–2 | 12–18 × 10–15 | 人字坡 / 棚顶遮檐 |

合计 62 栋，平均 1.60 层；屋顶形式实测：人字坡 gable 24、悬山 overhang 18、棚顶遮檐 lean-to 17、歇山 hip 3。层高 3.0 m（`historical-building-generator.ts:140`），围护高度由层数直接乘出。

限制与补位：`MAX_HISTORICAL_BUILDINGS = 76`（`:44`），补位顺序为 house → storefront → workshop，补位上限定为 house 26 / storefront 22 / workshop 7，其余原型不补（`:182-193`）。落位最小临街面 5.2 m、可用临街面 6.2 m，开间与进深都不得小于 4.4 m（`:218-222`）。

商业面：36 家店铺，全部挂在 `storefrontEnabled` 的建筑上（`streetfront-generator.ts:27`）。按经营类目：酒 wine 3 / 茶 tea 3 / 客 inn 2 / 药 medicine 3 / 杂货 grocery 5 / 木作 workshop 4 / 布 cloth 5 / 食 food 6 / 香 incense 5。店铺不新增建筑，只是给既有临街建筑加牌匾、幌子与摊棚。

## 8. 桥头、河岸与视线

真正实现的三件事：

1. **桥头空场**：桥心 13 m 内不生成街区（`historical-block-generator.ts:14,72`），形成两块无建筑的桥头空地；空地上只有 4 根桥头表木（第 4 节）。
2. **桥头大街断面**：`bridge-approach` 的车行宽 11 m、人行道 2.4 m、临街进深 11 m（`street-config.ts:25`），是全场最宽断面，桥面本身也是这条街的一段。
3. **沿河带**：水面 + 两岸各 6 m 岸带构成 18 m 半宽走廊（`river-geometry.ts:52-54`）；15 处码头、6 条木船、芦苇与灌木都布置在这条带上（`river-bank-generator.ts:48-115`；`BOAT_BUDGET = 6`，`:9`）。

"视线通廊"在本阶段只是**取景事实**，不是规划控制：相机 C 机位会统计 `market-main`/`bridge-approach` 沿街店铺最多的那条街，并把镜头放低沿街看过去（`src/render/camera/CameraController.tsx:35-45,63-95`）。没有建筑限高、退线或遮挡剔除来保护任何一条视线。

## 9. 总平面示意

以下为**示意**，不是按比例测绘；括号内为实测坐标。

```text
                       北（−Z）
        x=−120                                      x=+120
z=−100   ┌──────────────────────────────────────────────┐
         │  connector 横街（−86）                        │
z=−86    ├──────────────────────────────────────────────┤
         │      connector（−62）                        │
z=−62    ├──────────────────────────────────────────────┤
         │            market-main（−36）                │
z=−36    ├──────────────────────────────────────────────┤
         │  竖街：−86  −48  −12  +26  +62  +94          │
z≈−8.5   ├════════ riverside 北岸（−8.55）═══════════════┤
         │   ～～～～ 汴河：宽 24，河心 z≈12.5–19.0 ～～～～   │
         │       虹桥 x=−12（跨度 28）  东便桥 x=+26      │
z≈+40    ├════════ riverside 南岸（+39.99）══════════════┤
z=+44    ├──────────────────────────────────────────────┤
         │      alley（+44）                            │
z=+70    ├──────────────────────────────────────────────┤
         │      connector（+70）                        │
z=+90    ├──────────────────────────────────────────────┤
         │      alley（+90）                            │
z=+100   └──────────────────────────────────────────────┘
                       南（+Z）
```

## 10. 本阶段未实现

以下内容在文献与图像里成立，但代码中没有对应实体，**不得**在汇报中写成已实现：

- 城墙、城门、瓮城、护城河；城框是开放的 240×200 m 矩形。
- 独立成面的桥头广场铺装、栏杆、牌楼；目前只有 13 m 空场 + 4 根桥头表木。
- 独立的沿河步道系统与亲水平台；岸带只有地形、码头、船、芦苇。
- 建筑限高/退线形成的视线通廊，以及任何"对景"规划控制。
- 夜市、灯笼、灯会、宵禁等时间制度；道具表里没有灯具（`props-config.ts:31-52`）。
- 瓦舍勾栏、寺院、宫城、官署等非市井建筑类型；8 类原型全部是民居/商业/仓储。
- 居民、车马交通与店铺经营模拟（属阶段 3）。

## 11. 验收口径

- 世界可确定性重建：同 seed 两次生成 JSON 完全一致（`tests/historical/bianjing-world.test.ts:47-52`）。
- 引用闭合：建筑↔地块↔街区↔店铺↔码头↔桥（同文件 54-82）。
- 空间合法：不落水、不出界、不压路，由历史测试与 `validateWorld` 共同覆盖（同文件 95-99）。
- 规模：20 个测试文件 / 146 个用例全绿；`npm run build` 通过，主包 1,067.45 kB（gzip 299.36 kB）。
- 视觉：1600×900 截图三机位（`D:\dsh-shots\final-little-town-001-A/B/C.png`），另有 `bianjing-002`/`bianjing-003` 两个 seed 的对照图。
