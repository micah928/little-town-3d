# 62 · 库存与仓储（Inventory & Warehouse）

> 模块位置：库存层是「货在哪、有多少、值多少钱」的唯一账本，上游接商品目录与交易入库，下游被市场报价（成本基准）与补货判断（安全库存）读取。

## 1. 边界与职责

**做什么**

- 记账本：一个库存 id 对应一个所有者与一个地点，容量有「件」与「kg」两个上限（`src/simulation/economy/inventory/inventory-manager.ts:21` 的 `InventoryManager`）。
- 记批次：每次收货生成一个 `InventoryLot`，带单价与到期时间（`src/simulation/economy/inventory/inventory-types.ts:2`）。
- 记预留：采购单与生产单可以先占量不转移（`:104` 的 `reserve`、`:135` 的 `release`）。
- 容量判定：`capacityAllows`（`src/simulation/economy/inventory/storage-capacity.ts:27`）与三态 `capacityStatus`（`:44`）。
- 调拨留痕：`transfer`（`src/simulation/economy/inventory/inventory-manager.ts:183`）与 `StockTransferLog`（`src/simulation/economy/inventory/stock-transfer.ts:13`）。
- 过期核销：`writeOffExpired`（`src/simulation/economy/inventory/inventory-manager.ts:212`）。

**不做什么**

- 不定价：库存只提供 `averageCost`（`src/simulation/economy/inventory/inventory-types.ts:16`），加成与折价在 `market/`（见 64 篇）。
- 不记账：库存减少不等于账户进账，钱的转移由 `finance/account-manager.ts:82` 的 `transfer` 单独完成（见 65 篇）。
- 不决定该买什么：安全库存的比较在 `procurement/restock-planner.ts:11`（见 67 篇）。

**import 方向**

- `inventory/` 只读商品目录（`catalog/goods-types.ts`）与自身类型；不 import market / business / procurement / finance。
- 被 `transactions/`、`market/`、`production/`、`procurement/`、`economy-runtime.ts` 单向引用。这条边界的意义是：库存不认识「谁在买」，因此同一套批次逻辑可以同时给家庭、店铺、货栈使用。

### 数据流

1. 商品到达（采购收货、外来货源、生产下线、铺货）→ `receive`（`src/simulation/economy/inventory/inventory-manager.ts:70`）开批次；
2. 交易结算前先 `reserve`（`:104`）占量，失败则整笔交易回滚（见 65 篇）；
3. 结算时 `consume`（`:147`）按 FIFO 扣减（`:285-286`）；
4. 市场报价读 `availableOf`（`:233`）与条目均价 `averageCost`（`src/simulation/economy/inventory/inventory-types.ts:16`）；
5. 补货策划读 `availableOf` 与 `RestockRule.safetyStock`（`src/simulation/economy/business/business-types.ts:41`）比较，低于线才提案（见 67 篇）。

## 2. 数据结构

### 2.1 批次 `InventoryLot`（`src/simulation/economy/inventory/inventory-types.ts:2`）

| 字段 | 行号 | 说明 |
| --- | --- | --- |
| `id` | :3 | 批次号，收货时生成 |
| `goodsId` / `quantity` | :4 / :5 | 商品与数量 |
| `unitCost` | :6 | 本批单价，售价的成本来源 |
| `receivedAt` | :7 | 收货分钟，FIFO 排序键 |
| `expiresAt` | :8 | 可选到期分钟，由保质期算出 |
| `sourceLocationId` | :9 | 来源地点，便于追责与调拨 |

### 2.2 条目、预留、账本记录

- `InventoryItem`（`:12`）：按商品聚合的视图，字段 `goodsId`（:13）、`quantity`（:14）、`reservedQuantity`（:15）、`averageCost`（:16）。真正可用的量是「实存 − 预留」。
- `InventoryReservation`（`:19`）：`id`、`inventoryId`、`goodsId`、`quantity`、`purpose`（:20-24）；`purpose` 区分采购、生产等占用来源。
- `InventoryRecord`（`:27`）：`ownerId`（:29）、`locationId`（:30）、`capacityUnits`（:31）、`capacityKg`（:32）、`lots`（:33）、`items`（:34，内存里是 Map）。
- `InventorySnapshot`（`:38`）：给 UI 的序列化投影，带聚合后的 `units`（:44）、`weightKg`（:45），因为 `record.items` 是 Map 不能直接 JSON 化。
- `InventoryFailure`（`:50`）：7 种失败原因，其中 `not-storable`（:53）与 `capacity-exceeded`（:56）是交易引擎会直接透传的两条。
- `ReceiveInput`（`:72`）：收货输入，含 `unitCost`（:75）与可选的 `shelfLifeMinutes`（:79，允许供应商发更短保质期的货）。
- `StockRemoval`（`:82`）：出库明细，带 `unitCost`（:85），让交易能算出真实成本。

### 2.3 容量口径（`src/simulation/economy/inventory/storage-capacity.ts`）

- `storageLoadOf`（`:15`）：把批次折算成 `units` 与 `kg` 两个数。
- `capacityAllows`（`:27`）：任一上限超出即拒绝。
- `capacityHeadroom`（`:37`）：剩余空间的较小者，供采购数量裁量。
- `capacityStatus`（`:44`）：三态 `ample | tight | full`；`full` 在 `:46` 判定，`tight` 用 0.15 的余量阈值（`:47-48`）。

### 2.4 调拨日志（`src/simulation/economy/inventory/stock-transfer.ts`）

`StockTransferRecord`（`:2`）记一次转移的来源、目的地、数量与成本；`StockTransferLog`（`:13`）按 `trf-` 前缀发号（`:18`），`recent`（`:27`）给 UI 取最近若干条。

