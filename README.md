# 汴京图志 · 东京梦华

**一座可运行的北宋汴京三维城。** 昼夜、四季、天气、节庆、一千二百名居民的一日行程，以及 39 条真实录音组成的声景，都跑在同一套模拟里。

<p align="center">
  <a href="https://micah928.github.io/little-town-3d-web/little-town-3d-promo-seasons.mp4">
    <img src="https://micah928.github.io/little-town-3d-web/video-cover-seasons.jpg" alt="《汴京图志·东京梦华》四季演示片：1080p / 56 秒" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://micah928.github.io/little-town-3d-web/little-town-3d-promo.mp4"><b>▶ 观看四季演示片（1080p · 56 秒）</b></a>
  ·
  <a href="https://micah928.github.io/little-town-3d-web/">在线版</a>
</p>

<p align="center">
  <img src="docs/images/plan-mode.jpg" alt="营造模式：路网、地块与营城图志" width="470">
  <img src="docs/images/mobile.jpg" alt="手机竖屏" width="176">
</p>

当前版本 **V1.3.0**（城市生活事件闭环）。技术栈：Three.js 0.180 + React 18 + TypeScript 5.6 + Vite 5.4，状态用 Zustand，测试用 Vitest。

## 立即打开

| 方式 | 说明 |
| --- | --- |
| **在线版**（手机可开） | <https://micah928.github.io/little-town-3d-web/> · GitHub Pages，轻量音频 |
| **单文件**（发给别人） | 在 [Releases](https://github.com/micah928/little-town-3d/releases/tag/v1.3.0) 下载 `little-town-3d-v1.3.0-original.html`（原音质 65.8 MB）或 `little-town-3d-v1.3.0-light.html`（轻量 42.8 MB），双击即开；39 条 mp3 已内嵌，不需要服务器和同目录音频 |
| **本地完整声景** | `python serve.py`（或双击 `打开网页版.bat`）→ <http://127.0.0.1:5288/>；同一局域网的手机用脚本打印的 `http://<本机IP>:5288/` |
| **源码开发** | `npm install && npm run dev` → <http://localhost:5173> |

> 浏览器要求先有一次用户操作才能出声：点一下画面，或点顶部居中的「点此开启声景」纸片。
> 双击单文件时音频走媒体元素直放，只有 BGM / 环境 / 市声；十路 HRTF 空间声景需要 HTTP，也就是 `serve.py` 或在线版。

## 主要特性

- **一座有历法的城**：默认 1101 年中秋入城，日、月、节气、节庆由历书驱动；日出日落决定光照，黎明 / 黄昏 / 深夜、雨雪都有各自的音乐与环境音。
- **一千二百人的一日**：304 户、1,200 名居民，按工作、休息、外出与到访分配行程；人物可在「人物百态」里按姓名、职业、家庭、地点检索。
- **门真的会开**：54 樘临街实体门是可旋转门扇，点击或 NPC 走到入口 3 米内都会派发开门请求；门状态机 0.45 s 开 / 1.1 s 保持 / 0.45 s 关，最大角 1.35 rad，开关各触发一次木门声。
- **市井动态**：开门、到访、离开、逛市写进 80 条环形生活事件，快照取 12 条，人物面板显示最近 6 条；07:20 之后的样本能看到「逛市 西便桥」「逛市 虹桥」。
- **营造模式**：九章卷目与营城图志；进入营造会打开路网、建筑、绿地、街区、地块、功能区与网格七层，退出时只还原它自己打开的层，手动勾选不受影响。
- **真实录音声景**：12 首正式音乐与 24 组环境音（39 条资产），六条总线（music / ambience / building / weather / events / master）；HTTP 下 10 个常驻 HRTF 音源加 1 个按节庆挂载的 emitter，随脚步、船车和镜头移动。
- **为慢网做的首屏**：空间声景等 BGM 完整缓冲后才一条一条预取，不与音乐抢连接；在线版在约 34 KB/s 的网络下也能先听到音乐与天气。

## 本地运行

```bash
npm install
npm run dev          # 开发服务器 http://localhost:5173
npm run typecheck    # TypeScript 全量检查
npm test             # Vitest 全量测试
npm run build:share  # 产出 dist-lite/little-town-3d.html 与 dist-lite/audio/
python serve.py      # 起本地 / 局域网静态服务（默认 5288）
```

单文件打包：

```bash
node scripts/build-single-file.mjs --audio dist-lite/audio --out dist-web/汴京图志-东京梦华-原音质.html
python scripts/audio/encode-web-audio.py   # 生成 96k/64k 轻量音频到 .tmp/audio-light
node scripts/build-single-file.mjs --audio .tmp/audio-light --out dist-web/汴京图志-东京梦华-轻量版.html
```

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/world/` | 城址、路网、地块、建筑与入口生成 |
| `src/simulation/` | 历书、居民、行人、城市生活事件与快照 |
| `src/render/` | Three.js 场景、建筑渲染、门控制器、拾取与相机 |
| `src/audio/` | 音乐调度、六总线 WebAudio、HRTF 空间声景、动态建筑音源 |
| `src/ui/` | 卷目、顶栏、时间轴、声景面板、人物与营城面板 |
| `scripts/` | 分享构建、在线构建、单文件打包、音频同步与转码 |
| `tests/` | 242 个测试文件，覆盖模拟、渲染、音频与 UI 契约 |
| `docs/` | 架构、阶段报告、发行说明与版本记录 |

## 文档

- [架构概览](docs/architecture.md)
- [城市生活事件闭环（Stage 14）](docs/stage-14/stage-14-audit.md)
- [单文件发行](docs/single-file-distribution.md) · [在线发行](docs/online-distribution.md)
- [版本记录](docs/CHANGELOG.md)

## 已知限制

- 在线版托管在 GitHub Pages，国内访问与下行速度取决于网络；完整 HRTF 声景在慢网下可能一直不启用，本地 `serve.py` 最稳。
- 单文件版用 `file://` 打开时只有媒体元素直放，没有 WebAudio 空间声景。
- 54 樘门叶只覆盖临街实体门；敞开的店面与院落仍会收到音频与生活事件，但没有门扇动画。
- 项目按桌面与横屏为主设计，手机端保证能开、能拖、能听，不承诺帧率。

## 许可

MIT © 2026 micah928。音频为项目自用素材，随仓库一并提供；如需商用请自行确认素材授权。
