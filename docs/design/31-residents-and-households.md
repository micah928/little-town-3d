# 31 · 居民与家庭

> 阶段 3 · 代码入口：`src/simulation/residents/`、`src/simulation/households/`
> 数据来源：汴京 `little-town-001` + `northern-song-bianjing`（居民 100 / 家庭 24）；现代管线（居民 72 / 家庭 17）
> 截图：`docs/screenshots/stage-3/ui-resident-detail.png`、`ui-search.png`、`ui-locate.png`（均 1600×900）

## 1. 两层职责与生成顺序

| 层 | 目录 | 输入 | 产出 | 不做什么 |
| --- | --- | --- | --- | --- |
| 居民 | `src/simulation/residents/` | seed、户内年龄与关系 | `Resident` + 三套索引 | 不判定住宅容量 |
| 家庭 | `src/simulation/households/` | seed、建筑表 | `Household` + 容量判定 + 关系图 | 不排日程、不分岗 |

入口只有一次（`src/simulation/population-world.ts:54-59`）：`seed = `${town.seed}:population`` → `generateHouseholds`。后续的商业、岗位、日程全部建立在这一批人上（`:61-85`）。人口在运行期不再增长，这是本模块最硬的边界。

## 2. 居民身份模型

| 字段 | 类型 | 含义 | 位置 |
| --- | --- | --- | --- |
| `id` | `string` | `res-` + 4 位序号 | `src/simulation/residents/resident-generator.ts:34` |
| `name` | `ResidentName` | 姓、名、全名、户名标签 | `src/simulation/residents/resident-names.ts:33-38` |
| `age` | `number` | 年龄，生成时确定 | `src/simulation/residents/resident-types.ts:22-35` |
| `lifeStage` | `"child" \| "adult" \| "elder"` | 由年龄派生 | `src/simulation/residents/resident-types.ts:7-11` |
| `householdId` | `string` | 所属户 | `src/simulation/residents/resident-types.ts:22-35` |
| `homeBuildingId` | `string` | 住宅建筑 id | 同上 |
| `occupationId?` | `string` | 职业 id，可分岗后回填 | 同上 |
| `workplaceId?` | `string` | 工作点 id | 同上 |
| `scheduleId` | `string` | **恒为空串**（见 §9） | `src/simulation/residents/resident-generator.ts:40` |
| `profile` | `ResidentProfile` | 角色、描述、性格标签、外观预设 | `src/simulation/residents/resident-types.ts:13-20` |

三条容易被误读的点：

- `id` 的序号来自 `residents.length`（`src/simulation/households/household-generator.ts:98`），因此 id 与"生成到第几个人"绑定，不是稳定的人名键。
- `profile.appearancePreset` 的字段注释明确写着"当前渲染器未使用"（`src/simulation/residents/resident-types.ts:13-20`）。
- 没有 `gender` 字段：`female` 只在 `createResident` 内部用于选名（`src/simulation/residents/resident-generator.ts:25`），不落库。

## 3. 命名由 seed 命名空间决定

| 池 | 数量 | 位置 |
| --- | --- | --- |
| 宋式姓 | 30 | `src/simulation/residents/resident-names.ts:4-8` |
| 男名 | 20 | `src/simulation/residents/resident-names.ts:10-13` |
| 女名 | 20 | `src/simulation/residents/resident-names.ts:15-18` |
| 中性名 | 10 | `src/simulation/residents/resident-names.ts:20-22` |

`generateResidentName(seed, index, female)`（`src/simulation/residents/resident-names.ts:33-38`）的规则：

| 步 | 行为 | 位置 |
| --- | --- | --- |
| 1 | 取 `rng = `${seed}:resident-name:${index}`` | `:34` |
| 2 | 姓从 30 个里随机 | `:35` |
| 3 | 按性别选男名池或女名池 | `:36` |
| 4 | `rng() < 0.86` 用性别池，否则用中性池 | `:37` |
| 5 | `address = `${surname}家`` | `:38` |

调用方传入的 seed 已经是 ``${town.seed}:population``（`src/simulation/population-world.ts:54`），所以完整命名空间是 `<town.seed>:population:resident-name:<index>`。换 seed 换名；户结构改变会改变序号，也会换名。

## 4. 年龄与生命阶段

| 阶段 | 年龄 | 判定 | 直接后果 |
| --- | --- | --- | --- |
| `child` | 0–17 | `age <= 17`（`src/simulation/residents/resident-types.ts:4-11`） | 不进招聘池；分岗时 `occupationId = "child"`（`src/simulation/occupations/workplace-assignment.ts:101-110`） |
| `adult` | 18–59 | 其余 | 唯一可被雇佣阶段（`src/simulation/occupations/workplace-assignment.ts:46`） |
| `elder` | 60+ | `age >= 60`（`src/simulation/residents/resident-types.ts:4-11`） | 不进招聘池；`occupationId = "elder"`（`src/simulation/occupations/workplace-assignment.ts:101-110`） |

