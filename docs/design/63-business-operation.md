# 63 · 商业主体与营业（Business Operation）

> 模块位置：商业主体层把静态建筑变成「会开门、会进货、会算账」的经营单位——它是库存、账户、商品三者第一次绑到一起的地方，也是后面报价、交易、补货共同的对象。

## 1. 边界与职责

**做什么**

- 定义 12 种业态 `TradeKind`（`src/simulation/economy/business/business-types.ts:5`）与经营主体 `EconomyBusiness`（`:48`）。
- 把阶段 3 的 `Business` 与店招映射成业态：`tradeForBusiness`（`src/simulation/economy/business/business-generator.ts:35`）。
- 建库存、开账户、转开业本钱、开店铺货：`buildEconomyBusinesses`（`:56`）与 `stockOpeningShelves`（`:120`）。
- 判定营业状态：`resolveOperatingState`（`src/simulation/economy/business/business-operations.ts:20`），批量刷新在 `updateOperatingStates`（`:31`）。
- 提供营业时间与在岗判定的纯函数：`timeStateFor`（`src/simulation/economy/business/business-hours.ts:7`）、`staffOnDuty`（`src/simulation/economy/business/business-staff.ts:8`）。

**不做什么**

- 不定价：业态只给加成系数（`src/data/economy/business-presets.ts:13`），价格由 `market/price-manager.ts:65` 现算（见 64 篇）。
- 不成交：买卖走 `transactions/transaction-engine.ts:37`（见 65 篇）。
- 不决定买多少：安全库存比较在 `procurement/restock-planner.ts:11`（见 67 篇）。
- 不改阶段 3 的 `Business` 结构。`EconomyBusiness` 的注释写明了理由：阶段 3 的 `Business` 保持不动，既有快照继续可用（`src/simulation/economy/business/business-types.ts:44-47`）。

**import 方向**

- `business/` 依赖 `finance/`（开账户、转账）、`inventory/`（建库存、铺货）、`catalog/`（商品 id）与阶段 3 的 `Business` 类型。
- 被 `economy-runtime.ts` 装配并调用；`business/` 不 import `market/`、`procurement/`、`transactions/`——业态不知道自己的商品最终卖给了谁。

### 数据流

1. 阶段 3 的 `Business` + `town.shops` 招牌 → `tradeForBusiness`（`src/simulation/economy/business/business-generator.ts:35`）得到业态；
2. 用业态取预设：`tradePreset`（`src/data/economy/business-presets.ts:269`）拿到 markup、capital、商品表与补货规则；
3. `buildEconomyBusinesses`（`business-generator.ts:56`）建库存（`:68`）、开账户（`:75`）、从店主账户转本钱（`:79`）；
4. `stockOpeningShelves`（`:120`）按 `initialStockFactor`（`src/simulation/economy/economy-runtime.ts:160`）开店铺货，钱货同步（`:144`、`:154`），失败退款（`:162`）；
5. 运行时每 5 分钟（`economy-runtime.ts:38`）调 `updateOperatingStates`（`business-operations.ts:31`）刷新六态，并把变化写进事件流。

## 2. 数据结构

### 2.1 业态 `TradeKind`（`src/simulation/economy/business/business-types.ts:5`）

12 种：`restaurant | teahouse | inn | cloth-shop | pharmacy | grocery | food-shop | incense-shop | wine-shop | carpenter | cart-workshop | warehouse`。
常量数组 `TRADE_KINDS`（`:19`）供运行期遍历，`isTradeKind`（`:72`）做类型守卫。

### 2.2 经营主体 `EconomyBusiness`（`:48`）

| 字段 | 行号 | 说明 |
| --- | --- | --- |
| `id` / `buildingId` | :49 / :50 | 与阶段 3 的 business 一对一 |
| `type` / `trade` | :52 / :53 | 阶段 3 的 7 类 + 经济层的 12 业态 |
| `ownerResidentIds` / `staffResidentIds` | :54 / :55 | 店主家庭（分红对象）与雇员（在岗判定） |
| `openingHours` | :56 | 直接复用阶段 3 的营业时间 |
| `capacity` | :57 | 库存容量参数 |
| `inventoryId` / `accountId` | :58 / :59 | 钱与货两个账本 |
| `productIds` / `recipeIds` | :60 / :61 | 可售商品与可生产配方 |
| `restockRules` | :62 | 每个商品的 `targetStock`/`safetyStock` |
| `operatingState` | :63 | 六态之一，见 2.4 |
| `wholesale` | :65 | 为真时只做批发，不接待居民（货栈） |
| `loadingZoneId` | :67 | 阶段 5 的装货区，缺省时按距离映射 |
| `locationId` | :69 | 顾客与店员走的步行网络节点（建筑 id） |

