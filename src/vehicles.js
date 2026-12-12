// Original procedural vehicles: extruded coupe profiles, clearcoat paint,
// detailed wheels/lights. No brand badges, logos or copied geometry.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from './config.js';

const matCache = new Map();
export const stdMat = (c, rough = 0.72, metal = 0.08) => {
  const k = `${c}|${rough}|${metal}`;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }));
  return matCache.get(k);
};
export const glassMat = new THREE.MeshStandardMaterial({ color: 0x0d1b2a, roughness: 0.10, metalness: 0.45, envMapIntensity: 1.5 });
const blackTrim = stdMat(0x111318, 0.55, 0.25);
const chrome = stdMat(0xd9e1ea, 0.18, 0.95);
const tyreMat = stdMat(0x0c0c0e, 0.96, 0);
const rimMat = stdMat(0xc7ced8, 0.24, 0.92);
const discMat = stdMat(0x9aa3ae, 0.35, 0.9);
const carbonMat = stdMat(0x171a20, 0.38, 0.55);
const caliperMat = stdMat(0xd8232a, 0.4, 0.3);

export function paintMaterial(color, premium = false) {
  // Keep paint saturated: ACES + studio/sun light already lifts it, so only a
  // whisper of darkening (0.80 made the garage hero look pale and washed out).
  const c = new THREE.Color(color).multiplyScalar(premium ? 0.90 : 0.86);
  if (premium) c.offsetHSL(0, 0.14, -0.07); // saturated, not pastel, under studio key
  // Clearcoat physical paint only for the hero car; traffic/rivals use standard
  // material (near-identical at distance, far cheaper on phone GPUs).
  if (!premium) return new THREE.MeshStandardMaterial({ color: c, roughness: 0.34, metalness: 0.28, envMapIntensity: 0.85 });
  return new THREE.MeshPhysicalMaterial({
    color: c, roughness: 0.27, metalness: 0.10, clearcoat: 1.0, clearcoatRoughness: 0.12,
    envMapIntensity: 1.15,
  });
}

const blobTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.7, 'rgba(0,0,0,.30)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
export function blobShadow(w, l) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.03; m.renderOrder = 1; return m;
}

function mergeStatic(root, exclude = () => false) {
  root.updateMatrixWorld(true);
  const byMat = new Map(), remove = [];
  root.traverse((o) => {
    if (!o.isMesh || exclude(o)) return;
    let geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (geo.index) geo = geo.toNonIndexed(); // extrude is non-indexed; merge needs uniform
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo); remove.push(o);
  });
  for (const o of remove) o.parent?.remove(o);
  for (const [material, geos] of byMat) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (merged) root.add(new THREE.Mesh(merged, material));
  }
  return root;
}

const _geoCache = new Map();
const cachedGeo = (key, make) => { if (!_geoCache.has(key)) _geoCache.set(key, make()); return _geoCache.get(key); };
const rbox = (w, h, d, r, material, x = 0, y = 0, z = 0) => {
  const rr = Math.min(r, Math.min(w, h, d) / 2.01);
  const m = new THREE.Mesh(cachedGeo(`r${w}|${h}|${d}|${rr}`, () => new RoundedBoxGeometry(w, h, d, 2, rr)), material);
  m.position.set(x, y, z); return m;
};
const box = (w, h, d, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(cachedGeo(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d)), material);
  m.position.set(x, y, z); return m;
};

// Side profile (x = +front .. -rear, y = height) extruded across the width.
// Bevelled extrusion gives sculpted shoulders instead of a slab-sided box.
function profileMesh(points, width, material, bevel = 0.07) {
  // ExtrudeGeometry wants CCW winding; our profiles are authored CW.
  let area = 0;
  for (let i = 0; i < points.length; i++) { const [x, y] = points[i], [nx, ny] = points[(i + 1) % points.length]; area += x * ny - nx * y; }
  if (area < 0) points = [...points].reverse();
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i], [px, py] = points[i - 1];
    s.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
  }
  s.closePath();
  const depth = Math.max(0.1, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.75,
    bevelSegments: 2, curveSegments: 6, steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2); // shape +x (front) -> world -z, extrusion -> world x
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

