# 商业与街市道具

> 阶段 2.5 · 数据来源：`src/data/styles/northern-song/commerce-config.ts`、`props-config.ts`、`street-config.ts`、`src/world/commerce/streetfront-generator.ts`、`src/world/historical-props/street-prop-generator.ts`

商业层负责两件事：给有铺面的建筑挂上"身份"（类目、牌匾、幌子、摊棚），再往街面与河岸填满可数的物件。两者都只产出数据，不含任何 three 对象。

## 1. 两条生成线

| 生成器 | 入口 | 随机命名空间 | 产出 |
|--------|------|--------------|------|
| 店铺 | `generateStorefronts(config, buildings, network)`（`src/world/commerce/streetfront-generator.ts:13-122`） | `:northern-song:commerce`（`:18`） | `shops` + 一批 `cprop-*` 道具 |
| 街道道具 | `generateHistoricalProps(config, network, blocks, river)`（`src/world/historical-props/street-prop-generator.ts:12-108`） | `:northern-song:props`（`:18`） | `props` |
| 河岸 | `river-bank-generator`（同目录上游） | 独立流 | 码头、船、货堆、缆桩、芦苇 |

总装在 `src/world/historical-generation/bianjing-generator.ts:64` 把三处道具汇成一个数组。三条独立的随机流意味着调店铺密度不会把树挪位置。

## 2. 店铺

### 2.1 谁能开铺

只有 `historical.facade.storefrontEnabled` 为真的建筑才进店铺循环（`streetfront-generator.ts:27`）。这个布尔来自原型的 `storefront` 槽（`architecture-config.ts:37-78`）：民居与货栈没有，其余六类都有。实测 62 栋里 36 栋有铺面，正好是 62 − 24 民居 − 2 货栈。

### 2.2 店招池与"同原型不重名"

`SIGNAGE_ENTRIES` 是 12 条固定词条（`commerce-config.ts:11-24`），每条给 `mark`（幌子上的单字）、`board`（横匾文字）、`archetypes`（可用原型）、`kind`（经营类目）：

| mark | board | 可用原型 | kind |
|------|-------|----------|------|
| 酒 | 孙家酒楼 | restaurant | wine |
| 酒 | 汴河酒肆 | restaurant, teahouse | wine |
| 茶 | 同春茶坊 | teahouse, restaurant | tea |
| 茶 | 临水茶坊 | teahouse | tea |
| 药 | 济安药铺 | pharmacy | medicine |
| 布 | 兴记布庄 | storefront | cloth |
| 香 | 永乐香铺 | storefront | incense |
| 客 | 汴京客店 | inn | inn |
| 食 | 张家食店 | storefront, teahouse | food |
| 杂 | 王家杂货 | storefront | grocery |
| 车 | 李记车作 | workshop | workshop |
| 木 | 赵家木作 | workshop | workshop |

`pickSignage`（`:124-132`）三步走：先按原型过滤出候选池（`:125`）；若池空则退回全表（`:126`）；再剔除 `usedBoards` 里已用过的匾（`:127`）——全用完了才允许重复（`:128`）。因为候选池很小（`storefront` 只有 4 条），36 家店必然出现同名匾：`王家杂货` 会反复出现。这是刻意的取舍——宋代的市招本来就是"姓氏 + 行当"的复姓式命名，词条池比随机拼词更像实物。

源码注释明确写着：这些名字是**模拟虚构**，不是历史考证（`commerce-config.ts:1`）。

### 2.3 牌匾与幌子

```
signboardOn = rng() < COMMERCE_CONFIG.boardChance   // 0.9
bannerOn    = rng() < COMMERCE_CONFIG.bannerChance  // 0.85
```

（`streetfront-generator.ts:43-44`，值在 `commerce-config.ts:28-30`。）牌匾挂在门洞上方、沿建筑朝向外移 0.45 m、高度 `height - 0.35`（`:58`）；幌子是挑杆加布，横移 `halfWidth - 0.7`、抬高到 `height + 1.1`（`:62-64`）。按两个概率推算，36 家应得约 32 块匾、31 面幌子，实际数量随 seed 浮动。

