# 版本记录（README 历史正文）

以下为各版本的开发记录，按版本从新到旧排列；正文保留当时的路径与数字，便于追溯。

# 汴京图志 · 东京梦华

一座可运行的北宋汴京三维城：昼夜、四季、天气、节庆、人群与声景都在同一套模拟里。当前开发序号 V1.3.0：12 首正式音乐与 24 组真实环境音完成导入，旧程序合成样片整体退役；音乐按历书昼夜/节庆/天气调度，环境音按市集、河运、建筑、天气、节庆分区，HTTP 下 10 个常驻 HRTF 音源加 1 个按节庆挂载的 emitter 随脚步与船车移动。城市生活事件已接入：NPC 到门自动开门，门状态机自动关门，到访/离开/逛市进入市井动态。

## 打开

- 公网在线版（手机可开，无需安装）：https://micah928.github.io/little-town-3d-web/ 。GitHub Pages 托管，轻量音频 28,066,269 B；慢网下先保 BGM/天气，音乐完整缓冲后才预取空间声景，细节见下。
- 本地开发预览：npm run dev，打开 http://localhost:5173；或 npm run preview -- --port 5273。
- 网页版（完整声景，推荐）：双击 `打开网页版.bat` 或运行 `python serve.py`，脚本会起一个只读 `dist-lite/` 的静态服务并自动打开浏览器；本机地址 http://127.0.0.1:5288/，同一局域网里的手机 / 平板用脚本打印的 `http://<本机IP>:5288/`。端口被占时自动顺延，检测到已在运行则直接复用；关掉窗口即停止服务。
- 单文件分享（推荐发给别人）：`dist-web/汴京图志-东京梦华-原音质.html`（65,816,747 B）或 `dist-web/汴京图志-东京梦华-轻量版.html`（42,762,039 B）。39 个 mp3 已 base64 内嵌在这一个文件里，不需要旁边的 `audio/` 目录，双击即开。
- 目录式离线分享：dist-lite/little-town-3d.html 与同目录的 dist-lite/audio/（音频按相对路径加载）；release/汴京图志-东京梦华.html 与 release/audio/ 同理。
- 双击打开后，浏览器要求先有一次用户操作才能出声：点一下画面，或点顶部居中的「点此开启声景」纸片。之后 BGM、环境与市声直接播放。
- 双击时音频走媒体元素直放，不进 WebAudio 图（file:// 文档每个文件算独立源，接进 createMediaElementSource 会被浏览器静音）；在 http(s) 下才走完整的 WebAudio 图。
- 完整声景（HRTF 空间音源）必须走 HTTP，用上面的 `serve.py` 即可；双击只有 BGM/环境/市声，空间音源会被 file:// 的 CORS 拦截。
- 顶栏 ♪ 或「声景设置」面板里可单独调总线音量或一键静音；静音状态会被记住，下次入城顶部纸片会提示「已静音 · 点此开启声景」。
- 默认：1101-09-16 18:00，中秋，全城 welcome 机位。

## 单文件分享版

- 原音质 `dist-web/汴京图志-东京梦华-原音质.html`：65,816,747 B，SHA-256 `6441D5A46AC561CF5690E66C0ADEF38621C9B16430447F1E833FD49051F6204D`；39 个 mp3 原样内嵌。
- 轻量 `dist-web/汴京图志-东京梦华-轻量版.html`：42,762,039 B，SHA-256 `3EB462F09F7E635EE70449933F7DD62B79F9F076AD8AD7692D231BB5164281AA`；音乐转 96 kbps 立体声、环境转 64 kbps 单声道，仍是 39 条资产，时长不变。
- 两个文件都只依赖自身：不需要 HTTP 服务、不需要 `audio/` 兄弟目录；手机浏览器从“文件”里打开也能玩。桌面 Chrome（file://，1280×800）与 390×844 触屏模拟均已验证：先点一下画面或“点此开启声景”，BGM、环境与市声开始播放，console 无错误。
- 限制与目录版一致：file:// 下走媒体元素直放，十路 HRTF 空间声景不可用；要完整空间声景仍用 `serve.py` 起 HTTP。
- 重新生成：先 `npm run build:share`，再 `node scripts/build-single-file.mjs --audio dist-lite/audio --out dist-web/汴京图志-东京梦华-原音质.html`；轻量版先把音频转到 `.tmp/audio-light`（`python scripts/audio/encode-web-audio.py`），再以 `--audio .tmp/audio-light` 打包。脚本会校验 39 条资产、打印字节数与 SHA-256。