### 2.5 关键方法（`src/simulation/economy/inventory/inventory-manager.ts`）

| 方法 | 行号 | 语义 |
| --- | --- | --- |
| `create` | :32 | 建账本，写入容量与地点 |
| `receive` | :70 | 收货开新批次；`:75` 拒绝不可入库商品，`:83` 拒绝超容，`:88` 发批次号，`:95` 算到期，`:100` 重算均价 |
| `reserve` / `release` | :104 / :135 | 占量与释放，失败原因 `unknown-reservation` |
| `consume` | :147 | 真正扣减，按批次出 |
| `withdraw` | :167 | 不带预留的取出，供过期核销与调试 |
| `transfer` | :183 | 跨账本转移，保留源批次成本（`:182` 注释原文 `preserving the source batch cost`） |
| `writeOffExpired` | :212 | 核销过期批次 |
| `availableOf` | :233 | 实存减预留，供报价与补货读取 |
| `takeLots` | :286 | FIFO 取批（`:285` 注释原文 `FIFO`），均价取整在 `:298` |

## 3. 决策与理由

1. **记批次而不是只记一个数量。**
   理由：同一商品在不同时间以不同批发价入库，零售端要按 `costBasis`（`src/simulation/economy/market/product-offers.ts:34`）算成本加成价；没有批次就只能用一个漂移的均价，价格会在补货瞬间跳变。
2. **预留与实存分离（`reserve` `:104` / `release` `:135`）。**
   理由：采购单批准时货物还没上路，提前扣库存会让账面凭空少货；只占量不扣减，才能既阻止二次售卖、又保留回滚余地。
3. **出库严格 FIFO（`takeLots` `:286`，注释在 `:285`）。**
   理由：先到期的货必须先出，否则易腐商品会一直躺在库里等过期；FIFO 同时也是最省事的一致性规则——不需要按过期时间做优先级队列。
4. **调拨保留源批次成本（`transfer` `:183`，注释 `:182`）。**
   理由：调拨不是新采购。若按目的地的当时价重估，同一次搬货就会凭空产生毛利，`账面价值` 与 `营业额` 将无法对账。
5. **容量用「件 + kg」双口径（`storage-capacity.ts:15`、`:27`）。**
   理由：柴薪体积大、药材体积小，只按件数会允许荒谬的装载；只按重量又会低估布匹这类轻抛货。两个上限取严，实现只需两次比较。
6. **容量判定给三态而不是布尔（`storage-capacity.ts:44`）。**
   理由：补货策划需要「快满了，少买点」这一档；只有满/未满两态时，采购会一次性把仓库填死，随后大量收货失败。`tight` 用 0.15 余量阈值（`:47-48`）。
7. **过期必须显式核销（`writeOffExpired` `:212`）。**
   理由：隐式清理会让账面价值在无人调用的深夜里跳变；显式核销可以定时调、也可以测试里精确控制。
8. **不可入库直接失败（`inventory-manager.ts:75`）。**
   理由：服务类商品没有重量、没有批次，强行入库会污染容量统计；在入口拒绝比在下游到处判空干净。

> 本节的容量上限（家庭 140 件 / 320 kg，见 `src/simulation/economy/economy-runtime.ts:36-37`）、`tight` 阈值 0.15、货栈 5,200 件 / 14,000 kg（`src/data/economy/business-presets.ts:260-263`）、进货系数 0.3（`src/simulation/economy/economy-runtime.ts:160`）全部是**模拟参数，非史料数值**。

9. **调拨单独留日志（`src/simulation/economy/inventory/stock-transfer.ts:13`）。**
   理由：调拨既不进账也不出账，只改地点；没有日志时「货少了」无法区分是被卖了还是被搬走了。日志按 `trf-` 前缀发号（`:18`），UI 取最近若干条（`:27`）即可，不需要查全表。

## 4. 实测

- 七天探针期末库存：4,887 件，账面价值 133,523 文。
- 同一周的入库流量（三个来源各自独立计数）：采购单收货 2,851 件（268 单）、外来货源 3,402 件（228 单）、生产入库 194 件（29 单）。
- 一周内没有任何一次收货因超容被拒绝——采购单 268 创建 / 267 收货 / 0 取消（另有 1 单在途）。
- 质量门槛：`tests/economy` 27 个测试文件 / 150 个用例全绿，`npx tsc -b` 0 错误（本简报写作时状态）。

## 5. 已知限制

- **没有库位粒度。** 整个账本只有一组 `capacityUnits`/`capacityKg`，无法表达「货架 30 件、后院 110 件」，也无法只补某一个货架。
- **过期靠人调。** `writeOffExpired`（`:212`）是显式入口，调用频率决定清理时机；探针里未见大规模过期。
- **没有货损与损耗。** 除过期核销外，库存只会因交易与生产而减少，不存在搬运破损。
- **均价抹平批内差异（`:298` 取整）。** `averageCost` 精确到整数文，同商品多批次后单价只剩一个加权数，无法逐批复现成本。
- **调拨没有运费。** `transfer` 只保成本不过账，因此「从货栈调货」和「就地取货」在账面上等价。
- **服务类永远不在库存里**（`:75`），因此库存快照解释不了餐饮、茶饮、客房这三类收入（见 63/68 篇）。
- **一个库存只属于一个所有者。** 合伙经营的店铺没有分摊账本，`ownerId`（`src/simulation/economy/inventory/inventory-types.ts:29`）只能填一个主体。
- **预留没有到期。** `InventoryReservation`（`:19`）只记 `purpose`（:24），采购单取消时靠调用方显式 `release`（`:135`）；漏调会永久占量。

