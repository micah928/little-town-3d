# 61 · 商品目录（Goods Catalog）

> 模块位置：商品目录是整条经济链最底层的数据字典——库存按 goodsId 记批次、市场按 goodsId 报价、配方按 goodsId 配比、居民需求按 goodsId 下单；它一变，下游四个子系统同时跟着变。

## 1. 边界与职责

**做什么**

- `src/data/economy/goods.ts` 提供 44 种商品的静态定义：数组 `GOODS` 从 `src/data/economy/goods.ts:8` 开始，id 索引 `GOODS_BY_ID` 在 `src/data/economy/goods.ts:68`。
- `src/simulation/economy/catalog/goods-types.ts` 定义分类、计量单位与单条商品的形状：`GoodsCategory`（`src/simulation/economy/catalog/goods-types.ts:1`）、`GoodsUnit`（`:3`）、`GOODS_UNITS`（`:5`）、`GoodDefinition`（`:42`）。
- `src/simulation/economy/catalog/goods-catalog.ts` 把静态数组包成只读目录并在构造时校验：`GoodsCatalog`（`src/simulation/economy/catalog/goods-catalog.ts:10`）、`require`（`:30`）、`byCategory`（`:48`）。

**不做什么**

- 不定价。商品只带两条基准价 `basePrice`（`src/simulation/economy/catalog/goods-types.ts:48`）与 `wholesalePrice`（`:50`），零售价由 `src/simulation/economy/market/price-manager.ts:65` 的 `priceFor` 现算（见 64 篇）。
- 不管库存、不记数量、不碰账户，也不生成需求单。
- 不记录「哪家店卖它」：业态与商品的组合落在 `src/data/economy/business-presets.ts`（见 63 篇），同一件商品因此可以同时被食店和杂货铺售卖。
- 不写考据结论：分类与单位是模拟设定，见第 3 节的免责声明。

**import 方向**

- `src/data/economy/goods.ts` 是叶子模块，只依赖 `goods-types.ts`；`data/` 层禁止 import three / react / DOM（AGENTS.md 模块依赖约束第 3 条）。
- `catalog/` 单向被 `simulation/economy/` 下的 inventory、market、production、demand、procurement 引用；商品目录不反向 import 任何业务模块，保证它可以在 Node 里单独跑测试。

### 数据流

1. `goods.ts` 的数据在 `GoodsCatalog` 构造时被索引并校验（`src/simulation/economy/catalog/goods-catalog.ts:21-23`）；
2. 收货时 `receive`（`src/simulation/economy/inventory/inventory-manager.ts:70`）先读 `storable`（`src/simulation/economy/catalog/goods-types.ts:59`）决定能否开批次；
3. 报价时 `priceFor`（`src/simulation/economy/market/price-manager.ts:65`）以成本乘加成，`wholesalePriceFor`（`:73`）单独给供应商用；
4. 配方用 goodsId 表述投入与产出（`src/data/economy/recipes.ts:7`）；
5. 需求模板按 goodsId 生成需求单（`src/simulation/economy/demand/household-needs.ts:16`）。

这五条都是单向读：商品目录永远不知道谁在读它。

## 2. 数据结构

### 2.1 分类与单位

`GoodsCategory`（`src/simulation/economy/catalog/goods-types.ts:1`）是 7 类联合：
`food | drink | textile | medicine | household | material | service`。

`GoodsUnit`（`:3`）与常量数组 `GOODS_UNITS`（`:5`）定义 8 种计量单位：
`piece | jin | dou | pi | bag | basket | portion | barrel`；`isGoodsUnit`（`:62`）给外部做运行时校验。

### 2.2 单条商品 `GoodDefinition`（`src/simulation/economy/catalog/goods-types.ts:42`）

