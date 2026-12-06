# 单文件分享版

目标：把整座城连同 39 条音频封进一个 HTML，发给别人后双击即可，不依赖同目录 `audio/`。

## 产物

| 版本 | 路径 | 字节 | SHA-256 | 音频 |
| --- | --- | --- | --- | --- |
| 原音质 | dist-web/汴京图志-东京梦华-原音质.html | 65,816,747 | 6441D5A46AC561CF5690E66C0ADEF38621C9B16430447F1E833FD49051F6204D | 39 mp3 原样，45,309,978 B |
| 轻量 | dist-web/汴京图志-东京梦华-轻量版.html | 42,762,039 | 3EB462F09F7E635EE70449933F7DD62B79F9F076AD8AD7692D231BB5164281AA | 39 mp3 转码，28,018,942 B |

轻量参数：音乐 96 kbps / 立体声 / 44.1 kHz，环境 64 kbps / 单声道 / 44.1 kHz，时长不变。

## 实现

- `scripts/build-single-file.mjs` 读 `public/audio/audio-manifest.json`，在 app module 之前注入 `window.__LT_AUDIO_INLINE__ = {"<相对路径>": "lt-audio-N"}`，并追加 39 个 `<script type="text/plain" id="lt-audio-N">BASE64</script>`。
- `src/audio/AudioManager.ts` 的 `audioUrl(path)` 先查内嵌表：取块文本、生成 `data:audio/mpeg;base64,...`、清空块文本并缓存，避免把几十 MB 当 JS 解析；查不到才回退 `new URL("audio/", document.baseURI)`。
- `src/audio/audio-store.ts` 的预热元素改走 `audioUrl`，不再手拼相对路径。
- `index.html` 的开城卡同样不能绕过 `audioUrl`：`chooseAudio` 改用 `audioWarmupSrc()`，优先从内嵌表取 `music/city/01-dongjing-xiaoshi.mp3`。
- 移动端手势：部分浏览器在 `touchstart` 内 `AudioContext.resume()` 会长期 pending；新增 `resumeAudioOnRelease()`，在 `pointerup` / `touchend` 再 resume 一次，等挂起的 `manager.start()` 随之完成。

## 验证

- 桌面 Chrome headless，`file://`，1280×800：protocol `file:`，39 块 / 39 键，原音质块文本 60,413,352 字符、轻量 37,358,644；点击后 `running true`、mode `element`，5 条轨（amb-river-flow / amb-strong-wind / amb-market-bed / amb-teahouse-brewing / music-07）全部播放，currentTime 前进，无外部资源请求、无失败请求、无 console error。
- 390×844 / dpr 2 / touch：无横向滚动（scrollWidth 390），canvas 390×704；触摸拖动画面后音频启动，5 条轨 paused false 且 currentTime 前进到 1.88 s，failures []。
- 证据：`.tmp/single-file-full-results.json`、`.tmp/single-file-light-results.json`、`.tmp/mobile-file-results.json`；截图 `.tmp/mobile-file-before.png`、`.tmp/mobile-file-after.png`。

## 限制

- `file://` 下仍走媒体元素直放；HRTF 空间声景需要 HTTP（`python serve.py`）。
- 移动端验证是 Chrome 触屏模拟，不是真机；iOS/Android 的文件打开方式与音频策略可能不同。
- 单文件体积大，首次打开要解析 40–60 MB 的 base64 文本，低端机需要更长加载时间；轻量版约省 23 MB。