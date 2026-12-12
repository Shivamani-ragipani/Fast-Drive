// Screenshot + perf capture harness (V1.1 audit / proof).
// Usage: node scripts/capture.mjs docs/before-v11   (build first; starts preview)
import { spawn } from 'node:child_process';
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import WebSocket from 'ws';

const OUT = process.argv[2] || 'docs/after-v15';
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
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--remote-debugging-port=9334', '--window-size=844,390', '--hide-scrollbars',
  `--user-data-dir=/tmp/qd-capture-${Date.now()}`, 'about:blank',
], { stdio: 'ignore' });

async function wsUrlFor(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch('http://localhost:9334/json/new?' + encodeURIComponent(url), { method: 'PUT' });
      const j = await res.json();
      if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch { /* retry */ }
    await sleep(300);
  }
  throw new Error('CDP did not start');
}
const t0 = Date.now();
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
await sleep(200);
for (const [nm,ms] of [['home-0s',0],['home-0.5s',500],['home-1s',500],['home-2s',1000],['home-4s',2000]]) { await sleep(ms); await shot(nm); }
const loadMs = Date.now() - t0;
await shot('01-menu');
for (const [w,h] of [[915,412],[1280,720],[1920,1080]]) {
  await send('Emulation.setDeviceMetricsOverride', { width:w, height:h, deviceScaleFactor:1, mobile:w<1000 });
  await sleep(900); await shot(`01-menu-${w}x${h}`);
}
await send('Emulation.setDeviceMetricsOverride', { width:844, height:390, deviceScaleFactor:2, mobile:true }); await sleep(500);
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 300, deviceScaleFactor: 2, mobile: true });
await sleep(700); await shot('01-menu-844x300');
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
await sleep(400);
for (const [w,h] of [[640,360],[780,360],[932,430],[1024,768],[1280,800],[1366,768],[1440,900],[1536,864],[2560,1440],[3440,1440],[3840,2160]]) {
  await send('Emulation.setDeviceMetricsOverride', { width:w, height:h, deviceScaleFactor: w>2000?0.5:1, mobile:w<1000 });
  await sleep(700); await shot(`vp-menu-${w}x${h}`);
  const clip = await ev(`(()=>{const els=[...document.querySelectorAll('#menu button')].filter(e=>e.offsetParent); return els.filter(e=>{const r=e.getBoundingClientRect(); return r.right>innerWidth+1||r.bottom>innerHeight+1;}).map(e=>e.id||e.textContent.trim().slice(0,20));})()`);
  console.log('clip-check', w+'x'+h, JSON.stringify(clip));
}
await send('Emulation.setDeviceMetricsOverride', { width:844, height:390, deviceScaleFactor:2, mobile:true }); await sleep(500);
await click('btn-settings'); await sleep(600); await shot('02-settings');
await ev(`document.querySelector('#settings [data-back]')?.click()`); await sleep(400);
// garage / mode select (V1.1 screens if present, else menu state)
if (await ev(`!!document.getElementById('btn-garage')`)) { await click('btn-garage'); await sleep(2400); await shot('03-garage');
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 300, deviceScaleFactor: 2, mobile: true });
  await sleep(700); await shot('03-garage-844x300');
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await sleep(400); await ev(`document.querySelector('#garage [data-back]')?.click()`); await sleep(400); }
else await shot('03-garage-absent-menu');
if (await ev(`!!document.getElementById('btn-modes')`)) { await click('btn-modes'); await sleep(600); await shot('04-modes'); await ev(`document.querySelector('#modes [data-back]')?.click()`); await sleep(400); }
else await shot('04-modes-absent-menu');
await click('btn-online'); await sleep(600);
/* real lobby state, no faked slots */
await sleep(400); await shot('05-lobby');
await ev(`document.querySelector('#online [data-back]')?.click()`); await sleep(400);

