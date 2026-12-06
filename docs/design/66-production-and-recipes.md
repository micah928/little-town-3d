# 66 · 生产与配方（Production & Recipes）

> 模块位置：生产层把原料按配方变成成品——它把库存（原料）与库存（成品）连起来，是整条经济链里唯一「货变货」的地方，规模最小但决定了店铺能否自己供货。

## 1. 边界与职责

**做什么**

- 配方数据：`ProductionRecipe`（`src/simulation/economy/production/production-types.ts:9`）与 7 条数据（`src/data/economy/recipes.ts:7`）。
- 配方簿与校验：`RecipeBook`（`src/simulation/economy/production/recipe-manager.ts:8`）与 `recipeIssues`（`:50`）。
- 生产单：`ProductionOrder`（`production-types.ts:19`）与状态 `ProductionOrderStatus`（`:1`）。
- 开工、推进、取消、汇总：`ProductionEngine`（`src/simulation/economy/production/production-engine.ts:56`）的 `start`（`:67`）、`advance`（`:121`）、`cancel`（`:176`）、`summary`（`:205`）。

**不做什么**

- 不做多级 BOM：一条配方只做一层转换，产出不会再去喂另一张单（`recipe-manager.ts:73` 明确禁止产出与投入重叠）。
- 不做跨店代工：生产单绑定一家店（`production-types.ts:21`），原料必须在自己的库存里。
- 不定价、不记账：完成后的成品由市场报价（见 64 篇），钱在交易引擎里走（见 65 篇）。
- 不做工人技能、成品率、废品率。

**import 方向**

- `production/` 依赖 `inventory/`（预留原料、成品入库）与 `catalog/`（商品 id）；读取业态的开业与在岗状态由调用方（`economy-runtime.ts:528`）传入。
- 被 `economy-runtime.ts` 单向驱动；`production/` 不 import `market/`、`transactions/`、`demand/`。

### 数据流

1. `runProduction`（`src/simulation/economy/economy-runtime.ts:528`）每 30 分钟跑一次（`economy-runtime.ts:41`），先看店铺是否 `open`（`:531`）与是否有人（`:532`）；
2. 服务类配方直接跳过（`:538`），因为服务靠「现做量 99」报价（见 64 篇）；
3. 货架已满就跳过（`:543`），这是探针里生产单偏少的直接原因；
4. `start`（`production-engine.ts:67`）校验配方、店铺、数量、营业状态与工人，按配方预留原料（`:85`），失败即释放（`:87`），算出完成分钟（`:112`）；
5. `advance`（`:121`）到点后扣原料（`:134`）、累计消耗（`:140`）、服务类不入库（`:151`）、有形商品入库（`:152`）并算单位成本（`:155`）。

## 2. 数据结构

### 2.1 配方（`production-types.ts`）

`RecipeInput`（`:3`）：`goodsId`（:4）、`quantity`（:5）。

`ProductionRecipe`（`:9`）关键字段：

| 字段 | 行号 | 说明 |
| --- | --- | --- |
| `id` | :10 | 配方 id，如 `recipe-restaurant-meal` |
| `businessId` | :11 | 可选，绑定具体店铺；不填则由 `forBusiness` 运行期解析 |
| `outputGoodsId` | :12 | 产出商品 |
| `outputQuantity` | :13 | 每次产出的数量 |
| `inputGoods` | :14 | 投入清单（`RecipeInput[]`） |
| `productionMinutes` | :15 | 占用的模拟分钟 |
| `requiredWorkerRole` | :16 | 需要的工种，如 `cook` |

`ProductionOrder`（`:19`）：`id`（:20）、`businessId`（:21）、`recipeId`（:22）、`outputQuantity`（:23）、`status`（:24）、`createdAtMinute`（:25）、`startedAt`（:26）、`completedAt`（:27）、`inputCost`（:28）、`failureReason`（:29）。

`ProductionFailure`（`:32`）六种：`unknown-recipe | unknown-business | missing-inputs | no-worker | closed | invalid-quantity`；
`ProductionResult`（`:40`）是统一返回形状（`ok`/`value`/`reason`/`detail`）。

### 2.2 配方簿（`recipe-manager.ts`）

- `RecipeBook`（`:8`）：构造时校验（`:12`），任何不合格配方直接抛错。
- `get`（`:25`）按 id 取；`forOutput`（`:37`）按产出商品找；`forBusiness`（`:41`）给一家店列出可用配方。
- `recipeIssues`（`:50`）是纯函数校验，五条规则：产出数量必须为正（`:60`）、时长必须为正（`:63`）、必须有投入（`:64`）、同一投入不得重复出现（`:67`）、产出不得同时是投入（`:73`）。

### 2.3 七条配方（`src/data/economy/recipes.ts`）

