# 60 · 阶段 6 开工前的经济系统审计

> 阶段 6 的第一份文档。任务书要求「开发前检查现有 Business / Workplace / Resident / Household /
> FreightCargo / TransportTask / Warehouse / 码头 / 导航 / 建筑经营属性」，并把结论落在这里。
> 本文件写于编写任何经济代码之前，记录的是**阶段 5 提交 496e44c** 那一刻的仓库状态。

## 1. 基线（提交 496e44c）

| 项目 | 数值 |
| --- | --- |
| typecheck | 0 错误（`tsc -b`） |
| 测试 | 68 文件 / 514 用例（8.31 s，含 1 个临时探针时 69 / 515） |
| 构建 | 8.21 s，`dist/assets/index-C1mJKIpQ.js` 1,307.65 kB（gzip 370.69 kB）、CSS 14.37 kB |
| 世界 | 汴京 `little-town-001`：38 栋商业建筑、36 家店铺、15 个码头、24 户、100 居民 |

阶段 6 的所有改动都以这组数字为回归基线。

## 2. 现有模块盘点

### 2.1 商业与职业（阶段 3）

- `src/simulation/occupations/business-types.ts:1` 定义 `BusinessType = "restaurant" | "teahouse" | "storefront" | "pharmacy" | "inn" | "workshop" | "warehouse"`。
- `Business { id, buildingId, name, type, ownerIds, employeeIds, openingHours, capacity }`——**没有**库存、账户、商品、售价、经营状态字段。
- `Workplace { id, locationId, buildingId?, dockId?, type, capacity, staffIds, openingHours }`：54 个，含码头 `wp-dock-*` 与市场街 `wp-street-market`。
- `openingStatus(hours, minuteOfDay, paused)` 与 `isOpenAt(hours, minuteOfDay)` 已经存在，可以直接复用作营业时间的唯一判定。
- 每类建筑的营业时间在 `src/simulation/occupations/occupation-generator.ts` 里各写死一条（酒楼 07:00–21:30、茶坊 06:30–21:00、店铺 07:30–19:00、药铺 07:30–18:30、客店 06:00–23:00、作坊 07:30–18:00、货栈 06:30–18:30）。
- `generateBusinesses(town)` 按建筑原型建 business，id 形如 `biz-<buildingId>`；作坊再按招牌分木作 / 车作。

实测分布：restaurant 3、teahouse 4、inn 2、pharmacy 3、storefront 20、workshop 4、warehouse 2。
就业：就业 45 / 失业成年人 0 / 家务 5，岗位 125（空岗 80）；business 的 `ownerIds` 合计 30、`employeeIds` 合计 8。

**结论**：阶段 3 的 `Business` 已被日程、职业、快照、UI 广泛引用，**不适合**直接加经济字段（会牵动
`simulation-snapshot` 与既有面板）。阶段 6 新建 `EconomyBusiness`，用 `businessId` 一对一指回
`Business`，营业时间直接复用其 `openingHours`。

### 2.2 居民与家庭（阶段 3）

- `Resident { id, name, age, lifeStage, householdId, homeBuildingId, occupationId?, workplaceId?, scheduleId, profile }`。
- `Household { id, name, homeBuildingId, members, householdSize }`：24 户。
- 全仓 `grep -E "money|fund|wallet|balance|account"` 在 `src/simulation` 下 0 命中——**没有任何货币、账户、余额**概念。

**结论**：账户体系必须从零建；家庭账户挂在 `Household`，个人账户挂在 `Resident`。

### 2.3 物流与运输（阶段 5）

