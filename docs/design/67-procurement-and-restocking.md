# 67 · 采购与补货（Procurement & Restocking）

> 模块位置：采购层决定「哪家店、缺什么、向谁买、买多少」——它是需求侧（缺货）与供给侧（货栈、河运）之间的撮合器，也是阶段 5 运输接进经济链的唯一入口。

## 1. 边界与职责

**做什么**

- 供应商注册表：`SupplierRegistry`（`src/simulation/economy/procurement/supplier-registry.ts:13`）只收批发型主体（`:23`），`quote`（`:40`）返回有货的最低价（`:54`）。
- 缺货提案：`planRestock`（`src/simulation/economy/procurement/restock-planner.ts:11`）。
- 采购单状态机：`PurchaseOrderStatus`（`src/simulation/economy/procurement/procurement-types.ts:1`）与 `PurchaseOrder`（`:20`）。
- 立项、批准、收货、取消：`ProcurementSystem`（`src/simulation/economy/procurement/procurement-system.ts:51`）的 `plan`（`:64`）、`approve`（`:123`）、`receive`（`:171`）、`cancel`（`:215`）。
- 外来河运货源：`ExternalSupplySystem`（`src/simulation/economy/procurement/external-supply.ts:53`）与 `SupplyOrder`（`:14`）。

**不做什么**

- 不定价：零售加成在 `market/price-manager.ts:65`，采购成本用 `wholesalePriceFor`（`:73`）。
- 不搬货：车、船、装货区全归阶段 5，采购层只通过接口 `RestockTransport`（`procurement-system.ts:15`）的 `enqueueRestock`（`:16`）下单。
- 不记账：付款走 `AccountManager.transfer`（见 65 篇），采购层只决定「付给谁、付多少、何时付」。
- 不决定售价，也不决定居民买什么（见 64/68 篇）。

**import 方向**

- `procurement/` 依赖 `inventory/`（预留与收货）、`market/`（成本与批发价）、`finance/`（转账）、`business/`（业态与补货规则）。
- 对阶段 5 只依赖 `RestockTransport` 这一个接口（`procurement-system.ts:15-16`），不 import 调度器实现，因此测试里可以注入假运输。

### 数据流（一次店铺补货）

1. `economy-runtime.ts` 每 30 分钟（`src/simulation/economy/economy-runtime.ts:40`）调 `plan`（`procurement-system.ts:64`）；
2. 对每家店的每个补货商品跑 `planRestock`（`restock-planner.ts:11`）：批发型主体跳过（`:12`）、没有补货规则跳过（`:15`）、可用量高于安全线跳过（`:17`），否则算出想要数量（`:18`）并询价（`:19`），最终数量取「目标缺口」与「供应商现有量」的较小者（`:21`）；
3. `raise`（`procurement-system.ts:80`）先按余额裁量可负担数量（`:89`、`affordableQuantity` `:116`），再建草稿（`:107`）并尝试批准（`:112`）；
4. `approve`（`:123`）校验资金（`:131`）、预留供应商库存（`:133`）、映射装货区（`:142-146`）、向调度器下单（`:149`），成功后记录冻结（`:160`）并置 `dispatched`（`:161`）；
5. 车辆或船舶送到后，`economy-runtime.ts:577` 的 `handleDelivery` 回调 `receive`（`:171`）：入库（`:179`）、消耗供应商预留（`:188`）、转账（`:194`，交易号 `po:<id>:payment`，`:199`）、置 `received`（`:207`）。

### 数据流（一次外来河运）

1. `plan`（`external-supply.ts:67`）：店铺已打烊跳过（`:71`）、低于安全线才动手（`:78`）、按批发价算成本（`:81`）、以「现金 − 已承诺」为上限（`:84`）算数量（`:87`）；
2. 按码头轮转挑起点（`:88`），向调度器下单（`:103`），置 `in_transit`（`:117`），把金额记入 `committed`（`:120`）；
3. 到货后 `receive`（`:137`）：入库（`:143`）、向 `operator` 付款（`:151`，交易号 `supply:<id>:payment`，`:156`）。

## 2. 数据结构

