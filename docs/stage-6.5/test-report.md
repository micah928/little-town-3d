# 阶段 6.5 测试报告

最近更新：2026-11-22（Sprint 6 交付时）

本报告记录阶段 6.5（组团化城市空间）的自动化测试与构建结果。视觉验收见 `visual-acceptance-report.md`，实施细节见 `implementation-report.md`。

## 1. 命令与结果

| 命令 | 结果 |
| --- | --- |
| `npx vitest run` | **112 文件 / 765 用例通过**（10.82 s） |
| `npx tsc -b` | 退出码 0 |
| `npm run build` | 5.75 s 成功（同一产物复跑 5.04 s，字节与哈希一致）；`dist/assets/index-DC7Su6Qh.js` 1,479,853 B、`index-D59StxK8.css` 17,066 B |

三条命令均为 `package.json` 实有脚本，CI 口径一致。构建仍有「chunk > 500 kB」提示，属阶段 2.5 起的既有状态，非本阶段引入。

## 2. 本阶段新增的测试文件

| Sprint | 文件 | 断言要点 |
| --- | --- | --- |
| 1 | `tests/historical/compound-massing.test.ts` | 部件数按原型（宅邸 15 / 官署 12 / 学堂 10 / 寺庙 9）；院墙尺寸等于建筑外框；服务用房角色顺序、朝向、互不重叠 |
| 1 | `tests/historical/compound-layout.test.ts` | 渲染只吃 `CompoundMassing`：只剩门屋时顶点数 < 1/3；删掉 massing 后所有批次为空 |
| 3 | `tests/navigation/courtyard-path.test.ts` | 院落内节点/边数、门腿不穿房间、影壁绕行折点、每间房都有门且只有衙门保留一个不可达房间 |
| 4 | `tests/riverfront/frontage.test.ts` | 指标自洽（`available = occupied + open + gap + seam`）、合法口与断口不重叠、4 层酒楼逐层用途互异、桥头 ≤2 层且不过 6.001 m、临河行 1–2 层占八成以上且三层以上恰好一栋 4 层酒楼、挑台不出水面、同 seed 深比较 |
| 5 | `tests/navigation/landmark-access.test.ts` | 63 个建筑入口与 6 个院落枢纽、15 个码头、4 个桥面节点同属一个步行连通分量；组团内关键房间 1.2 m 内有可达节点 |
| 5 | `tests/transport/stable-access.test.ts` | 车马装卸区数量与「有 stable/stable-yard 的组团」数量相等、点位有边、诊断 0 错 |
| 5 | `tests/riverfront/river-clearance.test.ts` | 临河建筑距水面、泊位不被建筑占、航道节点距离、桥净空未变 |
| 5 | `tests/simulation/venues/venue-capacity.test.ts` | 42 处场所的员工/顾客/服务面积/楼层/入口通行五类容量；4 层酒楼逐层用途；civic 首层座位与门宽取 gate |
| 5 | `tests/simulation/schedules/school-and-temple.test.ts` | 学童 10:00 在学堂（`studying`）、16:00 不在、香客人数区间、僧人在寺、地点 id 全在索引内 |
| 6 | `tests/render/compound-overlay.test.ts` | 每栋组团 4 根框条且贴到院墙；子图层独立开关；院落地块不出院；临河带落在同岸步道；角色统计等于部件总数；同世界两次深比较 |
| 6 | `tests/render/compound-stats.test.ts` | 地块/占地/院落合计与 `TownWorld` 一致且比例为面积加权；类型计数 宅邸 3 / 官署 1 / 学堂 1 / 寺庙 1；房间与入口计数；滨河摘要等于 `frontage` plan |

## 3. 本轮实测（seed `little-town-001`）

| 项 | 值 |
| --- | --- |
| 组团 | 6 栋（衙门 1 / 学堂 1 / 寺庙 1 / 宅邸 3）；部件数：衙门 11、寺庙 10、学堂 11、宅邸 14 / 16 / 13（合计 75） |
| 地块 / 占地 / 占地率 | 3,034 m² / 623 m² / 20.5% |
| 院内开敞 | 17.7%（面积加权） |
| 入口 / 院内路径 | 31 个 / 230.6 m |
| 角色统计 | 院墙 30、庭院 6、门屋 6、仪门 3、正厅 5、影壁 3、厢房 4、仓房 3、书斋 3，其余 12 个角色各 1 |
| 滨河 | 可用岸线 230.8 m / 占用 156.9 m / 经营临河 89.7 m / 合法开敞 52.2 m / 断口 8 段 20.4 m / 连续性 87.8% |
| 实例预算 | 地块+框条 24（6 栋 × 4 根框条）→ 上限 256；入口柱 31 → 上限 128；路径线段 → 上限 512 |

框条与入口柱数量由世界数据决定，上限是常量预算，不随世界增长重建缓冲。

## 4. 手动浏览器验收

| 项 | 方法 | 结果 |
| --- | --- | --- |
| 图层独立性 | `?layers=compounds` 与 `?layers=frontage` 分别加载 | 只开组团时临河带不出现，只开临河面时组团框条不出现；两个开关都关时叠加层整体不挂载 |
| 建筑拾取 | Chrome headless 点击画布中央（宅邸正厅） | 右栏切到「建筑」并显示 `bldg-0015`；选中线框与既有网络高亮正常；1 个 `InstancedMesh` 代理替代原 63 个隐形 mesh |
| 建筑信息面板 | 同上，滚到底部 | 显示「组团 / 院落房间 7 间 · 14 个部件 / 占地率 20.6% / 院内开敞 14.9%」；茶坊显示「楼层用途 1 店面 · 2 雅座 · 3 望台 / 临河挑台 1.15 m」 |
| 现代风格回归 | `?seed=little-town-001` 不带 `style` | 20 街区 / 31 建筑 / 17 户 / 80 人；无「组团」图层与面板；旧 UI 正常 |

## 5. 未覆盖与限制

- 叠加层与面板是只读展示，测试只断言「数据正确 + 实例数量正确」，像素级外观靠第 4 节截图目视。
- 面板数字（占地率、连续性）没有与 6.1 节经济实测联动，仍是空间指标。
- 现代风格下 `compounds` / `frontage` 两个图层、左侧「组团」计数、「组团与临河」面板全部不出现；这一条没有自动化断言，靠截图 14。
