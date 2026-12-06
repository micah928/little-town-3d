// Dev-only: capture the BuildingInfoPanel sample through CDP at three desktop
// viewports, gated on the lab readout. Also prints a font-size census, the
// computed contrast of every text/paper pair, and overflow checks.
//
//   node debug/capture-panels.mjs --prefix before|after [--expanded] [--base http://localhost:5201]
//
// Panel render-cost protocol against the real app (1920x1080, 9 sections):
//
//   node debug/capture-panels.mjs --longtask [--rounds 3] [--base http://localhost:5215]
//
// The page must be served by `npx vite --port 5201 --strictPort`.

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 1024, height: 768 },
];
const PORT = 9334;

function arg(name, fallback) {
  const at = process.argv.indexOf('--' + name);
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
}

const prefix = arg('prefix', 'before');
const base = arg('base', 'http://localhost:5201');
const expanded = process.argv.indexOf('--expanded') >= 0;
const expandedOnly = process.argv.indexOf('--expanded-only') >= 0;
const openDetails = process.argv.indexOf('--open-details') >= 0;
const pick = arg('pick', 'restaurant');
// Extra boot parameters (at=09:00&warmup=240&pause=1) so before/after share one scenario.
const extraQuery = arg('query', '');
const labUrl = '/debug/panels.html?pick=' + encodeURIComponent(pick) + (extraQuery ? '&' + extraQuery : '');
const outDir = path.resolve(arg('out', 'docs/stage-10/panel-shots'));

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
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
  throw new Error('devtools endpoint did not come up on port ' + PORT);
}

const profile = path.join(os.tmpdir(), 'panel-lab-chrome');
const child = spawn(chromePath(), [
  '--headless=new', '--no-sandbox', '--no-first-run', '--hide-scrollbars',
  '--force-device-scale-factor=1', '--window-size=1920,1080',
  '--enable-unsafe-swiftshader', '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + profile, 'about:blank',
], { detached: true, stdio: 'ignore' });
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
  '  const readout = document.getElementById("panel-lab-readout");',
  '  const panel = document.querySelector(".app-inspector .panel");',
  '  return { text: readout ? readout.textContent : "", hasPanel: Boolean(panel), width: innerWidth, height: innerHeight };',
  '})()',
].join('\n');

const CENSUS = [
  '(() => {',
  '  const panel = document.querySelector(".app-inspector .panel");',
  '  if (!panel) return { error: "missing panel" };',
  '  const box = panel.getBoundingClientRect();',
  '  const css = getComputedStyle(panel);',
  '  const paper = (css.getPropertyValue("--bp-paper").trim() || getComputedStyle(document.documentElement).getPropertyValue("--paper-0").trim() || "#f3e9d3");',
  '  const parse = (value) => {',
  '    const text = String(value || "").trim();',
  '    if (text.startsWith("#")) {',
  '      const hex = text.length === 4 ? text.slice(1).split("").map((c) => c + c).join("") : text.slice(1);',
  '      return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];',
  '    }',
  '    const nums = text.match(/[\\d.]+/g);',
  '    return nums ? nums.slice(0, 3).map(Number) : null;',
  '  };',
  '  const lum = (rgb) => {',
  '    const c = rgb.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });',
  '    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];',
  '  };',
  '  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };',
  '  const paperRgb = parse(paper);',
  '  const sizes = {};',
  '  const colors = {};',
  '  const clipped = [];',
  '  for (const el of panel.querySelectorAll("*")) {',
  '    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(" ");',
  '    if (!own) continue;',
  '    const style = getComputedStyle(el);',
  '    if (style.display === "none" || style.visibility === "hidden") continue;',
  '    const px = parseFloat(style.fontSize);',
  '    if (!sizes[px]) sizes[px] = { px, count: 0, sample: own.slice(0, 16) };',
  '    sizes[px].count += 1;',
  '    const fg = parse(style.color);',
  '    if (!fg || !paperRgb) continue;',
  '    const key = style.color + "|" + px;',
  '    if (!colors[key]) colors[key] = { color: style.color, px, ratio: Math.round(ratio(fg, paperRgb) * 100) / 100, sample: own.slice(0, 16) };',
  '    if (el.scrollWidth > el.clientWidth + 2 && style.overflow === "visible") clipped.push(String(el.className.baseVal || el.className || el.tagName));',
  '  }',
  '  return {',
  '    panel: { width: Math.round(box.width), height: Math.round(box.height), scrollWidth: panel.scrollWidth, clientWidth: panel.clientWidth },',
  '    doc: { innerWidth, scrollWidth: document.documentElement.scrollWidth },',
  '    paper,',
  '    sizes: Object.values(sizes).sort((a, b) => a.px - b.px),',
  '    colors: Object.values(colors).sort((a, b) => a.px - b.px || a.ratio - b.ratio),',
  '    clipped: clipped.slice(0, 6),',
  '    details: panel.querySelectorAll("details").length,',
  '    openDetails: Array.from(panel.querySelectorAll("details")).filter((d) => d.open).length,',
  '  };',
  '})()',
].join('\n');

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');

