# 64 · 市场与报价（Market & Product Offers）

> 模块位置：市场层把库存成本翻译成「今天、这家店、这件货卖多少钱、还能卖多少」，是交易引擎唯一的报价来源，也是补货与购物意图共同的输入。

## 1. 边界与职责

**做什么**

- 定义价格规则 `PriceRules`（`src/simulation/economy/market/price-manager.ts:5`）与默认值 `DEFAULT_PRICE_RULES`（`:15`）。
- 三段式定价：`markupFor`（`:53`）、`adjustFor`（`:58`）、`priceFor`（`:65`）。
- 批发价：`wholesalePriceFor`（`:73`），供供应商注册表报价（见 67 篇）。
- 库存状态：`stockState`（`:78`）四态。
- 报价对象 `ProductOffer`（`src/simulation/economy/market/market-types.ts:5`）与面板行 `MarketPriceRow`（`:17`）。
- 生成与挑选：`buildOffer`（`src/simulation/economy/market/product-offers.ts:22`）、`buildOffers`（`:52`）、`cheapestOffer`（`:70`）。

**不做什么**

- 不写库存：`buildOffer` 只读 `availableOf`（见 62 篇）。
- 不转账、不成交：钱货两清在 `transactions/`（见 65 篇）。
- 不生成需求：居民要买什么在 `demand/household-needs.ts:16`（见 68 篇）。
- 不调价到市场均衡：价格只反映本店成本与本店库存，没有跨店竞争或集市均价。

**import 方向**

- `market/` 依赖 `inventory/`（读可用量与均价）与 `catalog/`（单位、名称）。
- 被 `demand/shopping-system.ts`（挑店与结算）、`procurement/supplier-registry.ts`（供应商报价）与 `economy-runtime.ts`（每 5 分钟刷新 offers）单向引用；`market/` 不 import 它们。

### 数据流

1. `economy-runtime.ts` 每 5 分钟（`src/simulation/economy/economy-runtime.ts:38`）刷新一次营业状态与报价（`refreshStates`，`:495`）；
2. 对每个业态的每个 `productIds` 调 `buildOffer`（`src/simulation/economy/market/product-offers.ts:22`）；
3. `buildOffer` 读库存状态 `stockState`（`price-manager.ts:78`）→ 取加成 `markupFor`（`:53`）→ 算调节 `adjustFor`（`:58`）→ 出价 `priceFor`（`:65`）；
4. 报价以 `offer:<businessId>:<goodsId>` 为 id 发布（`product-offers.ts:18`），消费者与 UI 都靠它定位；
5. 补货与外来货源用 `cheapestOffer`（`:70`）与 `wholesalePriceFor`（`price-manager.ts:73`）算成本。

## 2. 数据结构

### 2.1 价格规则 `PriceRules`（`price-manager.ts:5`）与默认值（`:15`）

| 字段 | 行号 | 含义 |
| --- | --- | --- |
| `markupByTrade` | :16-29 | 每个业态一个加成系数 |
| `defaultMarkup` | :30 | 兜底加成 1.35 |
| `scarcity` | :31 | 缺货时的调节幅度 |
| `maxAdjust` | :32 | 调节上限 0.15（±15%） |

`stockState`（`:78`）把「可用量 / 目标量」折成四态：`abundant | normal | low | out_of_stock`；
阈值 0.6（`:82`）与 0.25（`:83`）是模拟参数。

`priceFor`（`:65`）的实现是 `max(1, round(cost × markup × adjust))`（`:70`）：

- `max(1, …)` 保证不会出现 0 文商品；
- `round` 保证全系统只有整数文（与 `finance/account-types.ts:3` 的整数货币一致）；
- `adjustFor`（`:58`）在 `:60-62` 把结果夹在 ±15% 内。

### 2.2 报价 `ProductOffer`（`market-types.ts:5`）

| 字段 | 行号 | 说明 |
| --- | --- | --- |
| `id` | :6 | `offer:<businessId>:<goodsId>`，稳定且可反解 |
| `businessId` / `goodsId` | :7 / :8 | 谁卖、卖什么 |
| `unitPrice` | :10 | 整数文单价 |
| `availableQuantity` | :11 | 可售量（实存减预留，服务类为现做量 99） |
| `minimumPurchaseQuantity` | :12 | 起售量 |
| `active` | :13 | 当期是否在售（打烊即置假） |

### 2.3 面板行 `MarketPriceRow`（`market-types.ts:17`）

`goodsId`（:18）、`name`（:19）、`category`（:20）、`unit`（:21）、`lowestPrice`（:22）、`highestPrice`（:23）、`totalStock`（:24）、`state`（:25）、`demandScore`（:26）。
这一行是全城视角的聚合：同一件商品在所有店的最高最低价与总库存，面板与 UI 图表都读它。

### 2.4 生成与挑选（`product-offers.ts`）

- `MADE_TO_ORDER_QUANTITY = 99`（`:7`）：服务类没有库存，用固定现做量表示「随时可做」。
- `offerId`（`:18`）：拼 id 的唯一位置。
- `buildOffer`（`:22`）：库存为 0 且不能现做时返回 `null`（`:32`），成本取自 `costBasis`（`:34`），可售量见 `:46`。
- `buildOffers`（`:52`）：按业态批量生成，跳过返回 `null` 的项。
- `cheapestOffer`（`:70`）：在候选里取最低价，供补货与购物挑店复用。