| 配方 id | 起始行 | 产出数量 | 时长（分钟） |
| --- | --- | --- | --- |
| `recipe-restaurant-meal` | :9 | 6 | 40 |
| `recipe-teahouse-brew` | :22 | 12 | 20 |
| `recipe-inn-kitchen` | :33 | 3 | 50 |
| `recipe-tailor-garment` | :45 | 4 | 60 |
| `recipe-pharmacy-medicine` | :56 | 10 | 45 |
| `recipe-carpenter-wooden-ware` | :64 | 6 | 60 |
| `recipe-cartworkshop-cart-part` | :72 | 2 | 90 |

`restaurant-meal` 的完整形状可直接对照：产出 `meal` 6 份（`src/data/economy/recipes.ts:11`），投入米 3、猪肉 2、菜 2、油 1（`:13-16`），40 分钟（`:18`），需要 `cook`（`:19`）。

### 2.4 引擎方法（`production-engine.ts`）

| 方法 | 行号 | 关键判断 |
| --- | --- | --- |
| `start` | :67 | 未知配方（:69）、店铺不认此配方（:70）、数量非法（:71）、已打烊（:72）、无人（:75）、产出取整（:77）、预留原料（:85）、失败释放（:87）、完成分钟（:112） |
| `advance` | :121 | 到点扣料（:134）、累计消耗（:140）、服务不入库（:151）、入库（:152）、单位成本（:155） |
| `cancel` | :176 | 取消并释放预留 |
| `summary` | :205 | 汇总订单数与消耗 |
| `markFailed` | :209 | 统一失败落账 |

## 3. 决策与理由

1. **一条配方只做一层转换（`production-types.ts:9`）。**
   理由：`inputGoods → outputGoodsId` 的平铺结构让「这批货用了什么」一眼可见；多级 BOM 会把一周只有几十单的生产链变成依赖图，调试成本远超收益。
2. **产出不得同时是投入（`recipe-manager.ts:73`）。**
   理由：否则一次生产可以自我增殖，库存与货币的对账立刻失效。
3. **必须有投入、产出数量与时长为正（`:60`、`:63`、`:64`）。**
   理由：缺任一条，生产单就成了凭空造货的入口——这是本系统里唯一能「不花钱增加货物价值」的通道，必须从数据层堵死。
4. **开工即预留原料（`production-engine.ts:85`），失败立刻释放（`:87`）。**
   理由：与采购单共用库存预留机制（见 62 篇），回滚点只有一个；若改成完成时才扣料，两单可以抢同一批米。
5. **完成时间用绝对分钟（`:112`）。**
   理由：快进与跳时会一次跨过几百分钟，`advance`（`:121`）必须能用「完成分钟 ≤ 当前分钟」判断到点，tick 计数在跳时下会漏单。
6. **服务类完成不入库（`:151`）。**
   理由：服务没有批次、没有容量占用，入库会污染库存统计；它完成即成为可售的现做量（见 64 篇的 99）。
7. **单位成本取 `max(1, round(...))`（`:155`）。**
   理由：整数文与「价格不得为 0」是两个硬约束；原料极便宜时成本会被算成 0，成品随后按 1 文出售，等于免费。
8. **服务类配方在运行时被跳过（`economy-runtime.ts:538`）。**
   理由：服务的供给是「随时可做」，不需要排队占用产能；把它排进生产队列只会让酒楼在有人吃饭时无法接单。
9. **订单只完成一次（`advance` 依 `status` 分支，`:121`）。**
   理由：重复完成会重复扣料、重复入库，是最容易在重构中引入的资损路径。

> 七条配方的产出数量（2–12）、时长（20–90 分钟）与原料配比全部是**模拟参数，非史料数值**；数据文件自己的注释也写明这些数值是为了「让作坊或厨房在一个班次里看起来一直在忙」（`src/data/economy/recipes.ts:3-5`）。

## 4. 实测

- 七天探针生产完成 29 单、194 件、消耗原料 99 单位。
- 与另外两条进货通道相比规模很小：同期采购单收货 2,851 件（268 单）、外来货源 3,402 件（228 单）。
- 生产偏少的直接原因不是缺原料，而是货架已满就跳过（`src/simulation/economy/economy-runtime.ts:543`）：期末库存 4,887 件，多数店铺长期处于「不缺货」状态。
- 质量门槛：`tests/economy` 27 个测试文件 / 150 个用例全绿，`npx tsc -b` 0 错误（本简报写作时状态）。

## 5. 已知限制

- **货架一满就停产。** 一周只有 29 单，生产在整条链里几乎不生效；这是 `economy-runtime.ts:543` 的容量判断，不是配方或工人不足。
- **配方覆盖窄。** 只有 7 条配方，杂货铺、食店、香铺、货栈没有自制能力，全靠采购。
- **配方不绑定店铺。** `businessId`（`production-types.ts:11`）可选，数据文件里多数配方没有给出，绑定由 `forBusiness`（`recipe-manager.ts:41`）在运行期解析——同一配方可能被多家店共用。
- **没有工人占用与产能上限。** 只要 `no-worker` 校验通过（`:75`），一家店可以连续开单，产能在模型里是无限的。
- **没有废品率、没有设备折旧、没有能源成本。** 生产成本只有原料与时间（`inputCost`，`production-types.ts:28`）。

