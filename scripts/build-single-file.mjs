import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Fold dist-lite/little-town-3d.html into one sendable file by inlining every
 * MP3 as a text/plain base64 block. The app reads them lazily through audioUrl,
 * so the whole payload is never parsed as JavaScript.
 */
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const htmlFile = path.resolve(arg('html', 'dist-lite/little-town-3d.html'));
const audioRoot = path.resolve(arg('audio', 'dist-lite/audio'));
const outFile = path.resolve(arg('out', 'dist-web/汴京图志-东京梦华.html'));
const manifestFile = path.resolve('public/audio/audio-manifest.json');

if (!fs.existsSync(htmlFile)) throw new Error('missing html: ' + htmlFile);
if (!fs.existsSync(audioRoot)) throw new Error('missing audio root: ' + audioRoot);
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
const assets = manifest.assets;
if (assets.length !== 39) throw new Error('expected 39 assets, got ' + assets.length);

const ids = {};
const blocks = [];
let audioBytes = 0;
assets.forEach((asset, index) => {
  const file = path.join(audioRoot, asset.path);
  if (!fs.existsSync(file)) throw new Error('audio asset missing: ' + asset.path);
  const data = fs.readFileSync(file);
  audioBytes += data.length;
  const id = 'lt-audio-' + index;
  ids[asset.path] = id;
  blocks.push('<script type="text/plain" id="' + id + '">' + data.toString('base64') + '</script>');
});

let html = fs.readFileSync(htmlFile, 'utf8');
const marker = '<script type="module"';
const at = html.indexOf(marker);
if (at < 0) throw new Error('module script not found in ' + htmlFile);
const payload = '<script>window.__LT_AUDIO_INLINE__=' + JSON.stringify(ids) + ';</script>\n' + blocks.join('\n') + '\n';
const out = html.slice(0, at) + payload + html.slice(at);

if ((out.match(/id="lt-audio-/g) ?? []).length !== 39) throw new Error('inline block count mismatch');
if (out.includes('./assets/')) throw new Error('still references external assets');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, out);
const digest = crypto.createHash('sha256').update(out).digest('hex').toUpperCase();
console.log(JSON.stringify({
  out: outFile,
  htmlBytes: fs.statSync(htmlFile).size,
  audioBytes,
  outputBytes: fs.statSync(outFile).size,
  assets: assets.length,
  audioRoot,
  sha256: digest,
}, null, 2));