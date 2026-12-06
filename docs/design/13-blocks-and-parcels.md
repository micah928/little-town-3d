# 街区与地块

## 街区（blocks.ts）

由相邻道路中心线围成的矩形，向内缩进 `roadWidth/2 + sidewalkWidth`，得到建筑可用地。城镇边界视为外圈道路。宽或深小于 8m 的过窄条带跳过。

每个 `TownBlock` 含 id / polygon / center / area / zone / parcelIds。

## 地块（parcels.ts）

对每个非公园街区做递归二分：

- 沿长边切分，切点比例 0.35~0.65（RNG 驱动）。
- 子矩形面积 ≤ `targetParcelArea × 1.4` 时停止。
- 保证切分后每块 ≥ `minParcelArea`（由最小边长 √minArea 保护）。
- 公园街区不细分。

每个 `Parcel` 含 id / blockId / polygon / center / area / zone / setback / buildingId?。
