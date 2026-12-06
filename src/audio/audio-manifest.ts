import type { AudioBus } from "./audio-types";

export type AudioAssetType = "music" | "ambience";

export interface AudioSpatialSpec {
  mode: "none" | "positional";
  refDistance?: number;
  maxDistance?: number;
  rolloff?: number;
}

export interface AudioAsset {
  id: string;
  title: string;
  name: string;
  type: AudioAssetType;
  group: string | null;
  category: string;
  catalogNo: number | null;
  path: string;
  format: string;
  duration: number;
  bytes: number;
  sha256: string;
  loop: boolean;
  loopStart: number;
  loopEnd: number | null;
  oneShot: boolean;
  bus: AudioBus;
  gain: number;
  maxConcurrent: number;
  cooldown: number;
  priority: number;
  enabled: boolean;
  spatial: AudioSpatialSpec;
  trigger: string;
  scene: string;
  source: string;
  license: string;
}

export interface AmbienceGroup {
  id: string;
  label: string;
  category: string;
  files: readonly string[];
  loop: boolean;
  bus: AudioBus;
  gain: number;
  maxConcurrent: number;
  cooldown: number;
  spatial: AudioSpatialSpec;
  trigger: string;
  scene: string;
}
export const AUDIO_MANIFEST_VERSION = "2.0.0";
export const AUDIO_BASE_PATH = "audio";

/**
 * Runtime copy of public/audio/audio-manifest.json. The JSON stays the
 * editable asset ledger; this module is bundled so file:// never fetches it.
 */
