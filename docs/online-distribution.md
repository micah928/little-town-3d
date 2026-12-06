# 在线版：GitHub Pages 发布与音频策略

## 地址与范围

- 在线地址：https://micah928.github.io/little-town-3d-web/
- 发布仓库：https://github.com/micah928/little-town-3d-web（只有 `index.html`、`audio/`、`.nojekyll`，不含源码）。
- 主仓库仍是本目录；`dist-online/` 是发布暂存目录，`.gitignore` 已忽略，里面保留自己的 `.git` 用于推送。

## 产物结构

```
dist-online/
  index.html          # 与 dist-lite/little-town-3d.html 同源，2026-12-06 构建 5,400,893 B
  audio/              # 39 条轻量音频，28,066,269 B
  .nojekyll
  .git/               # 仅发布用，保留历史
```

轻量音频由 `scripts/audio/encode-web-audio.py` 生成：音乐 `96k` 立体声，环境 `64k` 单声道，采样率 44.1 kHz，mp3 时长不变。

## 重建与发布

```bash
npm run build:share
npm run build:online:light
# 检查 dist-online/index.html 的字节数与 SHA-256，然后提交
git -C dist-online add index.html
git -C dist-online commit -m "Online build"
git -C dist-online push origin main
```

`build:online:light` 会保留 `dist-online/.git`，只替换 `index.html` 和 `audio/`。GitHub Pages 的 source 设成 `main` 根目录即可。

如果本机到 `github.com:443` 不通、但 `api.github.com` 可用，可以只替换 `index.html`：

```bash
gh api repos/micah928/little-town-3d-web/contents/index.html --jq '.sha+" "+(.size|tostring)'
node -e "const fs=require('fs');fs.writeFileSync('.tmp/index-payload.json',JSON.stringify({message:'Online index',content:fs.readFileSync('dist-online/index.html').toString('base64'),sha:'<远端 sha>',branch:'main'}))"
gh api --method PUT repos/micah928/little-town-3d-web/contents/index.html --input .tmp/index-payload.json
```

## 音频加载策略（2026-12-06 修复）

GitHub Pages 实测下行约 34 KB/s。早先版本在 BGM 刚能播（`readyState 2`）时就并行预取 10 个常驻音源、14 个事件库音源和 4 个动态建筑槽位，约 25 个请求同时打开，BGM 播到 35 s 左右断流 24 s。

现在的顺序：

1. BGM 与天气媒体元素先拿到网络；
2. `SpatialAudio` 等 BGM 的 `buffered.end` 覆盖整段 `duration`（容差 0.75 s）才调用 `startSpatialLoads()`；
3. 常驻 10 个音源一次一条 `await`；动态建筑池也在自己的队列里一次一条；四个事件库依次 `preload`；
4. 任何一步发现组件已卸载就停止，不再发请求。

这样空间层不会和 BGM 抢连接；代价是空间声景在慢网下会晚 40–70 s，BGM 一直播不完时则完全不启用。

## 验证证据

- 冷启动 31 个采样、每 4 s 一次（`.tmp/online-weather-long.json`，2026-12-06）：
  - `music-07`：`readyState` 全为 4，`currentTime` 从 2.75 s 连续推进到 123 s；
  - `amb-strong-wind`：从第 3 个采样开始可播，后续正常；
  - 空间音源：采样 11（约 46 s）开始载入 1 条，采样 15（约 66 s）达到 10 条，`startErrors` 为空；
  - console：只有音频请求，无 error。
- 同一构建的本地 HTTP 验证：10 个常驻音源、事件库 5/5/2/3、动态池 3 个 buffer，均在 2.5 s 内完成。

## 已知限制

- 首屏 HTML 5.4 MB，GitHub Pages 冷启动约 87 s；移动网络更慢。
- 在线版只有轻量音频，音质低于原音质单文件；完整 HRTF 仍建议本地 HTTP。
- 空间声景延迟启用是带宽保护，不是加载失败；调试时看 `window.__ltSpatialDebug.startErrors` 与 `loaded`。
- 页面是 GitHub Pages 静态托管，没有服务端；所有逻辑在浏览器里。