// ---- panel long-task protocol (real app, not the lab) ----------------------
// One round = the nine nav sections opened in turn, then one 尽收 click.
// Long tasks are PerformanceObserver entries; the warm-up pass loads the lazy
// panel chunk and fills first-mount caches, because chunk arrival is out of
// scope for this measurement.
const LONG_TASK_HOOK = [
  'window.__lt = [];',
  'try {',
  '  new PerformanceObserver((list) => {',
  '    for (const entry of list.getEntries()) window.__lt.push({ start: entry.startTime, dur: entry.duration });',
  '  }).observe({ entryTypes: ["longtask"] });',
  '} catch (error) { window.__ltError = String(error); }',
].join('\n');

const SECTION_LIMIT = 9;

async function waitFor(expression, timeoutMs = 90000, stepMs = 60) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      if (await evaluate(expression)) return true;
    } catch (error) { lastError = error; }
    await sleep(stepMs);
  }
  throw new Error('waitFor timed out: ' + expression.slice(0, 120) + (lastError ? ' · last error: ' + lastError.message.slice(0, 300) : ''));
}

const PANEL_IDLE = [
  '(() => {',
  '  const body = document.querySelector(".inspector-body");',
  '  if (!body) return false;',
  '  if (body.querySelector("[data-lazy-panel]")) return false;',
  '  return body.querySelectorAll(".panel").length > 0;',
  '})()',
].join('\n');

const SECTION_STATS = [
  '(() => {',
  '  const body = document.querySelector(".inspector-body");',
  '  const panels = body ? Array.from(body.querySelectorAll(".panel")) : [];',
  '  let nodes = 0;',
  '  for (const panel of panels) nodes += 1 + panel.querySelectorAll("*").length;',
  '  return {',
  '    panels: panels.length,',
  '    nodes: nodes,',
  '    tallest: panels.reduce((max, panel) => Math.max(max, Math.round(panel.getBoundingClientRect().height)), 0),',
  '    titles: panels.map((panel) => (panel.querySelector(".panel-title") || {}).textContent || "").slice(0, 4),',
  '  };',
  '})()',
].join('\n');

const PORT_METRICS = [
  '(() => {',
  '  const body = document.querySelector(".inspector-body");',
  '  const panel = Array.from(document.querySelectorAll(".inspector-body .panel")).find((entry) => {',
  '    const title = entry.querySelector(".panel-title");',
  '    return title && title.textContent.includes("津渡泊位");',
  '  });',
  '  if (!body || !panel) return { error: "no port panel" };',
  '  body.scrollTop = 0;',
  '  const first = panel.querySelector(".pp-block");',
  '  const panelBox = panel.getBoundingClientRect();',
  '  const bodyBox = body.getBoundingClientRect();',
  '  const last = first ? first.lastElementChild : null;',
  '  const laidOut = (node) => { const box = node.getBoundingClientRect(); return box.width > 0 && box.height > 0; };',
  '  const blocks = Array.from(panel.querySelectorAll(".pp-block"));',
  '  return {',
  '    renderedBlocks: blocks.filter(laidOut).length,',
  '    renderedNodes: Array.from(panel.querySelectorAll("*")).filter(laidOut).length,',
  '    panelHeight: Math.round(panelBox.height),',
  '    panelScrollHeight: panel.scrollHeight,',
  '    firstBlockLastRowFromPanel: last ? Math.round(last.getBoundingClientRect().bottom - panelBox.top) : null,',
  '    firstBlockLastRowInView: last ? Math.round(last.getBoundingClientRect().bottom - bodyBox.top) : null,',
  '    blockCount: panel.querySelectorAll(".pp-block").length,',
  '    nodes: panel.querySelectorAll("*").length,',
  '    bodyClientHeight: body.clientHeight,',
  '  };',
  '})()',
].join('\n');

