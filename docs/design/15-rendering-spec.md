# 渲染规格

## 视觉风格

精致低多边形 + 现代城市规划可视化。

- 主体：白/浅灰，暖白外墙。
- 道路：淡灰沥青，浅色人行道。
- 玻璃：低饱和蓝灰。
- 绿植：自然绿。
- 点缀：少量砖红/木色。

禁止：卡通鲜艳、赛博朋克、所有建筑同模型。

## 渲染器（src/render/town/）

| 渲染器 | 职责 |
|--------|------|
| GroundRenderer | 草地基面 + 可选网格 |
| RoadRenderer | 沥青/人行道/虚线（合并 geometry） |
| BuildingRenderer | 主体 + 分层玻璃带 + 屋顶 + 入口雨棚，点击选中高亮 |
| ParkRenderer | 公园绿地多边形 |
| TreeRenderer | InstancedMesh 树木（trunk + canopy） |
| StreetFurnitureRenderer | InstancedMesh 按类别：bush/lamp/bench/bin/sign |
| Overlays | Block/Parcel/Zone 半透明叠加层 |

## 性能

- 树木与街道设施使用 InstancedMesh，一实体一 draw。
- 道路平面合并为单个 BufferGeometry。
- 建筑为组件化 mesh，数量中等（~30–60），逐个渲染可接受。

## 交互

- 点击建筑 → 高亮 + 右侧信息面板（ID/类型/层数/高度/街区/地块/面积）。
- 点击空白 → 取消选中。
- 图层开关：roads/buildings/green/blocks/parcels/zones/grid。
