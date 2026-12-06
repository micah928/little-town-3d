# 世界生成规格

## 概述

程序化城市生成管线，输入 `TownConfig`（含 seed），输出完整可 JSON 序列化的 `TownWorld`。

## 生成管线

```
validate config → random context → roads → blocks → zoning → parcels → buildings → parks → props → validation → TownWorld
```

入口：`generateTown({ config })`，定义于 `src/world/generation.ts`。

| 阶段 | 模块 | 输出 |
|------|------|------|
| 道路 | roads.ts | RoadNetwork (nodes/edges) |
| 街区 | blocks.ts | TownBlock[] |
| 分区 | zoning.ts | block.zone |
| 地块 | parcels.ts | Parcel[] |
| 建筑 | buildings.ts | Building[] |
| 绿地 | generation.ts | GreenSpace[] |
| 设施 | landscape.ts | TownProp[] |
| 校验 | validation.ts | ValidationResult |

## 确定性

- 随机源：`seededRandom(seed)`（FNV-1a → mulberry32，见 `src/core/random`）。
- 同 seed + 同 config ⇒ 字节级相同的 TownWorld（测试验证）。
- 所有 ID 按生成顺序用自增序号分配（`block-000`, `parcel-000`, `bldg-0000`），稳定可复现。

## 默认配置

见 `DEFAULT_TOWN_CONFIG`（`src/world/config.ts`）：seed little-town-001, 240×200m，4 条纵向道路，3 条横向道路。

## 边界约束

- world 层（`src/world/**`）禁止 import three.js / React / DOM，保证可在 Node 运行与测试。
- 所有数据为纯 JSON 可序列化结构。