> 与任务书的偏差：任务书写 `boardChance 0.85`，代码是 **0.9**（`commerce-config.ts:30`）。本文以代码为准。

### 2.4 摊棚数量

```
rolled = width * COMMERCE_CONFIG.stallPerMetre * stallDensity * (0.7 + rng() * 0.7)
stallCount = stallDensity >= 0.5
  ? min(3, max(1, round(rolled)))
  : min(2, round(rolled))
```

（`streetfront-generator.ts:39-41`；`stallPerMetre = 0.06`、`walkwayClearance = 2.4` 见 `commerce-config.ts:34-36`。）`stallDensity` 来自临街路段的等级（`:38`），路段查不到时退 0.3。

分档保底是这段代码的关键：热门街（`stallDensity >= 0.5`）至少 1 个、至多 3 个摊；冷巷（< 0.5）允许 0 个、至多 2 个。所以"桥头大街"不会出现光板铺面，"生活巷道"也不会被摊子堵死。

| 街道等级 | width | stallDensity | 走哪个分支 |
|----------|-------|--------------|------------|
| `bridge-approach` 桥头大街 | 11 | 0.95 | 保底 1–3 |
| `market-main` 商业主街 | 10 | 0.7 | 保底 1–3 |
| `riverside` 沿河街 | 4.8 | 0.5 | 保底 1–3 |
| `connector` 次级街巷 | 6 | 0.25 | 0–2 |
| `alley` 生活巷道 | 4 | 0.1 | 0–2 |

（`src/data/styles/northern-song/street-config.ts:20-26`。）实测 36 家店共摊开 27 个摊棚，与 `awning-stall 27` 一一对应。

摊位沿铺面横向以 2.1 m 间距排开（`:72`），沿法向外移到 `walkwayClearance * 0.55 + 0.9 = 2.22 m`（`:73`）——正好把 2.4 m 的人行净空留在内侧。每个摊有 55% 概率再带一件 `table` 或 `basket`（`:87-100`）。

### 2.5 门前货物

药铺与杂货两家门口放 2 件，其余 1 件（`:104`），物件是 `jar` 或 `crate` 各半（`:108`）。位置贴着铺面一端（`-halfWidth + 0.9` 起，`:110`），不挡门洞。

### 2.6 36 家店的类目分布

| kind | 家数 | 来自哪些原型的词条 |
|------|------|--------------------|
| `food` 食 | 6 | storefront / teahouse |
| `grocery` 杂货 | 5 | storefront |
| `cloth` 布 | 5 | storefront |
| `incense` 香 | 5 | storefront |
| `workshop` 木作 | 4 | workshop |
| `wine` 酒 | 3 | restaurant / teahouse |
| `tea` 茶 | 3 | teahouse / restaurant |
| `medicine` 药 | 3 | pharmacy |
| `inn` 客 | 2 | inn |

实测总数 36。以 `storefront` 为主的四个词条（杂 5、布 5、香 5、食 6）共承载 21 家店，这不是比例失衡，而是 20 栋临街商铺本来就只能在这四条里挑。

## 3. 街市道具

### 3.1 20 个 kind，16 个会出现在世界里

`HistoricalPropKind` 共 20 个（`props-config.ts:1-21`），规则表 `HISTORICAL_PROP_RULES`（`:31-52`）给每个 kind 四个字段：`category`、`clearance`（占地净空）、`scale` 区间、`placement`。下表把规则表和实测分布并在一起：

