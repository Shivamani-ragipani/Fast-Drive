// Procedural world dressing: layered ridges, varied trees, city, desert.
// All original, canvas-textured, merged by the caller for draw-call budget.
import * as THREE from 'three';
import { stdMat } from './vehicles.js';

const greens = [0x1e6b34, 0x277a3c, 0x175c2c, 0x2f8a44, 0x3d9950];
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

export function noiseTexture(base = '#ffffff', flecks = ['rgba(0,0,0,.14)', 'rgba(255,255,255,.10)'], n = 3200, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); x.fillStyle = base; x.fillRect(0, 0, size, size);
  let seed = 1234567; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < n; i++) {
    x.fillStyle = flecks[i % flecks.length];
    const r = 1 + rnd() * 3.2;
    x.beginPath(); x.arc(rnd() * size, rnd() * size, r, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function cloudTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  let seed = 98765; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 26; i++) {
    const cx = 40 + rnd() * 176, cy = 52 + rnd() * 34, r = 16 + rnd() * 30;
    const g = x.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(0.65, 'rgba(255,255,255,.38)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,244,200,1)'); g.addColorStop(0.25, 'rgba(255,220,140,.55)'); g.addColorStop(1, 'rgba(255,200,110,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function buildingTexture(rng, litRatio) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#232c47'; x.fillRect(0, 0, 128, 256);
  for (let row = 0; row < 16; row++) for (let col = 0; col < 6; col++) {
    const lit = rng() < litRatio;
    x.fillStyle = lit ? (rng() > 0.3 ? '#ffd98a' : '#a8dcff') : '#151d33';
    x.fillRect(10 + col * 19, 12 + row * 15, 12, 9);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const buildingMats = [];
function buildingMat(rng) {
  if (buildingMats.length < 4) {
    const tex = buildingTexture(rng, 0.55);
    buildingMats.push(new THREE.MeshStandardMaterial({
      map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.85, roughness: 0.85,
    }));
  }
  return pick(rng, buildingMats);
}

export function pine(rng, snowy = false) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.7, 7), stdMat(0x5d4128, 0.95));
  trunk.position.y = 0.85; g.add(trunk);
  const base = pick(rng, greens);
  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const r = 1.85 - i * 0.38, h = 2.0 - i * 0.22;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9),
      stdMat(snowy && i >= 2 ? 0xdcecf5 : base, 0.92));
    cone.position.set((rng() - 0.5) * 0.22, 1.9 + i * 1.02, (rng() - 0.5) * 0.22);
    cone.rotation.y = rng() * Math.PI;
    g.add(cone);
  }
  g.scale.setScalar(0.95 + rng() * 1.05);
  return g;
}

export function leafTree(rng) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 2.4, 7), stdMat(0x6b4a2b, 0.95));
  trunk.position.y = 1.2; trunk.rotation.z = (rng() - 0.5) * 0.14; g.add(trunk);
  const blobs = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < blobs; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05 + rng() * 0.75, 1),
      stdMat(pick(rng, greens), 0.92));
    s.position.set((rng() - 0.5) * 1.9, 3.0 + rng() * 1.5, (rng() - 0.5) * 1.9);
    s.scale.y = 0.82;
    g.add(s);
  }
  g.scale.setScalar(0.9 + rng() * 0.9);
  return g;
}

// Jagged ridge: displaced cone with flat shading + optional snow cap.
// Reads as a mountain range in fog, not a party hat.
export function mountain(rng, snowy = true, skirtColor = 0x2f5c2e) {
  const g = new THREE.Group();
  const R = 20 + rng() * 24, H = 24 + rng() * 30;
  const geo = new THREE.ConeGeometry(R, H, 11, 5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > -H / 2 + 0.5 && y < H / 2 - 0.5) {
      pos.setX(i, pos.getX(i) * (0.82 + rng() * 0.42));
      pos.setZ(i, pos.getZ(i) * (0.82 + rng() * 0.42));
      pos.setY(i, y + (rng() - 0.5) * H * 0.10);
    }
  }
  geo.computeVertexNormals();
  const rock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: pick(rng, [0x66727e, 0x5a6874, 0x707a84, 0x62705e]), roughness: 1, flatShading: true,
  }));
  rock.position.y = H / 2 - 1.5;
  g.add(rock);
  if (snowy) {
    const capH = H * 0.25;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(R * 0.27, capH, 11),
      new THREE.MeshStandardMaterial({ color: 0xf4f9fc, roughness: 0.85, flatShading: true }));
    cap.position.y = H - capH / 2 - 1.4;
    g.add(cap);
  }
  // forested skirt
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(R * 1.12, H * 0.34, 11),
    new THREE.MeshStandardMaterial({ color: skirtColor, roughness: 1, flatShading: true }));
  skirt.position.y = H * 0.15 - 1.5;
  g.add(skirt);
  return g;
}

function dune(rng) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(9 + rng() * 12, 14, 8),
    stdMat(pick(rng, [0xe3ac62, 0xd99e52, 0xeab877]), 1));
  m.scale.set(1.5, 0.30 + rng() * 0.14, 1);
  m.position.y = -1.2;
  const g = new THREE.Group(); g.add(m); return g;
}

function cactus(rng) {
  const g = new THREE.Group();
  const green = stdMat(0x2e7d4f, 0.85);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 2.9, 9), green);
  trunk.position.y = 1.45; g.add(trunk);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 9, 7), green);
  cap.position.y = 2.9; g.add(cap);
  for (const s of [-1, 1]) {
    if (rng() < 0.25) continue;
    const armH = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.75, 8), green);
    armH.rotation.z = Math.PI / 2; armH.position.set(s * 0.55, 1.75 + rng() * 0.4, 0); g.add(armH);
    const armV = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 1.05, 8), green);
    armV.position.set(s * 0.9, armH.position.y + 0.5, 0); g.add(armV);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 7), green);
    tip.position.set(s * 0.9, armH.position.y + 1.02, 0); g.add(tip);
  }
  g.scale.setScalar(0.85 + rng() * 0.7);
  return g;
}

