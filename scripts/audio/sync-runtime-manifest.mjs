import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const manifestPath = path.join(root, "public", "audio", "audio-manifest.json");
const target = path.join(root, "src", "audio", "audio-manifest.ts");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const assets = manifest.assets;
const groups = manifest.groups;

const errors = [];
if (manifest.version !== "2.0.0") errors.push(`unexpected manifest version ${manifest.version}`);
const music = assets.filter((asset) => asset.type === "music");
if (music.length !== 12) errors.push(`expected 12 music assets, found ${music.length}`);
if (groups.length !== 24) errors.push(`expected 24 ambience groups, found ${groups.length}`);
const slots = music.map((asset) => asset.catalogNo);
for (let slot = 1; slot <= 12; slot += 1) if (!slots.includes(slot)) errors.push(`missing catalogue slot ${slot}`);
if (new Set(assets.map((asset) => asset.id)).size !== assets.length) errors.push("duplicate asset id");
for (const group of groups) {
  if (group.files.length === 0) errors.push(`group ${group.id} has no files`);
  for (const id of group.files) {
    const asset = assets.find((item) => item.id === id);
    if (!asset) errors.push(`group ${group.id} references unknown ${id}`);
    else if (asset.group !== group.id) errors.push(`${id} group mismatch`);
  }
}
for (const asset of assets) {
  const absolute = path.join(root, "public", manifest.basePath, asset.path);
  if (!fs.existsSync(absolute)) { errors.push(`missing file ${asset.path}`); continue; }
  const bytes = fs.statSync(absolute).size;
  if (bytes !== asset.bytes) errors.push(`byte size changed for ${asset.path}`);
  const sha = crypto.createHash("sha256").update(fs.readFileSync(absolute)).digest("hex");
  if (sha !== asset.sha256) errors.push(`sha256 changed for ${asset.path}`);
  if (asset.type === "ambience" && !asset.group) errors.push(`ambience ${asset.id} has no group`);
  if (asset.type === "music" && asset.catalogNo === null) errors.push(`music ${asset.id} has no slot`);
}
if (errors.length > 0) {
  console.error("audio:sync manifest invalid");
  for (const error of errors) console.error(" -", error);
  process.exit(1);
}

const header = "import type { AudioBus } from \"./audio-types\";\n\nexport type AudioAssetType = \"music\" | \"ambience\";\n\nexport interface AudioSpatialSpec {\n  mode: \"none\" | \"positional\";\n  refDistance?: number;\n  maxDistance?: number;\n  rolloff?: number;\n}\n\nexport interface AudioAsset {\n  id: string;\n  title: string;\n  name: string;\n  type: AudioAssetType;\n  group: string | null;\n  category: string;\n  catalogNo: number | null;\n  path: string;\n  format: string;\n  duration: number;\n  bytes: number;\n  sha256: string;\n  loop: boolean;\n  loopStart: number;\n  loopEnd: number | null;\n  oneShot: boolean;\n  bus: AudioBus;\n  gain: number;\n  maxConcurrent: number;\n  cooldown: number;\n  priority: number;\n  enabled: boolean;\n  spatial: AudioSpatialSpec;\n  trigger: string;\n  scene: string;\n  source: string;\n  license: string;\n}\n\nexport interface AmbienceGroup {\n  id: string;\n  label: string;\n  category: string;\n  files: readonly string[];\n  loop: boolean;\n  bus: AudioBus;\n  gain: number;\n  maxConcurrent: number;\n  cooldown: number;\n  spatial: AudioSpatialSpec;\n  trigger: string;\n  scene: string;\n}\n";
const normalized = assets.map((asset) => ({
  ...asset,
  oneShot: Boolean(asset.oneShot),
  maxConcurrent: Number(asset.maxConcurrent ?? 1),
  cooldown: Number(asset.cooldown ?? 0),
}));
const dynamic = [
  `export const AUDIO_MANIFEST_VERSION = ${JSON.stringify(manifest.version)};`,
  `export const AUDIO_BASE_PATH = ${JSON.stringify(manifest.basePath)};`,
  "",
  "/**",
  " * Runtime copy of public/audio/audio-manifest.json. The JSON stays the",
  " * editable asset ledger; this module is bundled so file:// never fetches it.",
  " */",
  "export const AUDIO_ASSETS: readonly AudioAsset[] = " + JSON.stringify(normalized, null, 2) + ";",
  "",
  "export const AMBIENCE_GROUPS: readonly AmbienceGroup[] = " + JSON.stringify(groups, null, 2) + ";",
  "",
  "/** The twelve delivered score tracks, ordered by catalogue slot. */",
  "export const MUSIC_ASSETS: readonly AudioAsset[] = AUDIO_ASSETS.filter((asset) => asset.type === \"music\");",
  "",
  "export function getAudioAsset(id: string | null | undefined): AudioAsset | undefined {",
  "  if (!id) return undefined;",
  "  return AUDIO_ASSETS.find((asset) => asset.id === id);",
  "}",
  "",
  "export function getAmbienceGroup(id: string | null | undefined): AmbienceGroup | undefined {",
  "  if (!id) return undefined;",
  "  return AMBIENCE_GROUPS.find((group) => group.id === id);",
  "}",
  "",
  "export function getMusicAsset(slot: number): AudioAsset | undefined {",
  "  return MUSIC_ASSETS.find((asset) => asset.catalogNo === slot);",
  "}",
  "",
].join("\n");
fs.writeFileSync(target, header + dynamic);
console.log(`audio:sync ${assets.length} assets / ${groups.length} groups -> ${path.relative(root, target)}`);