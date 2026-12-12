// V1.3 proof capture: 3 hero garages, ghosting chase, cockpit, menu.
import { spawn } from 'node:child_process';
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import WebSocket from 'ws';
const OUT = 'docs/after-v13'; mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:4173';
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let preview = null;
try { await fetch(BASE); } catch {
  preview = spawn('npx', ['vite', 'preview', '--port', '4173'], { stdio: 'ignore' });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); break; } catch { await sleep(500); } }
}
if (!existsSync(CHROME)) { console.error('Chrome not found'); process.exit(1); }
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-debugging-port=9336',
  '--window-size=844,390', '--hide-scrollbars', `--user-data-dir=/tmp/fd-v13-${Date.now()}`, 'about:blank'], { stdio: 'ignore' });
async function wsUrlFor(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch('http://localhost:9336/json/new?' + encodeURIComponent(url), { method: 'PUT' });
      const j = await res.json(); if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch { /* retry */ }
    await sleep(300);
  } throw new Error('CDP did not start');
}
const ws = new WebSocket(await wsUrlFor(`${BASE}/?seed=shot-115`));
await new Promise((r) => ws.on('open', r));
let id = 0; const pending = new Map(); const issues = [];
ws.on('message', (data) => {
  const msg = JSON.parse(data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type))
    issues.push(msg.params.type + ': ' + msg.params.args.map((a) => a.value || a.description || '').join(' '));
  if (msg.method === 'Runtime.exceptionThrown') issues.push('EXCEPTION: ' + (msg.params.exceptionDetails?.exception?.description || ''));
});
const send = (method, params = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;
const key = (type, k, code, vk) => send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', name);
}
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
await sleep(3400);
await ev(`localStorage.clear(); location.reload();`); await sleep(5200);
await shot('01-menu');
// Garage: each hero car
await ev(`document.getElementById('btn-garage').click()`); await sleep(1600);
for (const model of ['essenza', 'koenigsegg', 'peugeot']) {
  await ev(`document.querySelector('[data-model="${model}"]')?.click()`);
  await sleep(2600);
  await shot(`garage-${model}`);
}
await ev(`document.querySelector('#garage [data-back]')?.click()`); await sleep(500);
// Race: place a rival right beside/ahead of player to prove ghosting
await ev(`document.getElementById('btn-bots').click()`); await sleep(400);
await ev(`(()=>{const s=window.__fd.state; s.countdown=0; s.player.speed=46; s.player.dist=120; s.player.x=0;
  const r=s.rivals[0]; r.dist=126.5; r.x=0.35; r.pdist=126.5; r.px=0.35; r.speed=44; r.crashed=false;
  const r2=s.rivals[1]; r2.dist=150; r2.x=-3.6; r2.pdist=150; r2.px=-3.6; r2.speed=44;
  let placed=false; for(const t of s.traffic){ if(t.dist>110&&t.dist<190){ if(!placed){t.dist=178;t.x=-3.6;placed=true;} else t.dist+=260; } }
})()`);
await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
await sleep(2600); // ghost lerp settles; rival stays near at matched speed
console.log('ghost check', await ev(`(()=>{const s=window.__fd.state; return {pDist:s.player.dist, rDist:s.rivals[0].dist, gap:s.rivals[0].dist-s.player.dist};})()`));
await shot('06-race-cockpit');
await key('keyDown', 'c', 'KeyC', 67); await key('keyUp', 'c', 'KeyC', 67); await sleep(1400);
await shot('07-race-chase-ghost');
console.log('RENDER', JSON.stringify(await ev(`({calls:__fd.renderer.info.render.calls, tris:__fd.renderer.info.render.triangles})`)));
await key('keyUp', 'ArrowUp', 'ArrowUp', 38);
console.log('console issues:', issues.length, JSON.stringify(issues));
writeFileSync(`${OUT}/capture.json`, JSON.stringify({ issues }, null, 2));
ws.close(); chrome.kill(); preview?.kill();
process.exit(issues.length ? 1 : 0);
