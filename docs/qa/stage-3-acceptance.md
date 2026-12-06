# 阶段 3 验收记录：城市时间引擎与居民生活模拟

验收对象：little-town-3d 在阶段 2.5 交付之上的阶段 3 增量。
验收时间：随本轮交付一并记录；所有数字均为本机实测，命令与输出见下。

## 1. 验收命令与结果

| 命令 | 结果 |
| --- | --- |
| `npm run typecheck`（tsc -b） | 0 错误，无输出 |
| `npm run test -- --run` | 33 个测试文件 / 242 个用例全过 |
| `npm run build` | 4.61 s，`dist/assets/index-C_Rr7ZmD.js` 1,123.32 kB（gzip 316.64 kB）、CSS 11.23 kB（gzip 2.72 kB） |

阶段 2.5 基线是 20 文件 / 146 用例；阶段 3 新增 13 个测试文件 / 96 个用例，总计 242 用例中无失败、无跳过。

## 2. 测试文件清单（tests/simulation）

| 文件 | 用例 | 覆盖对象 |
| --- | --- | --- |
| clock/clock-boundaries.test.ts | 7 | 跨日进位、边界分钟、事件触发窗口 |
| clock/simulation-clock.test.ts | 8 | 倍速推进、暂停、快进、单步 |
| residents/resident-generator.test.ts | 7 | 人口生成、性别/年龄分布、确定性 |
| residents/resident-identity.test.ts | 7 | 姓名、lifeStage 阈值、ID 唯一 |
| residents/resident-registry.test.ts | 6 | 注册表查询、按 id/家庭检索 |
| households/household-generator.test.ts | 7 | 家庭规模分布、成员关系、户主 |
| households/housing-assignment.test.ts | 7 | 住宅容量上限、入住分配、limitedBy |
| occupations/occupation-generator.test.ts | 7 | 岗位生成、无船码头跳过、岗位类别 |
| occupations/workplace-assignment.test.ts | 8 | 轮次分配、每人一岗、商业记录完整、营业时间双写一致 |
| schedules/schedule-generator.test.ts | 8 | 8 类模板覆盖、时段连续性、地点引用 |
| schedules/schedule-validation.test.ts | 8 | 重叠/空洞/越界/活动-地点/营业时间校验 |
| runtime/resident-scheduler.test.ts | 8 | 当前活动解析、出行占位、跨时段切换 |
| runtime/simulation-integration.test.ts | 8 | 端到端快照、统计自洽、确定性 |

注：`tests/simulation/clock.test.ts`（9 用例）是阶段 2 的 CityClock 遗留测试，不属于阶段 3 增量。

## 3. 人口统计（默认 seed little-town-001 + stylePreset northern-song-bianjing）

| 指标 | 实测 |
| --- | --- |
| 居民总数 | 100 |
| 家庭数 | 24 |
| 儿童 / 成年 / 老年 | 43 / 50 / 7 |
| 就业人口 | 45（任务书目标 80–120 人区间内，容量受限项见 §5） |
| 未就业成年人 | 0 |
| 家庭主妇 | 5 |
| 岗位总数 / 空岗 | 125 / 80 |
| 商业主体 | 38 家，全部有经营或员工 |

现代管线（无 stylePreset）同样可跑：居民 72、家庭 17、就业 0 —— 现代管线没有商业/工作点层，属预期差异而非缺陷。

职业分布（同一 seed，共 100 人）：

| 职业 | 人数 | 说明 |
| --- | --- | --- |
| 店铺掌柜 | 20 | 普通商铺（storefront）经营主体 |
| 船主 | 7 | 有船码头的水运岗位 |
| 老年居民 | 7 | 非就业，访友/含饴/休息为主 |
| 家庭照料者 | 5 | 明确标记的非就业成年人 |
| 茶坊掌柜 | 4 | teahouse |
| 孩童 | 43 | 非就业，模板 child |
| 木匠 | 3 | 手工作坊（workshop） |
| 酒楼掌柜 | 3 | restaurant |
| 药铺掌柜 | 3 | pharmacy |
| 货栈伙计 | 2 | warehouse |
| 客店经营者 | 2 | inn |
| 车匠 | 1 | 手工作坊 |

