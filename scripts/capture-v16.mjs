// V1.6 capture: viewports + race screens + clip probe. Usage: node scripts/capture-v16.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import WebSocket from 'ws';
const OUT = 'docs/after-v16'; mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:4173';
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let preview = null;
try { await fetch(BASE); } catch { preview = spawn('npx', ['vite','preview','--port','4173'], { stdio:'ignore' });
  for (let i=0;i<40;i++){ try{await fetch(BASE);break;}catch{await sleep(500);} } }
const chrome = spawn(CHROME, ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-debugging-port=9341','--window-size=1280,720','--hide-scrollbars',`--user-data-dir=/tmp/qd-v16-${Date.now()}`,'about:blank'], { stdio:'ignore' });
async function wsUrl(){ for(let i=0;i<60;i++){ try{ const j=await (await fetch('http://localhost:9341/json/new?'+encodeURIComponent(BASE+'/?seed=v16'),{method:'PUT'})).json(); if(j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl; }catch{} await sleep(300);} throw new Error('CDP'); }
const ws = new WebSocket(await wsUrl()); await new Promise(r=>ws.on('open',r));
let id=0; const pending=new Map(), issues=[];
ws.on('message',d=>{ const m=JSON.parse(d);
  if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}
  if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type)) issues.push(m.params.args.map(a=>a.value||a.description||'').join(' '));
  if(m.method==='Runtime.exceptionThrown') issues.push('EXC '+(m.params.exceptionDetails?.exception?.description||'')); });
const send=(method,params={})=>new Promise(res=>{const i=++id;pending.set(i,res);ws.send(JSON.stringify({id:i,method,params}));});
const ev=async e=>(await send('Runtime.evaluate',{expression:e,returnByValue:true})).result?.result?.value;
const shot=async n=>{const r=await send('Page.captureScreenshot',{format:'png'});writeFileSync(`${OUT}/${n}.png`,Buffer.from(r.result.data,'base64'));console.log('shot',n);};
const setVp=async(w,h,dsf=1)=>{await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:dsf,mobile:w<1000});await sleep(650);};
await send('Page.enable'); await send('Runtime.enable');
await setVp(844,390,2); await sleep(3500);
await shot('01-home-844x390');
for (const [w,h] of process.env.SKIP_VP?[]:[[800,360],[915,412],[932,430],[960,540],[1366,768],[1440,900],[1536,864],[1920,1080],[2560,1440]]) {
  await setVp(w,h,w>2000?0.5:1); await shot(`vp-home-${w}x${h}`);
}
await setVp(844,390,2);
await ev("localStorage.setItem('fastdrive-settings',JSON.stringify({...JSON.parse(localStorage.getItem('fastdrive-settings')||'{}'),seenTutorial:true}))");
await ev("document.getElementById('btn-bots').click()"); await sleep(600);
await ev("(()=>{const s=window.__fd.state;s.countdown=0;s.player.speed=62;s.player.dist=420;})()");
await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowUp',code:'ArrowUp',windowsVirtualKeyCode:38});
await sleep(2500); await shot('02-cockpit-4lane');
console.log('clip probe', await ev(`(()=>{const r={};document.querySelectorAll('.touch-btn').forEach(b=>{const x=b.getBoundingClientRect();r[b.dataset.key]=[Math.round(x.left),Math.round(x.top),Math.round(x.right),Math.round(x.bottom),innerWidth,innerHeight]});return JSON.stringify(r)})()`));
console.log('state', await ev(`(()=>{const s=window.__fd.state;return JSON.stringify({dist:s.player.dist,speed:s.player.speed,lanes:s.traffic.slice(0,3).map(v=>v.x),pr:window.__fd.renderer.getPixelRatio(),calls:window.__fd.renderer.info.render.calls,tris:window.__fd.renderer.info.render.triangles})})()`));
await ev("document.getElementById('btn-cam').click()"); await sleep(1800); await shot('03-chase-4lane-fade');
await ev("document.getElementById('btn-pause').click()"); await sleep(700); await shot('04-pause');
await ev("document.getElementById('btn-quit-pause').click()"); await sleep(600);
await ev("document.getElementById('btn-settings').click()"); await sleep(700); await shot('05-settings');
await setVp(1920,1080,1); await shot('vp-settings-1920x1080');
await ev("document.querySelector('#settings [data-back]').click()"); await sleep(500);
await ev("document.getElementById('btn-garage').click()"); await sleep(1200); await shot('06-garage');
console.log('recorder rows', await ev('window.__fdRec?.rows.length'));
console.log('console issues', issues.length, JSON.stringify(issues));
ws.close(); chrome.kill(); preview?.kill();