`RestockRule`（`:36`）：`goodsId`（:37）、`targetStock`（:39，想维持的水平）、`safetyStock`（:41，低于它就提案）。

### 2.3 营业时间与在岗

- `TimeState`（`src/simulation/economy/business/business-hours.ts:4`）与 `timeStateFor`（`:7`）：把「当前分钟 + 营业区间」折成时间态；`minutesUntilOpen`（`:14`）给「快开门了，先备货」用。
- `StaffPresence`（`src/simulation/economy/business/business-staff.ts:4`）：`isAt`（:5）判断某员工是否站在店里；`staffOnDuty`（`:8`）汇总当日应到人数，`staffingLevel`（`:12`）给比例，`staffIds`（`:23`）列出名单。

### 2.4 营业状态机 `BusinessOperatingState`（`business-types.ts:34`）

六个值：`closed | preparing | open | paused | closing | out_of_stock`。
`resolveOperatingState`（`business-operations.ts:20`）的判定顺序是短路式的：

1. 不在营业时间 → `closed`（`:22`）；
2. 被外部暂停 → `paused`（`:23`）；
3. 已过打烊时刻但尚未清场 → `closing`（`:24`）；
4. 还没到开门时刻 → `preparing`（`:25`）；
5. 有人但无可售 → `out_of_stock`（`:27`）；
6. 其余 → `open`（`:28`）。

`isTrading`（`:37`）只把 `open` 视为可交易，其余五态一律不接受顾客。

### 2.5 业态预设（`src/data/economy/business-presets.ts`）

`TradePreset`（`:9`）含 `markup`（:13）与 `capital`（:21），12 条预设收在 `TRADE_PRESETS`（`:24`）：

| 业态 | markup 行 / 值 | capital 行 / 值（文） |
| --- | --- | --- |
| restaurant 酒楼 | :28 / 1.62 | :42 / 2,600 |
| teahouse 茶坊 | :47 / 1.8 | :58 / 1,800 |
| inn 客店 | :63 / 1.9 | :75 / 2,400 |
| cloth-shop 布庄 | :80 / 1.34 | :93 / 3,000 |
| pharmacy 药铺 | :98 / 1.52 | :109 / 2,200 |
| grocery 杂货铺 | :114 / 1.3 | :128 / 2,000 |
| food-shop 食店 | :133 / 1.26 | :145 / 1,600 |
| incense-shop 香铺 | :150 / 1.46 | :162 / 1,800 |
| wine-shop 酒楼分号 | :167 / 1.55 | :178 / 2,000 |
| carpenter 木作 | :183 / 1.42 | :193 / 2,200 |
| cart-workshop 车作 | :198 / 1.48 | :208 / 2,400 |
| warehouse 货栈 | :213 / 1.12 | :263 / 14,000 |

货栈另给容量 5,200 件 / 14,000 kg（`:260-261`），`TRADE_PRESET_BY_KIND`（`:267`）与 `tradePreset`（`:269`）是查表入口，`TRADE_LABELS`（`:275`）给面板中文名。

## 3. 决策与理由

1. **新建 `EconomyBusiness` 而不是给阶段 3 的 `Business` 加字段。**
   理由：`Business` 被日程、职业、快照、既有面板共用，扩字段会改变既有输出；`EconomyBusiness` 用同一个 id 一对一引用，既能复用营业时间，又不影响阶段 3 的任何断言。这条也是 `docs/design/60-existing-economy-system-audit.md` 第 4 节决策 1 的落地。
2. **业态由店招决定（`business-generator.ts:42-48`）。**
   理由：阶段 3 的 `BusinessType` 只有 7 类，而汴京的招牌本来就比它细（酒、茶、药、布、香、食、杂货、木、车）；经济层要按业态定商品组合与配方，必须拿到更细的那一层。
