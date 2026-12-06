import { createHash } from "node:crypto";
import { cp, copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const flag = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] ?? null : null;
};
const positional = [];
for (let index = 2; index < process.argv.length; index += 1) {
  const value = process.argv[index];
  if (value.startsWith("--")) {
    index += 1;
    continue;
  }
  positional.push(value);
}
const src = path.resolve(root, flag("--src") || positional[0] || "dist-lite");
const out = path.resolve(root, flag("--out") || positional[1] || "dist-online");
const audioDir = path.resolve(root, flag("--audio") || path.join(src, "audio"));
const html = path.join(src, "little-town-3d.html");
const manifestPath = path.join(root, "public/audio/audio-manifest.json");

async function bytesOf(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? await bytesOf(full) : (await stat(full)).size;
  }
  return total;
}

// A deployment checkout owns its .git; a rebuild must not delete its history.
const gitDir = path.join(out, ".git");
const gitBackup = path.join(root, ".tmp", ".online-git-backup");
let hadGit = false;
try {
  await stat(gitDir);
  await rm(gitBackup, { recursive: true, force: true });
  await rename(gitDir, gitBackup);
  hadGit = true;
} catch {
  hadGit = false;
}
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(html, path.join(out, "index.html"));
await cp(audioDir, path.join(out, "audio"), { recursive: true });
await writeFile(path.join(out, ".nojekyll"), "");

const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
if (manifest.assets.length !== 39) throw new Error(`expected 39 assets, found ${manifest.assets.length}`);
for (const asset of manifest.assets) {
  if (!(await stat(path.join(out, "audio", asset.path))).isFile()) throw new Error(`missing audio: ${asset.path}`);
}
// The manifest and provenance are metadata; a re-encoded audio tree still gets the canonical manifest.
await copyFile(path.join(src, "audio", "audio-manifest.json"), path.join(out, "audio", "audio-manifest.json")).catch(() => undefined);
if (hadGit) await rename(gitBackup, gitDir);

const indexBytes = (await stat(path.join(out, "index.html"))).size;
const indexHash = createHash("sha256").update(await readFile(path.join(out, "index.html"))).digest("hex").toUpperCase();
const totalBytes = await bytesOf(out);
console.log(JSON.stringify({
  out,
  audioDir,
  htmlBytes: indexBytes,
  audioBytes: await bytesOf(path.join(out, "audio")),
  totalBytes,
  assets: manifest.assets.length,
  sha256: indexHash,
}, null, 2));
