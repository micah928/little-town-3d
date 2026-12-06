# 北宋汴京视觉参考研究（工程落地版）

> 阶段 2.5 · 数据来源：`src/data/styles/northern-song/material-config.ts`、`architecture-config.ts`、`src/render/traditional-buildings/roof-geometry.ts`

## 1. 参考依据

### 1.1 张择端《清明上河图》

通常认为描绘北宋东京（汴京）的城市生活，现藏北京故宫博物院。对本工程最有价值的是**形与密度**：

- 空间序列：郊野 → 汴河 → 虹桥 → 街市 → 城门，说明"水—桥—市"是连续的公共空间，而不是三个独立景点。
- 木构虹桥：画中桥无水中桥墩、以木梁交错成拱，是本工程"编木拱 + 桥面抬升"的直接来源。
- 建筑混合度与市井道具：同一段街面上并置草顶、瓦顶、敞棚、楼店，屋顶与店面不是统一制式；摊、棚、车、船、货担、幌子沿街密集，商业活动溢出到路面。

它不能提供：实测尺寸、平面图、准确色值、统一透视。长卷是艺术选择，不是测绘记录；季节、视角和人物密度都经过作者组织。

### 1.2 孟元老《东京梦华录》

南宋人追忆北宋东京的城市笔记，对本工程最有价值的是**制度与业态**：

- 街市与行业的分工，酒楼有"正店"等级，庙会与节令有固定场所。
- 夜市、早市、瓦舍勾栏等时间与空间制度，解释"同一条街不同时辰是不同城市"。
- 店名、食物、器物的词汇，可作为命名与道具的语料库。

它不能提供：图像、精确位置与数量；追忆文本会有夸张与遗漏，不能当作统计年鉴。

**本工程的使用方式**：图提供"看起来像什么"，文提供"城里有什么"，代码只接受可计算的参数。**两者都没有直接给出的量，一律进第 4 节的假设表，不伪装成考据结论。** 李诫《营造法式》只作为宋构术语与等级背景（如"间广""出檐""斗拱"），本工程没有按材分°建模。

## 2. 色彩体系

### 2.1 材质色板

全部取自 `material-config.ts:23-36`；该文件第 2 行明确写着"艺术化复原参数，非考古实测色值"。

| Token | Hex | 语义 | 行 |
| --- | --- | --- | --- |
| `roofTile` | `#626B69` | 青灰瓦面 | 23 |
| `roofRidge` | `#4A5350` | 瓦脊、压边 | 24 |
| `timberDark` | `#76553B` | 深褐木构：柱、枋、斗拱 | 25 |
| `timberWarm` | `#A67D52` | 暖木：门窗、栏杆、家具 | 26 |
| `wallPlaster` | `#DED5C2` | 米白抹灰墙 | 27 |
| `wallBrick` | `#928B7D` | 灰砖墙 | 28 |
| `water` | `#718E91` | 汴河水面 | 29 |
| `groundEarth` | `#BFAE8C` | 夯土地面 | 30 |
| `bannerOchre` | `#9D634A` | 赭红幌子 | 31 |
| `foliage` | `#65785D` | 植物绿 | 32 |
| `stoneBank` | `#9A9488` | 石砌岸线 | 33 |
| `deckPlank` | `#8E6B47` | 桥面、码头木板 | 34 |
| `signboardWood` | `#5C4430` | 牌匾木底 | 35 |
| `canopyCloth` | `#C4B49A` | 棚布、遮檐布 | 36 |

场景层另有四个气氛色：

| 项 | 值 | 位置 |
| --- | --- | --- |
| 天空 | `#cfd9d4` | `src/render/scene/BianjingScene.tsx:18` |
| 主光天色 | `#dbe6dd` | `BianjingScene.tsx:40` |
| 地面反光色 | `#cfc3a8` | `BianjingScene.tsx:40` |
| 夯土路面（历史 tone） | `#8A7A5F` / `#AFA695` | `src/render/town/RoadRenderer.tsx:15` |