| kind | category | clearance | scale | placement | 实测 | 主要来源 |
|------|----------|-----------|-------|-----------|------|----------|
| `tree` | plant | 1.2 | 0.7–1.3 | park | 97 | 街道沿线 + 公园块 + 河岸带 |
| `reed` | plant | 0.4 | 0.5–0.9 | bank | 47 | 河岸芦苇带 |
| `bush` | plant | 0.6 | 0.6–1.1 | park | 35 | 街道沿线 12% 概率 + 河岸带 |
| `crate` | cargo | 0.7 | 0.8–1.2 | dock | 33 | 门前货物 + 码头货堆 |
| `awning-stall` | market | 1.4 | 1 | shopfront | 27 | 店铺摊位（与 `stallCount` 合计相等） |
| `jar` | cargo | 0.45 | 0.8–1.1 | shopfront | 23 | 门前货物 |
| `plank` | dock | 0.4 | 1 | dock | 15 | 每处码头一块跳板 |
| `mooring-post` | dock | 0.4 | 1 | dock | 15 | 每处码头一根缆桩 |
| `basket` | cargo | 0.5 | 0.8–1.1 | shopfront | 14 | 摊位附加物 |
| `cart` | transport | 1.6 | 1 | road-edge | 13 | 主街与桥头大街的车 |
| `wheelbarrow` | transport | 1.0 | 1 | road-edge | 13 | 同上，60% 概率为独轮车 |
| `signpost` | street | 0.4 | 1 | road-edge | 12 | 交叉口路牌 + 桥头表木 4 根（scale 2.4） |
| `barrel` | cargo | 0.5 | 0.9–1.1 | dock | 7 | 码头货堆 |
| `table` | market | 0.8 | 1 | shopfront | 6 | 摊位附加物 |
| `boat` | dock | 3.0 | 1 | dock | 6 | 泊船（上限 6） |
| `bench` | street | 0.6 | 1 | road-edge | 3 | 每个公园块 1 条 |

合计 366 件；数量随 seed 与密度变，量级由下面的规则决定。表里没有的四个 kind——`lamp`（street/0.4/road-edge）、`counter`（shop/0.6/shopfront）、`shelf`（shop/0.5/shopfront）、`awning`（shop/1.6/shopfront）——有规则、有几何（`prop-parts.ts`）、有测试，但没有生成器写它们：属于"预留未落地"，不要当成街景的一部分。

### 3.2 街道沿线

主循环逐条道路段走（`street-prop-generator.ts:42-82`）：长度 < 6 m 的段直接跳过（`:49`），否则从 `d = 6` 起、每 **13 m** 种一棵树，是否种由 `NORTHERN_SONG_STREETS[cls].treeDensity` 决定（`:55`），左右两侧各自掷一次（`:58`），偏移量是 `width / 2 + 1.05`——1.05 m 就是行道树与人行道边缘的距离。同一处有 12% 概率改种灌木（`:60`）。

`market-main` 与 `bridge-approach` 两种街道额外跑一趟车轮车循环（`:68-79`）：从 `d = 9` 起每 **17 m** 一辆，偏移 `width / 2 + 2.3`（更靠外，不挡车辙），60% 是 `wheelbarrow`、40% 是 `cart`。

交叉口立牌：以交点为中心、半径 2.6 m 内 35% 概率生成 `signpost`（`:84-89`）。

### 3.3 公园与河岸

公园块里树的数量是 `min(6, max(2, round(area / 260)))`（`:94`）——小公园至少 2 棵，再大也不超过 6 棵，避免绿地变成树林；每块再固定 1 条长椅（`:104`）。本世界 3 个公园块，所以 `bench` 恰好 3。

河岸是另一条线（`src/world/river/river-bank-generator.ts`）：

- 码头沿两岸每 26 m 一处（`:51`），18% 的站点留空当自然缺口；类型按 0.45 / 0.7 两档切成 `cargo` / `passenger` / `small-pier`（`:54`）。本世界实测 15 处；
- 每处码头一块跳板（`:73`）一根缆桩（`:99`），所以 `plank` 与 `mooring-post` 都是 15；
- 靠泊的船数 = `min(码头规则里的 boats, BOAT_BUDGET - 已用)`（`:77-84`），`BOAT_BUDGET = 6`（`:9`）是全局硬上限——汴河上永远不会有第 7 条船；
- 芦苇带每岸 46 次尝试（`:103-115`），55% 芦苇、25% 灌木、其余树。