export const AUDIO_ASSETS: readonly AudioAsset[] = [
  {
    "id": "music-01",
    "title": "东京晓市",
    "name": "东京晓市",
    "type": "music",
    "group": null,
    "category": "city",
    "catalogNo": 1,
    "path": "music/city/01-dongjing-xiaoshi.mp3",
    "format": "mp3",
    "duration": 170.819,
    "bytes": 3297063,
    "sha256": "66e73ad6d4fba5e629c413c34e60c1d8be7def375106b9dca4c8f4f14504348f",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 170.819,
    "gain": 1.1,
    "priority": 20,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "白日·城市",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-02",
    "title": "汴水流光",
    "name": "汴水流光",
    "type": "music",
    "group": null,
    "category": "river",
    "catalogNo": 2,
    "path": "music/city/02-bianshui-liuguang.mp3",
    "format": "mp3",
    "duration": 169.023,
    "bytes": 3206913,
    "sha256": "416486b43b4d9aadabe3ef48756edea9603aa98cd00185d587c5b1d4c9de43a1",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 169.023,
    "gain": 1.1,
    "priority": 26,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "白日·河运",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-03",
    "title": "汴水夕照",
    "name": "汴水夕照",
    "type": "music",
    "group": null,
    "category": "dusk",
    "catalogNo": 3,
    "path": "music/city/03-bianshui-xizhao.mp3",
    "format": "mp3",
    "duration": 164.606,
    "bytes": 3035649,
    "sha256": "7e219e9042cafce53674f0c10dd61ab9ba7a3c257bc88555c0f21fd918b6e07f",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 164.606,
    "gain": 1.1,
    "priority": 28,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "黄昏·落日",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-04",
    "title": "东京梦华",
    "name": "东京梦华",
    "type": "music",
    "group": null,
    "category": "night",
    "catalogNo": 4,
    "path": "music/city/04-dongjing-menghua.mp3",
    "format": "mp3",
    "duration": 162.561,
    "bytes": 2941867,
    "sha256": "d254b25d7be88a722921f416bf75bef72ae1ea6ccad29918fb33d80d87558d39",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 162.561,
    "gain": 1.1,
    "priority": 30,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "夜晚·全城",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-05",
    "title": "春·杏花烟雨",
    "name": "春·杏花烟雨",
    "type": "music",
    "group": null,
    "category": "season",
    "catalogNo": 5,
    "path": "music/seasons/05-spring-xinghua-yanyu.mp3",
    "format": "mp3",
    "duration": 167.134,
    "bytes": 3113479,
    "sha256": "15f4a0b5e7c0e33595143b6bf652a48d7c878998d464de2b68891cf64b3fc20e",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 167.134,
    "gain": 1.1,
    "priority": 22,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "春季",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-06",
    "title": "夏·汴河荷风",
    "name": "夏·汴河荷风",
    "type": "music",
    "group": null,
    "category": "season",
    "catalogNo": 6,
    "path": "music/seasons/06-summer-bianhe-hefeng.mp3",
    "format": "mp3",
    "duration": 171.137,
    "bytes": 3196680,
    "sha256": "33eabef39811a84cd298461339f510e8f301060e4b57e077f528942d12b4ea62",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 171.137,
    "gain": 1.1,
    "priority": 22,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "夏季",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-07",
    "title": "秋·平湖秋月",
    "name": "秋·平湖秋月",
    "type": "music",
    "group": null,
    "category": "season",
    "catalogNo": 7,
    "path": "music/seasons/07-autumn-pinghu-qiuyue.mp3",
    "format": "mp3",
    "duration": 168.624,
    "bytes": 3036893,
    "sha256": "93237b60702dcee99c8d68fb731e49ad5b8337838f6cdef77b87c482e7d0bdf7",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 168.624,
    "gain": 1.1,
    "priority": 22,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "秋季",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-08",
    "title": "冬·雪落东京",
    "name": "冬·雪落东京",
    "type": "music",
    "group": null,
    "category": "season",
    "catalogNo": 8,
    "path": "music/seasons/08-winter-xueluo-dongjing.mp3",
    "format": "mp3",
    "duration": 172.329,
    "bytes": 3177503,
    "sha256": "0107613470cf8bc2d445171be0ccc8d605ab4f57a0e2f526caf7617c8ade5a8e",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 172.329,
    "gain": 1.1,
    "priority": 22,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "冬季",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-09",
    "title": "雨·烟雨汴梁",
    "name": "雨·烟雨汴梁",
    "type": "music",
    "group": null,
    "category": "weather",
    "catalogNo": 9,
    "path": "music/weather/09-rain-yanyu-bianliang.mp3",
    "format": "mp3",
    "duration": 174.024,
    "bytes": 3231479,
    "sha256": "8522700ec797c02e2ee155e75a76ed286ddb6cec341df609097223f917b777de",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 174.024,
    "gain": 1.1,
    "priority": 35,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "雨天",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-10",
    "title": "雪·寒江夜泊",
    "name": "雪·寒江夜泊",
    "type": "music",
    "group": null,
    "category": "weather",
    "catalogNo": 10,
    "path": "music/weather/10-snow-hanjiang-yebo.mp3",
    "format": "mp3",
    "duration": 171.529,
    "bytes": 3117248,
    "sha256": "33a40938a1c1e3c79baba3dd03110c2cd09cf486ba7f9e664ca7a4d2aa6efc8e",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 171.529,
    "gain": 1.1,
    "priority": 35,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "雪天",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-11",
    "title": "上元·灯火万家",
    "name": "上元·灯火万家",
    "type": "music",
    "group": null,
    "category": "festival",
    "catalogNo": 11,
    "path": "music/festivals/11-festival-shangyuan.mp3",
    "format": "mp3",
    "duration": 170.45,
    "bytes": 3296495,
    "sha256": "e3464b5b8f10ccb04a1d0281ab094eaebcaaa468aab72dd9572b5bcfc693c92c",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 170.45,
    "gain": 1.1,
    "priority": 50,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "上元灯会",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "music-12",
    "title": "端午·汴河竞渡",
    "name": "端午·汴河竞渡",
    "type": "music",
    "group": null,
    "category": "festival",
    "catalogNo": 12,
    "path": "music/festivals/12-festival-duanwu.mp3",
    "format": "mp3",
    "duration": 171.354,
    "bytes": 3267900,
    "sha256": "b7c2aa8a9420d3921d76aa2f01e85e4a93241e9aa4f39c69993af5a8f28cb75f",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 171.354,
    "gain": 1.1,
    "priority": 50,
    "enabled": true,
    "bus": "bgm",
    "spatial": {
      "mode": "none"
    },
    "trigger": "schedule",
    "scene": "端午竞渡",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided",
    "oneShot": false,
    "maxConcurrent": 1,
    "cooldown": 0
  },
  {
    "id": "amb-market-bed",
    "title": "市井环境氛围",
    "name": "市井环境氛围",
    "type": "ambience",
    "group": "group-market-bed",
    "category": "market",
    "catalogNo": null,
    "path": "ambience/market/market-ambience.mp3",
    "format": "mp3",
    "duration": 29,
    "bytes": 492242,
    "sha256": "1c66794467075a32a08b2a9e195a01881dcf13375a3f0a6e92ba83ed93b52afc",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 29,
    "oneShot": false,
    "bus": "city",
    "gain": 5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 9,
      "maxDistance": 56,
      "rolloff": 1.08
    },
    "trigger": "market-zone",
    "scene": "市集·街区",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-stone-footsteps",
    "title": "石板路脚步",
    "name": "石板路脚步",
    "type": "ambience",
    "group": "group-stone-footsteps",
    "category": "market",
    "catalogNo": null,
    "path": "ambience/market/stone-footsteps.mp3",
    "format": "mp3",
    "duration": 2.997,
    "bytes": 61562,
    "sha256": "80c133f4b607284d689d82e8de18069d28fb392aa4e13f40da82ecbac29c108e",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "city",
    "gain": 1,
    "maxConcurrent": 4,
    "cooldown": 160,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 5,
      "maxDistance": 18,
      "rolloff": 1.08
    },
    "trigger": "pedestrian-step",
    "scene": "石板街",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-wooden-door",
    "title": "木门开合",
    "name": "木门开合",
    "type": "ambience",
    "group": "group-wooden-door",
    "category": "market",
    "catalogNo": null,
    "path": "ambience/market/wooden-door.mp3",
    "format": "mp3",
    "duration": 1.919,
    "bytes": 27978,
    "sha256": "ea4158d43e6859bf23bf5a180bc0041cfdc6b1bcf10bb3b8177bd0d976fe7601",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "city",
    "gain": 1,
    "maxConcurrent": 2,
    "cooldown": 1800,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 22,
      "rolloff": 1.08
    },
    "trigger": "shopfront-door",
    "scene": "店铺",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-horse-carriage",
    "title": "古代马车经过",
    "name": "古代马车经过",
    "type": "ambience",
    "group": "group-horse-carriage",
    "category": "market",
    "catalogNo": null,
    "path": "ambience/market/horse-carriage.mp3",
    "format": "mp3",
    "duration": 4,
    "bytes": 59392,
    "sha256": "a1e31aa9c695747c45f99e6974c3ca5c73c96312e67fa5d6905abc9be91937bb",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "city",
    "gain": 0.9,
    "maxConcurrent": 3,
    "cooldown": 2500,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 8,
      "maxDistance": 40,
      "rolloff": 1.08
    },
    "trigger": "vehicle-passage",
    "scene": "车马道",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-cargo-handling",
    "title": "货物搬运",
    "name": "货物搬运",
    "type": "ambience",
    "group": "group-cargo-handling",
    "category": "market",
    "catalogNo": null,
    "path": "ambience/market/cargo-handling.mp3",
    "format": "mp3",
    "duration": 4.979,
    "bytes": 71016,
    "sha256": "162185d2d9e1778ddf155fda76fa42337d9d073a78d54e677ce8276766bb36d8",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "city",
    "gain": 1,
    "maxConcurrent": 3,
    "cooldown": 1200,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 7,
      "maxDistance": 26,
      "rolloff": 1.08
    },
    "trigger": "dock-cargo",
    "scene": "码头·货栈",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-stall-utensils",
    "title": "摊位器具声",
    "name": "摊位器具声",
    "type": "ambience",
    "group": "group-stall-utensils",
    "category": "market",
    "catalogNo": null,
    "path": "ambience/market/stall-utensils.mp3",
    "format": "mp3",
    "duration": 9.953,
    "bytes": 153523,
    "sha256": "3bf6910bf5fc8a2c3f6c4b3303c5ca56354f2ccb1785b0d55829e9a6b718860b",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "city",
    "gain": 1,
    "maxConcurrent": 3,
    "cooldown": 900,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 5,
      "maxDistance": 18,
      "rolloff": 1.08
    },
    "trigger": "market-stall",
    "scene": "摊铺",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-river-flow",
    "title": "汴河流水",
    "name": "汴河流水",
    "type": "ambience",
    "group": "group-river-flow",
    "category": "river",
    "catalogNo": null,
    "path": "ambience/river/river-flow.mp3",
    "format": "mp3",
    "duration": 179.017,
    "bytes": 2815633,
    "sha256": "abcc8caabe6b7e8a6c83ea4b25d529db9fdbee49be7c62b17b8dc5d69432f694",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 179.017,
    "oneShot": false,
    "bus": "ambience",
    "gain": 1.65,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 10,
      "maxDistance": 78,
      "rolloff": 1.08
    },
    "trigger": "river-zone",
    "scene": "汴河",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-boat-oar",
    "title": "木船划桨",
    "name": "木船划桨",
    "type": "ambience",
    "group": "group-boat-oar",
    "category": "river",
    "catalogNo": null,
    "path": "ambience/river/boat-oar.mp3",
    "format": "mp3",
    "duration": 10,
    "bytes": 144833,
    "sha256": "f9c02a03787d1d743f7cedb2f8fd22d93a9909cccca3ad0d45f0feba467bf13f",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 10,
    "oneShot": false,
    "bus": "ambience",
    "gain": 0.9,
    "maxConcurrent": 3,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 7,
      "maxDistance": 32,
      "rolloff": 1.08
    },
    "trigger": "boat-moving",
    "scene": "河面",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-boat-hull",
    "title": "木船船体声",
    "name": "木船船体声",
    "type": "ambience",
    "group": "group-boat-hull",
    "category": "river",
    "catalogNo": null,
    "path": "ambience/river/boat-hull.mp3",
    "format": "mp3",
    "duration": 18.926,
    "bytes": 355071,
    "sha256": "f3d023bbd618db8e01c626b7aa901f47f66f8ef0203c71ac9ec920d64084c29a",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 18.926,
    "oneShot": false,
    "bus": "ambience",
    "gain": 4.5,
    "maxConcurrent": 2,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 26,
      "rolloff": 1.08
    },
    "trigger": "boat-moving",
    "scene": "河面",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-dock-rope",
    "title": "码头绳索声",
    "name": "码头绳索声",
    "type": "ambience",
    "group": "group-dock-rope",
    "category": "river",
    "catalogNo": null,
    "path": "ambience/river/dock-rope.mp3",
    "format": "mp3",
    "duration": 2.986,
    "bytes": 48296,
    "sha256": "e0e116ca506402b48bb9dbb344b9a563e1430e2faba550b49a4e2467809da957",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "ambience",
    "gain": 1,
    "maxConcurrent": 2,
    "cooldown": 1500,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 24,
      "rolloff": 1.08
    },
    "trigger": "dock-mooring",
    "scene": "码头",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-boat-berthing",
    "title": "船只靠岸碰撞",
    "name": "船只靠岸碰撞",
    "type": "ambience",
    "group": "group-boat-berthing",
    "category": "river",
    "catalogNo": null,
    "path": "ambience/river/boat-berthing.mp3",
    "format": "mp3",
    "duration": 2.994,
    "bytes": 52671,
    "sha256": "1b9fea3afdf07107b269cc58804af7c8bd4db297e5004a035670688e8f6da8d5",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "ambience",
    "gain": 1,
    "maxConcurrent": 2,
    "cooldown": 3000,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 8,
      "maxDistance": 30,
      "rolloff": 1.08
    },
    "trigger": "boat-berth",
    "scene": "码头",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-school-study",
    "title": "学堂书斋",
    "name": "学堂书斋",
    "type": "ambience",
    "group": "group-school-study",
    "category": "architecture",
    "catalogNo": null,
    "path": "ambience/architecture/school-study.mp3",
    "format": "mp3",
    "duration": 4,
    "bytes": 59288,
    "sha256": "4ede3453bebc5b1a09d32295c00397acb36620578397eec09e1f5d6c21115454",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 4,
    "oneShot": false,
    "bus": "building",
    "gain": 5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 5,
      "maxDistance": 30,
      "rolloff": 1.08
    },
    "trigger": "building-school",
    "scene": "学堂",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-tavern-glasses",
    "title": "酒楼杯盏",
    "name": "酒楼杯盏",
    "type": "ambience",
    "group": "group-tavern-glasses",
    "category": "architecture",
    "catalogNo": null,
    "path": "ambience/architecture/tavern-glasses.mp3",
    "format": "mp3",
    "duration": 7,
    "bytes": 105902,
    "sha256": "02b594d6b34a4d9e86593f4284b7c4072e0265ceab0896c528a519510090000f",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 7,
    "oneShot": false,
    "bus": "building",
    "gain": 5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 5,
      "maxDistance": 26,
      "rolloff": 1.08
    },
    "trigger": "building-restaurant",
    "scene": "酒楼",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-teahouse-brewing",
    "title": "茶坊煮水",
    "name": "茶坊煮水",
    "type": "ambience",
    "group": "group-teahouse-brewing",
    "category": "architecture",
    "catalogNo": null,
    "path": "ambience/architecture/teahouse-brewing.mp3",
    "format": "mp3",
    "duration": 4.996,
    "bytes": 82663,
    "sha256": "3067f56822c66d2274fcca0b0184c00d41634b9c259d72160b338e3d3e87a5ea",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 4.996,
    "oneShot": false,
    "bus": "building",
    "gain": 5.5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 4,
      "maxDistance": 22,
      "rolloff": 1.08
    },
    "trigger": "building-teahouse",
    "scene": "茶坊",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-temple-wooden-fish",
    "title": "寺庙木鱼",
    "name": "寺庙木鱼",
    "type": "ambience",
    "group": "group-temple-bell",
    "category": "architecture",
    "catalogNo": null,
    "path": "ambience/architecture/temple-wooden-fish.mp3",
    "format": "mp3",
    "duration": 9.957,
    "bytes": 129412,
    "sha256": "3b48f8025d0650c8803dc3f525af86f2efdc0f076329882a731e051e8f32f352",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "building",
    "gain": 1,
    "maxConcurrent": 1,
    "cooldown": 2500,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 28,
      "rolloff": 1.08
    },
    "trigger": "temple-wooden-fish",
    "scene": "寺庙",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-temple-bell",
    "title": "寺庙钟声",
    "name": "寺庙钟声",
    "type": "ambience",
    "group": "group-temple-bell",
    "category": "architecture",
    "catalogNo": null,
    "path": "ambience/architecture/temple-bell.mp3",
    "format": "mp3",
    "duration": 9.98,
    "bytes": 154083,
    "sha256": "dcbfb63467f6a7a65f84f87e1b7cc6b0072ce8ca0c8b47dd5aac2264895122fa",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "building",
    "gain": 0.9,
    "maxConcurrent": 2,
    "cooldown": 7000,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 12,
      "maxDistance": 64,
      "rolloff": 1.08
    },
    "trigger": "temple-bell",
    "scene": "寺庙",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-courtyard",
    "title": "四合院庭院流水与风铃",
    "name": "四合院庭院流水与风铃",
    "type": "ambience",
    "group": "group-courtyard",
    "category": "architecture",
    "catalogNo": null,
    "path": "ambience/architecture/courtyard-water-chime.mp3",
    "format": "mp3",
    "duration": 12.74,
    "bytes": 247769,
    "sha256": "5e5d71e948ca9f248b80672ba842962890c2554ede27d59cb1647f50e88f4df7",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 12.74,
    "oneShot": false,
    "bus": "building",
    "gain": 4,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 30,
      "rolloff": 1.08
    },
    "trigger": "building-courtyard",
    "scene": "四合院",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-light-breeze",
    "title": "汴京微风",
    "name": "汴京微风",
    "type": "ambience",
    "group": "group-light-breeze",
    "category": "weather",
    "catalogNo": null,
    "path": "ambience/weather/light-breeze.mp3",
    "format": "mp3",
    "duration": 7,
    "bytes": 125497,
    "sha256": "3fe0d44782ea4668f272b397e904e8ad82d72b282c78f90ed2a08b97ec4be3d4",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 7,
    "oneShot": false,
    "bus": "ambience",
    "gain": 3.6,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 12,
      "maxDistance": 70,
      "rolloff": 1.08
    },
    "trigger": "weather-clear",
    "scene": "晴天",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-strong-wind",
    "title": "古城强风",
    "name": "古城强风",
    "type": "ambience",
    "group": "group-strong-wind",
    "category": "weather",
    "catalogNo": null,
    "path": "ambience/weather/strong-wind.mp3",
    "format": "mp3",
    "duration": 6.993,
    "bytes": 114167,
    "sha256": "8c09891efb08dfda9b230f14441f4df412219c9bad6db4df4372b7f8e22aa407",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 6.993,
    "oneShot": false,
    "bus": "ambience",
    "gain": 3.2,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 14,
      "maxDistance": 80,
      "rolloff": 1.08
    },
    "trigger": "weather-windy",
    "scene": "大风",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-eaves-rain",
    "title": "屋檐细雨",
    "name": "屋檐细雨",
    "type": "ambience",
    "group": "group-eaves-rain",
    "category": "weather",
    "catalogNo": null,
    "path": "ambience/weather/eaves-rain.mp3",
    "format": "mp3",
    "duration": 14,
    "bytes": 285512,
    "sha256": "e4232d3a16dc04b432bafbf67b4ee679efc82d9dfab0d7038d5c35211dad0a23",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 14,
    "oneShot": false,
    "bus": "ambience",
    "gain": 5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 10,
      "maxDistance": 45,
      "rolloff": 1.08
    },
    "trigger": "weather-rain",
    "scene": "雨天",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-downpour",
    "title": "暴雨与檐水",
    "name": "暴雨与檐水",
    "type": "ambience",
    "group": "group-downpour",
    "category": "weather",
    "catalogNo": null,
    "path": "ambience/weather/downpour.mp3",
    "format": "mp3",
    "duration": 9,
    "bytes": 166222,
    "sha256": "183717af963d4adb6f72f777c7b424872dff78ad26768d822184a838dfb49bd8",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 9,
    "oneShot": false,
    "bus": "ambience",
    "gain": 2.8,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 10,
      "maxDistance": 55,
      "rolloff": 1.08
    },
    "trigger": "weather-downpour",
    "scene": "暴雨",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-winter-wind-snow",
    "title": "冬日寒风与落雪",
    "name": "冬日寒风与落雪",
    "type": "ambience",
    "group": "group-winter-wind-snow",
    "category": "weather",
    "catalogNo": null,
    "path": "ambience/weather/winter-wind-snow.mp3",
    "format": "mp3",
    "duration": 9,
    "bytes": 151313,
    "sha256": "ee40357a7c639926f16764e99400d27712c0443ae452a5e1050ba9c77761a204",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 9,
    "oneShot": false,
    "bus": "ambience",
    "gain": 2.4,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 12,
      "maxDistance": 70,
      "rolloff": 1.08
    },
    "trigger": "weather-snow",
    "scene": "雪天",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-festival-drums",
    "title": "传统节庆鼓乐",
    "name": "传统节庆鼓乐",
    "type": "ambience",
    "group": "group-festival-drums",
    "category": "festival",
    "catalogNo": null,
    "path": "ambience/festival/festival-drums.mp3",
    "format": "mp3",
    "duration": 11.169,
    "bytes": 203253,
    "sha256": "c8558b8e4a4b96dc1f5a79f97abea27fe176030515b9d57bf6f968b5136948fe",
    "loop": true,
    "loopStart": 0,
    "loopEnd": 11.169,
    "oneShot": false,
    "bus": "events",
    "gain": 1.8,
    "maxConcurrent": 1,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 14,
      "maxDistance": 90,
      "rolloff": 1.08
    },
    "trigger": "festival-procession",
    "scene": "节庆",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-bells-chimes",
    "title": "编钟与钟磬",
    "name": "编钟与钟磬",
    "type": "ambience",
    "group": "group-bells-chimes",
    "category": "festival",
    "catalogNo": null,
    "path": "ambience/festival/bells-chimes.mp3",
    "format": "mp3",
    "duration": 17.958,
    "bytes": 292623,
    "sha256": "e525bf87e441fca58c118559b1930ac09e02a8777062da2fffa391da7c8f3ecd",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "events",
    "gain": 1,
    "maxConcurrent": 1,
    "cooldown": 18000,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 16,
      "maxDistance": 100,
      "rolloff": 1.08
    },
    "trigger": "festival-ceremony",
    "scene": "节庆",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-firework-launch",
    "title": "烟花升空",
    "name": "烟花升空",
    "type": "ambience",
    "group": "group-fireworks",
    "category": "festival",
    "catalogNo": null,
    "path": "ambience/festival/firework-launch.mp3",
    "format": "mp3",
    "duration": 19.071,
    "bytes": 338039,
    "sha256": "9fcf5c4757562cba338dbbe4df6f3f698abe749543a84c36b06423861f60746a",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "events",
    "gain": 1,
    "maxConcurrent": 4,
    "cooldown": 0,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 20,
      "maxDistance": 160,
      "rolloff": 1.08
    },
    "trigger": "firework-visual-launch",
    "scene": "上元",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-firework-burst",
    "title": "近距离烟花爆响",
    "name": "近距离烟花爆响",
    "type": "ambience",
    "group": "group-fireworks",
    "category": "festival",
    "catalogNo": null,
    "path": "ambience/festival/firework-burst.mp3",
    "format": "mp3",
    "duration": 19.154,
    "bytes": 351973,
    "sha256": "c1c31531757660df42e8d7345532cdb1fb97968388a80c9a47bb41771ea229a0",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "events",
    "gain": 0.9,
    "maxConcurrent": 3,
    "cooldown": 300,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 20,
      "maxDistance": 160,
      "rolloff": 1.08
    },
    "trigger": "firework-visual-burst",
    "scene": "上元",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  },
  {
    "id": "amb-distant-firework",
    "title": "远岸烟花",
    "name": "远岸烟花",
    "type": "ambience",
    "group": "group-fireworks",
    "category": "festival",
    "catalogNo": null,
    "path": "ambience/festival/distant-firework.mp3",
    "format": "mp3",
    "duration": 19.963,
    "bytes": 300876,
    "sha256": "702fbdb29a9874104283d4db5219cd13acc9b7808a8e3e3db1a292d26b12daca",
    "loop": false,
    "loopStart": 0,
    "loopEnd": null,
    "oneShot": true,
    "bus": "events",
    "gain": 1,
    "maxConcurrent": 3,
    "cooldown": 500,
    "priority": 60,
    "enabled": true,
    "spatial": {
      "mode": "positional",
      "refDistance": 30,
      "maxDistance": 240,
      "rolloff": 1.08
    },
    "trigger": "firework-visual-distant",
    "scene": "上元",
    "source": "user-provided Gemini generation, loop-mastered locally",
    "license": "user-provided"
  }
];