- `FreightCargo { id, type, quantity, weight, sourceLocationId, destinationLocationId, status, lastLocationId, carriedBy? }`。
- `TransportTask { id, cargoId, sourceLocationId, destinationLocationId, transportMode: cart|porter|ship|combined, assignedEntityId?, status, createdAt, startedAt?, finishedAt? }`。
- `LogisticsDispatcher`（`src/simulation/logistics/transport-dispatcher.ts`）自己每 3 分钟生成随机店铺补货需求（`generateDemand`），并在 `assignQueued` 里派给车 / 船。
- 8 种 `FreightKind`：grain 漕粮、cloth 绢帛、tea 茶砖、salt 盐包、timber 木料、porcelain 瓷器、fish 鱼货、firewood 柴薪。

**结论**：货物运输完全复用阶段 5，经济层只负责「生成采购单 → 调 dispatcher 派运 → 收货入库」。
阶段 5 的随机需求会让货物凭空出现，与经济原则冲突，因此给 dispatcher 加两组能力：
1. `enqueueRestock(...)`：由经济层指定货源 / 目的地 / 数量，创建 queued 任务；
2. `setAmbientDemandEnabled(false)`：关掉自发生成，改由采购单驱动（默认保持开启，不动阶段 5 的测试）；
3. `onDelivered` 回调：交付时通知经济层入库、记账、结单。

### 2.4 行人（阶段 4）

- `PedestrianSystem` 已经能把居民按日程送到任意 `locationId`，但**没有对外派单接口**。
- 阶段 4 的地点索引 `NavigationLocationIndex` 支持建筑（`bldg-*`）、绿地、道路边。

**结论**：新增两个方法（不改既有行为）：
1. `requestTrip(residentId, targetLocationId, activity, targetMinute)`——复用 `planTravel` 与 `requested` 表；
2. `pathCostBetween(fromLocationId, toLocationId)`——返回真实步行秒数，供商店评分使用（任务书明确禁止直线距离）。

### 2.5 建筑经营属性（阶段 2.5）

- 商业建筑 `building.historical.archetype` 决定业态；`town.shops` 36 条招牌（wine 3、tea 3、inn 2、medicine 3、grocery 5、workshop 4、cloth 5、food 6、incense 5）比 7 个 `BusinessType` 更细。
- 货栈只有 2 栋（`biz-bldg-0006`、`biz-bldg-0017`），木工作坊与车作共 4 家。

**结论**：经济层在 `BusinessType` 之上再引入 `TradeKind`（酒楼 / 茶坊 / 布庄 / 药铺 / 杂货铺 / 客店 /
粮店 / 鱼肉店 / 香铺 / 木作 / 车作 / 货栈），由招牌决定，用于商品组合与配方选择。

## 3. 缺口清单

| 能力 | 现状 | 阶段 6 新建位置 |
| --- | --- | --- |
| 商品定义、单位、价格 | 无 | `src/data/economy/goods.ts` + `src/simulation/economy/catalog/` |
| 库存、批次、预留、容量 | 无（阶段 5 的 `WarehouseSystem` 只记 `cargoIds`） | `simulation/economy/inventory/` |
| 货币、账户、流水 | 无 | `simulation/economy/finance/` |
| 商品目录与报价 | 无 | `simulation/economy/market/` |
| 居民需求与购物 | 只有 `shopping` 活动枚举 | `simulation/economy/demand/` |
| 生产配方与订单 | 无 | `simulation/economy/production/` |
| 采购单与补货 | 阶段 5 有随机补货 | `simulation/economy/procurement/` |
| 交易与守恒 | 无 | `simulation/economy/transactions/` |
| 经济 UI | 无 | `src/ui/economy/` |

## 4. 架构决策（含理由）

1. **经济核心独立成 `src/simulation/economy/**`，不改阶段 3 的 `Business` 结构。**
   理由：`Business` 被快照、日程、职业面板共用，扩字段会改变既有输出；新建 `EconomyBusiness`
   用 `businessId` 一对一引用，既能复用营业时间，又能保持同 seed 同结果。
2. **商品配置放在 `src/data/economy/*.ts` 而不是任务书建议的 `*.json`。**
   理由：仓库现有 `src/data/styles/**` 全部是 TypeScript 配置，直接用 `GoodDefinition` 类型可以拿到
   编译期校验，不必引入 `resolveJsonModule` 与运行时校验；文档中标注这一偏离。