## 在线版（GitHub Pages）

- 地址：https://micah928.github.io/little-town-3d-web/ 。发布仓库是 https://github.com/micah928/little-town-3d-web ，只放 `index.html`、`audio/` 与 `.nojekyll`，不含源码。
- 音频用轻量版：39 条资产共 28,066,269 B；音乐 96 kbps 立体声、环境 64 kbps 单声道，时长与原音质一致。
- 首屏策略：先让 BGM/天气媒体元素拿到网络；`SpatialAudio` 等到 BGM `buffered.end` 覆盖整段时长、且 `readyState` 足够后，才按“一次一条”的节奏预取 10 个常驻音源、四个事件库和 4 个动态建筑槽位。空间层不再和音乐抢连接。
- 实测（2026-12-06，GitHub Pages，冷启动，1280×800，31 个 4 s 采样）：music-07 从 2.75 s 连续播到 123 s、每个采样 `readyState 4`；空间音源在约 46 s 开始载入、66 s 达到 10 条；weather 正常播放；console 只有音频请求，无报错。
- 限制：GitHub Pages 实测下行约 34 KB/s，首屏 HTML 冷启动约 87 s；空间声景会推迟到音乐完整缓冲之后，慢网下可能一直不启用。要完整、即时的 HRTF 声景，仍用本地 `serve.py` 或单文件版。
- 重新发布：`npm run build:share` 后用轻量音频 `npm run build:online:light`（会重建 `dist-online/`，保留 `dist-online/.git`），提交并推送 `dist-online` 的 `index.html`；也可用 GitHub Contents API 只替换 `index.html`。
- 详细构建、缓存与验证记录见 `docs/online-distribution.md`。

## 这一版新增（V1.4.0 · 渲染管线与四季影像）

- **选择性 Bloom 有了遮挡**：泛光 pass 共享主 pass 的深度纹理，被屋面/墙体挡住的灯不再漏光；同时修掉「窗光四边形穿过屋面」和「假窗层盖住檐口」两处旧疾。
- **抗锯齿换档**：SMAA 取代 4x MSAA（同机 1600x900 省 8.1 ms，P95 省 18.7 ms），`?aa=msaa` 可回退。
- **阴影距离门**：只对离相机 220 m 内的表面采样阴影贴图，平均省 2.4 ms，draw call 与三角形一个没变（`?shadowRange=<米>`）。
- **画质档位与自适应**：`?quality=high|low` 两档静态，外加运行时 governor（2 秒窗口、4 秒预热），低档在 1600x900 下 38.1 → 30.8 ms。
- **水面重做**：去掉四条等距正弦（掠射角下的横线就是它们），改为沿流拉伸的噪声 + Schlick 菲涅尔 + 默认开启的半分辨率平面反射（`?reflect=off` 回退）。
- **墙面程序化材质**：世界坐标驱动的雨痕、抹灰斑驳、苔藓与砖缝，带 `fwidth` 频带衰减防远处闪烁（`?wall=off` 对照）。
- **雪夜微光**：夜间积雪不再是灰石色；初雪加速避免「下雪第一小时全干净」。
- **调色 LUT**：`?grade=warm|cool|film` 三个预设，现场生成 32 立方 3D LUT，默认关闭。
- **演示视频重做**：1 分钟，春 / 夏 / 秋 / 冬四段，每段 15 秒，配对应季节曲目；同时更新在线版。
- 八节课的结论、代码落点、证据与开关分别记在 `docs/learning/`（索引见 `docs/learning/deliverables-2026-12.md`）。
## 这一版新增（V1.3.0）