边界案例：`size >= 5` 的家庭会追加 18–26 岁的 grown child（`src/simulation/households/household-generator.ts:58-66`）。这个称谓是"子女"，但按 `lifeStageForAge` 已经是 `adult`，会进入招聘池。**关系称谓与生命阶段是两套口径**，不能互推。

`lifeStageForAge` 是纯函数，不存表、不随时间变化（`src/simulation/residents/resident-types.ts:7-11`）。

## 5. 家庭规模分布

`SIZE_TABLE`（`src/simulation/households/household-generator.ts:21-28`）直接写死权重，合计 1.00：

| 户规模 | 权重 | 说明 |
| --- | --- | --- |
| 1 | `0.03` | 独居 |
| 2 | `0.07` | 夫妻 |
| 3 | `0.16` | 夫妻 + 1 孩 |
| 4 | `0.26` | 夫妻 + 2 孩 |
| 5 | `0.28` | 夫妻 + 2 孩 + 长辈（或成年子女） |
| 6 | `0.20` | 再加一位长辈 |

`pickSize` 按权重归一化后取一次随机（`src/simulation/households/household-generator.ts:30-38`）。它**不看剩余容量**：先摇规模，再由 `Math.min(capacity.maxResidents, pickSize(...))` 夹住（`:91`）。

## 6. 户内成员规划

| 户规模 | 追加成员 | 年龄 | 关系 |
| --- | --- | --- | --- |
| 1 | head | 28–52 | `head` |
| ≥2 | spouse | `max(20, headAge - 0..8)` | `spouse` |
| ≥3 | 第一个孩子 | 3–16 | `child` |
| ≥4 | 第二个孩子 | 1–13 | `child` |
| ≥5 | `rng() < 0.5` → grown child 18–26，否则 parent 60–78 | 见左 | `child` / `parent` |
| ≥6 | 再追加一位 parent | 60–78 | `parent` |

规则在 `src/simulation/households/household-generator.ts:50-69`：家主年龄先摇（`:52`），之后逐条追加并 `slice(0, size)`（`:68`）。关系中文名在 `RELATION_LABELS`（`src/simulation/households/household-types.ts:17-25`）。

## 7. 住宅与容量

`deriveHousingCapacity(building)` 同时服务两条管线（`src/simulation/households/housing-capacity.ts:17-36`）：

| 管线 | 是否住宅的判定 | 位置 |
| --- | --- | --- |
| 汴京 | `building.historical.archetype === "house"` | `src/simulation/households/housing-capacity.ts:18-23` |
| 现代 | `building.type` ∈ `house` / `townhouse` / `apartment` | `src/simulation/households/housing-capacity.ts:21-23` |
| 其他 | `residentialEnabled: false`，被 `generateHouseholds` 过滤 | `src/simulation/households/household-generator.ts:78-79` |

容量公式：

| 量 | 计算 | 位置 |
| --- | --- | --- |
| `roomy` | `Math.round(footprintArea / 45)` | `src/simulation/households/housing-capacity.ts:27` |
| `maxResidents` | `Math.max(4, Math.min(7, 4 + (floors - 1) + (roomy > 1 ? 1 : 0)))` | `src/simulation/households/housing-capacity.ts:28` |
| `householdCapacity` | 恒 `1` | `src/simulation/households/housing-capacity.ts:33` |
| `source` | `"house"` / `"none"` | `src/simulation/households/housing-capacity.ts:3-10` |

注意 `:28` 加的是 `(roomy > 1 ? 1 : 0)` 这个**布尔值**，不是 `+ roomy`：再大的宅子也只多 1 个名额，单宅容量恒在 4–7 之间。

## 8. 容量是硬约束与容量报告

| 约束 | 实现 | 位置 |
| --- | --- | --- |
| 一宅一户 | `houseIndex = households.length`，户 id `hh-` + 3 位；`householdCapacity` 恒 1 | `src/simulation/households/household-generator.ts:89`、`:101`、`src/simulation/households/housing-capacity.ts:33` |
| 一户不超容量 | `size = Math.min(capacity.maxResidents, pickSize(rng))` | `src/simulation/households/household-generator.ts:91` |
| 达标即停 | `residents >= target` 时 `break`，不再开新户 | `src/simulation/households/household-generator.ts:87` |

`PopulationCapacityReport`（`src/simulation/households/housing-capacity.ts:38-46`）字段：

| 字段 | 含义 |
| --- | --- |
| `residentialBuildings` | 参与容量求和的住宅数 |
| `totalCapacity` | 容量总和 |
| `targetResidents` | 目标人口（默认 100，`src/simulation/population-world.ts:24`） |
| `generatedResidents` | 实际生成数 |
| `householdCount` | 户数 |
| `limitedBy` | `"target"` / `"housing"` / `null` |
| `note` | 中文说明文案 |

判定只有一行（`src/simulation/households/household-generator.ts:120-121`）：人口达标报 `target`，否则一律报 `housing`。类型允许 `null`，代码从不产生。