function buildWheel(radius = 0.38, width = 0.30) {
  const pivot = new THREE.Group();          // steering pivot (front)
  const wheel = new THREE.Group();          // spins on x
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(radius - width * 0.36, width * 0.38, 8, 18), tyreMat);
  tyre.rotation.y = Math.PI / 2; wheel.add(tyre);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width * 0.92, 14), rimMat);
  barrel.rotation.z = Math.PI / 2; wheel.add(barrel);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, width * 1.0, 12), discMat);
  disc.rotation.z = Math.PI / 2; wheel.add(disc);
  for (let i = 0; i < 5; i++) { // split-5 spokes
    for (const off of [-0.16, 0.16]) {
      const spoke = box(width * 1.04, radius * 0.62, radius * 0.13, rimMat, 0, radius * 0.34, 0);
      const holder = new THREE.Group();
      holder.rotation.x = (i / 5) * Math.PI * 2 + off;
      holder.add(spoke); wheel.add(holder);
    }
  }
  // Caliper is FIXED to the hub carrier (pivot), never spins with the wheel.
  // V1.5: it was inside the spin group and orbited every revolution = shake.
  const caliper = box(width * 1.06, radius * 0.34, radius * 0.2, caliperMat, 0, radius * 0.28, -radius * 0.3);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width * 1.08, 12), blackTrim);
  cap.rotation.z = Math.PI / 2; wheel.add(cap);
  mergeStatic(wheel); // ~18 meshes -> ~5 per wheel (draw-call budget)
  wheel.userData.radius = radius;
  pivot.add(wheel);
  pivot.add(caliper);
  // Blurred-rim disc crossfaded in at speed (anti wagon-wheel aliasing)
  const blur = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.68, 24),
    new THREE.MeshBasicMaterial({ color: 0x9aa3ae, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  blur.rotation.y = Math.PI / 2; blur.position.x = width * 0.53; blur.visible = false;
  pivot.add(blur);
  pivot.userData.wheel = wheel;
  pivot.userData.blur = blur;
  return pivot;
}

function addWheels(g, body, positions, radius = 0.38, width = 0.30) {
  g.userData.wheels = []; g.userData.frontPivots = []; g.userData.wheelBlur = [];
  for (const [x, z, front] of positions) {
    // dark arch liner behind the wheel sells the cut-out
    const arch = new THREE.Mesh(new THREE.CircleGeometry(radius + 0.09, 20), stdMat(0x07080a, 1, 0));
    arch.position.set(Math.sign(x) * (Math.abs(x) + width * 0.28), radius, z);
    arch.rotation.y = Math.sign(x) * Math.PI / 2;
    body.add(arch);
    const pivot = buildWheel(radius, width);
    pivot.position.set(x, radius, z);
    body.add(pivot);
    g.userData.wheels.push(pivot.userData.wheel);
    g.userData.wheelBlur.push(pivot.userData.blur);
    pivot.name = `steer_${front ? 'F' : 'R'}${x < 0 ? 'L' : 'R'}`;
    pivot.userData.wheel.name = `wheel_${front ? 'F' : 'R'}${x < 0 ? 'L' : 'R'}`;
    if (front) g.userData.frontPivots.push(pivot);
  }
}

const PROFILES = {
  // Original GT-coupe silhouette: long hood, fastback, wide rear haunches.
  coupe: {
    W: 1.94,
    lower: [[2.30, .40], [2.36, .56], [2.22, .70], [1.72, .80], [0.85, .86], [-0.35, .90], [-1.55, .97], [-2.18, .99], [-2.34, .88], [-2.36, .58], [-2.30, .40], [-1.80, .31], [1.80, .31]],
    glass: [[1.02, .86], [0.52, 1.20], [-0.18, 1.33], [-0.95, 1.30], [-1.62, 1.02], [-1.80, .90], [-0.6, .88], [0.5, .87]],
    roof: [[0.50, 1.24], [-0.18, 1.36], [-0.92, 1.33], [-1.28, 1.18], [-0.9, 1.24], [-0.15, 1.27], [0.42, 1.17]],
    spoiler: true, stripe: false,
  },
  sport: {
    W: 1.92,
    lower: [[2.30, .42], [2.34, .60], [2.16, .74], [1.60, .84], [0.70, .89], [-0.50, .93], [-1.70, .98], [-2.24, .96], [-2.34, .82], [-2.34, .55], [-2.26, .40], [-1.80, .32], [1.80, .32]],
    glass: [[0.98, .88], [0.46, 1.24], [-0.28, 1.38], [-1.02, 1.34], [-1.66, 1.04], [-1.82, .92], [-0.6, .90], [0.5, .89]],
    roof: [[0.44, 1.28], [-0.28, 1.41], [-0.98, 1.37], [-1.34, 1.20], [-0.95, 1.28], [-0.25, 1.32], [0.36, 1.21]],
    spoiler: true, stripe: true,
  },
  hatch: {
    W: 1.86,
    lower: [[2.24, .42], [2.30, .62], [2.10, .78], [1.45, .88], [0.55, .94], [-0.80, .97], [-1.95, .99], [-2.28, .92], [-2.32, .58], [-2.24, .40], [-1.78, .32], [1.78, .32]],
    glass: [[0.92, .92], [0.38, 1.34], [-0.45, 1.48], [-1.45, 1.44], [-2.02, 1.10], [-2.08, .94], [-0.8, .95], [0.45, .93]],
    roof: [[0.36, 1.38], [-0.45, 1.51], [-1.42, 1.47], [-1.80, 1.28], [-1.35, 1.38], [-0.42, 1.42], [0.28, 1.31]],
    spoiler: false, stripe: false,
  },
  suv: {
    W: 2.0,
    lower: [[2.28, .44], [2.34, .72], [2.18, .96], [1.55, 1.04], [0.55, 1.08], [-1.0, 1.10], [-2.05, 1.08], [-2.32, .96], [-2.34, .58], [-2.26, .42], [-1.80, .34], [1.80, .34]],
    glass: [[1.02, 1.06], [0.48, 1.52], [-0.35, 1.62], [-1.55, 1.60], [-2.08, 1.30], [-2.12, 1.08], [-0.8, 1.09], [0.55, 1.07]],
    roof: [[0.46, 1.56], [-0.35, 1.65], [-1.52, 1.63], [-1.92, 1.42], [-1.45, 1.54], [-0.32, 1.56], [0.38, 1.49]],
    spoiler: false, stripe: false,
  },
  sedan: {
    W: 1.9,
    lower: [[2.30, .42], [2.34, .60], [2.14, .76], [1.50, .86], [0.60, .91], [-0.70, .95], [-1.85, .98], [-2.28, .94], [-2.34, .76], [-2.32, .54], [-2.24, .40], [-1.80, .32], [1.80, .32]],
    glass: [[0.96, .90], [0.42, 1.28], [-0.38, 1.40], [-1.18, 1.36], [-1.80, 1.06], [-1.88, .94], [-0.7, .92], [0.5, .91]],
    roof: [[0.40, 1.32], [-0.38, 1.43], [-1.14, 1.39], [-1.50, 1.22], [-1.08, 1.30], [-0.35, 1.34], [0.32, 1.25]],
    spoiler: false, stripe: false,
  },
  // ---- V1.3 hero cars: original geometry, inspired silhouettes only ----
  essenza: { // track hypercar: low wedge, huge wing, roof scoop/fin, Y-DRL
    W: 2.06, hero: 'essenza', wheelR: 0.39,
    lower: [[2.38,.34],[2.44,.50],[2.30,.64],[1.85,.72],[0.95,.78],[-0.30,.84],[-1.55,.92],[-2.28,.94],[-2.42,.80],[-2.42,.48],[-2.34,.34],[-1.85,.27],[1.85,.27]],
    glass: [[1.00,.78],[0.55,1.10],[-0.10,1.20],[-0.82,1.16],[-1.48,.92],[-1.62,.82],[-0.5,.80],[0.5,.79]],
    roof: [[0.52,1.13],[-0.10,1.23],[-0.80,1.19],[-1.12,1.05],[-0.75,1.12],[-0.08,1.16],[0.44,1.06]],
    spoiler: false, stripe: false,
  },
  koenigsegg: { // teardrop canopy, wraparound glass, side intakes, top wing
    W: 2.02, hero: 'koenigsegg', wheelR: 0.40,
    lower: [[2.36,.36],[2.42,.54],[2.26,.70],[1.70,.80],[0.80,.86],[-0.45,.90],[-1.65,.94],[-2.30,.92],[-2.40,.76],[-2.38,.50],[-2.30,.36],[-1.82,.29],[1.82,.29]],
    glass: [[1.18,.84],[0.72,1.18],[0.05,1.32],[-0.75,1.28],[-1.55,1.00],[-1.78,.88],[-0.6,.86],[0.65,.85]],
    roof: [[0.68,1.21],[0.05,1.35],[-0.72,1.31],[-1.18,1.14],[-0.68,1.24],[0.03,1.28],[0.58,1.15]],
    spoiler: false, stripe: false,
  },
  peugeot: { // monolithic ultra-low, floating glass roof, claw lights, huge wheels
    W: 2.08, hero: 'peugeot', wheelR: 0.45,
    lower: [[2.40,.32],[2.46,.48],[2.34,.60],[1.90,.68],[0.95,.74],[-0.35,.80],[-1.60,.86],[-2.32,.88],[-2.44,.74],[-2.44,.44],[-2.36,.32],[-1.88,.26],[1.88,.26]],
    glass: [[1.05,.74],[0.60,1.04],[-0.05,1.14],[-0.85,1.10],[-1.55,.86],[-1.68,.78],[-0.5,.76],[0.55,.75]],
    roof: [[0.56,1.07],[-0.05,1.17],[-0.82,1.13],[-1.20,1.00],[-0.78,1.07],[-0.03,1.11],[0.48,1.01]],
    spoiler: false, stripe: false, glassRoof: true,
  },
};


// Distinctive original aero/light signatures per hero car (no badges/logos).
function addHeroDetails(body, hero, W, paint, brakeMat, headMat) {
  if (!hero) return;
  const red = new THREE.MeshStandardMaterial({ color: 0x7a0d12, emissive: 0xff2038, emissiveIntensity: 1.6, roughness: 0.3 });
  if (hero === 'essenza') {
    // Huge swan-neck rear wing + endplates
    for (const s of [-1, 1]) { const leg = box(0.07, 0.52, 0.16, carbonMat, s * 0.55, 1.16, 2.02); leg.rotation.x = 0.38; body.add(leg); }
    const wing = rbox(W + 0.10, 0.055, 0.52, 0.025, carbonMat, 0, 1.44, 2.22); wing.rotation.x = -0.16; body.add(wing);
    const flap = rbox(W - 0.05, 0.04, 0.30, 0.02, carbonMat, 0, 1.36, 2.34); flap.rotation.x = -0.30; body.add(flap);
    for (const s of [-1, 1]) body.add(box(0.04, 0.34, 0.58, carbonMat, s * (W / 2 + 0.02), 1.36, 2.22));
    // Roof scoop + central shark fin to the wing
    body.add(rbox(0.44, 0.20, 0.62, 0.08, carbonMat, 0, 1.28, -0.18));
    body.add(rbox(0.34, 0.10, 0.10, 0.04, blackTrim, 0, 1.30, -0.50));
    const fin = box(0.035, 0.34, 1.55, carbonMat, 0, 1.24, 1.05); fin.rotation.x = -0.06; body.add(fin);
    // Y-shaped DRLs
    for (const s of [-1, 1]) {
      const stem = box(0.05, 0.30, 0.04, headMat, s * (W / 2 - 0.30), 0.62, -2.38); stem.rotation.z = s * 0.25; body.add(stem);
      const armA = box(0.34, 0.05, 0.04, headMat, s * (W / 2 - 0.42), 0.76, -2.36); armA.rotation.z = s * -0.42; body.add(armA);
      const armB = box(0.30, 0.05, 0.04, headMat, s * (W / 2 - 0.20), 0.75, -2.37); armB.rotation.z = s * 0.55; body.add(armB);
      // exposed carbon side blade + front canards
      const blade = box(0.04, 0.34, 1.15, carbonMat, s * (W / 2 + 0.01), 0.52, 0.72); blade.rotation.x = 0.10; body.add(blade);
      const canard = box(0.30, 0.035, 0.22, carbonMat, s * (W / 2 - 0.05), 0.44, -2.34); canard.rotation.z = s * 0.28; body.add(canard);
    }
    // Centre triple exhaust + aggressive diffuser fins
    for (const dx of [-0.16, 0, 0.16]) {
      const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.20, 14), chrome);
      ex.rotation.x = Math.PI / 2; ex.position.set(dx, 0.62, 2.44); body.add(ex);
    }
    for (let i = 0; i < 7; i++) body.add(box(0.035, 0.24, 0.34, carbonMat, -0.75 + i * 0.25, 0.30, 2.36));
    const stripe = box(0.30, 0.025, 3.4, carbonMat, 0, 0.84, -0.75); stripe.rotation.x = 0.035; body.add(stripe);
  } else if (hero === 'koenigsegg') {
    // Top-mounted rear wing on central pylons
    for (const s of [-1, 1]) { const leg = box(0.06, 0.42, 0.14, carbonMat, s * 0.28, 1.14, 2.05); leg.rotation.x = 0.22; body.add(leg); }
    const wing = rbox(W - 0.02, 0.05, 0.44, 0.025, carbonMat, 0, 1.38, 2.20); wing.rotation.x = -0.13; body.add(wing);
    for (const s of [-1, 1]) body.add(box(0.035, 0.24, 0.48, carbonMat, s * (W / 2 - 0.03), 1.32, 2.20));
    // Huge side intakes behind doors + dihedral door shut lines
    for (const s of [-1, 1]) {
      const intake = rbox(0.06, 0.42, 0.95, 0.05, blackTrim, s * (W / 2 + 0.005), 0.62, 0.92); intake.rotation.x = -0.08; body.add(intake);
      body.add(box(0.03, 0.06, 0.85, paint, s * (W / 2 + 0.03), 0.86, 0.92));
      const door = box(0.02, 0.52, 0.035, blackTrim, s * (W / 2 + 0.015), 0.62, -0.55); door.rotation.x = 0.30; body.add(door);
      // slim wraparound headlight blade
      const blade = box(0.52, 0.055, 0.04, headMat, s * (W / 2 - 0.36), 0.74, -2.34); blade.rotation.y = s * -0.22; blade.rotation.z = s * 0.08; body.add(blade);
      body.add(rbox(0.40, 0.24, 0.10, 0.05, carbonMat, s * (W / 2 - 0.30), 0.42, -2.32));
    }
    // Central spine stripe + roof intake + single centre exhaust
    const spine = box(0.16, 0.025, 3.6, carbonMat, 0, 0.92, -0.55); spine.rotation.x = 0.03; body.add(spine);
    body.add(rbox(0.36, 0.12, 0.55, 0.06, carbonMat, 0, 1.36, 0.42));
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.10, 0.20, 16), chrome);
    ex.rotation.x = Math.PI / 2; ex.position.set(0, 0.52, 2.42); body.add(ex);
    for (let i = 0; i < 5; i++) body.add(box(0.04, 0.18, 0.30, carbonMat, -0.55 + i * 0.275, 0.30, 2.34));
  } else if (hero === 'peugeot') {
    // Claw taillights: three diagonal slashes per side (signature, no badge)
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const claw = box(0.075, 0.42, 0.06, red, s * (W / 2 - 0.20 - i * 0.19), 0.66, 2.46);
      claw.rotation.z = s * 0.38; body.add(claw);
      const fang = box(0.045, 0.30, 0.04, headMat, s * (W / 2 - 0.20 - i * 0.15), 0.60, -2.42);
      fang.rotation.z = s * -0.34; body.add(fang);
    }
    // Red grille slats across the nose
    for (let i = 0; i < 9; i++) body.add(box(0.045, 0.26, 0.04, red, -0.64 + i * 0.16, 0.48, -2.43));
    body.add(rbox(W - 0.36, 0.34, 0.06, 0.04, blackTrim, 0, 0.48, -2.40));
    // Floating glass roof pillars + monolithic side panel + deep diffuser
    for (const s of [-1, 1]) {
      body.add(box(0.05, 0.34, 0.07, carbonMat, s * (W / 2 - 0.28), 0.96, -0.78));
      body.add(box(0.05, 0.30, 0.07, carbonMat, s * (W / 2 - 0.28), 0.94, 1.05));
      const panel = box(0.03, 0.30, 1.9, carbonMat, s * (W / 2 + 0.008), 0.46, 0.15); body.add(panel);
      body.add(box(0.025, 0.035, 1.9, red, s * (W / 2 + 0.02), 0.64, 0.15));
    }
    const lip = rbox(W - 0.18, 0.05, 0.34, 0.02, carbonMat, 0, 0.94, 2.30); lip.rotation.x = -0.18; body.add(lip);
    for (let i = 0; i < 7; i++) body.add(box(0.04, 0.26, 0.38, carbonMat, -0.78 + i * 0.26, 0.28, 2.36));
  }
}

