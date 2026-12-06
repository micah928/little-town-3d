# 道路网络

## 结构

Manhattan 网格：纵向道路（沿 Z，固定 X）× 横向道路（沿 X，固定 Z）。

- `RoadNode`：intersection（路口）或 endpoint（触及城镇边界的端点）。
- `RoadEdge`：连接两个节点，带类型与宽度，`points` 为中心线折线。

## 生成规则（roads.ts）

1. 在每对纵向×横向交点生成 intersection 节点。
2. 每条纵向道路在 z=±depth/2 生成端点，并把沿线节点串成 edge 链。
3. 横向道路同理。
4. edge 宽度取自 `config.roadWidths[type]`（arterial 12 / collector 8 / local 6）。

## 渲染（RoadRenderer）

- 沥青面：按 edge 长度×宽度铺平面。
- 人行道：两侧各 `sidewalkWidth` 宽。
- 中心虚线：arterial/collector 每 4m 一段。
- 所有平面合并为单个 BufferGeometry 减少draw call。