| 字段 | 行号 | 作用 |
| --- | --- | --- |
| `id` / `name` | :43-45 | goodsId 是全系统主键，库存、报价、配方、需求都按它引用 |
| `category` | :46 | 7 类之一，决定单位与是否可入库 |
| `unit` | :47 | 8 个单位之一 |
| `basePrice` | :48 | 基础价，零售定价的成本下限 |
| `wholesalePrice` | :50 | 批发价，供应商报价的成本基准 |
| `weightPerUnit` | :51 | 单件重量（kg），容量判断用 |
| `perishable` / `shelfLifeMinutes` | :53 / :54 | 是否会过期、保质期分钟数 |
| `storageType` | :55 | 存放类型标签 |
| `freightType` | :57 | 映射阶段 5 的货种，决定走车还是走船 |
| `storable` | :59 | 能否入库；3 种服务类为 false |

### 2.3 44 条数据（`src/data/economy/goods.ts`）

`GOODS`（`src/data/economy/goods.ts:8`）按分类分块书写：

| 分类 | 行区间 |
| --- | --- |
| food | `src/data/economy/goods.ts:10-21` |
| drink | `:24-26` |
| textile | `:29-35` |
| medicine | `:38-41` |
| household | `:44-53` |
| material | `:56-60` |
| service | `:63-65` |

`GOODS_BY_ID`（`src/data/economy/goods.ts:68`）是 id 到定义的 Map，供 catalog 建索引时免二次遍历。

节令商品在同一目录内追加：`zongzi`（粽子）、`mooncake`（月饼）、`festival-lantern`（花灯）、`peach-wood-charm`（桃符）、`mugwort-bundle`（艾草）。节庆呈现只引用这些 id，不另建商品表：`festivalMarketGoods(definitionId)`（`src/simulation/events/festival-presentation.ts`）按节庆返回特色货，摊位、家庭需求与事件卡都从这一处读取。

### 2.4 目录与校验

- `GoodsCatalog`（`src/simulation/economy/catalog/goods-catalog.ts:10`）：构造时建索引并跑校验，不合格直接抛错（`:21-23`），因此下游拿到的目录一定是自洽的。
- `require(goodsId)`（`:30`）：未知商品抛错而不是返回 undefined，避免库存里出现悬空 goodsId。
- `byCategory(category)`（`:48`）：只读列表，供需求模板与 UI 分类展示。
- `GoodsCatalogIssue`（`:4`）与纯函数 `goodsCatalogIssues(defs)`（`:57`）：不依赖类的校验入口，测试与数据自检共用。

校验四条规则：

1. `wholesalePrice` 不得高于 `basePrice`（`:75`）；
2. `storable` 的商品必须有正重量（`:79-81`）；
3. `service` 类商品必须没有重量（`:83-84`）；
4. `perishable` 的商品必须有 `shelfLifeMinutes`（`:86`）。

## 3. 决策与理由

1. **用 TypeScript 常量而不是 JSON。**
   理由：`GoodDefinition` 能在编译期卡住 44 条数据的字段拼写与必填项，仓库既有 `src/data/styles/**` 也都是 TS 配置；换 JSON 需要额外的 `resolveJsonModule` 与运行时校验。这一条与 `docs/design/60-existing-economy-system-audit.md` 第 4 节决策 2 保持一致。
2. **批发价不得高于基础价（`src/simulation/economy/catalog/goods-catalog.ts:75`）。**
   理由：供应商报价以批发价为成本基准，零售价 = `max(1, round(cost × markup × adjust))`（`src/simulation/economy/market/price-manager.ts:70`）。若批发价高于基础价，零售成本会从源头压过基础价，价格信号失真。
3. **服务单独成第 7 类，并强制无重量（`src/simulation/economy/catalog/goods-catalog.ts:83-84`）。**
   理由：酒菜、茶饮、客房在物理上不可入仓、不可装车；混进 material 会让容量与运输计算全部失真。单列一类后 `storable = false`（`src/simulation/economy/catalog/goods-types.ts:59`）成为唯一开关，交易引擎只需判一个布尔（见 65 篇）。
4. **`storable` 与 `freightType` 分成两个字段。**
   理由：茶叶既入库也走船运，客房可售但不可运输；两个维度独立，库存与运输才能各自短路，不必在两个模块里互相查询。