- 门真正成为城市事件源：54 樘临街实体门改为可旋转门扇，点击或 NPC 到入口派发 `lt-door-request`，门状态机 0.45 s 开 / 1.1 s 保持 / 0.45 s 关，最大角 1.35 rad；`lt-door-event` 只在门扇真正开始开/关时派发，音频契约不变。
- NPC 开门：行人到目的建筑 entrance 3.0 m 内派发一次 open，同一 resident 同一 trip 去重；没有 entrance 的道路/码头/绿地不触发。浏览器 10 分钟样本 144 次请求、72 栋建筑、93 次同 trip 去重。
- 生活事件：`lifeEvents` 环形缓冲 80 条，快照取 12 条；覆盖 `door-open / door-close / visit-enter / visit-leave / market-browse`。07:20 后 20 分钟样本出现 49 条“逛市”，市井面板可看到“逛市 西便桥 / 逛市 街巷 edge-014”。
- 市井动态：人物百态面板新增“市井动态”，显示最近 6 条到访/离开/逛市；DOM 点击导航即可打开。
- 音频冻结：`src/audio/`、`public/audio/` 零改动；门声仍只由 `lt-door-event` 触发，真实门 open/close 各一次 `amb-wooden-door` played。
- 单文件分享版：39 条音频内嵌，原音质 65,816,747 B / 轻量 42,762,039 B；file:// 桌面与 390×844 触屏模拟实测能开能响。
- 自动化门禁：242 files / 1575 tests，typecheck 0，build:share 0；dist-lite 产物 5,400,893 B / 758FA9D8…73EB。

## 上一版 V1.2.8.15


- 木门有了真实生产者：临街实体门改为可开启的门扇实例，点击门体先走建筑拾取命中，再在门扇本地坐标内判定，开/关只由真实门事件 `lt-door-event` 触发；普通行人停步不再被推断成开门。实测 54 樘门，开门角 0.9057→1.35，关门回 0.0038，门声两次 played，停步 2.2 s 事件数不增。
- 607 s 性能复测：单 AudioContext、2 条 2D 轨、3D 源 0–4、动态建筑 0–3、one-shot 0–5；FPS 首帧 35.9、随后 37.2–60.1，61 个采样均值 52.4；低帧出现在相机跨区移动与建筑池切换的采样点，Heap 284.7–618.6 MB 呈锯齿后回落 339.5 MB，无 console error。
- 浏览器级空间池饱和：city bank 6/6 占满后低优先级 `pool-full`、中优先级抢占低优先级、高优先级抢占并保留方向；轨道数始终 1，没有退回 2D。
- 节庆自然切换：把历书推进到元宵，festival emitter 出现；离开节庆后 emitter 移除；两次 runId 都是 1、sources 10、listeners 4，基础 SpatialAudio 未重建。
- 自动化门禁：237 files / 1555 tests，typecheck 0，audio:sync 39 assets / 24 groups，build:share 0；产物 5,389,320 B / E7B5A825…712F。

## 上一版 V1.2.8.13

