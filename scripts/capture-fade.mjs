// Deterministic near-car fade capture: stage a truck directly ahead (cockpit
// + chase) so the smooth transparent fade is visible in proof screenshots.
// Usage: npm run build && node scripts/capture-fade.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import WebSocket from 'ws';
const OUT = 'docs/after-v16'; mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:4173';
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let preview = null;
try { await fetch(BASE); } catch { preview = spawn('npx', ['vite','preview','--port','4173'], { stdio:'ignore' });
  for (let i=0;i<40;i++){ try{await fetch(BASE);break;}catch{await sleep(500);} } }
const chrome = spawn(CHROME, ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-debugging-port=9342','--window-size=1280,720','--hide-scrollbars',`--user-data-dir=/tmp/qd-fade-${Date.now()}`,'about:blank'], { stdio:'ignore' });
async function wsUrl(){ for(let i=0;i<60;i++){ try{ const j=await (await fetch('http://localhost:9342/json/new?'+encodeURIComponent(BASE+'/?seed=v16'),{method:'PUT'})).json(); if(j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl; }catch{} await sleep(300);} throw new Error('CDP'); }
const ws = new WebSocket(await wsUrl()); await new Promise(r=>ws.on('open',r));
let id=0; const pending=new Map(), issues=[];
ws.on('message',d=>{ const m=JSON.parse(d);
  if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}
  if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type)) issues.push(m.params.args.map(a=>a.value||a.description||'').join(' '));
  if(m.method==='Runtime.exceptionThrown') issues.push('EXC '+(m.params.exceptionDetails?.exception?.description||'')); });
const send=(method,params={})=>new Promise(res=>{const i=++id;pending.set(i,res);ws.send(JSON.stringify({id:i,method,params}));});
const ev=async e=>(await send('Runtime.evaluate',{expression:e,returnByValue:true})).result?.result?.value;
const shot=async n=>{const r=await send('Page.captureScreenshot',{format:'png'});writeFileSync(`${OUT}/${n}.png`,Buffer.from(r.result.data,'base64'));console.log('shot',n);};
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:2,mobile:true});
await sleep(3500);
await ev("localStorage.setItem('fastdrive-settings',JSON.stringify({...JSON.parse(localStorage.getItem('fastdrive-settings')||'{}'),seenTutorial:true,ghostNearby:true,ghostStrength:0.55}))");
await ev("document.getElementById('btn-bots').click()"); await sleep(800);
// Pin a staged scene every 16ms: player behind a truck (centre dz 8m, rear
// gap ~1.5m), a solid car further ahead-right, one rival with a name tag.
await ev(`(()=>{const s=window.__fd.state;
  const truck=s.traffic.find(v=>v.type==='truck')||s.traffic[0];
  const ahead=s.traffic.find(v=>v!==truck&&v.type==='car')||s.traffic[1];
  window.__stage=setInterval(()=>{const p=s.player; if(!p)return;
    s.countdown=0; s.crashed=false; s.finished=false;
    document.getElementById('countdown')?.classList.add('hidden');
    p.dist=420; p.pdist=420; p.x=-1.8; p.px=-1.8; p.speed=25; p.steer=0;
    Object.assign(truck,{dist:428,pdist:428,x:-1.8,speed:25});
    Object.assign(ahead,{dist:452,pdist:452,x:1.8,speed:25});
    s.rivals.forEach((r,i)=>{ if(i===0)Object.assign(r,{dist:434,pdist:434,x:1.8,px:1.8,speed:25,crashed:false});
      else Object.assign(r,{dist:520+i*20,pdist:520+i*20,x:5.4,px:5.4,speed:25}); });
  },16); return truck.type;})()`);
await sleep(7000); await shot('02-cockpit-4lane');
console.log('ghost state', await ev(`(()=>{const out=[];window.__fd.scene.traverse(o=>{if(o.userData?.ghostOpacity!==undefined&&o.userData.ghostOpacity<0.98)out.push(+o.userData.ghostOpacity.toFixed(2))});return JSON.stringify(out)})()`));
await ev("document.getElementById('btn-cam').click()"); await sleep(4000); await shot('03-chase-4lane-fade');
console.log('console issues', issues.length, JSON.stringify(issues));
ws.close(); chrome.kill(); preview?.kill();
