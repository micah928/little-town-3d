# 65 · 交易与财务（Transactions & Finance）

> 模块位置：交易与财务层是全系统唯一能改余额和库存的地方——报价由市场给、货由库存给、场景由需求给，但「钱怎么走、货怎么动、失败怎么回滚」只在这里落地。

## 1. 边界与职责

**做什么**

- 账户：5 类所有者 `AccountOwnerType`（`src/simulation/economy/finance/account-types.ts:1`）、货币常量 `CURRENCY`（`:3`）、账户对象 `Account`（`:11`）。
- 转账：`AccountManager.transfer`（`src/simulation/economy/finance/account-manager.ts:82`）双边记账且不透支。
- 流水：8 个分类 `LedgerCategory`（`src/simulation/economy/finance/ledger-types.ts:1`）、条目 `LedgerEntry`（`:14`）、簿记 `LedgerManager`（`src/simulation/economy/finance/ledger-manager.ts:15`）。
- 成交：`TransactionEngine.purchase`（`src/simulation/economy/transactions/transaction-engine.ts:37`）把「校验 → 预留 → 转账 → 扣库存 → 入库」做成一次可回滚的动作。
- 统计：`TransactionSummary`（`src/simulation/economy/transactions/transaction-stats.ts:3`）与 `record`（`:28`）、`summary`（`:39`）、`revenueOf`（`:55`）、`topGoods`（`:63`）。
- 两个薄封装：`purchaseStock`（`src/simulation/economy/transactions/purchase-transaction.ts:21`）用于采购入库，`sellToCustomer`（`src/simulation/economy/transactions/sales-transaction.ts:22`）用于居民购买（允许不填买家库存，`:36`）。

**不做什么**

- 不定价：`unitPrice` 由调用方（市场报价）传入，引擎只校验它为正。
- 不挑店、不生成需求：那是 `demand/`（见 68 篇）。
- 不决定买多少：预算是调用方算的（`demand/shopping-system.ts:138`）。
- 不写库存逻辑：批次、预留、FIFO 全在 `inventory/`（见 62 篇）。

**import 方向**

- `finance/` 是叶子：只依赖自身类型，不 import 任何业务模块，因此可以在 Node 里单独跑守恒测试。
- `transactions/` 依赖 `finance/`（转账、记账）、`inventory/`（预留与扣减）、`catalog/`（`storable` 判定）。
- 被 `demand/`、`procurement/`、`production/`、`economy-runtime.ts` 单向引用。

### 数据流（一次零售成交）

1. 调用方给出 `PurchaseInput`（`src/simulation/economy/transactions/transaction-types.ts:46`）：买卖双方、两个账户、卖方库存、商品、数量、单价；
2. `purchase`（`transaction-engine.ts:37`）按固定顺序校验：商品（`:38`）→ 数量（`:39`）→ 价格（`:40`）→ 交易 id（`:41`）→ 重复 id（`:42`）；
3. 解析账户（`:45-48`）→ 判 `storable`（`:52`）：服务类若带了 `buyerInventoryId` 直接失败（`:53`），不带则跳过全部库存校验；
4. 入库商品校验卖方可用量与容量（`:55-63`），再校验资金（`:65`），再预留（`:67-69`）；
5. 转账（`:74-82`）；失败则释放预留（`:84`）并回滚（`:91-99`）；
6. 扣减卖方库存（`:88`）；买家有库存时入库（`:104`），失败同样回滚（`:112`）；
7. 落到 `completed`（`:125`）并写两条流水；任一步失败都经 `fail`（`:178`）记一条 `failed` 交易（`:183-195`）。

## 2. 数据结构

### 2.1 账户（`src/simulation/economy/finance/account-types.ts`）

`AccountOwnerType`（`:1`）5 类：`resident | household | business | warehouse | operator`。
`CURRENCY`（`:3`）是字符串常量 `simulation-wen`，`Money`（`:6`）由 `amount`（:7）与 `currency`（:8）组成，注释写明所有金额都是整数文（`:5`）。