3. **状态判定用短路顺序（`business-operations.ts:22-28`）。**
   理由：先判时间与人工，再判库存。若先判库存，`closed` 的店会因为库里没货被标成 `out_of_stock`，面板与事件流会全线误报。
4. **`isTrading` 只认 `open`（`business-operations.ts:37`）。**
   理由：顾客与补货逻辑只要一个布尔；把 `closing`、`preparing` 也当可交易，会让居民在打烊前一刻冲进店里、交易随后失败。
5. **开业本钱走真实转账（`business-generator.ts:79`）。**
   理由：全城货币总量恒为 500,000 文。若本钱是直接写进账户的，总量会随商铺数量漂移，`AccountManager` 的守恒断言（`src/simulation/economy/finance/account-manager.ts:23-26`）立刻失效。
6. **铺货也是「转账 + 收货」两笔真实动作（`business-generator.ts:144`、`:154`），失败退款（`:162`）。**
   理由：直接把数量塞进库存会让账面价值凭空出现；走采购路径则开店铺货与后续补货共用同一条链，只有一处可能出错。
7. **每业态一套 markup 与 capital（`business-presets.ts:28-208`）。**
   理由：酒楼、客店卖的是手艺与房间，加成最高；货栈是枢纽，1.12 接近平价走量。单一加成会让某类业态天然亏损。
8. **货栈容量单独放大（`business-presets.ts:260-263`）。**
   理由：河运外来货源按单到货（见 67 篇），货栈必须能一次吃下整批，否则收货失败会让上游船舶空跑。
9. **营业时间继续用阶段 3 的 `openingHours`（`business-types.ts:56`）。**
   理由：日程系统本来就按它排班；经济层另立一套时间会出现「店员还没来，系统认为已营业」的分裂。

> 上表的 markup（1.12–1.9）、开业本钱（1,600–14,000 文）、货栈容量（5,200 件 / 14,000 kg）与铺货系数 0.3 全部是**模拟参数，非史料数值**。

## 4. 实测

- 主体规模：汴京 seed `little-town-001` 共 38 家商业主体——酒楼 3、茶坊 4、客店 2、药铺 3、杂货铺 5、食店 5、香铺 5、布庄 5、木作 3、车作 1、货栈 2。
- 单日 1,440 分钟探针：09:00–20:00 之间营业状态为 `open` 的是 38/38，21:00 之后全部 `closed`；当天首笔销售出现在 12:00 之后。
- 七天（10,080 分钟）合计：完成交易 1,417 笔、售出 2,503 件、营业额 59,122 文；采购单 268 创建 / 267 收货。
- 分业态周营业额：食店 44,077（5 家）、茶坊 2,472（4）、布庄 4,071（5）、药铺 2,515（3）、杂货铺 1,090（5）、酒楼 4,427（3）、香铺 470（5）、木作 0（3）、客店 0（2）、车作 0（1）、货栈 0（2）。
- 质量门槛：`tests/economy` 27 个测试文件 / 150 个用例全绿，`npx tsc -b` 0 错误（本简报写作时状态）。

## 5. 已知限制

- **客流集中在食店，其次是酒楼与布庄。** 一周里食店 44,077 文、酒楼 4,427 文、布庄 4,071 文；客店、车作、木作与货栈为 0——客店缺旅客流建模、车作缺家庭购车需求，木作的有形货同样没有成交，货栈按 `wholesale`（`business-types.ts:65`）只做批发，本来就不接待居民。
- **营业时间不可配。** 经济层只读阶段 3 的 `openingHours`（`business-types.ts:56`），改营业时间仍然要动阶段 3 的生成器。
- **铺货系数固定 0.3。** `initialStockFactor`（`economy-runtime.ts:160`）对 38 家店一视同仁，茶坊与货栈的合理起始库存量级差很远。
- **markup 有两处声明。** `src/data/economy/business-presets.ts:13` 的 `TradePreset.markup` 与 `src/simulation/economy/market/price-manager.ts:16-29` 的 `markupByTrade` 同名同义，改价时必须同步，否则会出现「预设改了但报价没变」。
- **`paused` 没有经济侧入口。** 六态里的 `paused`（`business-operations.ts:23`）由外部上下文传入，经济系统自身不会主动停业（例如缺料、修业）。