### 2.1 采购单（`procurement-types.ts`）

`PurchaseOrderStatus`（`:1`）六态：`draft | approved | dispatched | in_transit | received | cancelled`。
`ProcurementFailure`（`:9`）九种原因：`unknown-business | unknown-supplier | unknown-goods | invalid-quantity | insufficient-funds | insufficient-supplier-stock | no-transport | no-supplier | not-required`。

`PurchaseOrder`（`:20`）：`id`（:21）、`buyerBusinessId`（:22）、`supplierId`（:23）、`goodsId`（:24）、`quantity`（:25）、`unitCost`（:26）、`totalCost`（:27）、`status`（:28）、`createdAt`（:29）、`approvedAt`（:30）、`dispatchedAt`（:31）、`receivedAt`（:32）、`transportTaskId`（:33）、`cargoId`（:34）、`failureReason`（:35）。

`RestockProposal`（`:39`）：提案阶段的形状，含 `businessId`、`goodsId`、`quantity`、`available`、`safetyStock`、`targetStock`、`supplierId`、`unitCost`、`totalCost`（:40-48）。

`ProcurementSummary`（`:51`）：`created`、`dispatched`、`received`、`cancelled`、`unitsReceived`、`spend`、`open`（:52-58），面板与验收直接读它。

### 2.2 供应商与策划

- `SupplierQuote`（`supplier-registry.ts:6`）：供应商、单价、可供量。
- `SupplierRegistry`（`:13`）：只收 `wholesale` 或货栈（`:23`）；`find`（`:31`）按商品取第一个能供的供应商；`quote`（`:40`）跳过无货（`:47`）、用 `priceFor` 算单价（`:48`），在候选里取最低价（`:54`）。
- `planRestock`（`restock-planner.ts:11`）：纯函数，输入一家店的库存与补货规则，输出提案或空。

### 2.3 系统与调度接口

`RestockTransport`（`procurement-system.ts:15`）只有一个方法 `enqueueRestock`（`:16`），返回 `cargoId`/`taskId`；
`ProcurementDeps`（`:25`）里有 `facilityIdFor`（`:33`，把建筑映射成阶段 5 的装货区）与 `maxProposalsPerRun`（`:34`）。
常量 `MAX_PROPOSALS_PER_RUN = 6`（`:44`）限制单次策划的提案数。

其余入口：`open`（`:238`）列未结单、`heldFor`（`:244`）查冻结额、`summary`（`:248`）汇总、`findByCargoId`（`:231`）把到货回调映射回采购单、`releaseReservation`（`:276`）与 `consumeReservation`（`:283`）管供应商预留。

### 2.4 外来货源（`external-supply.ts`）

文件头的注释说明了定位：河运货物进入城市后，从码头堆场经车队进店铺货栈（`:9-13`）。
`SupplyOrderStatus`（`:7`）与 `SupplyOrder`（`:14`）；依赖 `ExternalSupplyDeps`（`:30`）；
`MAX_ORDERS_PER_RUN = 4`（`:51`）限制单次策划的外来单数；`committed`（`:59`）记录「已承诺但未支付」的总额；
`cancelOrder`（`:180`）释放承诺。

## 3. 决策与理由

1. **只向批发型主体采购（`supplier-registry.ts:23`）。**
   理由：零售店之间互相批发需要一张任意店铺之间的撮合网，且会让「谁缺货」与「谁有货」双向耦合；限定批发型后供应商集合固定、可枚举，采购成本可预期。
2. **报价取最低价，允许部分供货（`:54`、`:47`）。**
   理由：本阶段没有运费差异，价格是唯一可比维度；供应商只有一半货时，「买一半」比「不买」更接近缺货现实，也避免为了凑整而虚报需求。
3. **低于安全库存才提案（`restock-planner.ts:17`），数量取目标缺口与现货的较小者（`:21`）。**
   理由：不设门槛时每 30 分钟都会为每家店的每个商品提案，采购单数量会爆炸；数量取较小者则不会向供应商要它没有的货。
4. **批准只冻结、不扣钱（`procurement-system.ts:133`、`:160`）。**
   理由：货还在路上。提前扣款会把钱变成「在途资金」，一旦取消就得退款，而退款是另一条要维护的资金路径；只冻结库存与金额，取消时释放即可回到原位。
