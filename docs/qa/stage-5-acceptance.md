# 阶段 5 验收记录：陆路交通与水运系统

> 数据来源：`tests/transport/` 23 个 Vitest 文件、`initializeTownSimulation` 450 模拟分钟整城运行探针、`npm run build` 实测产物。所有数字均为本地实测，未估算。

## 1. 构建与测试

| 项目 | 结果 |
| --- | --- |
| `npm run typecheck` | 0 错误（tsc -b） |
| `npx vitest run` | 68 文件 / 514 用例通过（8.41 s） |
| `npm run build` | 5.40 s；`dist/assets/index-C1mJKIpQ.js` 1,307.65 kB（gzip 370.69 kB）；`dist/assets/index-2O30LVF0.css` 14.37 kB（gzip 3.24 kB） |

测试构成：阶段 3 收尾 33 文件 / 242 用例，阶段 4 新增 `tests/navigation/` 12 文件 / 99 用例，阶段 5 新增 `tests/transport/` 23 文件 / 173 用例。

## 2. 陆路运输网络（seed little-town-001，汴京风格）

| 指标 | 值 |
| --- | --- |
| 运输节点 | 195 |
| 运输边 | 225（street 110 / alley 40 / riverside 33 / plaza 7 / loading-zone 33 / bridge 2） |
| 堆场（loading zone） | 33（码头 15 / 货栈 2 / 店铺 16） |
| 窄路（usable < 2.2 m） | 35 |
| 网络版本 | `little-town-001:walk:239:269:transport:195:225` |
| `validateTransportNetwork` | valid true，0 error / 0 warning |

通行规则：可用宽度 = 边宽 − 1.4 m（人行余量）；桥面可用宽度 = 边宽 − 2.6 m。虹桥可用 3.4 m，允许全部七类车（长度上限 8 m）；东便桥可用 1.4 m，只允许独轮车 / 人力车 / 轿子，驴车、马车、牛车、驼队必须改走虹桥。

## 3. 行驶实测（450 模拟分钟，05:00 起）

| 指标 | 值 |
| --- | --- |
| 车辆总数 | 22（独轮车 6 / 人力车 4 / 驴车 4 / 马车 3 / 牛车 2 / 驼队 1 / 轿子 2） |
| 终局状态 | moving 7 / waiting 3 / loading 4 / idle 8 / blocked 0 |
| 同时在途峰值 | 17 |
| 总行驶里程 | 1,396.28 m |
| 路径请求 / 命中 / 命中率 | 2,209 / 1,043 / 47.2% |
| 平均单次寻路耗时 | 0.135 ms |
| 窄路占用 / 等待 | 3 / 0 |
| 阻塞车辆 | 0 |

## 4. 水路与桥孔

| 指标 | 值 |
| --- | --- |
| 航道节点 / 边 / 泊位 | 52 / 51 / 15 |
| 航道版本 | `river-bian:waterway:52:51` |
| 船只总数 | 12（漕船 3 / 货船 3 / 客船 2 / 客货 1 / 游船 1 / 渔船 2） |
| 终局状态 | sailing 2 / waiting 3 / docked 1 / unloading 6 / blocked 0 |
| 同时在航峰值 | 5 |
| 航行路径请求 | 836 |
| 过桥次数 | 虹桥 318 / 东便桥 11（合计 329） |
| 降桅次数 | 802 |
| 桥前累计等待 | 1,297.5 模拟分钟 |

桥孔净空由三维桥体几何算出（`bridgeClearanceConfig`，不写死）：

| 桥 | 桥孔宽 | 桥孔高 | 桥面顶 | 桥底 |
| --- | --- | --- | --- | --- |
| 虹桥 | 22.0 m | 5.37 m | 6.03 m | 5.37 m |
| 东便桥 | 22.0 m | 3.19 m | 3.85 m | 3.19 m |

判据：`mastHeight + 0.35 m 安全余量 > 桥孔高` 必须降桅。虹桥下必降的是漕船 13.5 m / 货船 11 m / 客船 9 m / 客货 10 m；游船 5.0 m 与小船 3.2 m 可直接通过。东便桥 3.19 m 下六型全部必降。

## 5. 港口与物流

| 指标 | 值 |
| --- | --- |
| 港口设施 | 33（码头 / 货栈 / 店铺） |
| 生成货物 | 998 |
| 已送达 | 983 |
| 在途 | 15 |
| 运输任务 | 1,823（船运 831 / 车运 992） |
| 已送达任务 | 1,808 |
| 失败任务 | 0 |
| 搬运件数 | 19,877 |
| 平均送达耗时 | 7.5 模拟分钟 |
| `validatePorts` | valid true |