实测：汴京 100 人 / 24 户，达到目标 → `target`；现代 72 人 / 17 户，未达 100 → 按 `:120-121` 报 `housing`。

边界：`housing` 同时覆盖"人均容量不够"和"每宅 1 户、户数已用尽"两种情况，代码不区分，只靠 `note` 文案区分（`src/simulation/households/household-generator.ts:126-137`）。报告本身没有 UI 消费者：仅 `src/simulation/population-world.ts:44` 持有、`:105` 返回，`src/ui/panels/PopulationPanel.tsx:40-48` 只显示人口 / 家庭 / 在工作 / 休息 / 外出 / 待出行与就业数。

## 9. 双向引用与关系图

| 方向 | 字段 | 位置 |
| --- | --- | --- |
| 户 → 人 | `household.members[].residentId` | `src/simulation/households/household-types.ts:3-6` |
| 人 → 户 | `resident.householdId` | `src/simulation/residents/resident-types.ts:22-35` |
| 人 → 宅 | `resident.homeBuildingId` | 同上 |
| 户 → 宅 | `household.homeBuildingId` | `src/simulation/households/household-types.ts:8-15` |

没有 `household.memberIds` 字段：全仓 grep `memberIds` 0 命中。成员顺序就是生成顺序（`src/simulation/households/household-generator.ts:98-108`），`householdSize` 是 `members.length`（`:116`）。三套索引由 `ResidentRegistry` 维护（`src/simulation/residents/resident-registry.ts:4-35`）：按 id、按户、按住宅。

关系图在 `buildHouseholdRelations`（`src/simulation/households/household-relations.ts:24-76`）另算，不写回 `Household`：

| 关系 | 规则 | 位置 |
| --- | --- | --- |
| 夫妻 | head ↔ spouse 双向 | `src/simulation/households/household-relations.ts:41-44` |
| 父母 / 子女 | `relationToHead === "parent"` 的成员反向标"子女"、对 parent 标"父母" | `:54-56` |
| 年龄推定 | 对方比自己大 12 岁以上 → "父母"，反向按 relative 与否给"子女"或"亲眷" | `:57-59` |
| 同龄 | 互称"亲眷" | `:61-62` |
| 兄弟姊妹 | 年龄差 < 14 的成员互称 | `:65-71` |

关系去重且禁止自环（`:30-36`），只服务 UI 展示，不参与分岗或排班。

`scheduleId` 是空壳：`createResident` 写死空串（`src/simulation/residents/resident-generator.ts:40`），此后没有赋值。真正的链接是 `createSimulationContext` 里的 `schedulesByResidentId`（`src/simulation/simulation-context.ts:34`）。

## 10. UI 如何消费

人口概览读聚合值（`src/ui/panels/PopulationPanel.tsx:40-48`）；居民详情在选中 id 后调 `engine.residentSnapshot`，随快照分钟刷新（`src/ui/panels/ResidentDetailPanel.tsx:41-52`）；定位按钮只在 id 能回查建筑时出现（`:116-119`）。

## 11. 未实现 / 留待阶段 4

| 项 | 现状 | 证据 |
| --- | --- | --- |
| 年龄随时间推进 | `age` 是生成时常量，没有生日、老化、死亡、出生 | `src/simulation/residents/resident-types.ts:22-35` |
| 婚嫁 / 迁入 / 迁出 / 分户 / 合户 | 户在 `generateHouseholds` 里一次成型，运行期不变 | `src/simulation/households/household-generator.ts:75-139` |
| 性别 | 没有 `gender` 字段，`female` 不落库 | `src/simulation/residents/resident-generator.ts:25` |
| 外观 | `appearancePreset` 已生成但渲染器未读取 | `src/simulation/residents/resident-types.ts:13-20` |
| 容量报告上 UI | 已生成但无消费者 | `src/simulation/population-world.ts:44`、`:105` |
| 一户多宅 / 床位粒度 | `householdCapacity` 恒 1，容量到户为止 | `src/simulation/households/housing-capacity.ts:33` |
| 容量变化回溯 | 容量只按建筑静态计算，人口生成后不再重算 | `src/simulation/households/housing-capacity.ts:17-36` |

## 12. 验收

| 项 | 结果 |
| --- | --- |
| 测试 | 33 个测试文件 / 242 个用例全过；`tests/simulation` 13 个文件 / 96 个用例 |
| 身份不变式 | `tests/simulation/residents/resident-identity.test.ts:18-103`：id 唯一、户名 = 家主姓 + "家"、年龄与 `lifeStage` 一致、双向引用完整、一宅一户、同 seed 字节级一致、人口 80–120 且不超总容量 |
| 类型检查 | `npm run typecheck` 0 错误 |
| 构建 | 4.61s；JS 1,123.32 kB（gzip 316.64 kB），CSS 11.23 kB |
| 实测人口 | 汴京 100 / 24 户（儿童 43 / 成年 50 / 老年 7）；现代 72 / 17 户 |
| 截图 | `ui-resident-detail.png`、`ui-search.png`、`ui-locate.png`，均 1600×900 |
