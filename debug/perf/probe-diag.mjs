import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const PORT = 9335; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try { const r = await fetch('http://localhost:5217/'); const b = await r.text(); console.log('SERVER', r.status, b.length); } catch (e) { console.log('SERVER DOWN', e.message); process.exit(1); }
const profile = path.join(os.tmpdir(), 'perf-diag2'); fs.rmSync(profile, { recursive: true, force: true });
const args = ['--headless=new','--no-sandbox','--no-first-run','--enable-unsafe-swiftshader','--enable-precise-memory-info','--force-device-scale-factor=1','--window-size=1920,1080','--remote-debugging-port=' + PORT,'--user-data-dir=' + profile,'about:blank'];
const child = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', args, { detached: true, stdio: 'ignore' }); child.unref();
async function target() { for (let i = 0; i < 120; i += 1) { try { const r = await fetch('http://127.0.0.1:' + PORT + '/json/list'); if (r.ok) { const l = await r.json(); const p = l.find((t) => t.type === 'page'); if (p) return p; } } catch (e) { void e; } await sleep(250); } throw new Error('no target'); }
const t = await target(); const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map(); const logs = [];
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result); return; } if (m.method === 'Runtime.exceptionThrown') { logs.push('EXC ' + ((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text || '').slice(0, 500)); } if (m.method === 'Runtime.consoleAPICalled') { logs.push(m.params.type + ' ' + m.params.args.map((a) => a.value === undefined ? (a.description || a.type) : a.value).join(' ').slice(0, 300)); } if (m.method === 'Log.entryAdded') { logs.push('LOG ' + m.params.entry.level + ' ' + m.params.entry.text.slice(0, 300)); } };
const send = (method, params) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return { err: JSON.stringify(r.exceptionDetails).slice(0, 400) }; return r.result.value; };
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Page.navigate', { url: 'http://localhost:5217/?pause=1&view=A' });
const STATE = "({ t: Math.round(performance.now()), body: document.body ? document.body.innerHTML.length : -1, canvas: !!document.querySelector('canvas'), lt: !!window.__ltPerf, root: document.getElementById('root') ? document.getElementById('root').childElementCount : -1, app: !!document.querySelector('.app-shell') })";
const GL = "(() => { try { const c = document.createElement('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) return 'no-ctx'; const d = g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'no-dbg'; } catch (e) { return 'throw:' + e.message; } })()";
for (let i = 0; i < 20; i += 1) { await sleep(2000); const st = await ev(STATE); console.log(i * 2 + 's', JSON.stringify(st)); if (st && st.lt) break; }
console.log('GL', JSON.stringify(await ev(GL)));
console.log('LOGS(' + logs.length + ')'); for (const l of logs.slice(0, 25)) console.log(l);
await send('Browser.close').catch(() => {}); process.exit(0);