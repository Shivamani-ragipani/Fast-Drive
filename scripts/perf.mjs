// Headless performance gate (SwiftShader software rendering — regression
// baseline only, NOT device FPS). Fails if avg FPS or spikes regress past
// thresholds calibrated from the V1.1 headless baseline (see QA_REPORT.md).
// Usage: npm run build && npm run perf
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import WebSocket from 'ws';

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const CHROME = process.env.CHROME_PATH ||
  `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Recalibrated V1.2 (2026-12-11): richer procedural scene (~490 calls / ~89k
// tris main view) on SwiftShader software rendering measures ~1.3 FPS here;
// this gate catches catastrophic regressions only. NOT device FPS — a real
// phone GPU is orders of magnitude faster at this workload. See QA_REPORT.md.
const MIN_AVG_FPS = Number(process.env.PERF_MIN_FPS || 1.0);
const MAX_P99_MS = Number(process.env.PERF_MAX_P99 || 1400);

let preview = null;
try { await fetch(BASE); } catch {
  preview = spawn('npx', ['vite', 'preview', '--port', '4173'], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); break; } catch { await sleep(500); } }
}
if (!existsSync(CHROME)) { console.error('PERF FAIL: Chrome not found', CHROME); process.exit(1); }
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--remote-debugging-port=9335', '--window-size=844,390', '--hide-scrollbars',
  '--user-data-dir=/tmp/qd-perf-profile', 'about:blank',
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
  if (msg.method === 'Runtime.exceptionThrown') issues.push(msg.params.exceptionDetails?.exception?.description || 'EXCEPTION');
});
const send = (method, params = {}) => new Promise((res) => {
  const mid = ++id; pending.set(mid, res);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;
const key = (type, k, code, vk) => send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
await sleep(3200);
await ev(`localStorage.clear(); location.reload();`);
await sleep(3200);
await ev(`document.getElementById('btn-bots').click()`);
await sleep(300);
await ev(`(()=>{const s=window.__fd.state;s.countdown=0;s.phase='race';s.player.speed=55;})()`);
await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
// wait until actually driving, then sample clean 10 s (no screenshots)
for (let i = 0; i < 60; i++) {
  await sleep(500);
  if (parseFloat(await ev(`document.getElementById('hud-dist').textContent`)) >= 0.05) break;
}
await ev(`window.__frames=[]; window.__ft=performance.now();
  window.__raf=(t)=>{window.__frames.push(t-window.__ft); window.__ft=t; requestAnimationFrame(window.__raf);};
  requestAnimationFrame(window.__raf);`);
await sleep(30000);
const frames = (await ev(`window.__frames.slice(3)`)) || [];
console.log('RENDER', JSON.stringify(await ev(`window.__fd ? {calls:__fd.renderer.info.render.calls, tris:__fd.renderer.info.render.triangles, pixelRatio:__fd.renderer.getPixelRatio()} : null`)));
await key('keyUp', 'ArrowUp', 'ArrowUp', 38);
ws.close(); chrome.kill(); preview?.kill();
if (frames.length < 20) { console.error('PERF FAIL: too few frames', frames.length); process.exit(1); }
const sorted = [...frames].sort((a, b) => a - b);
const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
const p99 = sorted[Math.floor(sorted.length * 0.99)];
const result = {
  frames: frames.length, avgFps: +(1000 / avg).toFixed(1), avgFrameMs: +avg.toFixed(1),
  p99FrameMs: +p99.toFixed(1), onePercentLowFps: +(1000 / p99).toFixed(1),
  worstFrameMs: +sorted[sorted.length - 1].toFixed(1),
  spikesOver50ms: frames.filter((f) => f > 50).length, exceptions: issues.length,
};
console.log('PERF', JSON.stringify(result)); if(issues.length) console.log('ISSUES', issues);
let ok = true;
if (result.avgFps < MIN_AVG_FPS) { console.error(`PERF FAIL: avg FPS ${result.avgFps} < ${MIN_AVG_FPS}`); ok = false; }
if (result.p99FrameMs > MAX_P99_MS) { console.error(`PERF FAIL: p99 frame ${result.p99FrameMs}ms > ${MAX_P99_MS}ms`); ok = false; }
if (issues.length) { console.error('PERF FAIL: page exceptions'); ok = false; }
console.log(ok ? 'PERF: PASS' : 'PERF: FAIL');
process.exit(ok ? 0 : 1);
