# 分区与建筑

## 分区规则（zoning.ts）

按到城镇中心的曼哈顿距离计算 centrality，降序排列后分配：

- 中心区（centrality > 0.82）→ commercial（有配额）。
- 中环且邻近 arterial → office 或 commercial。
- 大地块 + 概率 → civic（school/civic_center/clinic 用地）。
- 大地块 + 概率 → park。
- 其余 → residential（主导）。

保证：至少 1 个 commercial、至少 1 个 office/civic 区域、parkChance>0 时至少 1 个公园。

## 建筑类型（buildings.ts）

8 类：house / townhouse / apartment / shop / office / school / civic_center / clinic。

- 类型由 zone + 地块面积 + RNG 决定。
- 层数：house 1–2，townhouse 2–3，apartment/office 由 min/max 高度与 floorHeight 推算，school/civic/clinic 2–4。
- 屋顶：house/townhouse 坡屋顶，其余平顶。
- 占地率：按类型 0.35~0.8，在地块内再留 setback。
- 以 `buildingDensity` 概率决定地块是否放建筑。

每个 `Building` 含 id / parcelId / blockId / zone / type / position / width / depth / height / floors / rotation / roofType / colorVariant / entrance / footprintArea。
