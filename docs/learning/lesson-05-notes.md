# 第 5 课笔记：级联阴影（CSM）

## 1. 动手前的问题是什么

小镇原来只有一张方向光阴影贴图：`src/render/scene/Lighting.tsx` 里 ortho 相机 `±bounds`（170 → 340 m 宽）、
`SHADOW_MAP_SIZE = 1024`，也就是**每 texel 33 cm**。两个后果：

- 近处檐口阴影糊成一条边，看不出木构的层次；
- 地图冻结在 `autoUpdate = false`，靠 20 s 刷一次续命（第 6 课的结论：每次刷新要重画 146 个投射体）。

第 5 课要的正是这个：把视锥切段，近段用小范围换高分辨率。

## 2. 落地结构

新增 `src/render/scene/CsmSun.tsx`（`?csm=1` 打开，`Lighting.tsx` 在 `shadows && USE_CSM` 时渲染它替代原方向光），
以及一份手写声明 `src/types/three-csm.d.ts`——three 0.180 的 `examples/jsm/csm/` 只有 `.js`，没有类型。

```ts
new CSM({
  maxFar: 400, cascades: 3, mode: "practical",
  parent: scene, camera, shadowMapSize: 2048,
  lightDirection: new THREE.Vector3(-60, -90, -40).normalize(),
  lightIntensity: intensity, lightNear: 1, lightFar: 500, lightMargin: 30,
})
```

实测三级边界（probe 读 `light.shadow.camera`）：近 `±67.6`、中 `±146`、远 `±400`，
近段每 texel `135.2 / 2048 ≈ 6.6 cm`——比原来的 33 cm 细 5 倍；远段覆盖整个 360 m 城，边缘不再直接丢阴影。

## 3. 三个必须自己处理的坑

1. **`setupMaterial()` 会顶掉别人的 `onBeforeCompile`**。墙面程序化材质和河面都自己持有这个钩子，
   直接调用会让它们静默失效。必须先存旧钩子，再在新钩子里链式调用：
   ```ts
   const prior = material.onBeforeCompile;
   csm.setupMaterial(material);
   const csmHook = material.onBeforeCompile;
   material.onBeforeCompile = function (shader, renderer) {
     csmHook.call(this, shader, renderer);
     prior?.call(this, shader, renderer);
   };
   material.needsUpdate = true;
   ```
   探针确认：103 个受光材质里 98 个带上了 `USE_CSM`（剩下 5 个是创建在扫描之后的，靠 60 帧一次的补扫覆盖）。

2. **冻结地图不能照搬**。`csm.update()` 每帧按相机重新拟合级联灯光的位置，
   如果照第 6 课那样「20 s 刷一次」，冻结的深度图与移动后的灯就对不上——画面会出现一条竖直的亮带。
   改成「只在相机移动时刷新」，静止浏览仍然零成本。

3. **三张 2048 深度图同一帧刷新会撞出尖峰**。改成每 tick 只刷一张，轮转三帧刷完。

## 4. 实测

1600×900、同机位同轮（`D:/deepseek中SU/profile-matrix.cjs`）：

| | avg | P95 | max | 程序数 |
| --- | --- | --- | --- | --- |
| 默认单图 | 37.2 ms | 60.3 | 68.1 | 87 |
| `?csm=1` | 40.7 ms | 60.1 | **355.6** | 92 |

第二条量测（轮转刷新之后）：avg 42.3 vs 43.9（−1.6，噪声内）、P95 65.7 vs 80.7，但 max 仍是 351 ms。

**更正（后续专门量了逐帧时间线）**：那个 351 ms 不是 CSM 造成的。`D:/deepseek中SU/probe-frametime.cjs`
在页面里包了一层 `requestAnimationFrame`，记录每帧间隔跑 12 s：

| 变体 | 帧数 | avg | P95 | 最大单帧 |
| --- | --- | --- | --- | --- |
| 默认 | 845 | 25.3 ms | 36.8 | **6577 ms** |
| `?csm=1` | 731 | 31.9 ms | 40.9 | **8597 ms** |

两边都有 2 s 级与 6–8 s 级的停顿（着色器批量编译 + 浏览器自身），**最大单帧这一列在这个环境里就是噪声**，
不能用来给某一项改进定罪。真实代价是平均：**+3.5 ms（profile-matrix 稳定窗口）到 +6.6 ms（12 s 窗口）**，
来源是三盏方向光进入每个受光材质的灯循环 + 每片元三次阴影采样。

所以「三张 2048 同帧刷新会撞尖峰」这条改写为：**轮转刷新仍然值得做**（它把可预期的三倍深度遍拆成三次），
但原先那句「存在未定位的 350 ms 尖峰」是误判，已作废。

结论（更正后）：验收三条里「远处仍有阴影」完全达标，「近处 texel」6.6 cm（要求 < 5 cm，差一点），
「增量 < 5 ms」在稳定窗口 +3.5 ms 达标、在更长的 12 s 窗口 +6.6 ms 不达标。
加上画面收益在默认取景下被稀释，**仍然只留在 `?csm=1` 后面**——但理由从「有神秘尖峰」改成
「收益不足以抵消每像素三个阴影采样」。

## 5. 画面收益的诚实评价

近处檐口确实更干净（`D:/ltshots/csm-crop2.png`，左默认、右 CSM），但整城 360 m 宽、相机又站得远，
绝大多数可见建筑落在中/远级联里——**级联的价值在这个取景下被稀释了**。
如果要真正吃到 CSM 的收益，得配合「近景模式」（相机贴近某条街、`maxFar` 收到 120 m），
那属于第 8 课之外的取景问题。

## 6. 开关

| 参数 | 作用 |
| --- | --- |
| `?csm=1` | 打开级联阴影（3 级、2048、近段 6.6 cm） |
| 无 | 单张 1024 阴影图（每 texel 33 cm，冻结 20 s 刷新） |

CSM 会改写全局 shader chunk，所以只能在加载时决定，不能运行中切换。