就业合计 45，恰好等于上表中除老年居民、家庭照料者、孩童以外的总和。商业主体 38 家的类型集合为 {restaurant, inn, warehouse, pharmacy, workshop, teahouse, storefront}。

## 4. 时间引擎与日程实测

| 场景 | 实测 |
| --- | --- |
| 起始时刻 | DAY 01 06:00 |
| 1× 运行 3 秒 | 06:04 → 06:07（Δ3 分） |
| 60× 运行 3 秒 | 07:40 → 10:51（Δ191 分） |
| 暂停后 2.5 秒 | 11:08 → 11:08（冻结），点继续恢复走动 |
| 06:10 活动分布 | 睡眠 43 / 当值 35 / 起居 17 / 用餐 5 |
| 06:10 出行占位 | 待出行 28（travelState = pending-navigation） |
| 日程校验 | 违规 0（含营业时间一致性） |

## 5. 与任务书的偏差（如实记录）

| 项 | 任务书 | 实际 |
| --- | --- | --- |
| 人口 | 目标 80–120 | 100（住宅容量与岗位容量共同决定；`PopulationCapacityReport.limitedBy` 记录受限原因） |
| 岗位填充 | 期望尽量填满 | 125 岗填充 45，空岗 80：成年人只有 50 人，其中 5 名家庭主妇、其余优先分配给商铺；空岗是容量事实，不是 bug |
| 营业时间 | 门店固定开门时间表 | 改为由当班者日程推导（最早开始 −15 / 最晚结束 +15），因为固定表与模板排班互相矛盾（伙计 07:00 上工、门店 07:30 开门） |
| 现代管线 | 未要求 | 一并可用：住宅判定统一走 `deriveHousingCapacity`，现代 31 栋建筑里 17 栋住宅生成 72 名居民；就业为 0 因为没有商业层 |

## 6. UI 验收清单

| 项 | 证据 |
| --- | --- |
| 时间条（DAY/HH:MM、暂停|继续、1/2/5/10/30/60 倍速高亮、当日进度） | docs/screenshots/stage-3/ui-clock.png、ui-bianjing-clock.png |
| 倍速真实生效 | ui-speed60.png 对照 ui-clock.png |
| 暂停冻结 | ui-paused.png |
| 人口概览（总人口/家庭/在工作/在休息/外出/待出行 + 就业比） | ui-bianjing-clock.png 右栏 |
| 活动分布条 | 同上 |
| 居民列表（姓名/ID 搜索、职业与活动双筛选、命中计数） | ui-search.png |
| 居民详情（身份、家庭、住宅、工作地点、当前活动、下一活动、24 小时时间轴、当日日程、家人） | ui-resident-detail.png |
| 定位（住宅/工作地点/目标地点 → 相机移动 + 右栏切建筑 tab） | ui-locate.png、ui-locate-workplace.png |
| 商业面板（38 家营业状态、当班人数、营业时段） | ui-shop.png |
| 现代风格回归 | ui-modern.png：无 pageerror、时间条运行、全部面板正常 |

## 7. 已知限制（未在阶段 3 解决，交由阶段 4 或后续）

1. 居民没有 3D 表现，出行只是 `pending-navigation` 占位，没有沿街移动、避障、交通耗时。
2. 渲染层快照只按 250 ms 节流发布，`TownSimulationSnapshot` 不含 `selectedResident`；详情面板改用 `engine.residentSnapshot(id)` 单查，属接口分工而非缺陷。
3. 工作地点若既无商铺名也无地点名，会回落显示原始 id（如 `wp-bldg-0027`），纯文案瑕疵。
4. 城市光照/天空不随时间变化，夜景与夜市属于阶段 4 之后的题目。
5. 现代管线就业为 0，因为现代世界没有商业与工作点数据。

## 8. 教训

- 时间与排班是两套数据：营业时间若写死在配置里，必然与日程模板漂移；应像本轮一样由排班反推，并让校验器与推导器共用同一个活动集合。
- 岗位分配的执行顺序会改变结果分布：按 slot 顺序会让先出现的 38 家商铺吃光全部成年人；改成「按工作点分组 + 轮次」后每家店至少一人、码头不再全空。
- 住宅判定必须只有一处真值（`deriveHousingCapacity`）；生成器若自己再写一遍 `archetype === "house"`，现代管线就会静默退化到 0 居民。