// Environments + cameras + perf (mountain run doubles as perf sample)
const envs = ['mountain', 'city', 'hills', 'forest', 'desert', 'sunset', 'snow'];
let perf = null;
for (const env of envs) {
  await ev(`localStorage.clear()`);
  await send('Page.navigate', { url: `${BASE}/?seed=shot-115&env=${env}` });
  for (let i = 0; i < 40; i++) { await sleep(400); if (await ev(`!!window.__fd`)) break; }
  await sleep(600);
  await ev("document.querySelector('[data-env=\"" + env + "\"]')?.click()");
  console.log('env set ->', env, 'state.env =', await ev(`window.__fd.state.env`));
  await sleep(300);
  await click('btn-bots'); await sleep(300);
  await ev(`(()=>{const st=window.__fd.state; st.countdown=0.01; if(st.player) st.player.speed=52;})()`);
  await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
  if (env === 'mountain') {
    await ev(`window.__frames=[]; window.__ft=performance.now();
      window.__raf=(t)=>{window.__frames.push(t-window.__ft); window.__ft=t; if(window.__frames.length<900) requestAnimationFrame(window.__raf);};
      requestAnimationFrame(window.__raf);`);
  }
  for (let i = 0; i < 26; i++) {
    await sleep(500);
    const d = parseFloat(await ev(`document.getElementById('hud-dist')?.textContent||'0'`));
    if (d >= 0.08) break;
  }
  if (env === 'mountain') {
    await shot('06-race-cockpit');
    await key('keyDown', 'c', 'KeyC', 67); await key('keyUp', 'c', 'KeyC', 67); await sleep(900);
    await shot('07-race-chase');
    await key('keyDown', 'c', 'KeyC', 67); await key('keyUp', 'c', 'KeyC', 67); await sleep(900);
    await shot('08-race-top');
    const frames = await ev(`window.__frames.slice(5)`);
    if (frames?.length > 30) {
      const sorted = [...frames].sort((a, b) => a - b);
      const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
      const p99 = sorted[Math.floor(sorted.length * 0.99)];
      const worst = sorted[sorted.length - 1];
      const spikes = frames.filter((f) => f > 50).length;
      perf = { frames: frames.length, avgFps: +(1000 / avg).toFixed(1), avgFrameMs: +avg.toFixed(2),
        p99FrameMs: +p99.toFixed(1), onePercentLowFps: +(1000 / p99).toFixed(1),
        worstFrameMs: +worst.toFixed(1), spikesOver50ms: spikes, loadMs };
    }
  } else {
    await key('keyDown', 'c', 'KeyC', 67); await key('keyUp', 'c', 'KeyC', 67); await sleep(800);
  }
  await shot(`env-${env}`);
  await key('keyUp', 'ArrowUp', 'ArrowUp', 38);
}
// Crash + results
await send('Page.navigate', { url: `${BASE}/?seed=crash-1` });
await sleep(2600);
await click('btn-bots'); await sleep(300);
await ev(`(()=>{const st=window.__fd.state; st.countdown=0.01; if(st.player) st.player.speed=58;})()`);
await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
let crashed = false;
for (let i = 0; i < 110; i++) {
  if (i === 16) await key('keyDown', 'ArrowRight', 'ArrowRight', 39);
  if (i === 26) await key('keyUp', 'ArrowRight', 'ArrowRight', 39);
  await sleep(500);
  const vis = await ev(`!document.getElementById('result').classList.contains('hidden')`);
  if (i === 14) await shot('09-crash-or-race');
  if (vis) { crashed = true; break; }
}
await shot('10-results');
await key('keyUp', 'ArrowUp', 'ArrowUp', 38);
console.log('PERF', JSON.stringify(perf));
console.log('crashed/results shown:', crashed);
console.log('console issues:', issues.length, JSON.stringify(issues));
writeFileSync(`${OUT}/perf.json`, JSON.stringify({ perf, issues, crashed }, null, 2));
ws.close(); chrome.kill(); preview?.kill();
