# 第 8 课笔记：WebGPU 与 TSL 前瞻（不进生产）

## 1. 先确认入口存在

three 0.180 的 `package.json` 里写得很清楚：

```json
"." : "./build/three.module.js",
"./webgpu": "./build/three.webgpu.js",
"./tsl": "./build/three.tsl.js"
```

所以：`import * as THREE from "three/webgpu"` 拿到的是**另一份构建**，含有 `WebGPURenderer` 与整套节点材质；
`three/tsl` 只导出节点。两者要和主构建共存时注意包体——这就是它不能进生产的第一个理由。

## 2. 实验场放在 `src/labs/`，不在生产树里

- `webgpu-lab.html`（项目根目录，**不是 Vite 的入口**），
- `src/labs/webgpu-lab.ts`。

因为 `npm run build` 只会构建 `index.html` 这条依赖链，所以把实验室放在根目录能保证**生产包一个字节都不变**
（实测 build 仍 7.41 s、主 chunk 无变化、vitest 1603 例全绿）。打开方式：`http://localhost:5199/webgpu-lab.html`。

## 3. 这一幕最关键的事实：同一个节点图，两个后端

```ts
const renderer = new THREE.WebGPURenderer({ antialias: true });
await renderer.init();                    // 第一次渲染前必须 init
renderer.setAnimationLoop(() => renderer.render(scene, camera));
```

在无头 Chrome 里它打印了：

```
warn: No available adapters.
warn: THREE.WebGPURenderer: WebGPU is not available, running under WebGL2 backend.
```

——**自动回退到 WebGL2 后端，TSL 节点图被编译成 GLSL 照常跑**（`D:/ltshots/lab-default.png`，24 fps）。
这台机器的无头 Chrome 没有 WebGPU 适配器（`--enable-unsafe-webgpu --enable-features=Vulkan` 也一样），
所以真机 WebGPU 路径要你在普通浏览器里打开同一页看。

这正好说明了 TSL 的定位：**它不是「WebGPU 专用着色器语言」，而是「后端无关的着色器构造器」**。
今天写 TSL 的唯一硬理由不是 WebGPU，而是同一份代码在两个后端都能跑。

## 4. GLSL ↔ TSL 对照（用我们自己的水面举例）

| 我们 GLSL 里的写法 | TSL 写法 |
| --- | --- |
| `vRiverWorld`（自定义 varying） | `positionWorld`（内建） |
| `uTime` uniform | `time`（内建，自动累加） |
| 手写 `hash21` + `valueNoise` + 三 octave 循环 | `mx_noise_float(vec3(x*f, z*f, t))` 三层相加 |
| `cameraPosition` | `cameraPosition`（同名，也是节点） |
| `smoothstep/ clamp / pow` | 同名节点，全部返回节点而不是数值 |
| 注入 `#include <normal_fragment_begin>` | 直接赋 `material.normalNode = ...` |
| `onBeforeCompile` + `customProgramCacheKey` | 不需要：节点图就是程序缓存键 |

实验场里的水（`src/labs/webgpu-lab.ts`）：

```ts
const octave = (freq, speed) => mx_noise_float(vec3(x.mul(freq), z.mul(freq), t.mul(speed)));
waterMaterial.colorNode = mix(vec3(0.10, 0.24, 0.28), vec3(0.34, 0.52, 0.56), level)
  .add(vec3(0.85, 0.93, 1.0).mul(pow(level, 6).mul(0.5)));
```

没有一行 GLSL 字符串，也没有 `#include` 注入。

## 5. 两个上手就踩的坑

1. **`Node` 类型不是泛型**。写 `THREE.Node<"float">` 会报 `TS2315: Type Node is not generic`；
   用 `ReturnType<typeof float>` 这类推导代替。
2. **`renderer.init()` 是 async，且必须在第一次 `render()` 之前 await**。忘了它，WebGPU 后端会在
   资源管线还没建好时渲染，症状是黑屏加一堆 device lost。

## 6. 什么时候该迁、什么时候别动

该考虑迁移：
- 需要 compute shader（我们现在的浮沫是「片元里装成状态机的 ping-pong」，真 compute 会干净得多）；
- CPU 侧被 draw call / uniform 上传卡住（WebGPU 的绑定组更省 CPU）；
- 新写的大型效果，从零开始就用 TSL，避免再维护手写 GLSL。

别动：
- 现有的水面/墙面/泛光链路**工作正常且有实测数据**——重写的收益是「更干净的代码」，不是「更好看的画面」；
- 一旦引入 `three/webgpu` 构建，包体与首屏都要重新评估；
- 目标用户里还有大量 WebGL2-only 的设备，双后端意味着双份验收。

## 7. 这一课交付了什么

| 文件 | 作用 |
| --- | --- |
| `webgpu-lab.html` | 实验场页面（不是构建入口） |
| `src/labs/webgpu-lab.ts` | WebGPURenderer + TSL 程序化水面 + 后端自检 HUD |

截图 `D:/ltshots/lab-default.png`（WebGL2 回退后端，24 fps，HUD 显示后端名与节点构成）。