- 资产全量替换：12 首用户交付 BGM（37,919,169 B）+ 27 个真实环境音文件（7,390,809 B，24 组）导入 `public/audio/{music,ambience}`；旧 62 个程序合成文件整体移到 `assets/audio-legacy/`，不删、不调度、不进构建。清单升 2.0.0，39 条全部 final，12 个目录槽位全部由正式录音占用。
- 音乐调度重写：读历书日出日落判定黎明/黄昏/深夜；优先级 静音 > 手动 > 节庆（上元 11 / 端午 12）> 雨 09 / 雪 10 > 深夜 04 / 黄昏 03 > 白天（河区 02、林区 05–08、其余 01）。手动曲目不会被自动覆盖，恢复自动后才重算。
- 环境音接线：市集整体/石板脚步/叫卖/木门/马车/摊位器具、河运流水/划桨/船体/靠岸/绳索、建筑酒楼杯盏/茶坊煮水/学堂书斋/塔院钟声/四合院、天气风雨雪、节庆鼓乐与烟花，分别接进 city/ambience/building/weather/events 总线。
- 空间声景：HTTP 下 11 个 HRTF emitter（河、虹桥、林地、市集、酒楼、茶坊、学堂、塔院、四合院、码头、节庆），四路 listener 全部经 attachToBus 过 master 与对应总线；file:// 明确降级为普通左右声道并在面板说明。
- 一次性音效实时音量：EffectEntry 保存 scale/assetGain，音量变化时逐条重算；实测同一元素 0.720→0.180→0.000→0.180，静音不重建、恢复即接上。烟花改为跟随视觉 cue 的 launch/burst，超过 90 m 用远岸声。
- 面板与证据：正文 14–15 px、辅助 12 px、热区 36 px；关闭态无内滚动，一键静音 sticky footer。门禁 `tsc` 0、`vitest` 235 files / 1539 tests、`audio:sync` 39 assets、`build:share` 0；产物 5,354,743 B / BC8DE01E…1535。

## 上一版 V1.2.8.12

- 正式 / 样片分层：清单升 0.6.0，新增顶层 catalogue（officialSlots 1–12 + 规则说明）；所有 status "sample" 的 catalogNo 一律清空（原 bgm-dusk 3、四季 5–8、上元 11、端午 12 全部退出目录），目录里只剩 1 东京晓市、4 东京梦华。测试断言 sample 永远不占槽位。
- 音乐调度不再有样片回退分支：planMusic 只允许 final 资产出曲。白日 05:00–16:00 东京晓市，入夜 16:00–05:00 东京梦华（黄昏暂借梦华，等 03 汴水夕照）。节庆、雨天、雪天若槽位未交付，保持时辰主曲并在状态里写「中秋曲待制作 / 雨天曲待制作」，绝不拿样片顶上。
- 曲目来源可见：AudioDecision 新增 origin（auto / manual / festival / weather），面板「此刻声景」显示正式录音 · 夜色主曲 · 黄昏 · 随场景自动切换，并列出「正式曲目 2 / 12 · 待制作 10 首」，悬停可看全部缺号。
- 固定曲目只列正式曲：手动模式的下拉框只给 final 资产；即便本地存着旧样片 id，planMusic 也会退回时辰曲。
- 声音来源标注：同时播放的环境床标「（正式录音）」「（本地合成）」，页脚写明「音乐与河水为正式录音，其余为本地合成」。
- 空间声景补触发与代位：新增虹桥·人声 emitter（11 个定位音源），每个 emitter 带 trigger 与 standIn 说明（酒楼杯盏、茶坊煮水、码头桨声、官署车马、寺钟、节庆人群都注明用哪条资产代位、哪条录音待补）；加载失败自动重试一次再报错。
- 一次性音效可靠性：play() 首次失败 180 ms 后重试一次，diagnostics 新增 effectStats { started, failed, retried, lastFailure }，便于在探针里核对音效是否真的响过。

## 上一版 V1.2.8.11

- 真实素材导入：01 东京晓市、04 东京梦华、汴河流水三条母版裁静音 + 等功率交叉淡化接环（3.0 / 3.0 / 1.2 s）后编码 MP3，清单升到 0.5.0（33 资产：3 条 final、30 条 sample）；被替换的旧样片另立 legacy id 保留文件，不删不改名冒充。
- 音乐调度正式曲优先：白日 01 东京晓市、夜间 04 东京梦华；黄昏 03、四季 05–08、节庆 11/12 仍由样片代位，槽位 02/09/10 如实标「待制作」，样片不再顶掉正式曲。
- 一次性音效实时音量：EffectEntry 增 scale / assetGain，applySettings 与 setAmbienceDamping 逐条重算电平，图模式走 master → bus 链、直放模式写 element.volume，静音立即归零、解除只恢复仍在播的。
- 试听不堆积：playEffect 增加 restart 参数，面板松手试听同一总线同一资产先释放再重放；连续 18 次拖动曾堆到 22 个元素 / 19 条并发音效，现在 7 个元素 / 3 条。
- 面板状态：显示当前曲目、分类、时辰场景、自动或手动、同时在播的环境声部；空间状态分「普通播放模式 · 空间定位未启用」「空间声景运行中」「空间音源加载失败 · 已切换兼容播放」三态；正文 ≥14px、辅助 ≥12px、热区 ≥36px，一键静音吸底常驻。
- 纯音乐模式不再漏市声：新增 allowsEffects()，脚步、吆喝、烟花在「纯音乐」下不触发。
- 空间层兜底：AudioContext 起播时机与 emitter 播放状态双保险（kickSources + statechange），调试对象改实时读取 emitters。