### 2.2 配色逻辑

三条：底色低饱和（瓦、墙、土、水都在灰绿—米黄区间，避免"古城 = 金黄"的影视惯性）；暖木承担温度（`timberWarm #A67D52` 是画面里最暖的大面积色，用于门窗与栏杆，而不是整栋刷木色）；赭红只给商业标识（`bannerOchre #9D634A` 只出现在幌子，`src/render/shopfronts/ShopfrontRenderer.tsx:29-49`，不用于墙、柱、屋顶），街市的"热闹"因此来自重复的小色块，而不是大面积高饱和。

## 3. 建筑语汇与层级

### 3.1 四种屋顶

代码把屋顶分成 `gable | overhang | hip | lean-to`（`roof-geometry.ts:3`），四种共用同一套参数化 builder（`roof-geometry.ts:21-74`）：

| 代码形式 | 中文标签 | 几何特征 | 主要原型 |
| --- | --- | --- | --- |
| `gable` | 人字坡 | 双坡、山墙垂直封头 | 全部 8 类（最基础形式） |
| `overhang` | 悬山 | 双坡 + 山面出挑 0.5 m | house、teahouse |
| `hip` | 歇山 | 四坡、正脊缩短到宽度的 16% | restaurant、inn |
| `lean-to` | 棚顶遮檐 | 单坡 | workshop、storefront、warehouse |

对应关系来自 `architecture-config.ts:37-78`。两点工程说明：

- "人字坡 / 悬山"在建筑史上不是并列分类，代码用 `gableOver` 区分（悬山多 0.5 m 出山，`roof-geometry.ts:28`），这是可视化分类，不是术语定义。
- 代码的 `hip` 渲染为"四坡 + 短正脊"（`roof-geometry.ts:31,67-69`），语义接近歇山，**不是庑殿**；中文标签也写"歇山"。

### 3.2 木构尺度

| 参数 | 值 | 含义 | 来源 |
| --- | --- | --- | --- |
| 开间 `columnSpacing` | 2.6–3.4 m | 柱距（间广） | `architecture-config.ts:83` |
| 柱径 `columnRadius` | 0.16 m | 檐柱半径 | `:84` |
| 梁高×厚 | 0.28 × 0.20 m | 额枋/梁 | `:85-86` |
| 出檐 `eavesDepth` | 0.9–1.5 m | 墙外挑檐 | `:88` |
| 屋面坡度 `roofPitch` | 0.42–0.58（rise/run） | 约 23°–30° | `:90` |
| 勾栏高 | 0.95 m | 二层栏杆 | `:91` |
| 店面开敞率 | 0.62 | 可开店面占开间比例 | `:92` |
| 层高 | 3.0 m | 单层结构高度 | `:93` |

渲染层的二次约束：台基厚 0.32 m、门高不超过 2.9 m、店面开间开到 70%（`src/render/traditional-buildings/TraditionalBuildingRenderer.tsx:78,82-83`）；二层才出现勾栏（`:130-138`）。

### 3.3 斗拱的边界

斗拱在北宋是结构与等级构件，不是可以贴满每栋房子的装饰。代码把它限制在两类原型：

```ts
/** Only the top tier of buildings gets bracket sets (斗拱). */
bracketArchetypes: ["restaurant", "inn"] as HistoricalArchetype[],
```

（`architecture-config.ts:94-95`）渲染层按原型判断，位置在 `bodyTop`（最高层檐下），普通民居、商铺、作坊、仓库一概没有（`TraditionalBuildingRenderer.tsx:140-147`）。这与"斗拱**不用于**普通民居商铺"的硬约束一致。

需要说明的是：这里的斗拱是简化方块叠出的"檐下托木"，不是按《营造法式》材分°做的真斗拱。它表达的是"这栋楼等级更高"，不承担结构计算。