const BUSINESS_METRICS = [
  '(() => {',
  '  const panel = Array.from(document.querySelectorAll(".inspector-body .panel")).find((entry) => {',
  '    const title = entry.querySelector(".panel-title");',
  '    return title && title.textContent.includes("铺户经营");',
  '  });',
  '  if (!panel) return { error: "no business panel" };',
  '  const details = Array.from(panel.querySelectorAll("details"));',
  '  const nodes = function () { return panel.querySelectorAll("*").length; };',
  '  const out = {',
  '    closed: {',
  '      nodes: nodes(),',
  '      height: Math.round(panel.getBoundingClientRect().height),',
  '      details: details.length,',
  '      openDetails: details.filter((item) => item.open).length,',
  '    },',
  '  };',
  '  for (const item of details) { const summary = item.querySelector("summary"); if (summary) summary.click(); }',
  '  return out;',
  '})()',
].join('\n');

const BUSINESS_EXPANDED = [
  '(() => {',
  '  const panel = Array.from(document.querySelectorAll(".inspector-body .panel")).find((entry) => {',
  '    const title = entry.querySelector(".panel-title");',
  '    return title && title.textContent.includes("铺户经营");',
  '  });',
  '  if (!panel) return { error: "no business panel" };',
  '  return {',
  '    nodes: panel.querySelectorAll("*").length,',
  '    height: Math.round(panel.getBoundingClientRect().height),',
  '    openDetails: Array.from(panel.querySelectorAll("details")).filter((item) => item.open).length,',
  '  };',
  '})()',
].join('\n');

function summarize(entries) {
  if (!entries.length) return { count: 0, maxMs: 0, sumMs: 0 };
  const worst = entries.reduce((max, entry) => Math.max(max, entry.dur), 0);
  const sum = entries.reduce((total, entry) => total + entry.dur, 0);
  return { count: entries.length, maxMs: Math.round(worst * 10) / 10, sumMs: Math.round(sum * 10) / 10 };
}

function medianOf(values) {
  const list = values.slice().sort((a, b) => a - b);
  if (!list.length) return 0;
  const middle = list.length >> 1;
  return list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2;
}