function buildCar(color, model, premium = false) {
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const paint = paintMaterial(color, premium);
  const P = PROFILES[model] || PROFILES.essenza;
  const W = P.W;
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x5c0a0a, emissive: 0xff1e28, emissiveIntensity: 0.9, roughness: 0.25 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0xcfe9ff, emissiveIntensity: 1.5, roughness: 0.15 });
  g.userData.brakeMat = brakeMat; g.userData.headMat = headMat; g.userData.paintMats = [paint];

  body.add(profileMesh(P.lower, W, paint, 0.09));
  body.add(profileMesh(P.glass, W - 0.30, glassMat, 0.06));
  body.add(profileMesh(P.roof, W - 0.36, P.glassRoof ? glassMat : paint, 0.035));
  // A/C pillars + beltline chrome
  for (const s of [-1, 1]) {
    const a = box(0.055, 0.62, 0.09, paint, s * (W / 2 - 0.17), 1.08, -0.72); a.rotation.x = 0.62; body.add(a);
    const c = box(0.055, 0.55, 0.12, paint, s * (W / 2 - 0.17), 1.10, 1.38); c.rotation.x = -0.55; body.add(c);
    body.add(box(0.025, 0.035, 2.5, chrome, s * (W / 2 + 0.012), 0.90, 0.35));       // beltline
    body.add(box(0.02, 0.46, 0.035, blackTrim, s * (W / 2 + 0.015), 0.62, 0.62));    // door shut line
    body.add(box(0.025, 0.045, 0.30, chrome, s * (W / 2 + 0.02), 0.82, 0.38));       // handle
    body.add(box(0.05, 0.16, 3.1, blackTrim, s * (W / 2 - 0.02), 0.34, 0));          // side skirt
    // mirror: stalk + painted housing + glass
    body.add(box(0.16, 0.04, 0.05, blackTrim, s * (W / 2 + 0.05), 0.98, -0.78));
    body.add(rbox(0.10, 0.15, 0.26, 0.04, paint, s * (W / 2 + 0.15), 1.02, -0.78));
    body.add(box(0.02, 0.11, 0.21, glassMat, s * (W / 2 + 0.20), 1.02, -0.78));
  }
  // Hood creases + optional stripe
  for (const s of [-1, 1]) {
    const crease = box(0.035, 0.02, 1.35, blackTrim, s * 0.52, 0.865, -1.55);
    crease.rotation.x = 0.055; body.add(crease);
  }
  if (P.stripe) {
    const stripe = box(0.34, 0.025, 2.6, blackTrim, 0, 0.90, -0.95); stripe.rotation.x = 0.03; body.add(stripe);
  }
  // Front face: grille, intake, DRL headlights, splitter
  body.add(rbox(W - 0.55, 0.30, 0.12, 0.06, blackTrim, 0, 0.55, -2.30));
  for (let i = 0; i < 5; i++) body.add(box(W - 0.72, 0.028, 0.03, chrome, 0, 0.45 + i * 0.055, -2.365));
  body.add(rbox(W - 0.30, 0.16, 0.34, 0.05, blackTrim, 0, 0.30, -2.22)); // splitter
  for (const s of [-1, 1]) {
    const housing = rbox(0.52, 0.17, 0.14, 0.06, blackTrim, s * (W / 2 - 0.34), 0.72, -2.24);
    housing.rotation.y = s * -0.18; body.add(housing);
    const drl = box(0.46, 0.05, 0.04, headMat, s * (W / 2 - 0.34), 0.76, -2.315);
    drl.rotation.y = s * -0.18; drl.rotation.z = s * 0.10; body.add(drl);
    for (let i = 0; i < 3; i++) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 12), headMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(s * (W / 2 - 0.34) + (i - 1) * 0.13, 0.66, -2.32); body.add(lamp);
    }
    body.add(rbox(0.34, 0.20, 0.10, 0.04, blackTrim, s * (W / 2 - 0.28), 0.42, -2.30)); // corner intake
  }
  // Rear: full-width light bar, plate, diffuser, exhausts
  body.add(rbox(W - 0.34, 0.13, 0.09, 0.05, brakeMat, 0, 0.82, 2.32));
  body.add(rbox(0.52, 0.15, 0.04, 0.02, stdMat(0xf4f6f8, 0.5, 0.1), 0, 0.60, 2.34));
  body.add(rbox(W - 0.24, 0.22, 0.30, 0.05, blackTrim, 0, 0.32, 2.24));
  for (let i = 0; i < 5; i++) body.add(box(0.04, 0.16, 0.22, stdMat(0x23262e, 0.6, 0.3), -0.6 + i * 0.3, 0.30, 2.36));
  for (const s of [-1, 1]) for (const off of [0, 0.17]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.18, 14), chrome);
    ex.rotation.x = Math.PI / 2; ex.position.set(s * (W / 2 - 0.34) + off * s, 0.36, 2.38); body.add(ex);
  }
  if (P.spoiler) {
    for (const s of [-1, 1]) { const leg = box(0.07, 0.30, 0.20, blackTrim, s * 0.62, 1.08, 2.08); leg.rotation.x = -0.25; body.add(leg); }
    const wing = rbox(W - 0.12, 0.06, 0.42, 0.03, blackTrim, 0, 1.24, 2.14); wing.rotation.x = -0.10; body.add(wing);
    for (const s of [-1, 1]) body.add(box(0.04, 0.20, 0.44, blackTrim, s * (W / 2 - 0.08), 1.22, 2.14));
  }
  addHeroDetails(body, P.hero, W, paint, brakeMat, headMat);
  addWheels(g, body, [[-0.88, -1.50, 1], [0.88, -1.50, 1], [-0.88, 1.50, 0], [0.88, 1.50, 0]], P.wheelR || (model === 'suv' ? 0.42 : 0.38), P.hero === 'peugeot' ? 0.36 : 0.32);
  g.add(blobShadow(W + 0.9, 5.5));
  g.userData.body = body;
  const wheelSet = new Set();
  body.traverse((o) => { if (o.name?.startsWith('steer_')) wheelSet.add(o); });
  mergeStatic(body, (o) => { let n = o; while (n) { if (wheelSet.has(n)) return true; n = n.parent; } return false; });
  return g;
}

