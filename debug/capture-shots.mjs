// Dev-only: capture the building lab's fixed views through the Chrome DevTools
// Protocol, gated on the page readout (never on a timeout), so every PNG is the
// finished frame. No browser dependency: Node 22+ ships a global WebSocket.
//
//   node debug/capture-shots.mjs [--base http://localhost:5199] [--out docs/stage-10/shots] [--structure]
//
// The page must already be served by `npx vite --port 5199 --strictPort`.

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ARCHETYPES = [
  'house',
  'storefront',
  'teahouse',
  'restaurant',
  'inn',
  'yamen',
  'temple',
  'school',
  'courtyard-mansion',
];
const VIEWS = ['front', 'gable', 'under-eave', 'roof', 'closeup-door', 'closeup-wallhead', 'closeup-gable-roof', 'hall-front', 'closeup-wing'];
const DEFAULT_VIEWS = ['front', 'gable', 'under-eave', 'roof'];
const VIEWPORT = { width: 1000, height: 760 };
const PORT = 9333;

function arg(name, fallback) {
  const at = process.argv.indexOf('--' + name);
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
}

function list(name, fallback, known) {
  const raw = arg(name, '');
  if (!raw) return fallback;
  const picked = raw.split(',').map((item) => item.trim()).filter((item) => known.indexOf(item) >= 0);
  return picked.length > 0 ? picked : fallback;
}

const probe = process.argv.indexOf('--probe') >= 0;
/** `--structure` overlays the structure anchors; the URL flag decides it on the page. */
const structure = process.argv.indexOf('--structure') >= 0;
const archetypes = list('archetypes', ARCHETYPES, ARCHETYPES);
const views = list('views', DEFAULT_VIEWS, VIEWS);
const base = arg('base', 'http://localhost:5199');
const outDir = path.resolve(arg('out', 'docs/stage-10/shots'));

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('no Chrome/Edge found; set CHROME_PATH');
  return found;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function devtoolsUrl() {
  for (let attempt = 0; attempt < 160; attempt += 1) {
    try {
      const response = await fetch('http://127.0.0.1:' + PORT + '/json/list');
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find((target) => target.type === 'page');
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch (error) { void error; }
    await sleep(250);
  }
  throw new Error('Chrome devtools endpoint did not come up on port ' + PORT);
}

const profile = path.join(os.tmpdir(), 'building-lab-chrome');
const child = spawn(
  chromePath(),
  [
    '--headless=new', '--no-sandbox', '--no-first-run', '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--window-size=' + VIEWPORT.width + ',' + VIEWPORT.height,
    '--enable-unsafe-swiftshader',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile,
    'about:blank',
  ],
  { detached: true, stdio: 'ignore' }
);
child.unref();

const socket = new WebSocket(await devtoolsUrl());
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });

let sequence = 0;
const pending = new Map();
let pageErrors = [];
socket.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const entry = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
    return;
  }
  if (message.method === 'Runtime.exceptionThrown') {
    const details = message.params.exceptionDetails;
    pageErrors.push('exception: ' + ((details.exception && details.exception.description) || details.text));
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    pageErrors.push('console.error: ' + message.params.args.map((a) => a.value || a.description || a.type).join(' '));
  }
  if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
    pageErrors.push('log: ' + message.params.entry.text);
  }
};

function send(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params: params || {} }));
  });
}

async function evaluate(expression) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (response.exceptionDetails) throw new Error('evaluate failed: ' + JSON.stringify(response.exceptionDetails));
  return response.result.value;
}

const READOUT = [
  '(() => {',
  '  const readout = document.getElementById("building-lab-readout");',
  '  const canvas = document.querySelector("canvas");',
  '  return {',
  '    text: readout ? readout.textContent : "",',
  '    width: innerWidth, height: innerHeight,',
  '    canvasWidth: canvas ? canvas.width : 0,',
  '    canvasHeight: canvas ? canvas.height : 0,',
  '  };',
  '})()',
].join('\n');

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false,
});

fs.mkdirSync(outDir, { recursive: true });
const report = [];
let failures = 0;

for (const archetype of archetypes) {
  for (const view of views) {
    const name = archetype + '-' + view + '.png';
    const url = base + '/debug/buildings.html?archetype=' + archetype + '&variant=0&view=' + view +
      (structure ? '&structure=1' : '');
    pageErrors = [];
    await send('Page.navigate', { url });
    const deadline = Date.now() + 60000;
    let state = null;
    while (Date.now() < deadline) {
      try {
        state = await evaluate(READOUT);
        if (state.text.indexOf('tris') >= 0) break;
      } catch (error) { void error; }
      await sleep(200);
    }
    const ready = Boolean(state && state.text.indexOf('tris') >= 0);
    if (!ready) failures += 1;
    if (probe) {
      let debug = null;
      try { debug = await evaluate('window.__labDebug || null'); } catch (error) { void error; }
      const errors = pageErrors.slice(0, 4);
      if (errors.length > 0) failures += 1;
      report.push({ name, ready, debug, errors, readout: ready ? state.text : 'not ready', viewport: state.width + 'x' + state.height, canvas: state.canvasWidth + 'x' + state.canvasHeight });
      continue;
    }
    await evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))');
    const shot = await send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
      clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height, scale: 1 },
    });
    const bytes = Buffer.from(shot.data, 'base64');
    fs.writeFileSync(path.join(outDir, name), bytes);
    const errors = pageErrors.slice(0, 4);
    if (errors.length > 0) failures += 1;
    report.push({ name, ready, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), readout: ready ? state.text : 'not ready', errors });
  }
}

await send('Browser.close').catch(() => {});
for (const line of report) {
  if (line.debug !== undefined) {
    const d = line.debug || {};
    console.log(line.name.padEnd(28) + 'ready=' + line.ready + '  page=' + line.viewport + '  canvas=' + line.canvas + '  fov=' + d.fov + '  dist=' + (d.distance === undefined ? '-' : Number(d.distance).toFixed(2)) + '  wshare=' + (d.widthShare === undefined ? '-' : Number(d.widthShare).toFixed(2)) + '  hshare=' + (d.heightShare === undefined ? '-' : Number(d.heightShare).toFixed(2)) +  + (line.errors.length ? '  ERRORS ' + line.errors.join(' | ') : ''));
    continue;
  }
  console.log(line.name.padEnd(24) + String(line.bytes).padStart(8) + '  ' + line.sha256.slice(0, 16) + '  ' + line.readout + (line.errors.length ? '  ERRORS ' + line.errors.join(' | ') : ''));
}
console.log('shots: ' + report.length + '  failures: ' + failures);
process.exit(failures > 0 ? 1 : 0);