3. **货币用整数「文」，账户分居民 / 家庭 / 商铺 / 货栈 / 官营五类。**
   任务书要求全整数与资金守恒；所有金额用 `number` 但只存整数，转账先校验余额再落账。
4. **在岗判定用行人真实位置，而不是只看时间。**
   `navigationRuntime(residentId).currentLocationId === business.buildingId` 才算到岗，
   营业状态由「营业时间 + 在岗 + 库存 + 建筑状态」共同决定。
5. **采购运输完全走阶段 5 的 `LogisticsDispatcher`。**
   经济层不自己造车船路线；商品通过 `freightType` 映射到阶段 5 的 8 类货种，
   无 `freightType` 的服务型商品（茶饮一席 / 客房一晚）不参与运输。
6. **服务型商品（酒菜、茶饮、客房）单独成类 `service`。**
   任务书给的六类是实物商品分类，服务没有重量、不可运输，单独一类最省事，也便于酒楼 / 客店结算。

## 5. 阶段 6 模块地图

```
src/data/economy/            goods.ts（39 种商品）、recipes.ts、business-presets.ts、demand-profiles.ts
src/simulation/economy/
  catalog/                   goods-types.ts、goods-catalog.ts
  inventory/                 inventory-types.ts、inventory-manager.ts、storage-capacity.ts、stock-transfer.ts
  business/                  business-types.ts、business-generator.ts、business-hours.ts、business-operations.ts
  market/                    market-types.ts、price-manager.ts、product-offers.ts
  finance/                   account-types.ts、account-manager.ts、ledger-types.ts、ledger-manager.ts
  transactions/              transaction-types.ts、transaction-engine.ts、purchase-transaction.ts、sales-transaction.ts
  demand/                    demand-types.ts、household-needs.ts、demand-generator.ts、shopping-intent.ts
  production/                production-types.ts、recipe-manager.ts、production-engine.ts
  procurement/               procurement-types.ts、supplier-registry.ts、purchase-order.ts、restock-planner.ts
  economy-events.ts / economy-runtime.ts / index.ts
```

依赖方向：`data → core`、`simulation/economy → world + simulation（不含 render / UI）`。
经济层不 import three / react / DOM，输出对象一律可 JSON 序列化。

## 6. 与任务书的偏离（全部记录在案）

| 任务书建议 | 实际做法 | 原因 |
| --- | --- | --- |
| `src/data/economy/*.json` | `*.ts` 配置模块 | 与仓库现有 `src/data/styles*` 一致，编译期类型校验 |
| `BusinessEntity` 直接扩展阶段 3 的 `Business` | 新建 `EconomyBusiness` 一对一引用 | 不动既有快照 / 面板输出 |
| 需求类别含「住宿」 | 服务商品 `lodging` 一单位 = 一晚 | 客店按夜结算，库存不适用 |
| 动态价格第一版只留接口 | 稳定价格为主 + 库存稀缺限幅（±15%） | 任务书要求「波动需限幅平滑」 |

## 7. 下一步

按 Sprint 1 开始：商品目录 → 库存与批次 → 单元测试；随后商业主体与定价、账户与交易、居民需求消费、
生产、采购物流、UI 与场景、完整七天循环与验收。

## 8. 实现落地后的修订

本节记录审计落笔之后、经济系统实际写进 `src/simulation/economy/` 时发生的偏离与补全。上文 1–7 节保持原样，不改写；本节只追加核对结论。审计对象（阶段 3 `Business`、日程、行人、运输）在整个落地过程中未被修改，`EconomyBusiness` 仍是与 `Business` 一对一引用的独立实体。

### 8.1 概念映射的落地情况