`Account`（`:11`）：`id`（:12）、`ownerId`（:13）、`ownerType`（:14）、`currency`（:15）、`balance`（:16）。余额只由转账改。

`AccountFailure`（`:19`）四种：`unknown-account | insufficient-funds | invalid-amount | same-account`。
`money(amount)`（`:34`）对金额取整（`:35`）；`accountIdFor(ownerType, ownerId)`（`:38`）拼出 `acc:<type>:<id>`（`:39`）。

### 2.2 转账（`src/simulation/economy/finance/account-manager.ts`）

`AccountManager`（`:27`）注释声明了核心不变量：所有账户余额之和恒定（`:23-26`）。
`open`（`:35`）建账户；`totalMoney`（`:76`）复核总量；`transfer`（`:82`）依次拒绝金额非法（`:83`）、同账户（`:86`）、余额不足（`:93`），然后双边记账（`:98-117`）。

### 2.3 流水（`src/simulation/economy/finance/ledger-types.ts`）

`LedgerCategory`（`:1`）8 类：`sales | purchase | procurement | wages | production | storage | service | capital`。
`LedgerDirection`（`:12`）：`debit` 表示钱离开账户、`credit` 表示钱进入账户（`:11` 的注释）。

`LedgerEntry`（`:14`）：`id`（:15）、`transactionId`（:16）、`accountId`（:17）、`amount`（:18）、`direction`（:19）、`category`（:20）、`timestamp`（:22）、`description`（:23）。
`LedgerFilter`（`:26`）支持按账户、交易、分类、时间窗筛选；`LedgerTotals`（`:34`）给出借贷合计与按分类的小计（`:37`）。

`LedgerManager`（`src/simulation/economy/finance/ledger-manager.ts:15`）：`append`（`:20`）按 `led-000001` 递增发号，`filter`（`:30`）查询，`netFor`（`:43`）算某账户净额，`totals`（`:52`）出 `LedgerTotals`。

### 2.4 交易对象（`src/simulation/economy/transactions/transaction-types.ts`）

| 类型 | 行号 | 关键字段 |
| --- | --- | --- |
| `TransactionStatus` | :3 | 交易状态联合 |
| `TransactionFailure` | :5 | 失败原因联合 |
| `TradeTransaction` | :17 | `id`(:18)、买卖双方(:19-20)、`goodsId`(:21)、`quantity`(:22)、`unitPrice`(:23)、`totalAmount`(:24)、`status`(:25)、`timestamp`(:27)、`failureReason`(:28) |
| `PurchaseInput` | :46 | 可选 `transactionId`(:48，重试幂等)、双方 id 与账户(:49-53)、`sellerInventoryId`(:53)、可选 `buyerInventoryId`(:55)、`goodsId`(:56)、`quantity`(:57)、`unitPrice`(:58)、`atMinute`(:59)、可选 `category`(:61) |

`purchase` 的校验顺序（`transaction-engine.ts:38-42`）是刻意的：先做无副作用的判断，再动账户、预留与库存。

### 2.5 引擎其余入口（`transaction-engine.ts`）

| 方法 | 行号 | 用途 |
| --- | --- | --- |
| `cancel` | :140 | 取消/作废一笔未完成交易 |
| `list` | :150 | 按条件列交易，供面板 |
| `totalRevenue` | :168 | 汇总营业额 |
| `commit` | :172 | 落成一条完成记录 |
| `fail` | :178 | 落一条失败记录（`:183-195`），失败也留痕 |

## 3. 决策与理由

1. **货币是整数文，单位名取虚构的 `simulation-wen`（`account-types.ts:3`、`:5`）。**
   理由：浮点累加会漂移，守恒断言（`:23-26`）立刻失去意义；虚构币种名让读者一眼看出这不是史实货币。