### 3.4 店面、牌匾与幌子

- 店面只在 `storefrontEnabled` 为真的建筑上出现（`src/world/commerce/streetfront-generator.ts:27`）。
- 牌匾概率 0.9、竖幌概率 0.85（`commerce-config.ts:28-30`），幌子用 `bannerOchre`，牌匾用 `signboardWood`。
- 12 条店名是**仿真虚构**，文件头明确写着"not historical restorations"（`commerce-config.ts:1`）；它们负责可读性与重复控制，不作为史料。

## 4. 艺术化复原假设

| 假设 | 当前做法（证据） | 为什么这样选 | 若将来有考据应如何改 |
| --- | --- | --- | --- |
| 色板 | 14 个低饱和 hex（`material-config.ts:23-36`） | 屏幕可读、避免影视化高饱和；文件已声明非实测 | 按宋画与现存宋构测色替换，保留 token 名不动接口 |
| 街牙石 | 只有 market-main / bridge-approach 保留人行道石牙（`BianjingScene.tsx:28-33`、`RoadRenderer.tsx:47`） | 用路缘区分主街与巷道；夯土路面更接近图像 | 按考古报告区分石作/砖作/土路，把 `kerbWidth` 下放为每街属性 |
| 灯具缺席 | 历史道具表有 `lamp` 规则（`props-config.ts:35`）与灯柱几何（`prop-parts.ts:50-54`），但生成器从不放置；`lamp` 只在现代 `landscape.ts:85` 使用 | 本阶段是白天场景，没有夜景与发光系统，先留资产不布置 | 夜景阶段沿 market-main / bridge-approach 按 20–30 m 间距放灯柱，另做灯笼串与 `emissive` |
| 摊棚密度 | 每米店面 0.06 摊 × 街道摊棚密度（`commerce-config.ts:34`、`street-config.ts:20-26`），并保留 2.4 m 通行净宽（`commerce-config.ts:36`） | 保证可走、可看，不让摊把街堵死 | 用图像统计"每 10 m 摊数"，按街类替换密度，再校核净宽 |
| 屋顶贴图重复度 | UV 按 0.34 m × 1.05 m 排瓦（`roof-geometry.ts:42-43`），贴图是 64 px 程序化筒瓦（`src/render/traditional-buildings/tile-texture.ts:13-38`） | 单瓦尺度正确、贴图小、批量渲染便宜；代价是近距离能看出重复 | 加瓦当/滴水/脊饰，或换更大 atlas 并做交错搭接，优先改近景主街 |
| 汴河走向 | 单正弦，振幅 5 m、波长系数 0.55（`river-config.ts:25-26`；公式 `river-generator.ts:16-22`） | 平滑、确定，桥与沿河街可由公式推导 | 用实测汴河故道折线替换 33 点中心线，保留 `riverCenterAtX` 查询接口 |
| 桥的跨度 | 跨度 = 河宽 + 2 × 2 m 桥台内缩（`rainbow-bridge-generator.ts:5,27-31`） | 保证桥台落在岸上、水中无墩 | 按现存宋桥与《营造法式》校核拱矢比，不再只由河宽推出 |
| 店名 | 12 条虚构店名（`commerce-config.ts:11-24`） | 可读、可控重复，且不把虚构写成史料 | 从《东京梦华录》提取真实店名白名单，保留虚构条目作兜底 |
| 树种 | 单一 tree 几何，仅缩放 0.7–1.3（`props-config.ts:32`） | 单几何合批，性能优先 | 拆柳/槐/榆 2–3 种，按河岸、街道、公园分配 |

## 5. 反例清单：为什么拒绝明清/清宫符号

