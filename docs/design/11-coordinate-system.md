# 坐标系统

## 世界坐标

- 右手坐标系，Y 轴向上，单位为米。
- X = 东，Z = 南，原点在城镇中心。
- 城镇范围：`x ∈ [-width/2, width/2]`，`z ∈ [-depth/2, depth/2]`。

## 类型

- `WorldPoint2 { x, z }`：平面点。
- `WorldPoint3 { x, y, z }`：含高度点。
- `WorldBounds { minX, maxX, minZ, maxZ }`：轴对齐包围盒。

## 几何工具（coordinate-utils）

- `polygonArea` / `polygonAbsArea`：鞋带公式面积。
- `polygonCentroid`：多边形质心（退化时回退顶点均值）。
- `pointInPolygon`：射线法内点判定。
- `ensureCCW`：归一化为逆时针。
- `distanceToPolygonEdge`：点到多边形边的最小距离。
- `polygonWithinBounds`：多边形是否完全在包围盒内。

文件：`src/world/coordinates/`。
