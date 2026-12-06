import fs from 'node:fs';
import path from 'node:path';

/**
 * 把 vite build --base=./ 的产物压成一个可直接双击打开的 HTML。
 * 依赖：vite 已把 JS/CSS 打进 build 目录，public/ 里没有运行时资源。
 */
const buildDir = '.tmp/share-build';
const outDir = 'dist-lite';
const outFile = 'little-town-3d.html';

const build = path.resolve(buildDir);
const assetDir = path.join(build, 'assets');
if (!fs.existsSync(assetDir)) throw new Error('run vite build --base=./ --outDir ' + buildDir + ' first');

let html = fs.readFileSync(path.join(build, 'index.html'), 'utf8');
const assets = fs.readdirSync(assetDir);
// Read the entry names from index.html: once the app code-splits, a plain
// "first .js in assets" guess silently inlines a lazy chunk instead of the entry.
const entryJs = html.match(/<script type="module"[^>]*src="(?:\.\/|\/)?(assets\/[^"]+\.js)"/);
const entryCss = html.match(/<link rel="stylesheet"[^>]*href="(?:\.\/|\/)?(assets\/[^"]+\.css)"/);
if (!entryJs || !entryCss) throw new Error('cannot locate entry script/style in index.html');
const jsFile = path.basename(entryJs[1]);
const cssFile = path.basename(entryCss[1]);
const strayChunks = assets.filter((f) => f.endsWith('.js') && f !== jsFile);
if (strayChunks.length) throw new Error('build still code-split, cannot inline: ' + strayChunks.join(', '));

let js = fs.readFileSync(path.join(assetDir, jsFile), 'utf8');
let css = fs.readFileSync(path.join(assetDir, cssFile), 'utf8');

// Vite emits imported images as new URL(...) even when the source says
// ?inline, so the single-file build folds those asset URLs into data URIs.
const MIME = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml'
};
const dataUri = (name) => {
  const file = path.join(assetDir, name);
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(name).slice(1).toLowerCase();
  return 'data:' + (MIME[ext] ?? 'application/octet-stream') + ';base64,' + fs.readFileSync(file).toString('base64');
};
let inlinedImages = 0;
// index.html carries the splash <img>, not the JS bundle.
html = html.replace(/(src|href)="(?:\.\/)?(assets\/[^"]+\.(?:webp|png|jpe?g|gif|svg))"/g, (match, attr, name) => {
  const uri = dataUri(path.basename(name));
  if (!uri) return match;
  inlinedImages += 1;
  return attr + '="' + uri + '"';
});
css = css.replace(/url\((["\']?)(?:\.\/)?(assets\/[^)"\']+\.(?:webp|png|jpe?g|gif|svg))\1\)/g, (match, quote, name) => {
  const uri = dataUri(path.basename(name));
  if (!uri) return match;
  inlinedImages += 1;
  return 'url(' + JSON.stringify(uri) + ')';
});
js = js.replace(/new URL\("([^"]+\.(?:webp|png|jpe?g|gif|svg))(?:\?inline)?",import\.meta\.url\)\.href/g, (match, name) => {
  const uri = dataUri(name);
  if (!uri) return match;
  inlinedImages += 1;
  return JSON.stringify(uri);
});

const risky = [];
if (js.includes('import.meta.url')) risky.push('import.meta.url');
if (/\bimport\s*\(/.test(js)) risky.push('dynamic import()');
if (/\bnew Worker\s*\(/.test(js)) risky.push('new Worker()');
js = js.split('</script').join('<\\/script');

const scriptStart = html.indexOf('<script type="module"');
const scriptEnd = html.indexOf('</script>', scriptStart) + '</script>'.length;
const linkStart = html.indexOf('<link rel="stylesheet"');
const linkEnd = html.indexOf('>', linkStart) + 1;
if (scriptStart < 0 || linkStart < 0) throw new Error('unexpected index.html shape');

const out = html.slice(0, scriptStart)
  + '\n    <script type="module">\n' + js + '\n</script>'
  + html.slice(scriptEnd, linkStart)
  + '<style>\n' + css + '\n</style>'
  + html.slice(linkEnd);

if (out.includes('./assets/')) throw new Error('still references external assets');
if (/\.(?:webp|png|jpe?g|gif|svg)\b/.test(out) && inlinedImages === 0) {
  throw new Error('image assets were not inlined');
}
fs.mkdirSync(outDir, { recursive: true });
const target = path.join(outDir, outFile);
fs.writeFileSync(target, out);
import crypto from 'node:crypto';

const publicAudio = path.resolve('public/audio');
if (!fs.existsSync(publicAudio)) throw new Error('public/audio is missing');
const outAudio = path.join(outDir, 'audio');
fs.rmSync(outAudio, { recursive: true, force: true });
fs.cpSync(publicAudio, outAudio, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(publicAudio, 'audio-manifest.json'), 'utf8'));
let audioBytes = 0;
for (const asset of manifest.assets) {
  const file = path.join(outAudio, asset.path);
  if (!fs.existsSync(file)) throw new Error('audio asset missing: ' + asset.path);
  const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (asset.sha256 && sha !== asset.sha256) throw new Error('audio sha mismatch: ' + asset.path);
  audioBytes += fs.statSync(file).size;
  if (asset.fallbackPath) {
    const fallback = path.join(outAudio, asset.fallbackPath);
    if (!fs.existsSync(fallback)) throw new Error('audio fallback missing: ' + asset.fallbackPath);
    audioBytes += fs.statSync(fallback).size;
  }
}
console.log('audio', manifest.assets.length, 'assets', audioBytes, 'bytes (real files) ->', outAudio);
console.log('inlined', jsFile, js.length, '+', cssFile, css.length, '+ images', inlinedImages);
console.log('risky', risky.length ? risky.join(', ') : 'none');
console.log('wrote', target, fs.statSync(target).size, 'bytes');