## 上一版 V1.2.8.10

- 修掉「静音也在响」：primeAudioElement 与开城卡内联脚本各建一个未托管的 `<audio>`，音量写死 0.35 并循环；只有在被 bgm 条目采用时才会接管，所以「静音」「仅环境音」模式下它绕过所有滑块与一键静音一直响。现在预热元素 0 音量，采用后由 applyEntryVolume 抬到真实音量。
- 修掉重复建轨：play() 在 `await waitForMedia()` 之后才 createEntry，两次并发调用各建一条元素，先建的那条脱离 entries，按自己的淡入目标停在 0.29 永久循环（实测两条同时响）。现在等待媒体后重新认领母线，并在 entries.set 后、applySettings 末尾、stopAll 末尾调用 sweepOrphans()，把脱离调度的元素 pause + 卸 src。
- 修掉静音与模式互锁：`effectiveMuted = muted || mode === "muted"`，而 toggleMute() 只翻 muted 不清 mode，从「静音」模式点「恢复声景」后仍是死状态。新增 withMode() / withMuted()，startFromGesture、setMode、toggleMute 统一走它们，两条恢复路径都回到 auto。
- 修掉 http(s) 下空间音源绕过总音量：四个 AudioListener 用 `getBusOutput(bus) ?? context.destination` 接线，母线未建好时直连 destination，脚步/吆喝/塔院风铃因此不受滑块与静音控制。新增 attachToBus()，母线未就绪时登记，start() 建好母线后统一接上。

## 上一版 V1.2.8.9

- 声区分层：新增 AudioZones { ambience, urban, civic } 与 zonesForPosition；自然声仍按 河→林 判一次，市声按「城区轮廓内（blocks 包围盒 + 40 m，或距最近街区 ≤ 70 m）」独立判，建筑声按「距 civic/office ≤ 45 m」独立判，三者可同时成立。
- 在此之前 zoneForPosition 是互斥的：汴河走廊（width*0.5 + bankWidth + 18）把整条河岸街巷算成 river，22 s 开城导览里 market-bed 与 ambience-school 一次都没出现过，所以拖动市声/建筑两条滑块听不出任何变化。
- 市声床垫「市井晨声」现在全城可闻（含开城俯瞰），出城即停；面板状态同步显示曲名。
- 建筑空间也支持松手试听；循环床垫的试听片段固定 7 s（PREVIEW_SECONDS），不会把整分钟叠到正在播的床垫上。
- 面板状态文案改为「市集人声 · 脚步吆喝」「官署一带 · 学堂诵读」。
- 建筑诵读样片增益 0.22 → 0.9：它解码 RMS 只有 0.089（市集 0.163、汴河 0.197），按旧增益在官署一带仅 0.079 电平，被市声与河声整个盖住；三条试听电平也各自调过（脚步 0.9 / 诵读 1 / 喝彩 0.7）。

## 上一版 V1.2.8.8