| 审计设想 | 落地实现 | 结论 |
| --- | --- | --- |
| 商品与单位 | `src/data/economy/goods.ts`（39 种商品、7 类、8 种单位）、`catalog/goods-types.ts`、`catalog/goods-catalog.ts` | 一致，单位枚举写成 `GOODS_UNITS` |
| 库存与批次 | `inventory/inventory-manager.ts`、`inventory-types.ts`、`storage-capacity.ts`、`stock-transfer.ts` | 一致，批次 FIFO 与预留都在 |
| 五类账户 | `finance/account-types.ts:1` 的 `resident | household | business | warehouse | operator` | 一致，`warehouse` 与 `business` 是分开的持有者 |
| 流水与平衡 | `finance/ledger-manager.ts`、`ledger-types.ts`（8 类 `LedgerCategory`） | 一致，且账本借贷可断言相等 |
| 动态价格 | `market/price-manager.ts` 的稳定价 + 库存稀缺限幅（±15%） | 一致，限幅在 `adjustFor` 内夹住 |
| 服务类商品 | 3 条 `storable: false` 的服务商品 | 一致，饭/茶饮/客房只结算钱，不经库存 |
| 采购走阶段 5 运输 | `procurement/procurement-system.ts` 与 `transport-dispatcher.ts:166` | 一致，`enqueueRestock` 是采购下单的唯一出口 |
| 店铺 UI | `src/ui/economy/`（13 个文件，含业态、报价、库存、交易、采购、仓储、生产、图表六个面板） | §3 缺口清单里这一行已落地 |

### 8.2 审计未预见、实现中新增的部分

1. **外来河运货源**（`procurement/external-supply.ts`）：审计只覆盖了店铺之间的采购，实际补上了「码头堆场 → 车队 → 货栈」这一条，用来给货栈补货，货栈再作为 38 家店的供应商。经济层只承担码头之后的一段，河段仍属阶段 5。
2. **共用堆场**（`economy-runtime.ts:598`）：不是每家店都有装货院，90 米内的店并到最近的公共堆场，避免为 38 家店各造一个装卸点。
3. **分红机制**（`economy-runtime.ts:465`）：零售收入会沉淀在店铺账户里，按「超留存的 30% 分给店主家庭」回流，否则一周之内居民端就无钱可花。
4. **事件流**（`economy-events.ts`）：六类事件、定容 240 条，是 UI 唯一允许回放的状态来源。
5. **只读门面**（`economy-types.ts` 的 `EconomySnapshot` 与引擎的 `economySummary`/`economySnapshot`/`economyBusinesses`）：引擎只暴露四个只读方法，运行时内部状态不出经济层。

### 8.3 与审计第 5 节模块地图的偏差（需决策，未擅自改代码）

- 模块地图（`:110`、`:118`）与磁盘实际内容有 3 处不符，均为「地图里有、代码里没有」：
  - `src/data/economy/demand-profiles.ts`（`:110`）不存在；`src/data/economy/` 实际只有 `goods.ts`、`recipes.ts`、`business-presets.ts` 三个文件**（模拟参数，非史料数值）**。需求模板落在 `src/simulation/economy/demand/household-needs.ts:16`，以「按人口、就业、日序生成需求」的函数形式存在，而不是数据侧的画像表。
  - `demand/demand-generator.ts` 与 `demand/shopping-intent.ts`（`:118`）不存在；`demand/` 实际是 `demand-types.ts`、`household-needs.ts`、`store-choice.ts`、`shopping-system.ts`、`index.ts` 五个文件。需求生成的职责在 `shopping-system.ts` 的 `planDemand`（`:104`），意图类型在 `demand-types.ts:14`，二者没有拆成独立文件。