| 符号 | 为什么拒绝 | 本工程替代 |
| --- | --- | --- |
| 琉璃瓦（黄/绿釉） | 宋已用琉璃于高等级建筑，但民居商铺仍是青灰瓦；把釉色铺到街市会同时推错等级与时代 | 青灰筒瓦 `#626B69` + 瓦脊 `#4A5350`（`material-config.ts:23-24`） |
| 庑殿顶通用化 | 庑殿是最高等级屋顶，不可能铺满民居；把"四坡"当默认会让整城变成宫殿群 | 只保留四种形式（`architecture-config.ts:16`），实测歇山 3 栋，均落在 restaurant / inn 池内 |
| 红墙金饰 | 红墙、金钉、金匾是皇家/高等级官式语言，与市井木构、抹灰墙冲突 | 米白抹灰 `#DED5C2`、灰砖 `#928B7D`、深褐木 `#76553B`（`material-config.ts:25-28`） |
| 斗拱滥用 | 明清式"每栋檐下都有一排小斗拱"是装饰化误读；宋构斗拱有等级与结构意义 | 只给 restaurant / inn 的檐下（`architecture-config.ts:95`；`TraditionalBuildingRenderer.tsx:140-147`） |
| 飞檐翘角装饰化 | 宋画屋面以缓坡为主，夸张的角部起翘多属后期与影视强化；代码屋面是直线坡，没有起翘参数 | 双坡/四坡直屋面（`roof-geometry.ts:58-74`），坡度 0.42–0.58 |
| 石狮、华表、牌楼 | 属于官署/祠庙/皇家仪典，不是普通街市构件；本阶段也没有对应实体 | 桥头只用 4 根表木（立杆 3.2 m + 横木 1.85 m + 赭红幡，整体 scale 2.4；`prop-parts.ts:90-103`、`bianjing-generator.ts:101-121`） |

拒绝的共同理由只有三条：**时代错位**（把 17–19 世纪符号放进 11–12 世纪）、**等级错位**（把皇家/官式语言铺给民居）、**材料逻辑错位**（用釉、金、宫灯替代木、瓦、土）。这也是 `AGENTS.md`「历史真实性优先于影视化装饰」的执行口径。

## 6. 从参考到参数

| 参考观察 | 落地参数 | 证据 |
| --- | --- | --- |
| 屋面缓坡、出檐深 | `roofPitch 0.42–0.58`、`eavesDepth 0.9–1.5` | `architecture-config.ts:88,90` |
| 开间均匀、以间为模 | `columnSpacing 2.6–3.4`、按开间数排柱 | `:83`；`TraditionalBuildingRenderer.tsx:121-126` |
| 店面白天敞开 | `storefrontOpenRatio 0.62`，渲染开间 70%、门高 ≤2.9 | `:92`；`TraditionalBuildingRenderer.tsx:82-84` |
| 街市靠幌子与牌匾识别 | `bannerChance 0.85`、`boardChance 0.9` | `commerce-config.ts:28-30` |
| 摊棚溢出到路面 | `stallPerMetre 0.06` × 街道密度，保留 2.4 m 净宽 | `commerce-config.ts:34-36` |
| 虹桥无水中墩 | 跨度自适应、`piers = []` | `rainbow-bridge-generator.ts:27-31`；`tests/historical/rainbow-bridge.test.ts:23-28` |
| 同街并置多种建筑 | 8 原型配额 + 临街面筛选 | `historical-building-generator.ts:33-42,202-270` |

## 7. 参考边界

本阶段只做到"风貌与数据"：没有人群、没有店铺内部、没有昼夜与节令，也没有按建筑史逐构件校核。第 4 节的九条假设就是当前复原精度的边界；其中"灯具缺席""街牙石""屋顶贴图重复度"是最容易在下一次迭代被看见的三处。

若进入更严格的考据阶段，优先补三类材料：宋画中的街市段（取摊棚与店面的相对密度）、《营造法式》的材分与斗拱形制（替换当前简化托木）、以及开封汴河故道的考古与历史地理研究（替换单正弦河道）。在此之前，所有形制描述都应保留"艺术化复原"前缀。