5. **单位只做语义标签，不参与换算。**
   理由：斗、匹、担在宋代是不同量纲，实现里没有做换算表；重量一律由 `weightPerUnit`（`src/simulation/economy/catalog/goods-types.ts:51`）承担，容量因此只有「件」与「kg」两个口径（见 62 篇）。把单位换算塞进商品目录会让 inventory 依赖一套并不存在的度量衡数据。
6. **越界定义直接抛错，不返回 undefined（`src/simulation/economy/catalog/goods-catalog.ts:21-23`、`:30`）。**
   理由：悬空 goodsId 会在几轮之后才以「库存对不上」「价格是 1 文」的形式暴露，定位成本远高于启动即失败。

> 本节涉及的分类划分、8 种单位、批发价与基础价的倍数关系、单位重量，全部是**模拟参数，非史料数值**；与宋代实际物价、度量衡没有对应关系，不得当作考据结论引用。

7. **数据按分类分块、行区间稳定（`src/data/economy/goods.ts:10-60`）。**
   理由：44 条定义挤在一个数组里，按类分块让新增商品只在对应块末尾追加一行，diff 不横跨整文件；这些行区间同时充当文档与测试的稳定锚点。

## 4. 实测

- 商品规模：44 种商品、7 个分类、8 种计量单位（`src/data/economy/goods.ts:8`、`src/simulation/economy/catalog/goods-types.ts:5`）。
- 使用它的世界：汴京 seed `little-town-001`，38 家商业主体、24 户 100 居民、2 座货栈、码头 15 处。
- 一周（10,080 分钟）的经济规模由这些商品承载：完成交易 1,417 笔、售出 2,503 件、营业额 59,122 文。
- 质量门槛：`tests/economy` 27 个测试文件 / 150 个用例全绿，`npx tsc -b` 0 错误（本简报写作时状态）。
- 节令货供给侧：货栈 `productIds` 与 `restock` 覆盖全部 41 种可入库商品，`tests/economy/catalog/festival-goods.test.ts` 锁定该不变量；元宵灯市的真实摊位在集成测试中卖出了 `festival-lantern`。

## 5. 已知限制

- **单位无换算。** 一斗米与一匹布在容量上都算 1 个 unit，只能靠 `weightPerUnit` 区分轻重；`jin` 与 `dou` 之间没有系数。
- **没有品质、产地、季节维度。** 同一 goodsId 的两次采购只体现为成本不同的批次（见 62 篇），不存在「上等」「次等」。
- **服务类商品的不可售原因无法归因到库存。** 它们 `storable = false`、无重量，交易引擎只在调用方给了 `buyerInventoryId` 时拒绝服务类（`transaction-engine.ts:53`），购物系统对服务类不传库存（`shopping-system.ts:264`），因此餐饮、茶饮的成交只体现在流水上，库存里没有痕迹。
- **商品目录覆盖不到部分业态的经营需要。** 客店（`lodging`，`src/data/economy/goods.ts:60`）与车作（`cart-part`，`:54`）在七天探针里零售额为 0：`household-needs.ts` 不生成住宿与车辆需求，客店随附的 `meal` / `wine` 报价（`src/data/economy/business-presets.ts:64`）同样一张未成交——原因未在探针里分离（待阶段 7），本篇只记事实（见 63/69 篇）。
- **无价格历史。** 目录只存基准价，历史成交价散在交易流水里，没有按 goodsId 聚合的时序。
- **goodsId 一旦发布不能改名。** 库存批次（`src/simulation/economy/inventory/inventory-types.ts:4`）、交易流水（`src/simulation/economy/transactions/transaction-types.ts:21`）与需求单（`src/simulation/economy/demand/demand-types.ts:18`）都硬引用它，改名等于历史数据悬空。
- **分类没有排序权重。** 顺序就是 `GOODS` 的书写顺序，面板无法按销量或毛利重排。

