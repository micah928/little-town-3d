# Stage 14 · 生活事件与市井动态报告

## 1. 事件模型

`src/simulation/life/life-event-log.ts` 提供有界、JSON 安全的环形缓冲：

- `MAX_EVENTS = 80`；
- `recent(limit)` 最新在前；
- 默认快照取 12 条；市井面板再筛到 6 条；
- `id` 为 `life-<seq>`，只增不回收；
- 字段：`kind / atMinute / residentId / buildingId / locationId / label`。

五类事件：

| kind | 触发 | label 示例 |
| --- | --- | --- |
| `door-open` | NPC 门口开门请求 | 开门 店铺 张家食店 |
| `door-close` | 门状态机关门 | 关门 店铺 张家食店 |
| `visit-enter` | 到达建筑入口 | 到访 酒楼 汴河酒肆 |
| `visit-leave` | 从酒楼/茶坊/学堂/寺庙等开始下一段行程 | 离开 酒楼 汴河酒肆 |
| `market-browse` | 到达市场道路 | 逛市 西便桥 |

`door-open` 在 `issueDoor` 中产生；`door-close` 由 `TraditionalBuildingRenderer` 的 `onClose` 回调调用 `PedestrianSystem.noteDoorClosed`，只在门状态机真正开始关门时写一条。音频侧 `__ltAudioDebug.doorEvents()` 仍独立记录 open/close。

## 2. 产生位置

`PedestrianSystem.noteArrivalLife`（`pedestrian-system.ts:946`）：

- 目的地为空或 location 不存在则返回；
- `context.locations.marketRoads` 包含该 location → `market-browse`；
- `location.kind === "building"` → `visit-enter`；
- 其他道路/码头/绿地不产生事件。

`noteDepartureLife`（`pedestrian-system.ts:964`）：

- 只对 `location.kind === "building"`；
- 且 `archetype` 属于 `VENUE_ARCHETYPES`（酒楼/茶坊/学堂/寺庙等）；
- 生成 `visit-leave 离开 <label>`。

## 3. 快照与面板

- `simulation-snapshot.ts:316` 把 `sources.lifeEvents()` 写入快照；
- `TownSimulationSnapshot.lifeEvents` 是只读数组；
- `CityLifePanel.tsx:88-90` 只保留 `visit-enter / visit-leave / market-browse`，取前 6 条；
- 面板标题“市井动态”，行格式 `到访 店铺 张家食店 08:12`。

门事件只进调试与最近事件，不在市井面板强制显示，避免门开合刷屏。

## 4. 浏览器证据

### 4.1 08:00 十分钟

页面 `...&pause=1&weather=clear&at=08:00&life-test=1`，解除暂停并 `advanceMinutes(10)`：

- 生活事件 21 条；
- 类型包含 `visit-enter`、`door-open`；
- 标签包含“到访 店铺 张家食店”“到访 酒楼 汴河酒肆”。

DOM 点击导航按钮“丙 人物百态”（坐标点击会落在画布外，必须用 `element.click()`）：

- 面板出现“市井动态”；
- 末尾条目：
  - 到访 店铺 张家食店 08:12
  - 到访 作坊 赵家木作 08:11
  - 到访 酒楼 汴河酒肆 08:11
  - 到访 民居 bldg-0087 08:11
  - 到访 药铺 济安药铺 08:11
- 该样本不足 80 条事件且没有市场到达，因此当时面板没有“逛市”。

### 4.2 07:20 二十分钟（市场窗口）

页面 `...&at=07:20&life-test=1`，`advanceMinutes(20)` 后最近 80 条：

```text
door-open      23
visit-leave     7
market-browse  49
visit-enter     1
```

市场事件实例：

- `逛市 西便桥`（edge-020）
- `逛市 东便桥`（edge-022）
- `逛市 街巷 edge-014`
- `逛市 街巷 edge-007`

同刻 `agentsAtMarket = 277`。

### 4.3 门开合生活事件

close 探针：页面 `...&pause=1&audio-test=1&life-test=1`，向真实门 `bldg-0036` 派发 `lt-door-request`（source click），门状态机 open 6591.7 ms、close 8152.4 ms；`__ltLifeDebug.events` 出现：

```json
{"id":"life-1","kind":"door-close","atMinute":480,"buildingId":"bldg-0036","locationId":"bldg-0036","label":"关门 民居 bldg-0036"}
```

说明 close 不是由音频端或调试端伪造，而是门状态机 `onClose` 回调真正写入。

面板复核：同一 07:20 + 20 分钟页面，DOM 点击“丙 人物百态”后 `hasPanel: true, hasMarket: true`，面板开头：

```text
市井动态
逛市 西便桥 07:40
逛市 街巷 edge-014 07:40
逛市 街巷 edge-006 07:40
离开 客店 汴京客店 07:40
离开 酒楼 孙家酒楼 07:40
逛市 西便桥 07:40
```

这证明“逛市”不是只存在于调试日志，而是真实进入 UI。

### 4.4 为什么早期探针看不到逛市

不是事件缺失，而是环形缓冲被后来的门/到访事件挤出：

- `LifeEventLog` 只保留最新 80 条；
- 05:00 起跑 240 分钟后，最近 80 条被 42 条 door-open、27 条 visit-enter、11 条 visit-leave 占满；
- 市场到达发生在更早的时间，已经滚出窗口。

在 07:20 + 20 分钟窗口内，49 条 market-browse 直接可见。生产代码不需要改动。

## 5. 05:00 长时段侧面数据

`at=05:00` + 240 分钟：

- 307 条带市场目的地的日程；
- 190 个 agent 已在市场，14 个仍在路上；
- 8 条 marketRoads：edge-004/005/006/007/014 等；
- 计划指标：considered 5924、planned 1883、departed 2741、missingFrom 0、missingTo 0。

说明市场目的地不是“没有生成”，只是长时段日志窗口看不到早期事件。

## 6. 验收

| 编号 | 结论 | 说明 |
| --- | --- | --- |
| T14-09 | PASS | 快照与浏览器覆盖 door-open / door-close / visit-enter / visit-leave / market-browse；JSON round-trip 单测 |
| T14-10 | PASS | 面板真实渲染“市井动态”与到访条目；07:20 窗口可显示逛市 |

## 7. 如实保留

- 面板只显示 6 条，长时段回放会丢掉早期事件；这是有界缓冲的取舍。
- `door-close` 只在渲染端确认关门时产生；合成 `lt-door-request` 不会绕过门状态机直接写生活事件。
- 市场“逛市”只在到达市场道路时产生一次；不按停留时长重复计费。
- 事件不改变日程、座位、经济或音频。