- 业态清单也有一处命名漂移：第 2.5 节结论（`:71-72`）列的是「酒楼 / 茶坊 / 布庄 / 药铺 / 杂货铺 / 客店 / 粮店 / 鱼肉店 / 香铺 / 木作 / 车作 / 货栈」12 个中文名；实现里 `TradeKind`（`src/simulation/economy/business/business-types.ts:5`）是 `restaurant | teahouse | inn | cloth-shop | pharmacy | grocery | food-shop | incense-shop | wine-shop | carpenter | cart-workshop | warehouse`——「粮店」「鱼肉店」合并为 `food-shop`，另新增 `wine-shop`（酒楼分号）。数量仍是 12，但口径不同。
- 影响：不影响运行时行为，但会让后来者按地图找不到代码、也找不到「地图里那两个文件本该承担什么」。建议由 Lead 决定是修订第 5 节的模块地图，还是补出这两层文件。

### 8.4 七天实测（落地后的当前数值）

- 世界：38 家商业主体、39 种商品、24 户 / 100 名居民、2 座货栈、码头 15。
- 七天（10,080 分钟）：完成交易 1,417 笔、售出 2,503 件、营业额 59,122 文；尝试 1,718 笔（失败 301）；需求单 1,842 创建 / 1,417 完成 / 425 取消；平均步距 79.7 米、平均客单 42 文。
- 行为口径一：服务类（`meal` / `tea-service` / `lodging`）只结算钱、不入家庭库存——`settle` 仅在 `goods.storable` 时传 `buyerInventoryId`（`shopping-system.ts:264`），不再被 `not-storable` 拒绝，酒楼 4,427 文、茶坊 2,472 文的营业额由此来自真实成交。
- 行为口径二：布料需求改为每天 22% 概率、每 7 天保底一次（`household-needs.ts:33`），布庄一周 4,071 文，每天都有开张机会。
- 供给：采购单 268 单 / 267 收货 / 1 单在途 / 2,851 件 / 59,318 文；外来河运 228 单 / 3,402 件 / 61,005 文；生产 29 单 / 194 件 / 原料 99 单位。
- 账目：期末库存 4,887 件、账面价值 133,523 文；货币总量恒为 500,000 文；`operator` 余额 468,875 文；账本借贷相等；事件流一周记 2,798 条。
- 分业态周营业额：食店 44,077、茶坊 2,472、布庄 4,071、药铺 2,515、杂货铺 1,090、酒楼 4,427、香铺 470、木作 0；客店、车作、货栈为 0。
- 质量门槛：`tests/economy` 27 个文件 / 150 个用例全绿，`npx tsc -b` 0 错误。

### 8.5 遗留问题（并入阶段 7 待办）

- 生产通道在货架补满后停止，一周仅 29 单。
- 单日探针耗时从 4.24 秒涨到 23.55 秒（意图与账本保留窗口随天数增长）。
- 客店、车作与木作零零售：没有旅客流、没有家庭购车需求，木作的有形货一周也没有成交。
- 交易失败 301 笔，多为结算瞬间的资金与库存变化，尚未按原因分类统计。


### 8.6 后续世界构成变动（阶段 2.5.4）

阶段 2.5.4 为大地块增补三座四合院宅邸后，默认世界变为 57 栋建筑（51 街屋 + 6 地标）、60 地块、31 家店铺、33 家商业主体、20 户 / 100 人、就业 43 人。本节与前文的 38 家 / 24 户 / 1,417 笔 / 59,122 文是阶段 6 交付提交 `1853421` 的实测快照，不按新世界重算；阶段 6 功能测试与构建仍全绿（99 文件 / 686 用例）。

### 8.7 河岸商业带（阶段 2.5.5）

阶段 2.5.5 增加沿河连续商业排屋后，默认世界变为 63 栋建筑（57 街屋 + 6 地标）、66 地块、37 家店铺、21 户 / 100 人、就业 43 人。河岸 13 栋里只有前 7 栋进入经济层（`RIVERFRONT_BUSINESSES = 7`），其余 6 栋是 scenic 店面，因此商业主体仍是 33 家、工作点 52 个、`unstaffed = 0`；阶段 6 的成交与财务快照仍以提交 `1853421` 为准，不按新世界重算。