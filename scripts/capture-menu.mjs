// Menu-only capture: home animation frames + all sizes (V1.4 defect proof).
import { spawn } from 'node:child_process';
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import WebSocket from 'ws';
const OUT = process.argv[2] || 'docs/after-v14';
mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://localhost:4173';
const CHROME = process.env.CHROME_PATH ||
  `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let preview = null;
try { await fetch(BASE); } catch {
  preview = spawn('npx', ['vite', 'preview', '--port', '4173'], { stdio: 'ignore' });
  for (let i = 0; i < 26; i++) { try { await fetch(BASE); break; } catch { await sleep(500); } }
}
if (!existsSync(CHROME)) { console.error('Chrome not found', CHROME); process.exit(1); }
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-debugging-port=9335',
  '--window-size=844,390', '--hide-scrollbars', `--user-data-dir=/tmp/qd-menu-${Date.now()}`, 'about:blank'],
  { stdio: 'ignore' });
async function wsUrlFor(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch('http://localhost:9335/json/new?' + encodeURIComponent(url), { method: 'PUT' });
      const j = await res.json();
      if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch { /* retry */ }
    await sleep(300);
  }
  throw new Error('CDP did not start');
}
const ws = new WebSocket(await wsUrlFor(`${BASE}/?seed=shot-115`));
await new Promise((r) => ws.on('open', r));
let id = 0; const pending = new Map(); const issues = [];
ws.on('message', (data) => {
  const msg = JSON.parse(data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type))
    issues.push(msg.params.type + ': ' + msg.params.args.map((a) => a.value || a.description || '').join(' '));
  if (msg.method === 'Runtime.exceptionThrown')
    issues.push('EXCEPTION: ' + (msg.params.exceptionDetails?.exception?.description || ''));
});
const send = (method, params = {}) => new Promise((res) => {
  const mid = ++id; pending.set(mid, res);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64'));
  console.log('shot', name);
}
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
// Home animation frames over time, then settled menu (animation complete).
for (const [nm, ms] of [['home-0s', 0], ['home-0.5s', 500], ['home-1s', 500], ['home-2s', 1000], ['home-4s', 2000]]) {
  await sleep(ms); await shot(nm);
}
await sleep(600); await shot('01-menu');
// Defect probes: overlap / stray select / carousel state at 844x390.
const probe = await ev(`(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null;
    const b = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), display: cs.display }; };
  const overlap = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const badge = r('.chip-yellow'), fs = r('#btn-fullscreen'), play = r('#btn-bots');
  const sels = [...document.querySelectorAll('#menu select')].map((e) => getComputedStyle(e).display);
  const c = document.getElementById('track-carousel');
  return { badge, fs, badgeFsOverlap: overlap(badge, fs), menuSelectDisplays: sels,
    logoFast: r('.logo-line'), carousel: { scrollW: c.scrollWidth, clientW: c.clientWidth,
    arrowVisible: !document.getElementById('track-next').classList.contains('at-end') } };
})()`);
console.log('PROBE 844x390', JSON.stringify(probe));
for (const [w, h] of [[915, 412], [1280, 720], [1920, 1080]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 1000 });
  await sleep(1000); await shot(`01-menu-${w}x${h}`);
  console.log(`PROBE ${w}x${h}`, JSON.stringify(await ev(`(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const a = r('.chip-yellow'), b = r('#btn-fullscreen');
    return { badge: a, fs: b, overlap: a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h };
  })()`)));
}
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 300, deviceScaleFactor: 2, mobile: true });
await sleep(800); await shot('01-menu-844x300');
console.log('console issues:', issues.length, JSON.stringify(issues));
ws.close(); chrome.kill(); preview?.kill();