export const AMBIENCE_GROUPS: readonly AmbienceGroup[] = [
  {
    "id": "group-market-bed",
    "label": "市井环境氛围",
    "category": "market",
    "files": [
      "amb-market-bed"
    ],
    "loop": true,
    "bus": "city",
    "gain": 5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 9,
      "maxDistance": 56,
      "rolloff": 1.08
    },
    "trigger": "market-zone",
    "scene": "市集·街区"
  },
  {
    "id": "group-stone-footsteps",
    "label": "石板路脚步",
    "category": "market",
    "files": [
      "amb-stone-footsteps"
    ],
    "loop": false,
    "bus": "city",
    "gain": 1,
    "maxConcurrent": 4,
    "cooldown": 160,
    "spatial": {
      "mode": "positional",
      "refDistance": 5,
      "maxDistance": 18,
      "rolloff": 1.08
    },
    "trigger": "pedestrian-step",
    "scene": "石板街"
  },
  {
    "id": "group-wooden-door",
    "label": "木门开合",
    "category": "market",
    "files": [
      "amb-wooden-door"
    ],
    "loop": false,
    "bus": "city",
    "gain": 1,
    "maxConcurrent": 2,
    "cooldown": 1800,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 22,
      "rolloff": 1.08
    },
    "trigger": "shopfront-door",
    "scene": "店铺"
  },
  {
    "id": "group-horse-carriage",
    "label": "古代马车经过",
    "category": "market",
    "files": [
      "amb-horse-carriage"
    ],
    "loop": false,
    "bus": "city",
    "gain": 0.9,
    "maxConcurrent": 3,
    "cooldown": 2500,
    "spatial": {
      "mode": "positional",
      "refDistance": 8,
      "maxDistance": 40,
      "rolloff": 1.08
    },
    "trigger": "vehicle-passage",
    "scene": "车马道"
  },
  {
    "id": "group-cargo-handling",
    "label": "货物搬运",
    "category": "market",
    "files": [
      "amb-cargo-handling"
    ],
    "loop": false,
    "bus": "city",
    "gain": 1,
    "maxConcurrent": 3,
    "cooldown": 1200,
    "spatial": {
      "mode": "positional",
      "refDistance": 7,
      "maxDistance": 26,
      "rolloff": 1.08
    },
    "trigger": "dock-cargo",
    "scene": "码头·货栈"
  },
  {
    "id": "group-stall-utensils",
    "label": "摊位器具声",
    "category": "market",
    "files": [
      "amb-stall-utensils"
    ],
    "loop": false,
    "bus": "city",
    "gain": 1,
    "maxConcurrent": 3,
    "cooldown": 900,
    "spatial": {
      "mode": "positional",
      "refDistance": 5,
      "maxDistance": 18,
      "rolloff": 1.08
    },
    "trigger": "market-stall",
    "scene": "摊铺"
  },
  {
    "id": "group-river-flow",
    "label": "汴河流水",
    "category": "river",
    "files": [
      "amb-river-flow"
    ],
    "loop": true,
    "bus": "ambience",
    "gain": 1.65,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 10,
      "maxDistance": 78,
      "rolloff": 1.08
    },
    "trigger": "river-zone",
    "scene": "汴河"
  },
  {
    "id": "group-boat-oar",
    "label": "木船划桨",
    "category": "river",
    "files": [
      "amb-boat-oar"
    ],
    "loop": true,
    "bus": "ambience",
    "gain": 0.9,
    "maxConcurrent": 3,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 7,
      "maxDistance": 32,
      "rolloff": 1.08
    },
    "trigger": "boat-moving",
    "scene": "河面"
  },
  {
    "id": "group-boat-hull",
    "label": "木船船体声",
    "category": "river",
    "files": [
      "amb-boat-hull"
    ],
    "loop": true,
    "bus": "ambience",
    "gain": 4.5,
    "maxConcurrent": 2,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 26,
      "rolloff": 1.08
    },
    "trigger": "boat-moving",
    "scene": "河面"
  },
  {
    "id": "group-dock-rope",
    "label": "码头绳索声",
    "category": "river",
    "files": [
      "amb-dock-rope"
    ],
    "loop": false,
    "bus": "ambience",
    "gain": 1,
    "maxConcurrent": 2,
    "cooldown": 1500,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 24,
      "rolloff": 1.08
    },
    "trigger": "dock-mooring",
    "scene": "码头"
  },
  {
    "id": "group-boat-berthing",
    "label": "船只靠岸碰撞",
    "category": "river",
    "files": [
      "amb-boat-berthing"
    ],
    "loop": false,
    "bus": "ambience",
    "gain": 1,
    "maxConcurrent": 2,
    "cooldown": 3000,
    "spatial": {
      "mode": "positional",
      "refDistance": 8,
      "maxDistance": 30,
      "rolloff": 1.08
    },
    "trigger": "boat-berth",
    "scene": "码头"
  },
  {
    "id": "group-school-study",
    "label": "学堂书斋",
    "category": "architecture",
    "files": [
      "amb-school-study"
    ],
    "loop": true,
    "bus": "building",
    "gain": 5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 5,
      "maxDistance": 30,
      "rolloff": 1.08
    },
    "trigger": "building-school",
    "scene": "学堂"
  },
  {
    "id": "group-tavern-glasses",
    "label": "酒楼杯盏",
    "category": "architecture",
    "files": [
      "amb-tavern-glasses"
    ],
    "loop": true,
    "bus": "building",
    "gain": 5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 5,
      "maxDistance": 26,
      "rolloff": 1.08
    },
    "trigger": "building-restaurant",
    "scene": "酒楼"
  },
  {
    "id": "group-teahouse-brewing",
    "label": "茶坊煮水",
    "category": "architecture",
    "files": [
      "amb-teahouse-brewing"
    ],
    "loop": true,
    "bus": "building",
    "gain": 5.5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 4,
      "maxDistance": 22,
      "rolloff": 1.08
    },
    "trigger": "building-teahouse",
    "scene": "茶坊"
  },
  {
    "id": "group-temple-bell",
    "label": "寺庙钟声与木鱼",
    "category": "architecture",
    "files": [
      "amb-temple-wooden-fish",
      "amb-temple-bell"
    ],
    "loop": false,
    "bus": "building",
    "gain": 1,
    "maxConcurrent": 2,
    "cooldown": 7000,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 28,
      "rolloff": 1.08
    },
    "trigger": "temple-bell",
    "scene": "寺庙"
  },
  {
    "id": "group-courtyard",
    "label": "四合院庭院流水与风铃",
    "category": "architecture",
    "files": [
      "amb-courtyard"
    ],
    "loop": true,
    "bus": "building",
    "gain": 4,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 6,
      "maxDistance": 30,
      "rolloff": 1.08
    },
    "trigger": "building-courtyard",
    "scene": "四合院"
  },
  {
    "id": "group-light-breeze",
    "label": "汴京微风",
    "category": "weather",
    "files": [
      "amb-light-breeze"
    ],
    "loop": true,
    "bus": "ambience",
    "gain": 3.6,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 12,
      "maxDistance": 70,
      "rolloff": 1.08
    },
    "trigger": "weather-clear",
    "scene": "晴天"
  },
  {
    "id": "group-strong-wind",
    "label": "古城强风",
    "category": "weather",
    "files": [
      "amb-strong-wind"
    ],
    "loop": true,
    "bus": "ambience",
    "gain": 3.2,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 14,
      "maxDistance": 80,
      "rolloff": 1.08
    },
    "trigger": "weather-windy",
    "scene": "大风"
  },
  {
    "id": "group-eaves-rain",
    "label": "屋檐细雨",
    "category": "weather",
    "files": [
      "amb-eaves-rain"
    ],
    "loop": true,
    "bus": "ambience",
    "gain": 5,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 10,
      "maxDistance": 45,
      "rolloff": 1.08
    },
    "trigger": "weather-rain",
    "scene": "雨天"
  },
  {
    "id": "group-downpour",
    "label": "暴雨与檐水",
    "category": "weather",
    "files": [
      "amb-downpour"
    ],
    "loop": true,
    "bus": "ambience",
    "gain": 2.8,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 10,
      "maxDistance": 55,
      "rolloff": 1.08
    },
    "trigger": "weather-downpour",
    "scene": "暴雨"
  },
  {
    "id": "group-winter-wind-snow",
    "label": "冬日寒风与落雪",
    "category": "weather",
    "files": [
      "amb-winter-wind-snow"
    ],
    "loop": true,
    "bus": "ambience",
    "gain": 2.4,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 12,
      "maxDistance": 70,
      "rolloff": 1.08
    },
    "trigger": "weather-snow",
    "scene": "雪天"
  },
  {
    "id": "group-festival-drums",
    "label": "传统节庆鼓乐",
    "category": "festival",
    "files": [
      "amb-festival-drums"
    ],
    "loop": true,
    "bus": "events",
    "gain": 1.8,
    "maxConcurrent": 1,
    "cooldown": 0,
    "spatial": {
      "mode": "positional",
      "refDistance": 14,
      "maxDistance": 90,
      "rolloff": 1.08
    },
    "trigger": "festival-procession",
    "scene": "节庆"
  },
  {
    "id": "group-bells-chimes",
    "label": "编钟与钟磬",
    "category": "festival",
    "files": [
      "amb-bells-chimes"
    ],
    "loop": false,
    "bus": "events",
    "gain": 1,
    "maxConcurrent": 1,
    "cooldown": 18000,
    "spatial": {
      "mode": "positional",
      "refDistance": 16,
      "maxDistance": 100,
      "rolloff": 1.08
    },
    "trigger": "festival-ceremony",
    "scene": "节庆"
  },
  {
    "id": "group-fireworks",
    "label": "上元灯会烟花",
    "category": "festival",
    "files": [
      "amb-firework-launch",
      "amb-firework-burst",
      "amb-distant-firework"
    ],
    "loop": false,
    "bus": "events",
    "gain": 1,
    "maxConcurrent": 4,
    "cooldown": 300,
    "spatial": {
      "mode": "positional",
      "refDistance": 20,
      "maxDistance": 160,
      "rolloff": 1.08
    },
    "trigger": "firework-visual-cue",
    "scene": "上元"
  }
];

/** The twelve delivered score tracks, ordered by catalogue slot. */
export const MUSIC_ASSETS: readonly AudioAsset[] = AUDIO_ASSETS.filter((asset) => asset.type === "music");

export function getAudioAsset(id: string | null | undefined): AudioAsset | undefined {
  if (!id) return undefined;
  return AUDIO_ASSETS.find((asset) => asset.id === id);
}

export function getAmbienceGroup(id: string | null | undefined): AmbienceGroup | undefined {
  if (!id) return undefined;
  return AMBIENCE_GROUPS.find((group) => group.id === id);
}

export function getMusicAsset(slot: number): AudioAsset | undefined {
  return MUSIC_ASSETS.find((asset) => asset.catalogNo === slot);
}