function buildTruck(color) {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  const paint = paintMaterial(color);
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x5c0a0a, emissive: 0xff1e28, emissiveIntensity: 0.9, roughness: 0.3 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0xcfe9ff, emissiveIntensity: 1.3, roughness: 0.2 });
  g.userData.brakeMat = brakeMat; g.userData.headMat = headMat; g.userData.paintMats = [paint];
  body.add(rbox(2.42, 1.9, 2.1, 0.16, paint, 0, 1.42, -3.1));                       // cab
  const shield = rbox(2.14, 0.92, 0.10, 0.05, glassMat, 0, 1.86, -4.12); shield.rotation.x = -0.07; body.add(shield);
  body.add(rbox(1.7, 0.42, 0.10, 0.05, blackTrim, 0, 0.92, -4.16));                  // grille
  for (let i = 0; i < 4; i++) body.add(box(1.55, 0.04, 0.03, chrome, 0, 0.79 + i * 0.09, -4.22));
  body.add(rbox(2.48, 0.36, 0.26, 0.08, stdMat(0x2a2e36, 0.6, 0.4), 0, 0.42, -4.16));
  for (const s of [-1, 1]) {
    body.add(rbox(0.44, 0.20, 0.08, 0.05, headMat, s * 0.88, 1.06, -4.17));
    body.add(box(0.05, 0.55, 0.05, blackTrim, s * 1.30, 1.95, -3.85));
    body.add(rbox(0.09, 0.42, 0.22, 0.04, blackTrim, s * 1.34, 1.78, -3.85));         // mirrors
    body.add(box(0.03, 0.05, 1.1, chrome, s * 1.23, 1.28, -3.1));
  }
  body.add(rbox(2.52, 2.62, 5.9, 0.08, stdMat(0xe9edf2, 0.55, 0.15), 0, 1.86, 1.15)); // cargo
  body.add(box(2.56, 0.62, 5.94, paint, 0, 0.92, 1.15));                              // livery
  for (let i = 0; i < 5; i++) body.add(box(2.56, 2.3, 0.06, stdMat(0xcdd5df, 0.6, 0.2), 0, 1.95, -1.35 + i * 1.3));
  body.add(box(2.56, 0.16, 5.94, stdMat(0x39404c, 0.6, 0.3), 0, 3.12, 1.15));
  for (const s of [-1, 1]) {
    body.add(rbox(0.36, 0.20, 0.08, 0.04, brakeMat, s * 0.92, 0.72, 4.14));
    body.add(box(0.10, 0.10, 0.06, headMat, s * 0.92, 2.95, 4.14));
  }
  body.add(rbox(0.56, 0.16, 0.04, 0.02, stdMat(0xf4f6f8, 0.5, 0.1), 0, 0.72, 4.15));
  addWheels(g, body, [[-1.12, -3.25, 1], [1.12, -3.25, 1], [-1.12, 2.3, 0], [1.12, 2.3, 0], [-1.12, 3.55, 0], [1.12, 3.55, 0]], 0.46, 0.36);
  g.add(blobShadow(3.7, 9.9));
  g.userData.body = body;
  const wheelSet = new Set(); body.traverse((o) => { if (o.name?.startsWith('steer_')) wheelSet.add(o); });
  mergeStatic(body, (o) => { let n = o; while (n) { if (wheelSet.has(n)) return true; n = n.parent; } return false; });
  return g;
}

