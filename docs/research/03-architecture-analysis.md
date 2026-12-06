# 03 · 原项目架构分析

## 整体架构图

```mermaid
flowchart TD
    subgraph Data["静态数据 data/*.json"]
        P[people.json<br/>1175 居民]
        PL[places.json<br/>建筑与地点]
        REL[relations.json<br/>2591 关系]
        SCH[schedules.json<br/>28 天日程]
        FUR[furniture.json<br/>家具规则]
    end

    subgraph Core["core/ 纯逻辑（可在 Node 运行）"]
        WB[world/build.js<br/>城市网格 + 地块]
        WF[world/furniture.js<br/>家具规划]
        SN[street/network.js<br/>路网 + Dijkstra]
        SS[street/street.js<br/>街道结构]
        ST[street/traffic.js<br/>交通模拟]
        STR[street/transit.js<br/>公交/出租]
        STP[street/trips.js<br/>出行链]
        PT[people/timeline.js<br/>日程时间线]
        PG[people/together.js<br/>社交互动]
    end

    subgraph Render["render/ three.js"]
        PB[people/build.js<br/>GPU skinning 人群]
        BB[buildings/*.js<br/>程序化建筑]
        LB[landmarks/*.js<br/>地标建筑]
        PF[props/furniture.js<br/>家具几何]
    end

    subgraph App["app/ facade"]
        T[town facade<br/>核心系统协调]
    end

    subgraph UI["ui/ DOM"]
        U[面板 / 拾取 / 信息查询 / 时间控制]
    end

    P --> PG
    PL --> WB
    REL --> PG
    SCH --> PT
    FUR --> WF
    WB --> SN
    SN --> ST
    WB --> SS
    SS --> ST
    STR --> ST
    PT --> STP
    STP --> ST
    WB --> BB
    SN --> PB
    WF --> PF
    Core --> T
    Render --> T
    T --> U
```

## 核心模块依赖图

```mermaid
flowchart LR
    World["world/"] --> Network["street/network"]
    World --> Street["street/street"]
    Network --> Traffic["street/traffic"]
    Street --> Traffic
    Transit["street/transit"] --> Traffic
    People["people/timeline"] --> Trips["street/trips"]
    Trips --> Traffic
    People --> Together["people/together"]
    Traffic --> Render["render/"]
    World --> Render
```

## 居民行为流程

```mermaid
flowchart TD
    A["居民 ID<br/>(字符串主键)"] --> B["哈希种子<br/>(FNV-1a + murmur)"]
    B --> C["生成 28 天日程<br/>people/timeline"]
    C --> D["日程展开为出行链<br/>street/trips"]
    D --> E{"当前时刻？"}
    E -->|在家| F["待在家/睡觉"]
    E -->|出行| G["查询路网<br/>street/network"]
    G --> H["Dijkstra 最短路径<br/>(逐门缓存)"]
    H --> I["步行 / 驾车 / 公交"]
    I --> J["抵达目的地"]
    J --> K["执行活动<br/>工作/购物/社交"]
    K --> L["更新位置与状态"]
    L --> E
    F --> E
```

## 城市道路寻路流程

```mermaid
flowchart TD
    A["起点：当前门"] --> B["终点：目标门"]
    B --> C{"缓存中有<br/>起点的 Dijkstra 树？"}
    C -->|是| D["直接从缓存回溯路径"]
    C -->|否| E["构建以起点为根的<br/>Dijkstra 树（CSR + 二叉堆）"]
    E --> F["缓存该树<br/>（同一起点下次复用）"]
    F --> D
    D --> G["路径 = 门→节点→...→节点→门"]
    G --> H["应用 KEEP_RIGHT=0.03<br/>横穿惩罚=10"]
    H --> I["三层保障：仅在斑马线处横穿"]
    I --> J["返回路径节点序列"]
```

## 渲染系统数据流

```mermaid
flowchart TD
    subgraph Sim["模拟输出（每帧）"]
        POS["居民位置数组<br/>[id, x, y, z, heading]"]
        SKEL["骨骼姿态数组"]
        VEH["车辆位置数组"]
        LIGHT["光照等级"]
    end

    subgraph GPU["GPU 资源"]
        TEX["骨骼矩阵 float texture<br/>(每帧写入)"]
        GEO["合并人物 BufferGeometry<br/>(17 骨骼权重 + 索引)"]
        LM["俯视 lightmap<br/>(1024², 光照变化时重绘)"]
    end

    subgraph Draw["Draw Calls"]
        DC1["1 draw call<br/>全部居民"]
        DC2["N draw calls<br/>车辆（按类型）"]
        DC3["N draw calls<br/>建筑（按套件）"]
        DC4["1 draw call<br/>夜灯 (lightmap plane)"]
    end

    POS --> TEX
    SKEL --> TEX
    TEX --> GEO
    GEO --> DC1
    VEH --> DC2
    LIGHT --> LM
    LM --> DC4
```

## 关键技术亮点

1. **全城居民 1 draw call**：将所有 17 骨骼人物的顶点烘焙进单个 BufferGeometry，骨骼矩阵每帧写入 float DataTexture，顶点着色器做蒙皮。
2. **零 Math.random**：整个 `core/` 无 `Math.random` 调用，所有随机性走 FNV-1a + murmur 字符串哈希，保证跨会话可复现。
3. **逐门 Dijkstra 缓存**：每个居民家的门作为一个起点，首次计算后缓存整棵最短路径树（CSR typed array），后续出行只查表。
4. **BPR 拥堵函数**：`cost = 1 + 2*(flow/capacity)²`，145 个时段/路段，让交通模拟具有时间维度。
5. **交叉口预约制**：车辆进入交叉口前需预约时空区域，带 swept-path 碰撞检测，避免冲突。