- 建筑声部真正接入：新增 planBuilding，官署一带（civic）播「学堂·诵读」，其余檐下留白；此前这条声部从未被 play()。
- 脚印与吆喝有了元素回退：空间层（buffer）在 file:// 下加载失败时，改由 city 声部用媒体元素播；playEffect 增加声部参数，电平按 master × 声部 × 资产算。
- 滑块松手即试听：市声拖完播一声石板脚步、节庆拖完播一声人群喝彩，按新音量出声，「调了有没有用」立刻可听。
- 面板重排：每行改为「名称 + 当前声源 + 百分比」，五重声景压成一行 chip，1440×900 下 scrollHeight = clientHeight，六条滑块与静音按钮全可见。
- 空间音源载入失败的提示补一句「已改用非定位声源」，不再只报错不给出路。
- 修正总音量被乘两次：母线取一次 master、声部又各乘一次，拉低总音量时衰减是平方（50% 只剩 25% 响度）；现在总音量只乘一次，默认 100% 听感不变。

## 上一版 V1.2.8.7

- file:// 下不再把 `<audio>` 接进 WebAudio 图：Chrome 视 file:// 每个文件为独立来源，`createMediaElementSource` 取到的声道会被清零；改为媒体元素直放，BGM、环境、市声恢复可听。
- 新增顶部声景提示卡（src/ui/shell/SoundChip.tsx）：未启动、被记住的静音、启动失败三种状态都有可见入口，点击即起播。
- 项目根目录新增 little-town-3d.html 入口页，跳到当前成品，避免误开历史交付包。
- 历史交付包移入 docs/archive/，当前唯一交付件是 docs/stage-13-v1287/delivery/。

## 上一版 V1.2.8.6

- 学堂独立空间源：读取 world 中 type === 'school' 的建筑，循环播放学堂诵读，不再需要硬编码 id。
- 人物脚步：按最近行走行人与距离触发，city 池 4 个 voice；不为每个行人创建长音源。
- 商贩叫卖：6:00–21:00 从 shop entrance 取点，10–15.4s 冷却，和脚步共用有限池。
- 烟花逐发空间化：按 plan 的 seed 位置播放升空、爆炸与远岸/人群；池不可用时回退 2D。
- 4 个 listener、10 个固定源、event 10 / city 4 两个硬上限池；所有 panner 显式 HRTF。
- 音频 manifest 0.4.0 / 30 assets；新增 school、footstep、vendor 三条原创合成音与 MP3 回退。
- 双击版出声：file:// 下音频不进 WebAudio 图而走媒体元素直放（避开独立源静音），顶部常驻提示卡负责「未启动 / 已静音」两种无声原因，点一下即起播。

## 上一版 V1.2.8.5

- 竖屏 welcome 专属机位：390×844 / 360×800 / 430×932 实测，城市不再被天空挤成细条；桌面机位不变。
- 开城卡在竖屏改为顶部 sheet，按钮 ≥44px，卡片不滚动，城市主体可见；375×667 小屏隐藏导语。
- 手机顶部栏只保留品牌和 44px 操作按钮；日期/天气在手机时间轴内保留。
- 手机时间轴压缩为「时辰 + 时刻 + 日期 + 节气 + 时序回溯」，横带不再裁切。
- 佛塔导览在竖屏自动后撤并下移构图，塔基到塔刹完整落在卡片下方。
- 横屏手机（≤1000×520）卡片靠左停靠；三站主体落在右侧，佛塔在短横屏额外向左偏目标以免被卡片遮住。

## 上一版 V1.2.8.4

- 首次进入自动出现“入城 · 汴京图志”开城卡，显示日期、节气、当日或下一场节庆。
- 三站导览：虹桥 → 汴河 → 佛塔，每站 7.2 s；可下一景、跳过、自由游览。
- 导览结束回到 welcome 机位；左侧导航“重播导览”可随时重开。
- P 键或导航“观景模式”隐藏 HUD 外壳，只留画面与退出按钮。
- URL：?tour=1 强制开场，?tour=0 禁止自动开场；已读写入 localStorage 的 lt-opening-tour-v1。

## 城本身

- 沿河建筑、佛塔与三桥的夜间灯火；十节庆两岸人群、摊位、签名与烟花六形态。
- 11 类人物节庆行为、21 种姿态；除夕 23:30 后仍有人守岁。
- 六总线声景：BGM、环境、天气、市声、建筑、节庆；HTTP 下 11 个固定 HRTF 空间音源、四组一次性池（事件/市声/环境/建筑）与天气层。
- 昼夜、四季、天气、节气与节庆联动；时间轴可回溯到任意日时。