function buildBus(color) {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  const paint = paintMaterial(color);
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x5c0a0a, emissive: 0xff1e28, emissiveIntensity: 0.9, roughness: 0.3 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0xcfe9ff, emissiveIntensity: 1.3, roughness: 0.2 });
  g.userData.brakeMat = brakeMat; g.userData.headMat = headMat; g.userData.paintMats = [paint];
  body.add(rbox(2.5, 2.3, 10.2, 0.22, paint, 0, 1.62, 0));
  body.add(rbox(2.54, 0.55, 10.24, 0.10, blackTrim, 0, 0.52, 0));
  body.add(rbox(2.3, 0.22, 9.4, 0.08, stdMat(0xf2f5f8, 0.5, 0.2), 0, 2.86, 0));        // roof pod
  const shield = rbox(2.26, 1.12, 0.10, 0.06, glassMat, 0, 2.06, -5.08); shield.rotation.x = -0.05; body.add(shield);
  body.add(rbox(2.26, 0.95, 0.08, 0.05, glassMat, 0, 2.08, 5.10));
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    body.add(rbox(0.06, 0.82, 1.22, 0.04, glassMat, s * 1.26, 2.16, -3.85 + i * 1.52));
  }
  body.add(box(2.54, 0.30, 10.24, stdMat(0xf2f5f8, 0.5, 0.2), 0, 1.42, 0));           // waist stripe
  for (const s of [-1, 1]) {
    body.add(rbox(0.46, 0.22, 0.08, 0.06, headMat, s * 0.86, 0.92, -5.12));
    body.add(rbox(0.34, 0.52, 0.08, 0.05, brakeMat, s * 0.95, 1.15, 5.12));
    body.add(box(0.05, 0.5, 0.05, blackTrim, s * 1.34, 2.2, -4.8));
    body.add(rbox(0.09, 0.38, 0.2, 0.04, blackTrim, s * 1.38, 2.05, -4.8));
  }
  body.add(rbox(1.1, 0.30, 0.08, 0.05, blackTrim, 0, 0.88, -5.12));
  body.add(rbox(0.56, 0.16, 0.04, 0.02, stdMat(0xf4f6f8, 0.5, 0.1), 0, 0.62, 5.13));
  addWheels(g, body, [[-1.14, -3.6, 1], [1.14, -3.6, 1], [-1.14, 3.6, 0], [1.14, 3.6, 0]], 0.46, 0.36);
  g.add(blobShadow(3.7, 11.5));
  g.userData.body = body;
  const wheelSet = new Set(); body.traverse((o) => { if (o.name?.startsWith('steer_')) wheelSet.add(o); });
  mergeStatic(body, (o) => { let n = o; while (n) { if (wheelSet.has(n)) return true; n = n.parent; } return false; });
  return g;
}