async function runLongTask() {
  const rounds = Number(arg('rounds', '3'));
  const appUrl = base + '/?seed=4242&pause=1&view=A&population=1200&weather=clear&at=10:00&debug=1';
  const report = { appUrl, viewport: [1920, 1080], rounds, warmup: true, measuredAt: new Date().toISOString(), samples: [], sections: [] };
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: LONG_TASK_HOOK });
  console.log('app      ' + appUrl);
  await send('Page.navigate', { url: appUrl });
  await waitFor('(() => { const s = window.__ltPerf && window.__ltPerf.summary(); return !!(s && s.frames > 30 && s.gpu) && document.querySelectorAll(".nav-item").length === 9; })()', 120000, 300);
  await sleep(1500);

  const clickNav = (index) => evaluate('(() => { const items = document.querySelectorAll(".nav-item"); if (!items[' + index + ']) return false; items[' + index + '].click(); return true; })()');
  const navLabels = await evaluate('Array.from(document.querySelectorAll(".nav-item")).map((item) => item.textContent.trim())');

  // Warm-up pass: chunk arrival and first-mount caches stay out of the numbers.
  for (let index = 0; index < SECTION_LIMIT; index += 1) {
    await clickNav(index);
    await waitFor(PANEL_IDLE, 60000, 80);
    await sleep(200);
  }
  await evaluate('(() => { const close = document.querySelector(".inspector-head .nav-collapse"); if (close) close.click(); return true; })()');
  await sleep(800);

  for (let round = 0; round < rounds; round += 1) {
    const sample = { round: round + 1, sections: [] };
    for (let index = 0; index < SECTION_LIMIT; index += 1) {
      const start = await evaluate('performance.now()');
      const clicked = await clickNav(index);
      if (!clicked) throw new Error('nav item ' + index + ' missing');
      await waitFor(PANEL_IDLE, 60000, 60);
      await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))');
      await sleep(160);
      const end = await evaluate('performance.now()');
      const entries = await evaluate('window.__lt.filter((entry) => entry.start >= ' + start + ' && entry.start <= ' + end + ')');
      const stats = await evaluate(SECTION_STATS);
      sample.sections.push({ index, label: navLabels[index], spanMs: Math.round(end - start), ...summarize(entries), stats });
      await sleep(120);
    }
    const foldStart = await evaluate('performance.now()');
    const folded = await evaluate('(() => { const fold = document.querySelector(".inspector-head .fold-all"); if (!fold) return false; fold.click(); return true; })()');
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))');
    await sleep(200);
    const foldEnd = await evaluate('performance.now()');
    const foldEntries = await evaluate('window.__lt.filter((entry) => entry.start >= ' + foldStart + ' && entry.start <= ' + foldEnd + ')');
    sample.collapse = { clicked: folded, spanMs: Math.round(foldEnd - foldStart), ...summarize(foldEntries) };
    sample.maxMs = Math.max(...sample.sections.map((entry) => entry.maxMs), sample.collapse.maxMs);
    sample.longTasks = sample.sections.reduce((sum, entry) => sum + entry.count, 0) + sample.collapse.count;
    report.samples.push(sample);
    console.log('round ' + sample.round + ': max ' + sample.maxMs + ' ms · long tasks ' + sample.longTasks + ' · per section ' + sample.sections.map((entry) => entry.maxMs).join(' / '));
    await evaluate('(() => { const close = document.querySelector(".inspector-head .nav-collapse"); if (close) close.click(); return true; })()');
    await sleep(600);
  }

  // Per-section medians across rounds.
  for (let index = 0; index < SECTION_LIMIT; index += 1) {
    const perRound = report.samples.map((sample) => sample.sections[index]);
    report.sections.push({
      index,
      label: navLabels[index],
      medianMaxMs: Math.round(medianOf(perRound.map((entry) => entry.maxMs)) * 10) / 10,
      medianCount: Math.round(medianOf(perRound.map((entry) => entry.count)) * 10) / 10,
      panels: Math.round(medianOf(perRound.map((entry) => entry.stats.panels))),
      nodes: Math.round(medianOf(perRound.map((entry) => entry.stats.nodes))),
      tallest: Math.round(medianOf(perRound.map((entry) => entry.stats.tallest))),
    });
  }
  const roundMax = report.samples.map((sample) => sample.maxMs);
  report.summary = {
    medianMaxMs: Math.round(medianOf(roundMax) * 10) / 10,
    worstMaxMs: Math.max(...roundMax),
    medianLongTasks: Math.round(medianOf(report.samples.map((sample) => sample.longTasks)) * 10) / 10,
    roundMax,
  };

  // Two heaviest panels, measured on the same page.
  await clickNav(4);
  await waitFor(PANEL_IDLE, 60000, 80);
  await sleep(260);
  report.port = await evaluate(PORT_METRICS);
  await clickNav(3);
  await waitFor(PANEL_IDLE, 60000, 80);
  await sleep(260);
  report.business = await evaluate(BUSINESS_METRICS);
  await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))');
  await sleep(200);
  report.business.expanded = await evaluate(BUSINESS_EXPANDED);

  fs.mkdirSync(outDir, { recursive: true });
  const jsonFile = path.join(outDir, 'longtask-' + prefix + '.json');
  fs.writeFileSync(jsonFile, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report.summary));
  console.log('sections ' + report.sections.map((entry) => entry.label + ' ' + entry.medianMaxMs).join(' · '));
  console.log('port     ' + JSON.stringify(report.port));
  console.log('business ' + JSON.stringify(report.business));
  console.log('json     ' + jsonFile);
  const errors = pageErrors.slice(0, 4);
  if (errors.length) console.log('errors   ' + errors.join(' | '));
  await send('Browser.close').catch(() => {});
  process.exit(errors.length ? 1 : 0);
}