## 6. 五个演示场景

| 场景 | 触发按钮 | 截图 | 实测定格 |
| --- | --- | --- | --- |
| A 繁忙商业街 | 繁忙商业街 · 车流最多的那一分钟，俯视街道 | `scene-01-market.png` | DAY 03 11:31 暂停，商业街一带 2 辆车、0 名行人（面板同日显示 8 车行驶、3 车等待） |
| B 货车穿过虹桥 | 货车穿虹桥 · 跟随一辆正在过桥的货车 | `scene-02-cart-bridge.png` | DAY 02 06:00 暂停，vh-0012 正在虹桥桥面，跟随相机 18 m / 10 m |
| C 漕船通过虹桥 | 漕船过虹桥 · 落桅漕船正穿桥洞 | `scene-03-boat-bridge.png` | DAY 01 07:00 暂停，漕船 bt-002 桅杆余 0%，处于虹桥桥孔下 |
| D 码头装卸 | 码头装卸 · 船在泊位装货或卸货 | `scene-04-dock.png` | DAY 02 06:00 暂停，bt-000 在泊位卸货，码头堆场可见货箱 |
| E 水陆联运 | 水陆联运 · 船运送达后转陆运 | `scene-05-logistics.png` | DAY 02 06:00 暂停，tt-3508 船运送达，货物转入码头 dock-004 |

其余截图：`scene-06-overview.png`（全城水陆并运全景）、`scene-07-wheelbarrow.png`（独轮车运输，跟随 vh-0001）、`scene-08-boat-closeup.png`（漕船船体近景，跟随 bt-000）、`scene-09-mule-cart.png`（驴车沿商铺街，跟随 vh-0011）、`scene-10-horse-cart.png`（马车与行人，跟随 vh-0014）。

截图为 1600×900，seed `little-town-001`，风格「汴京汴河」；每张都通过界面按钮或 URL 参数定位后暂停再截，未使用预录动画。

## 7. 已知限制

1. **路口预约未接线**：`IntersectionReservation` 已实现（`TICKET_MINUTES = 1.5`）但 `TransportRuntime` 未调用，`intersectionReservations` 恒为 0。窄路控制已接线（450 分钟内 3 次占用、0 次等待），人车让行统计 `pedestrianYields` 亦恒为 0。这三项计数为 0 表示「没有检测到」，不等于「没有冲突」。
2. **桥前排队明显**：单桥单船 + 桥区临界的预约策略让 12 艘船在虹桥前累计等待 1,297.5 分钟，终局仍有 3 艘 waiting。
3. **商业街人流稀疏**：全镇 100 名居民 / 24 户（住宅容量上限），同一时刻行走者通常 0–9 人；场景 A 定格的这一分钟商业街一带只有 2 辆车，面板与文案如实显示。
4. **车辆非巡游**：22 辆车由物流任务与空驶派单驱动，终局 idle 8 辆；没有「常驻巡街」行为。
5. **货物与任务不是 1:1**：船运送达后立即生成挑夫/车运任务，同一批货可能对应多条任务，统计按任务与货件分别计数。
6. **船舶细节**：桅杆只有升降伸缩，没有收帆、卷篷与缆绳动画；靠泊只有位置吸附，没有缆绳系泊。
7. **渲染预算**：车辆 11 个 InstancedMesh（≈11 draw call）、船只 7 个、货堆 1 个、航道 3 个对象、运输网络 4 个对象、泊位覆盖层 1 个；headless SwiftShader 环境无法测真实帧率，需真机复核。
8. **历史假设**：车型比例、牲畜配比、轿子形制、船型比例、货物类别分布均为项目内设定，不是考古结论；不确定处已在 `docs/design/51` 与 `docs/design/55` 标注。

## 8. 阶段 6 衔接

- 交通层已提供稳定读取口：`engine.vehicleTransforms()` / `engine.boatTransforms()` / `engine.transportSummary()` / `engine.logisticsStats()` / `engine.trafficStats()` / `engine.vehicleTransform(id)` / `engine.boatTransform(id)`。
- 时间推进沿用引擎唯一时钟：`TransportSource.advance(simMinutes, minute)` 与行人并列、同样按 ≤1 分钟分块，暂停即停。
- 可扩展点：`TransportTask.status` 状态机、`DockingSlot` 泊位占用、`BridgeClearanceConfig` 净空、`VehicleRestrictions` 通行规则；下一阶段的仓储/经济系统可直接复用任务与货物对象。