// Clone materials per vehicle so nearby-ghost fading never affects other cars.
export function prepareGhost(g) {
  const clones = new Map(); const mats = []; const meshes = [];
  g.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    meshes.push(o);
    if (!clones.has(o.material)) {
      const c = o.material.clone();
      c.userData.baseOpacity = o.material.opacity ?? 1;
      c.userData.baseTransparent = !!o.material.transparent;
      c.userData.baseDepthWrite = o.material.depthWrite !== false;
      c.userData.baseSide = o.material.side;
      c.alphaHash = false;
      clones.set(o.material, c); mats.push(c);
    }
    o.material = clones.get(o.material);
    o.userData.baseRenderOrder = o.renderOrder || 0;
  });
  for (const k of ['brakeMat', 'headMat']) if (g.userData[k] && clones.has(g.userData[k])) g.userData[k] = clones.get(g.userData[k]);
  if (g.userData.paintMats) g.userData.paintMats = g.userData.paintMats.map((m) => clones.get(m) || m);
  g.userData.ghostMats = mats; g.userData.ghostMeshes = meshes; g.userData.ghostOpacity = 1;
  return g;
}
export function setVehicleGhost(g, opacity) {
  if (!g?.userData.ghostMats) return;
  const op = Math.max(0.12, Math.min(1, opacity));
  const prevGhosted = (g.userData.ghostOpacity ?? 1) < 0.985;
  if (Math.abs(op - g.userData.ghostOpacity) < 0.004 && prevGhosted === (op < 0.985)) return;
  g.userData.ghostOpacity = op;
  const ghosted = op < 0.985;
  for (const m of g.userData.ghostMats) {
    // Smooth transparent fade (alpha-hash dither looked grainy and still
    // blocked the view). Ghosted: transparent + no depth write, so the road
    // and traffic ahead show through cleanly. Solid: restore base state.
    if (m.alphaHash) { m.alphaHash = false; m.needsUpdate = true; }
    const transparent = ghosted || !!m.userData.baseTransparent;
    if (m.transparent !== transparent) { m.transparent = transparent; m.needsUpdate = true; }
    // FrontSide only while ghosted + squared opacity: with depthWrite off,
    // front/back/inner surfaces stack, so per-layer alpha must be lower for
    // the *effective* see-through opacity to land near `op`, not near-solid.
    const side = ghosted ? THREE.FrontSide : (m.userData.baseSide ?? THREE.FrontSide);
    if (m.side !== side) { m.side = side; m.needsUpdate = true; }
    m.opacity = (m.userData.baseOpacity ?? 1) * (ghosted ? op * op : op);
    m.depthWrite = ghosted ? false : m.userData.baseDepthWrite !== false;
  }
  // Ghosted vehicles draw in the transparent pass after opaque scenery;
  // equal renderOrder lets Three.js sort them back-to-front by depth.
  for (const o of g.userData.ghostMeshes || []) {
    o.renderOrder = ghosted ? 10 : (o.userData.baseRenderOrder || 0);
  }
}
export function recolorVehicle(g, color) {
  const c = new THREE.Color(color).multiplyScalar(0.88); c.offsetHSL(0, 0.10, -0.04);
  for (const m of g.userData.paintMats || []) m.color.copy(c);
}
// VEHICLE PROPORTIONS (vehicle-artist blockout checklist, procedural):
// hero coupe L4.7 W2.0 H1.18, wheelbase ~2.8, wheel dia 0.72, clearance 0.09,
// cabin set rearward, centreline symmetry, panel flow via shut lines.
// Object split: body / wheels (spin+steer) / glass / lights / interior separate.
// LOD: hero LOD0 in garage+player, rivals LOD1, traffic LOD2 (body+wheels+glass+lights),
// distant culled >200m (LOD3 equivalent). Collision: simple AABB in logic.js.
export function buildVehicle(type, color, model = 'essenza', premium = false) {
  const g = type === 'truck' ? buildTruck(color) : type === 'bus' ? buildBus(color) : buildCar(color, model, premium);
  g.userData.vehicleType = type; g.userData.vehicleModel = model;
  return prepareGhost(g);
}