## 3. 决策与理由

1. **成本加成三段相乘（`price-manager.ts:65`）。**
   理由：成本（随批次变）、业态加成（随行业变）、缺货调节（随库存变）是三个独立原因；相乘后任何一个变化都能单独定位，排查「为什么今天贵了」只需看一段。
2. **调节幅度夹在 ±15%（`:60-62`，上限在 `:32`）。**
   理由：缺货时价格必须能动，但无上限会造成「越缺越贵、越贵越买不起、更缺」的正反馈；夹住后价格最多偏离成本加成 15%。
3. **库存只分四态、两个阈值（`:82-83`）。**
   理由：`abundant/normal/low/out_of_stock` 足够驱动调价与面板；再细分会让价格随个位数库存抖动，同一件货一天内反复变速。
4. **服务类用固定现做量 99（`product-offers.ts:7`）。**
   理由：服务没有批次也没有容量，若用 `Infinity` 会污染整数运算与 UI 显示；99 是一个足够大又不会溢出的常量，且与「一桌最多几客」的数量级相容。
5. **库存为 0 且不能现做就不发布报价（`:32`）。**
   理由：发布一个必然失败的报价，会让购物系统把需求派到这家店再在结算时失败（探针里失败的 301 笔交易多属此类：挑店时价格/库存刚变）。
6. **`offerId` 由业态与商品拼成（`:18`）。**
   理由：购物意图（`demand-types.ts:14`）与交易流水都要指向具体报价；可反解的 id 让日志不必再查表。
7. **`defaultMarkup` 兜底 1.35（`:30`）。**
   理由：新增业态忘了配加成时仍能出价。价格系统抛错的代价（整城停卖）远高于用缺省值。
8. **`wholesalePriceFor` 与 `priceFor` 分开（`:73` / `:65`）。**
   理由：批发与零售面对的成本结构不同——批发走量、接近成本，零售承担店面与人力；混用一个函数会让货栈的报价被零售加成抬到没人买。
9. **`MarketPriceRow` 只给聚合值（`market-types.ts:17`）。**
   理由：面板每帧都可能读它，逐店明细会让一次渲染遍历几十个报价；聚合到商品一级（最低/最高/总库存）既够用又便宜。

> 本节的 markup 取值（1.12–1.9）、默认加成 1.35、±15% 调节上限、0.6/0.25 库存阈值与现做量 99 全部是**模拟参数，非史料数值**；宋代实际物价与本文数值无关。

10. **批发报价与零售报价分别缓存（`refreshStates`，`src/simulation/economy/economy-runtime.ts:511`）。**
    理由：报价每 5 分钟重算一次，而不是每次被读时现算——一次刷新 38 家店的所有商品，远便宜于 1,842 张需求单各自重算。报价因此有最多 5 分钟的滞后，这也是挑店成功、结算失败的一部分来源（见 65 篇）。

## 4. 实测

- 成交价格实际落在人均客单 42 文的水平：七天完成 1,417 笔、售出 2,503 件、营业额 59,122 文。
- 分业态周营业额（报价体系的直接结果）：食店 44,077（5 家）、茶坊 2,472（4）、布庄 4,071（5）、药铺 2,515（3）、杂货铺 1,090（5）、酒楼 4,427（3）、香铺 470（5）、木作 0（3）、客店 0（2）、车作 0（1）、货栈 0（2）。
- 期末库存 4,887 件、账面价值 133,523 文——报价的成本基准来自这批库存的均价。
- 单日探针里销售首笔出现在 12:00 之后，与「09:00 开店、上午备货」的节奏一致。
- 服务类（`meal` / `tea-service` / `lodging`）只结算钱、不入家庭库存（`shopping-system.ts:250`、`:264`），酒楼与茶坊的营业额因此是真实成交额：酒楼 4,427 文、茶坊 2,472 文。
- 布料需求改为每天 22% 概率、每 7 天保底一次（`household-needs.ts:33`），布庄一周 4,071 文，不再把客流压在唯一的补布日。
- 质量门槛：`tests/economy` 27 个测试文件 / 150 个用例全绿，`npx tsc -b` 0 错误（本简报写作时状态）。

## 5. 已知限制

- **价格不跨店传导。** 每家店只按自己的成本加成定价，不会因为隔壁便宜而降；`cheapestOffer`（`:70`）只影响「去哪买」，不影响「卖多少」。
- **没有通胀与货币供给变化。** 货币总量恒为 500,000 文，价格因此只反映库存与成本，不反映货币面。
- **服务类报价与产能脱钩。** 现做量固定 99，即使酒楼只有一名厨师也照样发布 99 份。
- **markup 两处声明。** `src/data/economy/business-presets.ts:13` 与 `src/simulation/economy/market/price-manager.ts:16-29` 各自维护一份业态加成，改价需同步。
- **`demandScore`（`market-types.ts:26`）不参与定价。** 它是面板指标，价格调节只看库存状态。
- **没有促销、折扣、季节价。** 三种手段都会让价格脱离「成本 × 加成 × 库存」的可解释性，本阶段未做。
- **报价有最长 5 分钟滞后。** 刷新间隔来自 `src/simulation/economy/economy-runtime.ts:38`，期间库存变化不会反映到 `availableQuantity`（`market-types.ts:11`）。

