# 02 · 原项目源码地图

> 路径相对 `.reference/yans_little_town`。所有路径与文件大小（KB）已在本地验证。

## 顶层目录

```text
yans_little_town/
├── index.html           # 入口 HTML
├── main.js              # 启动链（buildWorld → ... → createUI）
├── package.json         # 无运行时依赖，仅 dev 工具
├── README.md
├── LICENSE              # MIT
├── data/                # 静态 JSON 数据
│   ├── people.json      # 1175 居民身份
│   ├── places.json      # 建筑与地点
│   ├── relations.json   # 2591 关系
│   ├── schedules.json   # 28 天日程模板
│   └── furniture.json   # 家具摆放规则
├── src/
│   ├── core/            # 纯逻辑，可在 Node 中运行
│   ├── render/          # three.js 渲染
│   ├── app/             # facade 层
│   └── ui/              # DOM UI
└── tools/               # dev 脚本（check / test / benchmark）
```

## core/ 层（关键文件）

| 文件 | 大小 | 职责 |
|---|---|---|
| `src/core/world/build.js` | 29.2 KB | 城市地图构建：网格、道路、地块划分、建筑占位 |
| `src/core/world/furniture.js` | 49 KB | 建筑内部家具摆放规划 |
| `src/core/street/network.js` | 26.6 KB | 步行路网 + 机动车路网，CSR 邻接表 + 逐门 Dijkstra 树缓存 |
| `src/core/street/traffic.js` | 55 KB | 机动车交通模拟：Gipps 跟车、BPR 拥堵、交叉口预约、自适应信号 |
| `src/core/street/transit.js` | 21.7 KB | 公交/出租车路线、班次、停靠 |
| `src/core/street/street.js` | 28.9 KB | 街道数据结构与通行逻辑 |
| `src/core/street/trips.js` | 28.4 KB | 出行链构建（把日程展开为具体出发/到达事件）|
| `src/core/people/together.js` | 18 KB | 居民社交互动 |
| `src/core/people/timeline.js` | 13 KB | 28 天日程展开为时间线 |

## render/ 层（关键文件）

| 文件 | 大小 | 职责 |
|---|---|---|
| `src/render/people/build.js` | 31.6 KB | GPU skinning 居民渲染：float DataTexture 存骨骼矩阵，整城 1 draw call |
| `src/render/people/appearance.js` | 41 KB | 人物外观生成（身材、服装、发色）|
| `src/render/people/animals.js` | 29.6 KB | 动物（宠物、动物园动物）|
| `src/render/buildings/downtown.js` | 53.8 KB | 中心商务区建筑程序化生成 |
| `src/render/buildings/luxury.js` | 34 KB | 高端住宅 |
| `src/render/buildings/roadside.js` | 29 KB | 路边建筑 |
| `src/render/buildings/a-kit.js` | 23.1 KB | 建筑组件 A 套件 |
| `src/render/buildings/b-kit.js` | 23.8 KB | 建筑组件 B 套件 |
| `src/render/landmarks/zoo.js` | 31.9 KB | 动物园地标 |
| `src/render/landmarks/airport.js` | 26.8 KB | 机场地标 |
| `src/render/landmarks/amusement.js` | 23.1 KB | 游乐园 |
| `src/render/props/furniture.js` | 23.7 KB | 家具几何生成 |

## 关键依赖关系

- `core/*` **不 import** `render/*`。core 可独立在 Node 中跑。
- `render/*` 读取 `core/*` 构建的数据结构。
- 整个 `core/` **零** `Math.random` 调用，全部走 FNV-1a + murmur 字符串哈希。

## 启动链（main.js）

```text
buildWorld      → 生成城市网格、道路、地块
planFurniture   → 规划每栋建筑内部家具
createNetwork   → 构建步行/车行路网
createLines     → 公交线路
createPeople    → 实例化 1175 居民
createTravel    → 计算居民出行能力
createTrips     → 展开日程为出行链
createStreet    → 初始化街道模拟
createTown      → 装配 town facade
createView      → 构建 three.js 场景
createUI        → 构建 DOM UI
```