function rock(rng, tint = 0x8a7a68) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7 + rng() * 1.5, 0),
    new THREE.MeshStandardMaterial({ color: tint, roughness: 1, flatShading: true }));
  m.position.y = 0.45; m.rotation.set(rng() * 3, rng() * 3, rng() * 3);
  m.scale.y = 0.72;
  const g = new THREE.Group(); g.add(m); return g;
}

function grassTufts(rng, tint = 0x4c9a45) {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55 + rng() * 0.4, 5), stdMat(tint, 0.95));
    blade.position.set((rng() - 0.5) * 2.4, 0.3, (rng() - 0.5) * 2.4);
    blade.rotation.z = (rng() - 0.5) * 0.5;
    g.add(blade);
  }
  return g;
}

function streetlight(rng) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.2, 8), stdMat(0x39404c, 0.55, 0.5));
  pole.position.y = 3.1; g.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 0.1), stdMat(0x39404c, 0.55, 0.5));
  arm.position.set(-0.9, 6.15, 0); g.add(arm);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
  lamp.position.set(-1.8, 6.05, 0); g.add(lamp);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3.4, 18),
    new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.13, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(-1.8, 0.04, 0); g.add(pool);
  void rng;
  return g;
}

export function makeProp(kind, rng, far = false) {
  const g = new THREE.Group();
  const r = rng();
  if (kind === 'city') {
    if (!far && r < 0.30) { g.add(streetlight(rng)); return g; }
    const w = 8 + rng() * 7, h = (far ? 22 : 13) + rng() * (far ? 34 : 24), d = 8 + rng() * 5;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), buildingMat(rng));
    tower.position.y = h / 2; g.add(tower);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 1.1, d * 0.5), stdMat(0x1a2138, 0.9));
    roof.position.y = h + 0.55; g.add(roof);
    if (rng() < 0.5) { // rooftop beacon
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3344 }));
      beacon.position.y = h + 1.5; g.add(beacon);
    }
  } else if (kind === 'desert') {
    if (far) { const m = r < 0.7 ? dune(rng) : mountain(rng, false, 0x9a6a3e); m.scale.setScalar(0.55); g.add(m); }
    else if (r < 0.42) g.add(cactus(rng));
    else if (r < 0.62) g.add(rock(rng, 0xb06a3b));
    else if (r < 0.78) { // telegraph pole
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 7, 7), stdMat(0x6b4a2b, 0.95));
      pole.position.y = 3.5; g.add(pole);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.14), stdMat(0x6b4a2b, 0.95));
      cross.position.y = 6.5; g.add(cross);
    } else if (r < 0.90) { // water tower
      for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 7.4, 6), stdMat(0x8a8f98, 0.6, 0.5));
        leg.position.set(lx, 3.7, lz); g.add(leg);
      }
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 2.4, 14), stdMat(0xc8ccd4, 0.55, 0.4));
      tank.position.y = 8.5; g.add(tank);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.0, 1.0, 14), stdMat(0x9aa2ae, 0.6, 0.4));
      cap.position.y = 10.2; g.add(cap);
    } else g.add(grassTufts(rng, 0xb59a55));
  } else if (kind === 'mountain') {
    if (far) g.add(mountain(rng, true));
    else if (r < 0.55) g.add(pine(rng));
    else if (r < 0.75) g.add(rock(rng, 0x7d848e));
    else g.add(grassTufts(rng));
  } else if (kind === 'hills') {
    if (far) {
      const mound = new THREE.Mesh(new THREE.SphereGeometry(14 + rng() * 16, 14, 9),
        stdMat(pick(rng, [0x57a84e, 0x4c9a45, 0x63b85c]), 1));
      mound.scale.y = 0.30; mound.position.y = -1.6; g.add(mound);
    } else if (r < 0.45) g.add(leafTree(rng));
    else if (r < 0.68) g.add(pine(rng));
    else if (r < 0.86) g.add(grassTufts(rng));
    else g.add(rock(rng));
  } else { // forest / snow
    const snowy = kind === 'snow';
    if (far && r < 0.4) { const m = mountain(rng, true); m.scale.setScalar(0.78); g.add(m); }
    else {
      g.add(pine(rng, snowy));
      const extra = kind === 'forest' ? 3 : 2;
      for (let i = 0; i < extra; i++) {
        if (rng() < 0.8) {
          const p2 = pine(rng, snowy);
          p2.position.set((rng() - 0.5) * 7, 0, (rng() - 0.5) * 7);
          g.add(p2);
        }
      }
      if (!snowy && rng() < 0.5) g.add(grassTufts(rng, 0x3d8a3a));
      if (snowy && rng() < 0.5) g.add(rock(rng, 0xdfe9f2));
    }
  }
  return g;
}

export function makeSign(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0e4d2e'; ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 7; ctx.strokeRect(7, 7, 242, 114);
  ctx.fillStyle = '#fff'; ctx.font = '900 54px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(text, 128, 84);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 7), stdMat(0x9aa2ae, 0.5, 0.6));
    post.position.set(s * 1.0, 1.7, 0); g.add(post);
  }
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.45, 0.08),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  board.position.y = 3.2; board.rotation.y = Math.PI; g.add(board);
  return g;
}