2. **双边记账 + 全局守恒不变量（`account-manager.ts:23-26`、`:98-117`）。**
   理由：只要所有余额变动都经过 `transfer`，货币总量就恒定（实测 500,000 文）。任何「直接写余额」的捷径都会让守恒失效，因此引擎里没有那条路径。
3. **不透支（`:93`）。**
   理由：本阶段没有信用与欠账模型。允许负余额会让后续所有「买得起吗」的判断失去意义，也会让守恒断言在语义上变成空话。
4. **`accountIdFor` 可反解（`:38-39`）。**
   理由：事件与日志只记账户 id；能反解出所有者类型与 id，排查时不必回表查询。
5. **五类所有者（`:1`）。**
   理由：家庭与个人分开（月钱发到家庭账户，见 69 篇）、货栈与商铺分开（容量与批发口径不同）、`operator` 单独作为货币发行方，才能回答「钱从哪来」。
6. **失败也写一条 `failed` 交易（`transaction-engine.ts:178`、`:183-195`）。**
   理由：七天探针尝试 1,718 笔、失败 301 笔。如果只记成功，失败率就不可观测，也无法区分「没钱」「没货」「重复 id」。
7. **校验顺序先无副作用、后动状态（`:38` 起）。**
   理由：早期的纯判断失败不需要回滚；把账户、预留、转账放到后面，回滚路径只覆盖真正动过状态的那几步（`:84`、`:91-99`、`:112`）。
8. **服务类只在调用方不提供库存时放行（`:52-54`）。**
   理由：购物系统只在 `goods.storable` 成立时才传 `buyerInventoryId`（`shopping-system.ts:264`），于是饭、茶饮、客房照常成交而不入库；强行入库会同时污染容量与均价。
9. **`category` 由调用方可覆盖（`transaction-types.ts:61`）。**
   理由：同一套引擎要服务零售（`sales`）、采购（`procurement`，见 `purchase-transaction.ts:35`）与其它场景；分类是记账口径，不是引擎逻辑。
10. **统计独立成类（`transaction-stats.ts:14`）。**
    理由：面板与验收只需要 `summary` 与 `topGoods`，不必遍历全部交易对象，避免 UI 依赖引擎内部结构。

> 本节的货币单位、五类所有者划分、8 个记账分类与失败原因集合都是**模拟参数/模拟设计，非史料数值**；与宋代交子、榷场等真实金融制度无对应关系。

## 4. 实测

- 七天完成交易 1,417 笔、售出 2,503 件、营业额 59,122 文；尝试 1,718 笔，其中失败 301 笔；平均客单 42 文。
- 账本借贷相等（`LedgerTotals` 的 credit = debit，`ledger-types.ts:34`）。
- 货币总量恒为 500,000 文，符合 `account-manager.ts:23-26` 的不变量；期末 `operator` 余额 468,875 文。
- 需求侧对应同一批成交：1,842 张需求单创建、1,417 完成、425 取消（见 68 篇）。
- 质量门槛：`tests/economy` 27 个测试文件 / 150 个用例全绿，`npx tsc -b` 0 错误（本简报写作时状态）。

## 5. 已知限制

- **301 笔失败不可重试。** 失败集中在「挑店时看到报价、结算时价格或库存已变」的窗口；引擎只记录不重放，购物系统会直接放弃该需求单。
- **没有信用、欠账、分期、税。** 账户余额必须非负，因此商铺扩张只能靠自己攒钱或店主注资。
- **`transfer` 不校验两端所有者组合（`:82`）。** 任何两类账户之间都能转账，不存在「商铺不能给商铺付款」这类约束。
- **流水只追加，没有归档策略。** 一周探针单日耗时从 4.24 秒涨到 23.55 秒，流水与需求单的保留窗口是原因之一（见 69 篇）。
- **失败原因粒度粗。** `TransactionFailure`（`transaction-types.ts:5`）只到「没钱/没货/重复」一级，不区分是容量不足还是预留失败（那两条在 `InventoryFailure` 里，见 62 篇）。