5. **资金校验按「余额 − 已冻结」裁量（`:116`）。**
   理由：同一轮策划会产生多张单（上限 6，`:44`）。若每张都按全额余额批准，第二轮必然透支，交易引擎随后会成批失败。
6. **收货时才付款（`:194`，交易号 `po:<id>:payment`，`:199`）。**
   理由：钱货同步——付款与入库是同一次回调里的相邻两步，中间没有可取消窗口。
7. **没有运输或没有装货区就取消并释放（`:142-146`、`:215`）。**
   理由：宁可丢掉这一单，也不留一张永远停在 `dispatched` 的单：它既占着供应商库存，也占着买家的冻结额度。
8. **外来货源独立成单，并用 `committed` 记账（`external-supply.ts:59`、`:84`）。**
   理由：河运到货周期长，若按「已支付」记账会在下单时就把钱付出去；按「已承诺」记账既能防止多单超支，又能把钱留在账上直到到货（`:151` 才付 `operator`）。
9. **外来货源从码头堆场起（`:9-13` 注释）。**
   理由：水路本身由阶段 5 的船舶承担（见 69 篇），经济层只需要「码头 → 货栈」这一段；从堆场起单让两张网各管一段，不必重复建模航道。
10. **每次策划的提案数与外来单数都有上限（`:44`、`external-supply.ts:51`）。**
    理由：一次策划把 38 家店的需求全放出去，阶段 5 的车队会被瞬间打满，运输时长失控；节流后采购摊到全天。
11. **调度器以接口注入（`:15-16`）。**
    理由：采购层不 import 阶段 5 的调度器实现，单测可以注入假运输并精确控制「何时到货」，不必起整个运输网。

> 本节的提案上限 6、外来单上限 4、30 分钟策划周期、以及 `safetyStock`/`targetStock` 的取值全部是**模拟参数，非史料数值**；与宋代榷场、行会批发制度无对应关系。

12. **策划、立项、批准三步分开（`plan` `:64` → `raise` `:80` → `approve` `:112`）。**
    理由：策划回答「缺什么」，立项回答「买多少、向谁买」，批准回答「现在付不付得起」。三步分离后，同一批提案可以在资金不足时留在草稿（`draft`，`:107`）等待下一轮，而不是丢掉重算——`Summary` 里的 `open`（`procurement-types.ts:58`）就是这一状态的观测点。

## 4. 实测

- 采购单：268 创建 / 267 收货 / 0 取消（1 单在途），共 2,851 件、59,318 文。
- 外来货源：228 单全部收货，共 3,402 件、61,005 文。
- 同期店铺零售：完成交易 1,417 笔、营业额 59,122 文、售出 2,503 件——进货量与零售量在同一量级。
- 生产补货：29 单、194 件（见 66 篇），规模远小于两条采购通道。
- 质量门槛：`tests/economy` 27 个测试文件 / 150 个用例全绿，`npx tsc -b` 0 错误（本简报写作时状态）。

## 5. 已知限制

- **运输不收费。** `receive`（`:171`）只做货款转账（`:194`），车、船、装卸在账面上都是免费的，因此「就近采购」没有经济动机。
- **没有最小起订量与批量折扣。** 一张单可以只买 1 件，也可以买满仓库。
- **供应商库存由外来货源补。** 货栈的容量（`src/data/economy/business-presets.ts:260-261`）与外来单上限（`external-supply.ts:51`）共同决定供给天花板。
- **取消路径没有被压测。** 一周 268 张采购单里 267 张收货、1 张在途、0 取消，228 张外来单 0 取消，说明探针里运输与资金都够用；`no-transport`、`insufficient-funds`（`procurement-types.ts:14`、`:16`）这些分支没有实际数据。
- **只补 `restockRules` 里列出的商品。** 规则来自业态预设（见 63 篇），没有规则的商品即使卖空也不会自动补。
- **采购与生产不同步。** 自制商品（`recipeIds`）同样可能被采购单买进来，两条供给通道没有优先级。

