// Targeted V1.2 polish capture: garage + cockpit + short menu (844x390 / 844x300).
// Usage: npm run build && node scripts/capture-polish.mjs [outDir]
import { spawn } from 'node:child_process';
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import WebSocket from 'ws';

const OUT = process.argv[2] || 'docs/after-v12';
mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://localhost:4173';
const CHROME = process.env.CHROME_PATH ||
  `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let preview = null;
try { await fetch(BASE); } catch {
  preview = spawn('npx', ['vite', 'preview', '--port', '4173'], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); break; } catch { await sleep(500); } }
}
if (!existsSync(CHROME)) { console.error('Chrome not found', CHROME); process.exit(1); }
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--remote-debugging-port=9335', '--window-size=844,390', '--hide-scrollbars',
  '--user-data-dir=/tmp/fd-polish-profile', 'about:blank',
], { stdio: 'ignore' });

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
const key = (type, k, code, vk) => send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64'));
  console.log('shot', name);
}
const click = (idName) => ev(`document.getElementById('${idName}')?.click()`);

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
await sleep(3500);
// Garage hero (let turntable settle into a flattering angle)
await click('btn-garage'); await sleep(2600); await shot('03-garage');
await ev(`document.querySelector('#garage [data-back]')?.click()`); await sleep(500);
// Short landscape menu (browser chrome height)
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 300, deviceScaleFactor: 2, mobile: true });
await sleep(900); await shot('01-menu-844x300');
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
await sleep(500);
// Cockpit on sunset (matches the audited shot)
await ev(`(()=>{const s=document.getElementById('sel-env'); if(s){s.value='sunset'; s.dispatchEvent(new Event('change'));}})()`);
await sleep(300);
await click('btn-bots'); await sleep(300);
await ev(`(()=>{const st=window.__fd.state; st.countdown=0.01; if(st.player) st.player.speed=52;})()`);
await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
for (let i = 0; i < 30; i++) {
  await sleep(500);
  const d = parseFloat(await ev(`document.getElementById('hud-dist')?.textContent||'0'`));
  if (d >= 0.10) break;
}
await sleep(600); await shot('06-race-cockpit');
await key('keyUp', 'ArrowUp', 'ArrowUp', 38);
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${BASE}/?seed=shot-115` });
for (let i = 0; i < 40; i++) { await sleep(400); if (await ev(`!!window.__fd`)) break; }
await sleep(1500); await shot('11-menu-1280x720');
await click('btn-garage'); await sleep(2400); await shot('12-garage-1280x720');
console.log('console issues:', issues.length, JSON.stringify(issues));
ws.close(); chrome.kill(); preview?.kill();
if (issues.length) process.exitCode = 1;
