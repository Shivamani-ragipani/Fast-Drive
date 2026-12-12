// Headless smoke test: menu -> race (cockpit) -> chase -> crash -> restart.
// Zero console errors/warnings required. Screenshots land in docs/.
// Usage: npm run build && npm run smoke   (starts preview itself if needed)
// Env: CHROME_PATH=/path/to/chrome  BASE_URL=http://localhost:4173
import { spawn } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';
import WebSocket from 'ws';

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const CHROME = process.env.CHROME_PATH ||
  `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => { console.error('SMOKE FAIL:', msg); process.exitCode = 1; };

let preview = null;
try { await fetch(BASE); } catch {
  preview = spawn('npx', ['vite', 'preview', '--port', '4173'], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); break; } catch { await sleep(500); } }
}
if (!existsSync(CHROME)) { fail(`Chrome not found at ${CHROME} (set CHROME_PATH)`); process.exit(1); }

const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--remote-debugging-port=9333', '--window-size=1280,720', '--hide-scrollbars',
  '--user-data-dir=/tmp/qd-smoke-profile', 'about:blank',
], { stdio: 'ignore' });

async function wsUrlFor(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch('http://localhost:9333/json/new?' + encodeURIComponent(url), { method: 'PUT' });
      const j = await res.json();
      if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch { /* retry */ }
    await sleep(300);
  }
  throw new Error('Chrome CDP did not start');
}

const ws = new WebSocket(await wsUrlFor(`${BASE}/?seed=shot-115`));
await new Promise((r) => ws.on('open', r));
let id = 0; const pending = new Map(); const consoleIssues = [];
ws.on('message', (data) => {
  const msg = JSON.parse(data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type))
    consoleIssues.push(msg.params.type + ': ' + msg.params.args.map((a) => a.value || a.description || '').join(' '));
  if (msg.method === 'Runtime.exceptionThrown')
    consoleIssues.push('EXCEPTION: ' + (msg.params.exceptionDetails?.exception?.description || ''));
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error')
    consoleIssues.push('LOG: ' + msg.params.entry.text);
});
const send = (method, params = {}) => new Promise((res) => {
  const mid = ++id; pending.set(mid, res);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;
const key = (type, k, code, vk) => send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
async function shot(path) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path, Buffer.from(r.result.data, 'base64'));
  console.log('screenshot:', path);
}
const hud = () => evalJs(`document.getElementById('hud-dist').textContent + ' | ' +
  document.getElementById('hud-speed').textContent.trim() + ' | ' +
  document.getElementById('hud-time').textContent + ' | ' +
  document.getElementById('hud-meta').textContent + ' | extraHUD=' +
  getComputedStyle(document.getElementById('hud-extra')).display`);

await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await sleep(4000);
console.log('menu title:', await evalJs('document.title'));
await shot('docs/screenshot-menu.png');
await evalJs("document.getElementById('btn-bots').click()");
await sleep(400);
// Software-rendered headless runs far below real time; skip the count-in via
// the debug hook (same as capture.mjs) so the drive check measures driving.
await evalJs("(()=>{const s=window.__fd.state;s.countdown=0;s.phase='race';s.player.speed=55;})()");
await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
let h = '';
for (let i = 0; i < 160; i++) { // poll to ~0.17 km (headless fps varies)
  await sleep(500); h = await hud();
  if (parseFloat(h) >= 0.12) break;
}
console.log('cockpit HUD:', h);
if (parseFloat(h) < 0.1) fail('car did not drive (dist < 0.10 km)');
if (!h.includes('extraHUD=none')) fail('extra HUD should be OFF by default (reel HUD only)');
await shot('docs/screenshot-cockpit.png');
await key('keyDown', 'c', 'KeyC', 67); await key('keyUp', 'c', 'KeyC', 67);
await sleep(1600);
console.log('chase HUD:', await hud());
await shot('docs/screenshot-chase.png');
await key('keyUp', 'ArrowUp', 'ArrowUp', 38);

// Phase 2: crash seed -> elimination -> results -> instant restart
await send('Page.navigate', { url: `${BASE}/?seed=crash-1` });
await sleep(3500);
await evalJs("document.getElementById('btn-bots').click()");
await sleep(400);
await evalJs("(()=>{const s=window.__fd.state;s.countdown=0;s.phase='race';s.player.speed=70;})()");
await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
let result = '';
for (let i = 0; i < 200; i++) {
  await sleep(500);
  result = await evalJs("document.getElementById('result').classList.contains('hidden') ? '' : document.getElementById('result-title').textContent");
  if (result) break;
}
console.log('crash result:', result || '(none)');
if (!result) fail('crash/results screen never appeared');
await shot('docs/screenshot-result.png');
await evalJs("document.getElementById('btn-again').click()");
await sleep(1200);
const restarted = await evalJs("!document.getElementById('hud').classList.contains('hidden')");
console.log('instant restart back in race:', restarted);
if (!restarted) fail('instant restart did not return to race');
await key('keyUp', 'ArrowUp', 'ArrowUp', 38);

console.log('console errors/warnings:', consoleIssues.length, JSON.stringify(consoleIssues, null, 1));
if (consoleIssues.length) fail('console not clean');
ws.close(); chrome.kill(); preview?.kill();
console.log(process.exitCode ? 'SMOKE: FAIL' : 'SMOKE: PASS');