## 门禁（V1.2.8.15）

- 全量测试：237 files / 1555 tests passed（35.56 s）。
- npx tsc -b：0；npm run build：0；npm run build:share：0；npm run audio:sync：39 assets / 24 groups。
- 产物：5,389,320 B / SHA-256 E7B5A825…712F；交付包 release/ 内 HTML 与本产物逐字节相同，音频 41 文件 / 45,403,127 B。
- 代码提交：见交付包 source/commits.txt 与 DELIVERY.json 的 code_commit。

## 文档

- 本轮清单：docs/stage-13-v1293/delivery/docs/audio-final-asset-inventory.md（12 音乐 + 24 组环境音 + 11 空间发射器）。
- 本轮素材：docs/stage-13-v1293/delivery/docs/audio-asset-import-report.md（39 条来源、裁切/交叉淡化、哈希、MP3-only 说明）。
- 本轮环境音：docs/stage-13-v1293/delivery/docs/audio-ambience-inventory.md（五类覆盖、业务接线、缺口）。
- 本轮审计：docs/stage-13-v1293/delivery/docs/audio-audit-v1.2.10.md（10 条发现与处置）。
- 本轮验收：docs/stage-13-v1293/delivery/docs/audio-final-acceptance.md（S01–S26 逐条状态 + 稳定性 + 未覆盖项）。
- 本轮交付包：docs/stage-13-v1293/delivery/（HTML、audio、文档、logs 证据、serve.py、SHA256SUMS.txt、DELIVERY.json）。
- 上一版审计：docs/stage-13-v1291/delivery/docs/audio-audit-v1.2.10.md（基线问题与保留清单）。
- 上一版交付包：docs/stage-13-v1290/delivery/（背景音泄漏三条根因）。
- 上一版交付包：docs/archive/stage-13-v1287/delivery/（双击无声修复）。
- V1.2.8.8 的中间包已合并进本版，不再单独保留。
- 历史交付包与阶段记录：docs/archive/（stage-13-v121 … v1286）。

## 复现与开发

    npm ci
    npm run dev
    npm test -- --run --reporter=dot
    npx tsc -b
    npm run build
    npm run build:share

## 已知限制

- 720–1000px 宽的平板竖屏仍使用桌面底部卡片，未做平板专属分栏；手机横屏只在 ≤1000×520 时切左停靠。
- 手机顶部栏隐藏日/令/天/户/事读数，信息改由时间轴与开城卡承担；大屏仍完整显示。
- 首屏与导览只在 Chrome headless 实测，未在 Edge/Firefox/Safari 实机复验。
- 导览无旁白/逐站音效；三站顺序固定，进度点不可点击跳站。
- 夜景为模拟自发光几何（SpotLight=0）；水面烟花倒影是程序化点团，不是平面镜。
- HRTF 只验证参数与运行，未做物理耳机/双耳听感；无建筑遮挡与混响。
- 一次性池是硬上限（event 8 / city 6 / ambience 3 / building 3）；priority ≥ 2 可进 3 条、2.5 s 的有限队列，低优先级池满直接丢弃，不退回 2D。
- file:// 下走媒体元素直放：没有 HRTF、没有总线 AnalyserNode，音量按线性系数换算（未做等响补偿）；空间音源仍需本地 HTTP。
- 市声床垫覆盖整个城区（含俯瞰开城视角），只要镜头在城区轮廓内就有市井底噪；建筑声仍只在官署一带。
- 木门只在点击实体门扇时触发；没有为 NPC 自动开门做动画，因此行人经过不会产生门声。
- 叫卖/学堂为合成音，无可懂语音；烟花仍用既有三个合成样本。

## 版本说明

V1.2.8.15 是当前开发序号；正式任务书尚未发布。若需改号，更新文档与发布包名即可，代码内没有版本常量。