if (process.argv.indexOf('--longtask') >= 0) {
  await runLongTask();
}

fs.mkdirSync(outDir, { recursive: true });
console.log('lab      ' + base + labUrl);
const shots = [];
const censuses = [];
let failures = 0;

async function openLab(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  pageErrors = [];
  await send('Page.navigate', { url: base + labUrl });
  const deadline = Date.now() + 120000;
  let state = null;
  while (Date.now() < deadline) {
    try { state = await evaluate(READOUT); } catch (error) { void error; }
    if (state && state.hasPanel && state.text.indexOf('panel-lab ready') >= 0) break;
    await sleep(200);
  }
  if (openDetails) {
    await evaluate('(() => { const all = document.querySelectorAll(".app-inspector .panel details > summary"); all.forEach((item) => item.click()); return all.length; })()');
    await sleep(360);
  }
  await evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))');
  await sleep(320);
  return state;
}

async function capture(name, width, height) {
  const shot = await send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: false,
    clip: { x: 0, y: 0, width, height, scale: 1 },
  });
  const bytes = Buffer.from(shot.data, 'base64');
  const file = path.join(outDir, name + '.png');
  fs.writeFileSync(file, bytes);
  shots.push({ file, name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
}

for (const viewport of (expandedOnly ? [] : VIEWPORTS)) {
  const state = await openLab(viewport.width, viewport.height);
  const census = await evaluate(CENSUS);
  censuses.push({ viewport, census });
  await capture(prefix + '-' + viewport.width, viewport.width, viewport.height);
  const errors = pageErrors.slice(0, 4);
  if (!state || !state.hasPanel || state.text.indexOf('panel-lab ready') < 0) failures += 1;
  if (errors.length) failures += 1;
  censuses[censuses.length - 1].errors = errors;
}

if (expanded || expandedOnly) {
  const viewport = VIEWPORTS[0];
  const state = await openLab(viewport.width, viewport.height);
  await evaluate('(() => { const all = document.querySelectorAll(".app-inspector .panel details"); all.forEach((item) => { item.open = true; }); const first = all[0]; if (first) first.scrollIntoView({ block: "start" }); const body = document.querySelector(".app-inspector .inspector-body"); if (body) body.scrollTop = Math.max(0, body.scrollTop - 8); return all.length; })()');
  await evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))');
  await sleep(320);
  const census = await evaluate(CENSUS);
  censuses.push({ viewport, expanded: true, census });
  await capture(prefix + '-1920-expanded', viewport.width, viewport.height);
  if (!state) failures += 1;
}

await send('Browser.close').catch(() => {});

for (const shot of shots) {
  console.log('shot  ' + shot.name.padEnd(24) + String(shot.bytes).padStart(8) + ' B  sha256:' + shot.sha256.slice(0, 16) + '  ' + shot.file);
}
for (const entry of censuses) {
  const c = entry.census;
  if (!c || c.error) { console.log('census ' + entry.viewport.width + ': ' + (c ? c.error : 'missing')); continue; }
  const fonts = c.sizes.map((s) => (s.px + 'px×' + s.count)).join(' ');
  const min = c.sizes.length ? c.sizes[0].px : 0;
  const contrast = c.colors.map((x) => (x.px + 'px ' + x.ratio + ':1')).join(' ');
  console.log('census ' + entry.viewport.width + (entry.expanded ? ' expanded' : '') + ': panel ' + c.panel.width + 'x' + c.panel.height + ' scroll ' + c.panel.scrollWidth + '/' + c.panel.clientWidth + ' doc ' + c.doc.scrollWidth + '/' + c.doc.innerWidth + ' minFont ' + min + 'px details ' + c.openDetails + '/' + c.details);
  console.log('  fonts    ' + fonts);
  console.log('  contrast ' + contrast);
  if (c.clipped.length) console.log('  clipped  ' + c.clipped.join(', '));
  if (entry.errors && entry.errors.length) console.log('  errors   ' + entry.errors.join(' | '));
}
console.log('shots: ' + shots.length + '  failures: ' + failures);
process.exit(failures > 0 ? 1 : 0);