## 4. 合法性是数据层不变量

道具生成器每放一件都要过 `isDry(x, z)`（`street-prop-generator.ts:24-28`）：出界返回 false；`riverDistance < river.width / 2 + 1.2` 也返回 false。所有 `add` 都先过这道闸（`:30-40`），落水的物件根本进不了世界数据。

这不是渲染层的补救措施——渲染层拿不到"这是不是水里"的信息，它只画 `props` 数组里的东西。同样的不变量还有：

- 建筑不压路（`placeOnFrontage` 用临街面而不是中心点定位）；
- 街区不碰河（`historical-block-generator.ts:69`，净空 = `riverHalfCorridor(river) + 4`）；
- 桥不落桥墩在水中（`bridge-validation.ts:26`）。

这些都由 `tests/historical/*` 的 81 个用例守着（总 20 文件 / 146 用例全绿），而不是靠人眼看截图。

## 5. 渲染分工

### 5.1 道具：每个几何拆件一个 InstancedMesh

`HistoricalPropRenderer`（`src/render/historical-props/HistoricalPropRenderer.tsx`）先把 366 件按 `kind` 分组（`:19-25`），再把每种 kind 的几何拆件（`prop-parts.ts`，每 kind 1–5 件）各建一个 `InstancedMesh`（`:33-57`）。合起来是 **31 个 instanced draw call** 画 366 件——16 个落地 kind 的拆件数相加，其中树拆 5 件（树干 + 4 个错位叶团，半径 0.62–1.25、y 2.9–3.72）、表木拆 4 件，平均每个 draw call 承载十几件。

细节：`frustumCulled = false`（`:44`），因为实例的包围球不会被自动重算，关掉剔除比让整批突然消失安全；材质 `roughness 0.9`（`:36-40`），与建筑的 0.85–0.95 同档；`boat` 的基座下沉 0.32 m、`plank` 下沉 0.1 m（`:12-16`），把船身压进水面、跳板贴住岸沿。

27 个摊棚就是 27 个 `awning-stall` 实例，和树、筐共用一个渲染器，没有单独的"摊位渲染器"。

### 5.2 店铺：只画店招与幌子

`ShopfrontRenderer`（`src/render/shopfronts/ShopfrontRenderer.tsx`）只做两件事：牌匾（三个盒子拼出板面与边框，`:29-39`，宽度 `max(1.2, min(2.6, frontageWidth * 0.42))`，`:35`）与幌子（挑杆 + 布，`:41-49`）。摊位、桌子、筐子一概不碰。

理由是**避免双份**：摊位已经是 `props` 里的 `awning-stall`，如果店铺渲染器再画一遍，同一个位置会有两层几何互相 Z-fighting，而且两套随机数会漂移。所以职责切得很硬——`ShopfrontRenderer` 画"招牌与旗"，`HistoricalPropRenderer` 画"地面上的东西"。

## 6. 未实现与偏差

- **`canopyChance` 是死配置**。`commerce-config.ts:32` 定义了 0.55，但 `src/` 里没有任何代码读它（`grep canopyChance` 只有定义处）。当前摊位的遮阳顶由 `awning-stall` 几何自带，不是这个概率控制的。
- **`lamp` / `counter` / `shelf` / `awning` 四种道具未落地**（见 3.1）。
- **人群缺席**。街道上没有任何行人、摊贩、船工；"热闹"完全靠店铺密度、摊棚、车轮车与招牌的字面信息传达。
- **摊贩个体、炊烟、灯笼、叫卖、市声** 都没有实现，属于阶段 3+ 的居民与行为系统。
- 店招文字是贴图/几何色块级别的示意，没有逐字排版，也没有匾额书法。

形制取舍要标注：`SIGNAGE_ENTRIES` 的匾额文字是**模拟虚构**，不是从《东京梦华录》抄的店名；摊棚的 2.1 m 间距、2.22 m 外移量都是为了让 1600×900 截图里街道读起来"有人气"而定的工程值，属于艺术化复原假设。