// Canvas dial face: ticks, red zone, numerals — reads as a real cluster.
function dialTexture(label, max) {
  const c = document.createElement('canvas'); c.width = c.height = 160;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(80, 80, 8, 80, 80, 78);
  g.addColorStop(0, '#1b2a38'); g.addColorStop(1, '#060b11');
  x.fillStyle = g; x.beginPath(); x.arc(80, 80, 78, 0, 7); x.fill();
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI * 0.75 + (i / 24) * Math.PI * 1.5;
    const major = i % 4 === 0, r1 = major ? 58 : 65;
    x.strokeStyle = i >= 20 ? '#ff3b30' : '#d7e6f2'; x.lineWidth = major ? 4 : 2;
    x.beginPath();
    x.moveTo(80 + Math.cos(a) * r1, 80 + Math.sin(a) * r1);
    x.lineTo(80 + Math.cos(a) * 72, 80 + Math.sin(a) * 72); x.stroke();
    if (major) {
      x.fillStyle = '#e8f2fa'; x.font = 'bold 17px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(Math.round(max * i / 24)), 80 + Math.cos(a) * 44, 80 + Math.sin(a) * 44);
    }
  }
  x.fillStyle = '#ffd400'; x.font = 'bold 15px system-ui'; x.textAlign = 'center';
  x.fillText(label, 80, 112);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function screenTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 150;
  const x = c.getContext('2d');
  x.fillStyle = '#07131f'; x.fillRect(0, 0, 256, 150);
  x.strokeStyle = 'rgba(80,180,230,.35)'; x.lineWidth = 2;
  for (let i = 1; i < 5; i++) { x.beginPath(); x.moveTo(i * 52, 0); x.lineTo(i * 52, 150); x.stroke(); }
  for (let i = 1; i < 3; i++) { x.beginPath(); x.moveTo(0, i * 50); x.lineTo(256, i * 50); x.stroke(); }
  x.strokeStyle = '#ffd400'; x.lineWidth = 7; x.lineCap = 'round';
  x.beginPath(); x.moveTo(28, 138); x.bezierCurveTo(80, 96, 96, 118, 132, 74); x.bezierCurveTo(162, 38, 196, 44, 228, 16); x.stroke();
  x.fillStyle = '#35d0ff'; x.beginPath(); x.arc(96, 104, 8, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(96, 104, 3.5, 0, 7); x.fill();
  x.fillStyle = 'rgba(255,212,0,.92)'; x.fillRect(0, 0, 256, 26);
  x.fillStyle = '#0a0a0a'; x.font = 'italic bold 16px system-ui'; x.fillText('FAST DRIVE', 10, 19);
  x.fillStyle = '#bfe9ff'; x.font = 'bold 15px system-ui'; x.fillText('12 racers', 176, 140);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildCockpit(color, mirrorMaterial) {
  const g = new THREE.Group();
  const paint = paintMaterial(color, true);
  const dashMat = stdMat(0x20242e, 0.78, 0.06);          // soft-touch dash top
  const dashLow = stdMat(0x14171e, 0.88, 0.04);          // lower fascia
  const carbon = stdMat(0x2b303c, 0.42, 0.55);
  const stitch = stdMat(0xd8b36a, 0.8, 0);

  // ---- Hood: glossy, power bulge + fender humps + fine creases ----
  const hood = profileMesh([[2.34, .50], [2.38, .64], [2.08, .76], [1.15, .84], [0.32, .86], [0.28, .76], [1.2, .72], [2.1, .62]], 1.76, paint, 0.05);
  hood.position.set(0, -0.34, 0.50); hood.scale.set(0.90, 0.84, 0.92); g.add(hood);
  const bulge = rbox(0.56, 0.055, 1.45, 0.025, paint, 0, 0.745, -1.58); bulge.rotation.x = 0.04; g.add(bulge);
  for (const s of [-1, 1]) {
    const fender = rbox(0.30, 0.09, 1.55, 0.04, paint, s * 0.66, 0.72, -1.60); fender.rotation.x = 0.04; g.add(fender);
    const crease = box(0.018, 0.012, 1.45, carbon, s * 0.40, 0.76, -1.60); crease.rotation.x = 0.045; g.add(crease);
    g.add(rbox(0.42, 0.075, 0.05, 0.03, new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0xcfe9ff, emissiveIntensity: 1.5 }), s * 0.58, 0.50, -1.98));
  }

  // ---- Sculpted dash: extruded profile, curved top rolling into fascia ----
  // Profile x = toward windscreen; rear face (toward driver) ends near z=-0.30.
  const dash = profileMesh(
    [[0.42, 0.52], [0.46, 0.78], [0.34, 0.94], [0.02, 1.00], [-0.30, 0.97], [-0.42, 0.84], [-0.42, 0.52]],
    1.98, dashMat, 0.05);
  dash.position.set(0, -0.11, -1.02); dash.scale.y = 0.88; g.add(dash);
  // Lower fascia + glovebox shut line + passenger grab handle
  g.add(rbox(1.90, 0.30, 0.10, 0.04, dashLow, 0, 0.54, -0.60));
  g.add(box(0.78, 0.018, 0.02, carbon, 0.52, 0.68, -0.545));
  g.add(rbox(0.52, 0.045, 0.05, 0.02, carbon, 0.55, 0.60, -0.535));
  // Carbon inlay band + ambient light strip across the fascia (driver side)
  g.add(box(1.92, 0.075, 0.025, carbon, 0, 0.775, -0.565));
  const ambient = box(1.88, 0.020, 0.028, new THREE.MeshBasicMaterial({ color: 0x35d0ff }), 0, 0.735, -0.555);
  g.add(ambient); g.userData.ambient = ambient;
  // Air vents with slats (driver, centre pair, passenger) on the fascia
  for (const vx of [-0.80, -0.02, 0.30, 0.82]) {
    g.add(rbox(0.20, 0.085, 0.035, 0.018, blackTrim, vx, 0.845, -0.58));
    for (let i = 0; i < 3; i++) g.add(box(0.17, 0.012, 0.04, chrome, vx, 0.822 + i * 0.024, -0.565));
    g.add(box(0.035, 0.03, 0.045, chrome, vx, 0.845, -0.56));
  }
  // Hazard button + start button
  g.add(rbox(0.07, 0.045, 0.03, 0.012, new THREE.MeshBasicMaterial({ color: 0xd8232a }), 0.14, 0.845, -0.565));
  const startBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.025, 18),
    new THREE.MeshStandardMaterial({ color: 0x111318, emissive: 0xffd400, emissiveIntensity: 0.55, roughness: 0.4 }));
  startBtn.rotation.x = Math.PI / 2 - 0.25; startBtn.position.set(-0.62, 0.64, -0.545); g.add(startBtn);

  // ---- Centre screen on a stalk, angled to the driver, UI texture ----
  const stalk = box(0.10, 0.10, 0.06, blackTrim, 0.16, 0.88, -0.88); stalk.rotation.x = 0.3; g.add(stalk);
  const screenG = new THREE.Group(); screenG.position.set(0.03, 1.00, -1.00); screenG.scale.setScalar(0.92); screenG.rotation.set(-0.16, -0.14, 0);
  screenG.add(rbox(0.42, 0.25, 0.035, 0.018, blackTrim, 0, 0, 0));
  const ui = new THREE.Mesh(new THREE.PlaneGeometry(0.385, 0.215),
    new THREE.MeshBasicMaterial({ map: screenTexture() }));
  ui.position.z = 0.021; screenG.add(ui); g.add(screenG);

  // ---- Instrument binnacle: hooded cowl over twin dials + gear readout ----
  const cowl = profileMesh([[0.16, 0.98], [0.18, 1.10], [0.05, 1.17], [-0.22, 1.16], [-0.30, 1.06], [-0.30, 0.98]],
    0.56, dashMat, 0.04);
  cowl.position.set(-0.38, -0.19, -1.06); g.add(cowl);
  const cluster = rbox(0.50, 0.24, 0.045, 0.03, blackTrim, -0.38, 0.995, -1.16);
  cluster.rotation.x = -0.22; g.add(cluster);
  g.userData.needles = [];
  const dialDefs = [[-0.125, 'km/h', 400], [0.125, 'rpm x1k', 8]];
  for (const [dx, label, max] of dialDefs) {
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.088, 28),
      new THREE.MeshBasicMaterial({ map: dialTexture(label, max) }));
    dial.position.set(-0.38 + dx, 1.005, -1.132); dial.rotation.x = -0.22; g.add(dial);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.086, 0.094, 32),
      new THREE.MeshBasicMaterial({ color: 0xc8d4e0, side: THREE.DoubleSide }));
    ring.position.copy(dial.position); ring.rotation.x = -0.22; g.add(ring);
    const pivot = new THREE.Group();
    pivot.position.set(-0.38 + dx, 1.005, -1.125); pivot.rotation.x = -0.22;
    const needle = box(0.014, 0.072, 0.008, new THREE.MeshBasicMaterial({ color: 0xffd400 }), 0, 0.030, 0);
    const hub = new THREE.Mesh(new THREE.CircleGeometry(0.016, 14), new THREE.MeshBasicMaterial({ color: 0xffd400 }));
    hub.position.z = 0.006; pivot.add(needle, hub); pivot.rotation.z = 2.25;
    g.add(pivot); g.userData.needles.push(pivot);
  }
  g.add(rbox(0.10, 0.075, 0.025, 0.012, new THREE.MeshBasicMaterial({ color: 0x0d2f45 }), -0.38, 0.915, -1.12));

  // No A-pillars (V1.4): wide clean windshield, mirror kept.

  // ---- Flat-bottom steering wheel + hands (closer, larger, detailed) ----
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.028, 14, 40), stdMat(0x14161c, 0.65, 0.12));
  wheel.add(rim);
  wheel.add(rbox(0.34, 0.05, 0.045, 0.02, carbon, 0, -0.185, 0));                 // flat bottom
  wheel.add(rbox(0.21, 0.14, 0.07, 0.035, dashMat, 0, -0.01, 0.025));             // airbag hub
  wheel.add(box(0.38, 0.045, 0.04, carbon, 0, -0.015, 0.012));                    // spokes
  wheel.add(box(0.045, 0.17, 0.04, carbon, 0, -0.105, 0.012));
  wheel.add(box(0.055, 0.04, 0.07, new THREE.MeshBasicMaterial({ color: 0xffd400 }), 0, 0.205, 0)); // centre stripe
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.032, 20), new THREE.MeshBasicMaterial({ color: 0xffd400 }));
  badge.position.set(0, -0.01, 0.062); wheel.add(badge);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      wheel.add(rbox(0.05, 0.032, 0.022, 0.01, stdMat(i === 1 ? 0xffd400 : 0x3a3f4a, 0.5, 0.3), s * 0.135, -0.015 + (i - 1) * 0.048, 0.05));
    const paddle = rbox(0.09, 0.035, 0.02, 0.01, carbon, s * 0.17, 0.10, -0.045);
    paddle.rotation.z = s * -0.35; wheel.add(paddle);
  }
  wheel.position.set(-0.38, 0.99, -0.60); wheel.rotation.x = -0.28;
  g.add(wheel); g.userData.wheel = wheel;
  const column = box(0.09, 0.09, 0.34, blackTrim, -0.38, 0.86, -0.88); column.rotation.x = 0.28; g.add(column);
  // No hands (V1.4): crude ovals removed; wheel rotates cleanly.
  // Slim mirror on stem (live render target texture passed in)
  const stem = box(0.02, 0.10, 0.02, blackTrim, -0.18, 1.84, -0.74); stem.rotation.x = 0.35; g.add(stem);
  g.add(rbox(0.36, 0.11, 0.04, 0.03, blackTrim, -0.18, 1.77, -0.73));
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.082), mirrorMaterial);
  mirror.scale.x = -1; mirror.position.set(-0.18, 1.77, -0.707); g.add(mirror);
  // Merge static trim only — wheel, needles, screen and mirror stay live.
  const live = new Set([wheel, mirror, screenG, ambient, ...g.userData.needles]);
  mergeStatic(g, (o) => { let n = o; while (n) { if (live.has(n)) return true; n = n.parent; } return false; });
  return g;
}
