import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildVehicle, buildCockpit as buildCockpitMesh, stdMat, setVehicleGhost, recolorVehicle } from './vehicles.js';
import { makeProp, makeSign, noiseTexture, cloudTexture, glowTexture } from './world.js';
import { LANES, ROAD_HALF, MAX_SPEED, stepSpeed, generateTraffic, checkCollision, isNearMiss, nearMissPoints, clamp, formatTime, racePosition, sanitizeName, mulberry32, makeBots, updateBot } from './logic.js';
import { CONFIG } from './config.js';
import { loadSettings, saveSettings as persistSettings } from './save.js';
import { AudioEngine } from './audio.js';
import { stepSteering, laneChangeTime } from './smooth.js';
import { spinWheels } from './wheel.js';
import { ThrottleGate, stepSpeedSmooth } from './surge.js';
import { loadGlbCar, instantiateGlbCar, GLB_MODELS } from './glbcars.js';
const glbScenes = {};
for (const id of GLB_MODELS) loadGlbCar(id).then((sc) => {
  if (sc) { glbScenes[id] = sc; if (playerCar && state.screen !== 'race') { scene.remove(playerCar); playerCar = null; } }
});
function makeVehicle(type, color, model = 'essenza', premium = false) {
  const glbId = type === 'truck' ? 'traffic_truck' : type === 'bus' ? 'traffic_bus'
    : premium || ['essenza','koenigsegg','peugeot','sports','sedan','hatch','suv'].includes(model) && type === 'car' && premium ? model
    : type === 'car' ? (['essenza','koenigsegg','peugeot'].includes(model) ? model : 'traffic_sedan') : model;
  const mesh = instantiateGlbCar(glbScenes[glbId], color);
  if (mesh) { mesh.userData.vehicleType = type; mesh.userData.vehicleModel = model; return mesh; }
  return buildVehicle(type, color, model, premium); // procedural fallback
}
import { submitScore, localScores } from './leaderboard.js';

const $ = (id) => document.getElementById(id);
const settings = loadSettings();
let userGestured = false;
addEventListener('pointerdown', () => { userGestured = true; }, { passive: true });
addEventListener('keydown', () => { userGestured = true; });
const buzz = (ms) => { if (userGestured && navigator.vibrate) navigator.vibrate(ms); };
const saveSettings = () => persistSettings(settings);

const THEMES = CONFIG.environments;
const CAR_COLORS = CONFIG.carColors;
const audio = new AudioEngine(settings, () => state.screen === 'race');

// ---------- Three setup ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
{ // image-based lighting so clearcoat paint/glass reflect like a real car
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.30;
}
const camera = new THREE.PerspectiveCamera(72, 1, 0.3, 720); // tighter depth range: no road/shoulder z-fight
window.__fd = { renderer, scene, camera, get state() { return state; } };
const hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 1.05); scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xffffff, 2.0); sunLight.position.set(40, 70, 30); scene.add(sunLight);
const headlight = new THREE.SpotLight(0xfff6cc, 0, 90, 0.5, 0.5); scene.add(headlight, headlight.target);
// Gradient sky dome (per-environment top/bottom colours, fog-exempt)
const skyUniforms = { top: { value: new THREE.Color(0x4f9fd8) }, bottom: { value: new THREE.Color(0xd8eef7) } };
// Sky dome radius must stay inside camera far plane (720) or far side clips to black
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 14), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP;' +
    'void main(){ float h = clamp(normalize(vP).y * 1.6 + 0.18, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.75)), 1.0); }',
}));
scene.add(skyDome);
// Soft billboard clouds (canvas alpha puffs)
const cloudTex = cloudTexture();
const cloudMat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
const clouds = [];
{
  const rng = mulberry32('clouds-v12');
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(cloudMat);
    sp.position.set((rng() - 0.5) * 420, 62 + rng() * 55, -rng() * 640);
    sp.scale.set(64 + rng() * 64, 17 + rng() * 13, 1);
    scene.add(sp); clouds.push(sp);
  }
}
// Sun glow sprite
const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); // additive: transparent rim must never darken sky (black dome bug)
sunGlow.scale.set(64, 64, 1); scene.add(sunGlow);

let renderScale = 1;
function applyQuality() { // V1.6 sharp: near-native DPR, locked during race
  const q = settings.quality;
  renderScale = q === 'low' ? Math.min(devicePixelRatio, 1.25) : Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(renderScale);
  renderer.shadowMap.enabled = q === 'high';
  sunLight.castShadow = q === 'high';
  resize();
}
function resize() {
  const vv = window.visualViewport;
  const w = Math.round(vv?.width || innerWidth), h = Math.round(vv?.height || innerHeight);
  document.documentElement.style.setProperty('--app-h', h + 'px');
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); window.visualViewport?.addEventListener('resize', resize);

const _matCache = new Map(), _geoCache = new Map();
const mat = (c, rough = 0.72, metal = 0.08) => {
  const k = `${c}|${rough}|${metal}`;
  if (!_matCache.has(k)) _matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }));
  return _matCache.get(k);
};
function boxGeo(w, h, d) {
  const k = `${w}|${h}|${d}`;
  if (!_geoCache.has(k)) _geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return _geoCache.get(k);
}
const box = (w, h, d, c, x = 0, y = 0, z = 0, m = null) => {
  const mesh = new THREE.Mesh(boxGeo(w, h, d), m || mat(c)); mesh.position.set(x, y, z); return mesh;
};
// Merge static meshes by material -> far fewer draw calls (940 -> target <350).
function mergeStatic(root, exclude = () => false) {
  root.updateMatrixWorld(true);
  const byMat = new Map(), remove = [];
  root.traverse((o) => {
    if (!o.isMesh || exclude(o)) return;
    let geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (geo.index) geo = geo.toNonIndexed(); // extrude is non-indexed; merge needs uniform
    // strip to common attributes so merge never fails on attribute mismatch
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo);
    remove.push(o);
  });
  for (const o of remove) o.parent?.remove(o);
  for (const [material, geos] of byMat) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (merged) root.add(new THREE.Mesh(merged, material));
  }
  return root;
}
// Road + ground (follow player)
const groundTex = noiseTexture('#e8e8e8', ['rgba(0,0,0,.16)', 'rgba(255,255,255,.13)', 'rgba(60,90,40,.12)'], 4200);
groundTex.repeat.set(46, 46);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(760, 760),
  new THREE.MeshStandardMaterial({ map: groundTex, color: 0x5da65a, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.07; scene.add(ground);
const shoulderTex = noiseTexture('#ded8cc', ['rgba(70,55,35,.25)', 'rgba(255,255,255,.15)'], 2600);
shoulderTex.repeat.set(2, 90);
const shoulder = new THREE.Mesh(new THREE.PlaneGeometry(23, 760),
  new THREE.MeshStandardMaterial({ map: shoulderTex, color: 0x8a7a5c, roughness: 1 }));
shoulder.rotation.x = -Math.PI / 2; shoulder.position.y = -0.035; scene.add(shoulder);
const asphaltTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d'); x.fillStyle = '#2c3038'; x.fillRect(0, 0, 512, 512);
  const rng = mulberry32('asphalt');
  for (let i = 0; i < 14000; i++) {
    const v = 38 + Math.floor(rng() * 42);
    x.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
    x.fillRect(rng() * 512, rng() * 512, 2.2, 2.2);
  }
  x.fillStyle = 'rgba(0,0,0,.08)';
  for (const laneX of [32, 96, 160, 224]) x.fillRect(laneX - 22, 0, 44, 512); // tyre-polished wheel tracks
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 58);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
})();
const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2 + 0.6, 700),
  new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.96, envMapIntensity: 0.25 }));
road.rotation.x = -Math.PI / 2; road.position.y = 0.02; scene.add(road);
// Instanced lane dashes + red/white rumble strips + guardrails (3 draw calls total)
const DASH_ROWS = 46;
const dashMesh = new THREE.InstancedMesh(boxGeo(0.2, 0.025, 3.1), mat(0xf4f7fa, 0.55), DASH_ROWS * 3);
const rumbleMesh = new THREE.InstancedMesh(boxGeo(0.55, 0.045, 2.4), mat(0xffffff, 0.8), DASH_ROWS * 2);
const railMesh = new THREE.InstancedMesh(boxGeo(0.14, 0.42, 11.6), mat(0xb9c2cc, 0.38, 0.65), DASH_ROWS * 2);
const postMesh = new THREE.InstancedMesh(boxGeo(0.16, 0.85, 0.16), mat(0x6d7680, 0.6, 0.4), DASH_ROWS * 2);
for (const m of [dashMesh, rumbleMesh, railMesh, postMesh]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; scene.add(m); }
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v3 = new THREE.Vector3(), _s1 = new THREE.Vector3(1, 1, 1);
const _red = new THREE.Color(0xd83a34), _white = new THREE.Color(0xf2f2f2);
function syncRoadFurniture(focusDist) {
  const base = Math.floor(focusDist / 12) * 12;
  let di = 0, ri = 0;
  for (let row = 0; row < DASH_ROWS; row++) {
    const z = -(base + row * 12 - 24);
    for (const x of [-3.6, 0, 3.6]) // 3 dividers, 4 lanes { _m4.compose(_v3.set(x, 0.025, z), _q, _s1); dashMesh.setMatrixAt(di++, _m4); }
    for (const side of [-1, 1]) {
      _m4.compose(_v3.set(side * (ROAD_HALF + 0.42), 0.03, z + 3), _q, _s1);
      rumbleMesh.setMatrixAt(ri, _m4);
      if (!syncRoadFurniture._coloured) rumbleMesh.setColorAt(ri, (row + (side > 0 ? 1 : 0)) % 2 ? _red : _white);
      _m4.compose(_v3.set(side * (ROAD_HALF + 1.55), 0.72, z + 3), _q, _s1); railMesh.setMatrixAt(ri, _m4);
      _m4.compose(_v3.set(side * (ROAD_HALF + 1.62), 0.42, z - 2.6), _q, _s1); postMesh.setMatrixAt(ri, _m4);
      ri++;
    }
  }
  dashMesh.instanceMatrix.needsUpdate = true;
  rumbleMesh.instanceMatrix.needsUpdate = true;
  if (!syncRoadFurniture._coloured && rumbleMesh.instanceColor) { rumbleMesh.instanceColor.needsUpdate = true; syncRoadFurniture._coloured = true; }
  railMesh.instanceMatrix.needsUpdate = true; postMesh.instanceMatrix.needsUpdate = true;
}
const edgeL = box(0.24, 0.025, 700, 0xffd400, -ROAD_HALF - 0.08, 0.025, 0);
const edgeR = box(0.24, 0.025, 700, 0xffd400, ROAD_HALF + 0.08, 0.025, 0);
scene.add(edgeL, edgeR);
const sunBall = new THREE.Mesh(new THREE.SphereGeometry(18, 20, 20), new THREE.MeshBasicMaterial({ color: 0xffdf8a, fog: false }));
scene.add(sunBall);
const moonBall = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 20), new THREE.MeshBasicMaterial({ color: 0xf4f6ff, fog: false }));
scene.add(moonBall);

// Finish gantry
const gantry = new THREE.Group();
gantry.add(box(0.5, 7, 0.5, 0x111111, -8.7, 3.5, 0), box(0.5, 7, 0.5, 0x111111, 8.7, 3.5, 0), box(18.2, 1.4, 0.5, 0xffd400, 0, 7, 0));
for (let i = 0; i < 16; i++) gantry.add(box(1, 0.6, 0.55, i % 2 ? 0x111111 : 0xffffff, -7.5 + i, 6.1, 0));
mergeStatic(gantry); gantry.visible = false; scene.add(gantry);

// Vehicles + cockpit live in vehicles.js (extruded profiles, clearcoat).
const mirrorRT = new THREE.WebGLRenderTarget(384, 108);
const mirrorCam = new THREE.PerspectiveCamera(58, 384 / 108, 0.1, 900); // far covers sky dome or mirror sky clips black
const mirrorMaterial = new THREE.MeshBasicMaterial({ map: mirrorRT.texture });
const buildCockpit = (color) => buildCockpitMesh(color, mirrorMaterial);
// Garage studio: dark showroom — backdrop drum, glossy floor, turntable,
// key spotlight + rim light. Shown only in garage; fog/sky/env are swapped
// out by applyStudio() so the hero car is never washed out by track weather.
const garageStage = new THREE.Group();
{
  // Backdrop drum with vertical gradient (canvas texture, fog-exempt)
  const bc = document.createElement('canvas'); bc.width = 64; bc.height = 256;
  const bx = bc.getContext('2d');
  const bg = bx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#05070c'); bg.addColorStop(0.55, '#141a26'); bg.addColorStop(1, '#05070c');
  bx.fillStyle = bg; bx.fillRect(0, 0, 64, 256);
  const backTex = new THREE.CanvasTexture(bc); backTex.colorSpace = THREE.SRGBColorSpace;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 11, 40, 1, true),
    new THREE.MeshBasicMaterial({ map: backTex, side: THREE.BackSide, fog: false }));
  drum.position.y = 4.6; garageStage.add(drum);
  // Emissive light strips on the back wall (showroom signature)
  for (let i = -3; i <= 3; i++) {
    const a = Math.PI + i * 0.30;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 4.3, 0.07),
      new THREE.MeshBasicMaterial({ color: i === 0 ? 0xffd400 : 0x9fd8ff, fog: false }));
    strip.position.set(Math.sin(a) * 14.4, 2.55, Math.cos(a) * 14.4);
    strip.material.color.multiplyScalar(i === 0 ? 1 : 0.55);
    garageStage.add(strip);
  }
  // Glossy dark floor + radial pool of light under the car
  const floor = new THREE.Mesh(new THREE.CircleGeometry(15, 44),
    new THREE.MeshStandardMaterial({ color: 0x07090f, roughness: 0.34, metalness: 0.5, envMapIntensity: 0.7 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.20; garageStage.add(floor);
  const poolC = document.createElement('canvas'); poolC.width = poolC.height = 256;
  const px = poolC.getContext('2d');
  const pg = px.createRadialGradient(128, 128, 8, 128, 128, 126);
  pg.addColorStop(0, 'rgba(255,244,200,.22)'); pg.addColorStop(0.55, 'rgba(255,220,120,.10)'); pg.addColorStop(1, 'rgba(255,220,120,0)');
  px.fillStyle = pg; px.fillRect(0, 0, 512, 512);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(6.4, 40),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(poolC), transparent: true, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.012; garageStage.add(pool);
  // Turntable disc + yellow ring + soft sheen
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 4.15, 0.18, 48),
    new THREE.MeshStandardMaterial({ color: 0x090c12, roughness: 0.42, metalness: 0.38, envMapIntensity: 0.7 }));
  disc.position.y = -0.09; garageStage.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.92, 0.04, 10, 72),
    new THREE.MeshBasicMaterial({ color: 0xffd400 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; garageStage.add(ring);
  const sheen = new THREE.Mesh(new THREE.CircleGeometry(3.85, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, depthWrite: false }));
  sheen.rotation.x = -Math.PI / 2; sheen.position.y = 0.015; garageStage.add(sheen);
  // Key spotlight (warm, from front-right above) + visible cone
  const key = new THREE.SpotLight(0xfff1d6, 155, 40, 0.62, 0.55, 1.6);
  key.position.set(5.5, 8.5, 5.5); garageStage.add(key, key.target);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(4.6, 9.5, 32, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.028, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  cone.position.set(2.4, 4.6, 2.4); cone.rotation.z = 0.42; cone.rotation.x = -0.42; cone.visible = false; garageStage.add(cone); // cone seam read as a wall edge in screenshots
  // Rim light (cool, from back-left) + low fill so paint edges pop on dark
  const rim = new THREE.DirectionalLight(0x9fd8ff, 3.4); rim.position.set(-7, 4.5, -7); garageStage.add(rim);
  const fill = new THREE.PointLight(0xffd9a0, 15, 22, 1.8); fill.position.set(-4.5, 2.2, 5.5); garageStage.add(fill);
  garageStage.visible = false;
  scene.add(garageStage);
}
// Swap track weather <-> studio. Restoring re-applies the chosen theme.
let studioOn = false;
function applyStudio(on) {
  if (on === studioOn) return;
  studioOn = on;
  if (on) {
    scene.fog = null;                                   // no fog wash on hero car
    skyUniforms.top.value.set(0x05070c);
    skyUniforms.bottom.value.set(0x10151f);
    for (const c of clouds) c.visible = false;
    sunBall.visible = moonBall.visible = snow.visible = false;
    sunGlow.visible = false;
    hemi.intensity = 0.26; hemi.color.set(0xbfd4e8); hemi.groundColor.set(0x11141c);
    sunLight.intensity = 0.55; sunLight.color.set(0xffffff); sunLight.position.set(6, 10, 6);
    renderer.toneMappingExposure = 1.0;
    scene.environmentIntensity = 0.85;                  // glossy paint reflections
  } else {
    for (const c of clouds) c.visible = true;
    sunGlow.visible = true;
    scene.environmentIntensity = 0.30;
    setTheme(settings.env);
  }
}

// Ejected driver (simple original character)
function buildDriver() {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 12), mat(0xc68863)); head.position.y = 0.85; g.add(head);
  g.add(box(0.46, 0.62, 0.28, 0xffd400, 0, 0.35, 0));
  g.add(box(0.16, 0.62, 0.16, 0x2244aa, -0.15, -0.28, 0), box(0.16, 0.62, 0.16, 0x2244aa, 0.15, -0.28, 0));
  g.add(box(0.14, 0.58, 0.14, 0xc68863, -0.42, 0.42, 0), box(0.14, 0.58, 0.14, 0xc68863, 0.42, 0.42, 0));
  mergeStatic(g); g.visible = false; scene.add(g); return g;
}
const driver = buildDriver();

// ---------- Scenery pool ----------
// Kenney Nature Kit (CC0) roadside props — see CREDITS.md. Loaded async;
// procedural props show until ready, then scenery rebuilds with real models.
const kenney = {};
{
  const loader = new GLTFLoader();
  const wanted = { tree: 'tree_cone', treeDark: 'tree_cone_dark', treeRound: 'tree_default', oak: 'tree_oak',
    rock: 'rock_largeA', rock2: 'rock_largeC', rockTall: 'rock_tallA', cactus: 'cactus_tall',
    cactusShort: 'cactus_short', bush: 'plant_bushLarge', grass: 'grass_large' };
  Promise.all(Object.entries(wanted).map(([k, f]) =>
    loader.loadAsync(`assets/kenney/${f}.glb`).then((g) => { kenney[k] = g.scene; }).catch(() => {})))
    .then(() => { if (Object.keys(kenney).length) buildScenery(THEMES[state.env] || THEMES.mountain); });
}
function kenneyProp(kind, rng) {
  const sets = {
    forest: [['tree', 7.5], ['treeDark', 8.5], ['oak', 6.5], ['bush', 1.9], ['rock', 2.4]],
    hills: [['treeRound', 6.5], ['oak', 7], ['bush', 1.9], ['grass', 1.3], ['rock2', 2.2]],
    mountain: [['tree', 7], ['treeDark', 8], ['rockTall', 4.2], ['rock', 2.8], ['bush', 1.8]],
    desert: [['cactus', 3.8], ['cactusShort', 2.4], ['rock2', 2.6], ['rockTall', 3.6], ['grass', 1.1]],
    snow: [['treeDark', 8], ['tree', 7], ['rock', 2.6], ['bush', 1.7]],
  };
  const set = (sets[kind] || sets.hills).filter(([k]) => kenney[k]);
  if (!set.length) return null;
  const [key, targetH] = set[Math.floor(rng() * set.length)];
  const obj = kenney[key].clone(true);
  const bb = new THREE.Box3().setFromObject(obj);
  const h = Math.max(0.01, bb.max.y - bb.min.y);
  const sc = (targetH * (0.85 + rng() * 0.4)) / h;
  obj.scale.setScalar(sc);
  obj.position.y = -bb.min.y * sc;
  const wrap = new THREE.Group(); wrap.add(obj);
  return wrap;
}
let scenery = [];
function buildScenery(theme) {
  for (const p of scenery) scene.remove(p.group);
  scenery = [];
  const rng = mulberry32((state.seed || 'menu') + '-' + theme.prop + '-scenery'); // same map for all online players
  for (let i = 0; i < 64; i++) {
    const side = i % 2 ? 1 : -1;
    const far = i % 4 === 3;
    const group = (!far && theme.prop !== 'city' && i % 3 !== 2 && kenneyProp(theme.prop, rng)) || makeProp(theme.prop, rng, far);
    const dist = i * 17 + rng() * 11;
    const x = side * (theme.prop === 'city' ? (far ? 42 + rng() * 34 : 17 + rng() * 11)
      : theme.prop === 'mountain' ? (far ? 150 + rng() * 90 : 18 + rng() * 24)
      : theme.prop === 'desert' ? (far ? 145 + rng() * 80 : 13.5 + rng() * 16)
      : far ? 85 + rng() * 60 : 13 + rng() * 15);
    if (!group.children[0]?.isGroup) mergeStatic(group); // merge BEFORE positioning: mergeStatic bakes matrixWorld,
    // so positioning first double-offset every prop (sparse roadsides, props on road)
    group.rotation.y = rng() * Math.PI * 2;
    group.scale.setScalar(far ? 1.15 + rng() * 0.6 : 0.9 + rng() * 0.55);
    group.position.set(x, 0, -dist);
    scene.add(group);
    scenery.push({ group, dist, x, span: 64 * 17 });
  }
  // 250 M signs (OBSERVED in forest) every 500 m
  for (let i = 0; i < 8; i++) {
    const group = makeSign('250 M');
    const dist = 250 + i * 500;
    group.position.set(10.6, 0, -dist);
    scene.add(group);
    scenery.push({ group, dist, x: 10.6, sign: true });
  }
}
// Snow particles
const snowGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(600 * 3);
  for (let i = 0; i < 600; i++) { pos[i * 3] = (Math.random() - 0.5) * 70; pos[i * 3 + 1] = Math.random() * 30; pos[i * 3 + 2] = -Math.random() * 120; }
  snowGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
}
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.22 }));
snow.visible = false; scene.add(snow);
// Crash particles
const particles = [];
const particleGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
const particlePool = [];
for (let i = 0; i < 90; i++) {
  const m = new THREE.Mesh(particleGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }));
  m.visible = false; scene.add(m);
  particlePool.push({ m, v: new THREE.Vector3(), life: 0 });
}
function burst(pos, color = 0xffd400, n = 42) {
  let spawned = 0;
  for (const pt of particlePool) {
    if (pt.life > 0) continue;
    pt.m.material.color.set(color);
    pt.m.position.copy(pos); pt.m.visible = true; pt.life = 1.1;
    pt.v.set((Math.random() - 0.5) * 16, Math.random() * 13, (Math.random() - 0.5) * 16 - 8);
    if (!particles.includes(pt)) particles.push(pt);
    if (++spawned >= n) break;
  }
}

// ---------- Game state ----------
const state = {
  screen: 'menu', mode: 'bots', env: settings.env, cam: settings.cam,
  player: null, traffic: [], rivals: [], raceLength: 3000, time: 0, timeLimit: 150,
  countdown: 0, paused: false, finished: false, crashed: false, spectating: false,
  score: 0, nearMisses: 0, seed: 'fast-drive', crashT: 0, eject: null, shake: 0, slowmo: 0, lastCount: 9,
};
let playerCar = null, cockpit = null;
const trafficPool = new Map(); // vehicle id -> mesh
const rivalMeshes = new Map();
const trafficFree = []; // recycled traffic meshes (no build/dispose churn in race)
// Smooth nearby-ghost: fade cars close to the player/camera so the road and
// upcoming traffic stay readable (Kabir V1.3). Returns current opacity.
function ghostStep(mesh, dz, dx) { // V1.6: near/blocking cars (rival+traffic) fade 4-14m
  const G = CONFIG.ghost; let target = 1;
  if (settings.ghostNearby !== false && !state.spectating) {
    const lat = Math.abs(dx);
    if (dz > -8 && dz < G.fadeFar && lat < G.lateral) {
      const long01 = dz <= G.fadeNear ? 0 : (dz - G.fadeNear) / (G.fadeFar - G.fadeNear);
      const lat01 = clamp((lat - 2.4) / Math.max(0.1, G.lateral - 2.4), 0, 1);
      const closeness = 1 - Math.max(long01, lat01);
      const strength = clamp(settings.ghostStrength ?? 0.55, 0.2, 0.85);
      target = Math.max(G.minOpacity, 1 - closeness * strength);
      // Very close + directly blocking: fade harder so the road ahead reads
      // through the vehicle (<=4m ~0.25 opacity at default strength, ->0.40 at 6m).
      if (dz < (G.veryNear ?? 6) && lat < 3.2) {
        const vn = clamp((dz - G.fadeNear) / Math.max(0.1, (G.veryNear ?? 6) - G.fadeNear), 0, 1);
        const floorOp = clamp(1 - strength * 1.36, G.veryNearOpacity ?? 0.25, 0.6);
        target = Math.min(target, floorOp + vn * 0.15);
      }
    }
  }
  const cur = mesh.userData.ghostOpacity ?? 1;
  const next = cur + (target - cur) * (1 - Math.exp(-10 * frameDt));
  setVehicleGhost(mesh, next);
  return next;
}
const labelPool = [];
for (let i = 0; i < 12; i++) { const el = document.createElement('div'); el.className = 'name-tag'; el.style.display = 'none'; $('labels').appendChild(el); labelPool.push(el); }

function setTheme(env) {
  const t = THEMES[env] || THEMES.mountain;
  state.env = env;
  scene.background = null; // gradient sky dome instead of flat colour
  skyUniforms.top.value.set(t.skyTop ?? t.sky);
  skyUniforms.bottom.value.set(t.skyBottom ?? t.fog);
  scene.fog = new THREE.Fog(t.fog, t.fogNear ?? 90, t.fogFar ?? 460);
  ground.material.color.set(t.ground);
  shoulder.material.color.set(t.shoulder);
  hemi.intensity = t.hemi;
  hemi.color.set(t.hemiSky ?? 0xffffff);
  hemi.groundColor.set(t.hemiGround ?? 0x445533);
  sunLight.intensity = t.sunI ?? (t.night ? 0.7 : 2.35);
  sunLight.color.set(t.sunColor ?? t.sun ?? 0xffffff);
  renderer.toneMappingExposure = t.exposure ?? 1.12;
  if (t.sunPos) sunLight.position.set(t.sunPos[0], t.sunPos[1], t.sunPos[2]);
  cloudMat.color.set(t.night ? 0x2c3a5e : env === 'sunset' ? 0xffc4a0 : 0xffffff);
  cloudMat.opacity = t.night ? 0.30 : 0.42;
  sunGlow.material.opacity = t.night ? 0 : env === 'sunset' ? 0.42 : 0.28;
  const lbl = $('menu-env-label'); if (lbl) lbl.textContent = (t.label || env).replace(/^[^A-Za-z]+/, '');
  sunBall.visible = !t.night;
  sunBall.scale.setScalar(t.bigSun ? 2.1 : 1);
  moonBall.visible = !!t.night;
  snow.visible = !!t.snow;
  headlight.intensity = t.night ? 260 : (state.headlights ? 160 : 0);
  buildScenery(t);
}

async function goFullscreen() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => document.documentElement.requestFullscreen());
    }
    await screen.orientation?.lock?.('landscape').catch(() => {});
  } catch { /* browser denied; compact layout still fits */ }
}
document.addEventListener('fullscreenchange', () => setTimeout(resize, 60));
function startRace({ mode = 'bots', seed = null, env = settings.env, rivals = null, raceLength = CONFIG.race.length } = {}) {
  audio.init();
  if (userGestured) goFullscreen();
  state.mode = mode; state.env = env; state.raceLength = raceLength;
  state.seed = seed || `${env}-${Date.now().toString(36)}`;
  state.time = 0; state.score = 0; state.nearMisses = 0;
  state.finished = false; state.crashed = false; state.spectating = false; state.paused = false;
  
  state.countdown = CONFIG.race.countdown; state.crashT = 0; state.eject = null; state.shake = 0; state.slowmo = 0; state.lastCount = 9;
  state.timeLimit = CONFIG.modes[mode]?.timeLimit ?? CONFIG.race.timeLimit;
  const density = CONFIG.traffic.density[mode] ?? CONFIG.traffic.density[settings.diff] ?? 0.58;
  state.traffic = generateTraffic(state.seed, raceLength, density);
  state.player = { x: -1.8, dist: 0, speed: 0, w: 1.9, l: 4.4, steer: 0, px: 0, pdist: 0, name: sanitizeName(settings.name) };
  state.rivals = rivals ?? ((mode === 'practice' || mode === 'timetrial') ? [] : makeBots(CONFIG.race.totalRacers - 1, settings.diff, state.seed));
  // rebuild player car in chosen colour
  if (playerCar) scene.remove(playerCar);
  playerCar = makeVehicle('car', parseInt(settings.color), settings.model, true);
  cockpit = buildCockpit(parseInt(settings.color));
  playerCar.add(cockpit);
  scene.add(playerCar);
  driver.visible = false;
  for (const [, m] of trafficPool) scene.remove(m); trafficPool.clear();
  for (const [, m] of rivalMeshes) scene.remove(m); rivalMeshes.clear();
  gantry.position.set(0, 0, -raceLength); gantry.visible = true;
  garageStage.visible = false;
  applyStudio(false); // restore track fog/sky/lighting if coming from garage
  for (const m of [road, shoulder, ground, edgeL, edgeR, dashMesh, rumbleMesh, railMesh, postMesh]) m.visible = true;
  setTheme(env);
  state.cam = settings.cam;
  showScreen('race');
  toast(mode === 'practice' ? 'PRACTICE' : mode === 'timetrial' ? 'TIME TRIAL' : CONFIG.branding.tagline, 1700);
  try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch { /* desktop */ }
}

function showScreen(name) {
  state.screen = name;
  for (const id of ['menu', 'modes', 'garage', 'online', 'settings', 'pause', 'result', 'tutorial']) $(id).classList.add('hidden');
  const racing = name === 'race';
  $('hud').classList.toggle('hidden', !racing);
  $('touch').classList.toggle('hidden', !racing);
  $('hud').classList.toggle('extra', !!settings.hudExtra); // reel HUD only by default
  if (!racing) { for (const el of labelPool) el.style.display = 'none'; if ($(name)) $(name).classList.remove('hidden'); }
  if (name === 'menu') { renderMenuScores(); renderHomeSelectors?.(); }
  if (name === 'garage') renderGarage();
  if (name === 'online' && !online.code) renderLobby(null);
}
function toast(msg, ms = 2600) {
  const el = $('toast'); el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.add('hidden'), ms);
}
function renderMenuScores() {
  const rows = localScores().slice(0, 5);
  $('menu-best').textContent = rows.length
    ? `Best ${rows[0].score}` : '';
}
// Garage: model/colour pickers + stat bars (car rotates in live 3D behind panel)
function renderGarage() {
  const models = $('garage-models'), colors = $('garage-colors');
  models.innerHTML = Object.entries(CONFIG.carModels).map(([k, m]) =>
    `<button data-model="${k}" aria-pressed="${settings.model === k}">${m.short || m.label}</button>`).join('');
  colors.innerHTML = [...$('sel-color').options].map((o) =>
    `<button class="swatch" data-color="${o.value}" aria-label="${o.text}" aria-pressed="${settings.color === o.value}"
      style="background:#${parseInt(o.value).toString(16).padStart(6, '0')}"></button>`).join('');
  const M = CONFIG.carModels[settings.model] || CONFIG.carModels.essenza;
  $('garage-model-name').textContent = M.label;
  $('stat-speed').style.width = `${M.stats?.speed ?? 80}%`;
  $('stat-handling').style.width = `${M.stats?.handling ?? 80}%`;
  $('stat-presence').style.width = `${M.stats?.presence ?? 80}%`;
  if ($('stat-braking')) $('stat-braking').style.width = `${M.stats?.braking ?? 80}%`;
  if ($('stat-grip')) $('stat-grip').style.width = `${M.stats?.grip ?? 80}%`;
  if ($('car-lock')) $('car-lock').textContent = 'UNLOCKED';
  const wo = $('wheel-options');
  if (wo) wo.querySelectorAll('button').forEach((b) => {
    b.setAttribute('aria-pressed', String((settings.wheelStyle || 'sport') === b.dataset.wheel));
    b.onclick = () => { settings.wheelStyle = b.dataset.wheel; saveSettings(); renderGarage(); };
  });
  if ($('btn-inspect')) $('btn-inspect').onclick = () => { state.inspect = !state.inspect; toast(state.inspect ? 'Drag to inspect' : 'Inspect off', 1200); };
  if ($('btn-cockpit-preview')) $('btn-cockpit-preview').onclick = () => { settings.cam = 'cockpit'; saveSettings(); startRace({ mode: 'practice', env: settings.env }); };
  models.querySelectorAll('button').forEach((b) => b.onclick = () => {
    settings.model = b.dataset.model; $('sel-model').value = settings.model; saveSettings();
    if (playerCar) { scene.remove(playerCar); playerCar = null; } renderGarage();
  });
  colors.querySelectorAll('button').forEach((b) => b.onclick = () => {
    settings.color = b.dataset.color; $('sel-color').value = settings.color; saveSettings();
    if (playerCar) { scene.remove(playerCar); playerCar = null; } renderGarage();
  });
}

// ---------- Bots (shared logic in logic.js) ----------
function stepBot(bot, dt) {
  const ev = updateBot(bot, dt, state.traffic, state.raceLength, state.time);
  if (ev === 'crashed') {
    burst(new THREE.Vector3(bot.x, 1, -bot.dist), 0xff8a3d, 26);
    toast(`${bot.name} is out`, 1900); // elimination toast (reel) — always shown
  }
}

// ---------- Crash / finish ----------
function crashPlayer() {
  if (state.crashed || state.finished) return;
  state.crashed = true; state.crashT = 0; state.shake = 1; state.slowmo = 0.85; // impact slow-motion
  audio.crash(); buzz(220);
  burst(new THREE.Vector3(state.player.x, 1, -state.player.dist), 0xffd400, 52);
  // Driver ejection through windshield (OBSERVED signature moment)
  driver.visible = true;
  driver.position.set(state.player.x - 0.38, 1.15, -state.player.dist - 0.4);
  state.eject = { v: new THREE.Vector3((Math.random() - 0.5) * 3, 8.5, -Math.max(14, state.player.speed * 0.55)), rot: 0 };
  sendOnlineState(true);
  setTimeout(() => { if (state.crashed && !state.spectating) showResult(false); }, 2400);
}
function finishPlayer() {
  if (state.finished || state.crashed) return;
  state.finished = true;
  const timeBonus = Math.max(0, Math.round((state.timeLimit === Infinity ? 120 : state.timeLimit) - state.time) * CONFIG.scoring.timeBonusPerSec);
  state.score += CONFIG.scoring.finish + timeBonus;
  audio.tone(659, 0.25, 'square', 0.12); setTimeout(() => audio.tone(880, 0.4, 'square', 0.12), 180);
  sendOnlineState(true);
  submitScore({ name: state.player.name, score: state.score, environment: state.env, finishTime: +state.time.toFixed(2) });
  setTimeout(() => showResult(true), 900);
}
function showResult(won) {
  const pos = racePosition(state.player.dist, state.rivals);
  $('result-title').textContent = won ? 'FINISH!' : state.time >= state.timeLimit ? 'TIME UP' : 'CRASH!';
  $('result-kicker').textContent = won ? 'Clean finish' : '';
  $('result-text').textContent = won
    ? '' : '';
  const stat = (v, l) => `<div class="result-stat"><b>${v}</b><span>${l}</span></div>`;
  $('result-stats').innerHTML = '<div class="result-stats-grid">' +
    stat(`P${pos}/${state.rivals.length + 1}`, 'Position') +
    stat(`${(state.player.dist / 1000).toFixed(2)} km`, 'Distance') +
    stat(formatTime(state.time), 'Time') +
    stat(state.nearMisses, 'Near misses') + '</div>' +
    `<div id="result-seed">Score ${state.score} · Seed ${state.seed}</div>`;
  $('btn-spectate').style.display = state.rivals.some((r) => !r.crashed && !r.finished) ? '' : 'none';
  showScreen('result'); // HUD/touch stay hidden behind the end card
}

// ---------- Online ----------
const online = { ws: null, code: null, playerId: null, token: null, isHost: false, lastSend: 0, ping: null, pingT: 0 };
function wsUrl() { return settings.server || import.meta.env?.VITE_WS_URL || 'ws://localhost:8787'; }
function connectOnline(action) {
  $('online-status').textContent = `Connecting to ${wsUrl()} …`;
  try { online.ws?.close(); } catch { /* noop */ }
  const ws = new WebSocket(wsUrl());
  online.ws = ws;
  ws.onopen = () => ws.send(JSON.stringify({ ...action, name: sanitizeName(settings.name), environment: settings.env }));
  ws.onerror = () => { $('online-status').textContent = 'Cannot reach server.'; };
  ws.onclose = () => { if (state.screen === 'online') $('online-status').textContent = 'Disconnected.'; };
  ws.onmessage = (ev) => {
    let msg; try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.type === 'error') $('online-status').textContent = '❌ ' + msg.message;
    if (msg.type === 'joined') {
      online.code = msg.code; online.playerId = msg.playerId; online.token = msg.token; online.isHost = msg.isHost;
      localStorage.setItem('fastdrive-online', JSON.stringify({ code: msg.code, token: msg.token }));
      $('lobby').classList.remove('hidden');
      $('btn-start-online').classList.toggle('hidden', !msg.isHost);
      renderLobby(msg.room);
    }
    if (msg.type === 'lobby') renderLobby(msg.room);
    if (msg.type === 'race-start') {
      const humans = msg.room.players.filter((p) => p.id !== online.playerId).map((p, i) => ({
        id: p.id, name: p.name, isBot: false, x: 0, dist: 0, speed: 0, crashed: false, finished: false,
        color: CAR_COLORS[(i + 2) % CAR_COLORS.length], model: ['essenza','koenigsegg','peugeot'][i % 3], w: 1.9, l: 4.4, tx: 0, tdist: 0,
      }));
      // Bot fill: field is always 12 cars. Every client simulates the SAME fill
      // bots from the shared seed (seeded rng in logic.js) - no extra net traffic.
      const fillCount = Math.max(0, CONFIG.race.totalRacers - msg.room.players.length);
      const fill = makeBots(fillCount, settings.diff, msg.seed, humans.length);
      const rivals = [...humans, ...fill];
      startRace({ mode: 'online', seed: msg.seed, env: msg.environment, rivals, raceLength: msg.raceLength });
    }
    if (msg.type === 'pong') { online.ping = Math.round(performance.now() - msg.t); }
    if (msg.type === 'player-state') {
      const r = state.rivals.find((x) => x.id === msg.playerId);
      if (r) {
        r.speed = msg.state.speed; r.crashed = msg.state.crashed; r.finished = msg.state.finished;
        (r.buf ||= []).push({ t: performance.now(), x: msg.state.x, dist: msg.state.dist });
        if (r.buf.length > 14) r.buf.shift();
      }
    }
  };
}
function renderLobby(room) {
  const grid = $('lobby-grid');
  const players = room?.players || [];
  if (room) $('lobby-info').innerHTML =
    `<b>Room ${room.code}</b> ${room.isPublic ? '(public)' : '(private — share the code)'} · ${players.length}/${CONFIG.race.maxOnlinePlayers} humans · bots fill to 12 · track ${room.environment}`;
  const botNames = CONFIG.bots.names;
  let html = '';
  for (let i = 0; i < CONFIG.race.totalRacers; i++) {
    const p = players[i];
    if (p) html += `<div class="slot human"><span>${i + 1}. ${p.name}${p.id === room.hostId ? ' · HOST' : ''}</span><small>${p.connected ? 'READY' : 'AWAY'}</small></div>`;
    else if (room) html += `<div class="slot bot"><span>${i + 1}. ${botNames[(i - players.length + botNames.length) % botNames.length]}</span><small>BOT FILL</small></div>`;
    else html += `<div class="slot empty"><span>${i + 1}. —</span><small>OPEN</small></div>`;
  }
  grid.innerHTML = html;
}
function sendOnlineState(force = false) {
  if (state.mode !== 'online' || !online.ws || online.ws.readyState !== 1 || !state.player) return;
  const now = performance.now();
  if (!force && now - online.lastSend < 100) return;
  online.lastSend = now;
  if (now - online.pingT > 2000) { online.pingT = now; online.ws.send(JSON.stringify({ type: 'ping', t: now })); }
  online.ws.send(JSON.stringify({ type: 'state', state: { x: state.player.x, dist: state.player.dist, speed: state.player.speed, crashed: state.crashed, finished: state.finished } }));
}

// ---------- Input (keyboard + multi-touch) ----------
const keys = {};
addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
  if (e.key.toLowerCase() === 'c' && state.screen === 'race') cycleCam();
  if (e.key.toLowerCase() === 'h') { audio.init(); audio.horn(); }
  if (e.key === 'Escape') handleBack();
  if (e.key.toLowerCase() === 'p' && state.screen === 'race') togglePause();
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
// Robust multi-touch (V1.5 surge fix): pointer capture + pointerId tracking.
// pointerleave/pointercancel while captured are IGNORED (finger drift on
// Android fired them mid-hold -> GAS flickered -> speed sawtooth surge).
const gasGate = new ThrottleGate(60);
const btnPointers = new Map();
document.querySelectorAll('.touch-btn').forEach((btn) => {
  const k = btn.dataset.key;
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { btn.setPointerCapture(e.pointerId); } catch { /* older webview */ }
    if (!btnPointers.has(k)) btnPointers.set(k, new Set());
    btnPointers.get(k).add(e.pointerId);
    keys[k] = true; btn.classList.add('on'); state._inputT = performance.now(); audio.init();
    if (k === 'gas') gasGate.press(e.pointerId);
    if (k === 'horn') audio.horn();
    if (k === 'light') { state.headlights = !state.headlights; setTheme(state.env); }
  });
  const off = (e) => {
    e.preventDefault();
    btnPointers.get(k)?.delete(e.pointerId);
    if (k === 'gas') gasGate.release(e.pointerId, performance.now());
    if (!btnPointers.get(k)?.size) { keys[k] = false; btn.classList.remove('on'); }
  };
  btn.addEventListener('pointerup', off);
  // cancel/leave: only release if capture was lost AND pointer truly up.
  // With capture held these are drift artefacts — ignore for gas/steer.
  btn.addEventListener('pointercancel', (e) => { if (k !== 'gas') off(e); });
});
// Tilt steering (optional, permission-guarded; landscape gamma = roll)
let tiltSteer = 0;
addEventListener('deviceorientation', (e) => {
  if (!settings.tilt || e.gamma === null) return;
  const roll = Math.abs(e.gamma) > 45 ? e.beta : e.gamma; // landscape axes vary by device
  tiltSteer = clamp((roll || 0) / 28, -1, 1);
});
async function enableTilt() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== 'granted') { settings.tilt = false; toast('Tilt permission denied', 1800); return; }
    }
    toast('Tilt ON', 1400);
  } catch { settings.tilt = false; }
}
// Gamepad: left stick steer, RT gas, LT brake, X/Y camera, Start pause
const padPrev = {};
function pollGamepad() {
  const gp = navigator.getGamepads?.().find(Boolean);
  if (!gp) return null;
  const btn = (i) => !!gp.buttons[i]?.pressed;
  const edge = (name, down, fn) => { if (down && !padPrev[name]) fn(); padPrev[name] = down; };
  if (state.screen === 'race' || state.screen === 'pause') {
    edge('cam', btn(2) || btn(3), cycleCam);
    edge('pause', btn(9), () => togglePause());
    edge('horn', btn(0), () => { audio.init(); audio.horn(); });
  }
  const axis = gp.axes[0] || 0;
  return {
    steer: Math.abs(axis) > 0.12 ? axis : 0,
    gas: btn(7) || btn(5), brake: btn(6) || btn(4),
  };
}
function input() {
  let steer = 0;
  if (keys['arrowleft'] || keys['a'] || keys['left']) steer -= 1;
  if (keys['arrowright'] || keys['d'] || keys['right']) steer += 1;
  if (settings.tilt && Math.abs(tiltSteer) > 0.08) steer = tiltSteer;
  const pad = pollGamepad();
  if (pad && Math.abs(pad.steer) > Math.abs(steer)) steer = pad.steer;
  if (settings.invert) steer *= -1;
  return {
    steer: clamp(steer, -1, 1),
    gas: !!(keys['arrowup'] || keys['w'] || keys[' '] || pad?.gas || gasGate.held(performance.now())),
    brake: !!(keys['arrowdown'] || keys['s'] || keys['brake'] || pad?.brake),
  };
}
function cycleCam() {
  state.cam = state.cam === 'cockpit' ? 'chase' : state.cam === 'chase' ? 'top' : 'cockpit';
  toast(`Camera: ${state.cam}`, 1100);
}
function togglePause(force) {
  if (state.screen !== 'race' && force === undefined) return;
  state.paused = force !== undefined ? force : !state.paused;
  $('pause').classList.toggle('hidden', !state.paused);
  if (state.paused) state.screen = 'pause'; else state.screen = 'race';
}
function handleBack() {
  if (state.spectating) { state.spectating = false; showResult(false); return; }
  if (state.screen === 'race') togglePause(true);
  else if (state.screen === 'pause') togglePause(false);
  else if (['online', 'settings', 'result', 'modes', 'garage'].includes(state.screen)) showScreen('menu');
}
document.addEventListener('visibilitychange', () => { if (document.hidden && state.screen === 'race' && !state.crashed) togglePause(true); });
// Capacitor Android back button (guarded; no-op on web)
try {
  const App = window.Capacitor?.Plugins?.App;
  App?.addListener?.('backButton', handleBack);
} catch { /* web */ }

// ---------- Per-frame update ----------
function updateRace(dt) {
  const p = state.player;
  p.px = p.x; p.pdist = p.dist;
  for (const r of state.rivals) { r.px = r.x; r.pdist = r.dist; }
  if (state.countdown > 0) {
    state.countdown -= dt;
    const el = $('countdown');
    el.classList.remove('hidden');
    const n = state.countdown > 0.6 ? Math.ceil(state.countdown - 0.6) : 0;
    if (n !== state.lastCount) {
      state.lastCount = n;
      el.textContent = n > 0 ? String(n) : 'GO!';
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      audio.countBeep(n === 0);
      buzz(n === 0 ? 60 : 25);
    }
    if (state.countdown <= 0) el.classList.add('hidden');
    return;
  }
  if (!state.crashed && !state.finished) state.time += dt;
  if (state.timeLimit !== Infinity && state.time >= state.timeLimit && !state.finished && !state.crashed) {
    state.crashed = true; showResult(false); return;
  }
  // Traffic moves forward slower than racers (predictable seeded pattern)
  for (const v of state.traffic) { v.pdist = v.dist; if (v.dist > p.dist - 80 && v.dist < p.dist + 500) v.dist += v.speed * dt; }

  if (!state.crashed && !state.spectating) {
    const inp = input(); state._gas = inp.gas;
    const throttle = inp.gas && !keys['arrowup'] && !keys['w'] ? gasGate.step(performance.now(), dt) : (inp.gas ? 1 : gasGate.step(performance.now(), dt));
    p.speed = stepSpeedSmooth(p.speed, throttle, inp.brake, dt); // monotonic held, soft limit
    if (Math.abs(p.x) > ROAD_HALF) { p.speed = Math.max(0, p.speed - CONFIG.speeds.shoulderDrag * dt); } // shoulder: drag only, NO shake (V1.4)
    const H = CONFIG.handling[settings.handling] || CONFIG.handling.arcade;
    const latVel = stepSteering(p, inp.steer, p.speed, dt, H, settings.sens);
    p.x = clamp(p.x + latVel * dt * (p.speed > 2 ? 1 : 0), -ROAD_HALF - 1.2, ROAD_HALF + 1.2);
    p.dist += p.speed * dt;
    // Collision + near miss
    for (const v of state.traffic) {
      const dz = v.dist - p.dist;
      if (dz < -14 || dz > 16) continue;
      if (checkCollision(p, v)) { crashPlayer(); break; }
      if (!v.passed && dz < 0) {
        v.passed = true;
        if (isNearMiss(p, v) && p.speed > 24) {
          const pts = nearMissPoints(p.speed * 3.6, Math.abs(p.x - v.x) - (p.w + v.w) / 2);
          state.nearMisses++; state.score += pts;
          toast(`NEAR MISS +${pts}`, 1100); audio.whoosh(clamp(p.speed / MAX_SPEED, 0, 1)); buzz(12); // no camera shake on near-miss
        } else if (p.speed > 30) state.score += CONFIG.scoring.cleanOvertake;
      }
    }
    if (p.dist >= state.raceLength) finishPlayer();
  } else if (state.crashed) {
    p.speed = Math.max(0, p.speed - 60 * dt); p.dist += p.speed * dt;
    state.crashT += dt;
  }
  // Ejection physics
  if (state.eject && driver.visible) {
    const e = state.eject;
    e.v.y -= 22 * dt;
    driver.position.addScaledVector(e.v, dt);
    e.rot += dt * 9; driver.rotation.set(e.rot, e.rot * 0.6, e.rot * 0.4);
    if (driver.position.y < 0.45) { driver.position.y = 0.45; e.v.y *= -0.32; e.v.x *= 0.7; e.v.z *= 0.7; if (Math.abs(e.v.y) < 1.2) { e.v.set(0, 0, 0); driver.rotation.set(-Math.PI / 2, 0, 0.4); } }
  }
  const packDist = state.rivals.length
    ? state.rivals.reduce((a, r) => a + r.dist, state.player.dist) / (state.rivals.length + 1) : state.player.dist;
  for (const r of state.rivals) {
    if (r.isBot) { r.packDist = packDist; stepBot(r, dt); }
    else { // online: sample interpolation buffer 130 ms in the past, smooth corrections
      const buf = r.buf;
      if (buf && buf.length) {
        const target = performance.now() - 130;
        let a = buf[0], b = buf[buf.length - 1];
        for (let i = 0; i < buf.length - 1; i++) if (buf[i].t <= target && buf[i + 1].t >= target) { a = buf[i]; b = buf[i + 1]; break; }
        const span = Math.max(1, b.t - a.t);
        const f = clamp((target - a.t) / span, 0, 1);
        const gx = a.x + (b.x - a.x) * f;
        const gd = a.dist + (b.dist - a.dist) * f + Math.max(0, (performance.now() - 130 - b.t) / 1000) * (r.speed || 0) * 0.6;
        const k = Math.min(1, dt * 10); // eased correction, never a teleport snap
        r.x += (gx - r.x) * k;
        r.dist += (gd - r.dist) * k;
      }
    }
  }
  sendOnlineState();
  state._audioDirty = true; // audio updated once per render frame, not per physics step
}

// ---------- Render sync (pooling: only nearby vehicles get meshes) ----------
let frameDt = 1 / 60, renderAlpha = 1;
const _camTarget = new THREE.Vector3(), _lookTarget = new THREE.Vector3(), _labelV = new THREE.Vector3();
const _ip = { x: 0, dist: 0 }, _ir = { x: 0, dist: 0 };
const interpInto = (o, out) => {
  out.x = (o.px ?? o.x) + (o.x - (o.px ?? o.x)) * renderAlpha;
  out.dist = (o.pdist ?? o.dist) + (o.dist - (o.pdist ?? o.dist)) * renderAlpha;
  return out;
};
function syncMeshes() {
  const rawP = state.player || { x: 0, dist: 0, speed: 0, steer: 0 };
  const ip = interpInto(rawP, _ip);
  const p = { ...rawP, x: ip.x, dist: ip.dist };
  const focusDist = state.spectating ? (leader()?.dist ?? p.dist) : p.dist;
  const focusX = state.spectating ? (leader()?.x ?? p.x) : p.x;
  // World follows focus
  const snapZ = -Math.floor(focusDist / 24) * 24;
  ground.position.z = snapZ - 200; shoulder.position.z = snapZ - 200; road.position.z = snapZ - 200;
  edgeL.position.z = snapZ - 200; edgeR.position.z = snapZ - 200;
  syncRoadFurniture(focusDist);
  asphaltTex.offset.y = (focusDist / 12.07) % 1;
  groundTex.offset.y = (focusDist / 16.5) % 1; shoulderTex.offset.y = (focusDist / 8.4) % 1;
  for (const prop of scenery) {
    if (prop.dist < focusDist - 60 && !prop.sign) prop.dist += prop.span || 1596;
    if (prop.sign && prop.dist < focusDist - 60) prop.dist += 4000;
    prop.group.visible = prop.dist > focusDist - 55 && prop.dist < focusDist + (qualityStep >= 2 ? 300 : 430); // cull: draw-call budget
    if (!prop.group.visible) continue;
    prop.group.position.z = -prop.dist;
    prop.group.position.x = prop.x;
  }
  sunBall.position.set(focusX - 90, THEMES[state.env]?.bigSun ? 34 : 95, -focusDist - 420);
  sunGlow.position.copy(sunBall.position);
  moonBall.position.set(focusX + 80, 105, -focusDist - 420);
  snow.position.z = -focusDist;
  skyDome.position.set(focusX, 0, -focusDist);
  for (const c of clouds) {
    if (c.position.z > -focusDist + 60) c.position.z -= 640;
    c.position.x += frameDt * 1.1; if (c.position.x > 220) c.position.x = -220;
  }
  if (snow.visible) { snow.rotation.y += 0.0006; snow.position.y = -((performance.now() / 90) % 28); }
  // Player car
  if (playerCar) {
    playerCar.position.set(p.x, 0, -p.dist);
    playerCar.rotation.y = -(p.steer || 0) * 0.14;
    playerCar.rotation.z += (((p.steer || 0) * 0.04 * clamp(p.speed / 60, 0, 1)) - playerCar.rotation.z) * (1 - Math.exp(-6 * frameDt));
    if (playerCar.userData.body) playerCar.userData.body.rotation.x = 0; // no accel pitch (surge)
    if (playerCar.userData.brakeMat) playerCar.userData.brakeMat.emissiveIntensity = keys['brake'] || keys['arrowdown'] || keys['s'] ? 2.6 : 0.55;
    const cockpitView = state.cam === 'cockpit' && !state.crashed && !state.spectating && !settings.hideCockpit;
    cockpit.visible = cockpitView;
    playerCar.userData.body.visible = !cockpitView;
    if (cockpit.userData.wheel) cockpit.userData.wheel.rotation.z = -(p.steer || 0) * 1.5;
    if (cockpit.userData.needles) {
      const sweep = state.countdown > 0 ? Math.sin((CONFIG.race.countdown - state.countdown) / CONFIG.race.countdown * Math.PI) : 0;
      const rpm01 = clamp((p.speed / MAX_SPEED) * 6 % 1, 0, 1);
      cockpit.userData.needles[0].rotation.z = 2.25 - Math.max(sweep, clamp(p.speed / MAX_SPEED, 0, 1)) * 4.5;
      cockpit.userData.needles[1].rotation.z = 2.25 - Math.max(sweep, rpm01) * 4.5;
      cockpit.position.y = 0; // rigid cockpit, zero dash shake
      if (cockpit.userData.ambient) cockpit.userData.ambient.material.color.set(
        state.traffic.some((v) => v.dist - p.dist > 0 && v.dist - p.dist < 26 && Math.abs(v.x - p.x) < 2.1) ? 0xff3344 : 0x35d0ff);
    }
    spinWheels(playerCar, p.speed, frameDt);
    for (const fp of playerCar.userData.frontPivots || []) fp.rotation.y = -(p.steer || 0) * 0.42;
    headlight.position.set(p.x, 1.1, -p.dist - 1);
    headlight.target.position.set(p.x + (p.steer || 0) * 4, 0.4, -p.dist - 55);
  }
  // Traffic pool
  const seen = syncMeshes._seen || (syncMeshes._seen = new Set()); seen.clear();
  for (const v of state.traffic) {
    if (v.dist < focusDist - 45 || v.dist > focusDist + 200) continue;
    seen.add(v.id);
    let mesh = trafficPool.get(v.id);
    if (!mesh) {
      if (trafficPool.size >= 26) continue;
      const model = ['sedan','hatch','suv','essenza','koenigsegg','peugeot'][Math.abs(v.id) % 6];
      const fi = trafficFree.findIndex((m) => m.userData.vehicleType === v.type && (v.type !== 'car' || m.userData.vehicleModel === model));
      if (fi >= 0) { mesh = trafficFree.splice(fi, 1)[0]; recolorVehicle(mesh, CAR_COLORS[v.color % CAR_COLORS.length]); setVehicleGhost(mesh, 1); }
      else mesh = makeVehicle(v.type, CAR_COLORS[v.color % CAR_COLORS.length], model);
      mesh.visible = true;
      trafficPool.set(v.id, mesh); scene.add(mesh);
    }
    const vd = (v.pdist ?? v.dist) + (v.dist - (v.pdist ?? v.dist)) * renderAlpha;
    mesh.position.set(v.x, 0, -vd);
    // Edge-aware: long truck/bus rear is much closer than its centre, so fade
    // by nearest-edge distance (extra half-length beyond a car), not centre.
    ghostStep(mesh, vd - p.dist - Math.max(0, ((v.l || 4.4) - 4.4) / 2), v.x - p.x); // near traffic fades, far solid
    mesh.rotation.z = Math.sin(v.id * 7.3) * 0.004;
    if (mesh.userData.brakeMat) mesh.userData.brakeMat.emissiveIntensity = (v.dist - focusDist < 55 && p.speed > v.speed + 18) ? 1.9 : 0.55;
    spinWheels(mesh, v.speed, frameDt);
  }
  for (const [id, mesh] of trafficPool) if (!seen.has(id)) { scene.remove(mesh); trafficPool.delete(id); if (trafficFree.length < 30) trafficFree.push(mesh); }
  // Rivals + name tags (OBSERVED floating tags, e.g. KAI)
  let labelIdx = 0;
  const shownTags = [];
  const rivalsByGap = state._sorted || (state._sorted = []);
  if (!state._sortT || performance.now() - state._sortT > 220 || rivalsByGap.length !== state.rivals.length) {
    state._sortT = performance.now();
    rivalsByGap.length = 0; rivalsByGap.push(...state.rivals);
    rivalsByGap.sort((a, b) => Math.abs(a.dist - p.dist) - Math.abs(b.dist - p.dist));
  }
  for (const r of rivalsByGap) {
    let mesh = rivalMeshes.get(r.id);
    if (!mesh) { mesh = makeVehicle('car', r.color, r.model); rivalMeshes.set(r.id, mesh); scene.add(mesh); }
    const near = Math.abs(r.dist - focusDist) < 240 && r.dist > focusDist - 16;
    mesh.visible = near;
    const ghostOp = near ? ghostStep(mesh, r.dist - p.dist, r.x - p.x) : 1;
    if (near) {
      const ir = interpInto(r, _ir);
      mesh.position.set(ir.x, 0, -ir.dist);
      mesh.rotation.y = r.crashed ? 0.7 : clamp((r.targetX ?? r.x) - r.x, -1, 1) * -0.07;
      mesh.rotation.z = clamp((r.x - (r.px ?? r.x)) * 0.22, -0.05, 0.05);
      spinWheels(mesh, r.speed || 0, frameDt);
      const gapM = r.dist - p.dist;
      const tagMode = settings.nameTags || 'minimal';
      const maxTags = tagMode === 'on' ? 6 : 3;
      const maxGap = tagMode === 'on' ? 150 : 115;
      if (tagMode !== 'off' && labelIdx < labelPool.length && gapM > 1.5 && gapM < maxGap && !state.spectating && state.countdown <= 0) {
        const v = _labelV.set(ir.x, 2.75, -ir.dist).project(camera);
        const el = labelPool[labelIdx++];
        const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
        // Minimal: never sit on the centre driving line at distance (Kabir screenshot fix)
        const blocksCentre = tagMode === 'minimal' && gapM > 42 && sx > innerWidth * 0.40 && sx < innerWidth * 0.60;
        if (v.z < 1 && shownTags.length < maxTags && !blocksCentre && !shownTags.some((t) => Math.abs(t.x - sx) < 64 && Math.abs(t.y - sy) < 22)) {
          shownTags.push({ x: sx, y: sy });
          el.style.display = '';
          const fade = (gapM < 30 ? 0.92 : Math.max(0.35, 0.92 - (gapM - 30) / 130)) ; // name tags stay visible (V1.6)
          const scale = gapM < 30 ? 1 : Math.max(0.72, 1 - (gapM - 30) / 320);
          el.style.left = '0px'; el.style.top = '0px';
          el.style.opacity = fade.toFixed(2);
          el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-100%) scale(${scale.toFixed(2)})`;
          const gap = Math.round(r.dist - p.dist);
          const txt = `${r.crashed ? 'OUT · ' : ''}${r.name}<small>${gap >= 0 ? '+' : ''}${gap} m</small>`;
          if (el._txt !== txt) { el._txt = txt; el.innerHTML = txt; }
        } else el.style.display = 'none';
      }
    }
  }
  for (; labelIdx < labelPool.length; labelIdx++) labelPool[labelIdx].style.display = 'none';
  // Particles
  for (const pt of particles) {
    if (pt.life <= 0) continue;
    pt.life -= frameDt; pt.v.y -= 18 * frameDt;
    pt.m.position.addScaledVector(pt.v, frameDt);
    pt.m.rotation.x += 11 * frameDt; pt.m.rotation.y += 9 * frameDt;
    if (pt.life <= 0) pt.m.visible = false;
  }
  updateCamera(focusX, focusDist, ip);
  const nowMs = performance.now();
  if (!syncMeshes._hudT || nowMs - syncMeshes._hudT > 80) { syncMeshes._hudT = nowMs; updateHud(); } // DOM throttle
}
function leader() { return [...state.rivals].filter((r) => !r.crashed).sort((a, b) => b.dist - a.dist)[0]; }
function updateCamera(focusX, focusDist, ip) {
  const raw = state.player || { x: 0, dist: 0, speed: 0, steer: 0 };
  const p = ip ? { ...raw, x: ip.x, dist: ip.dist } : raw; // SAME interpolated state as world
  const speed01 = clamp((state.spectating ? (leader()?.speed || 0) : raw.speed) / MAX_SPEED, 0, 1);
  const fovTarget = (settings.fov || 78) + speed01 * 10; // speed-only, rate-limited
  const nf = camera.fov + clamp(fovTarget - camera.fov, -6 * frameDt, 6 * frameDt);
  if (Math.abs(nf - camera.fov) > 0.01) { camera.fov = nf; camera.updateProjectionMatrix(); }
  state.shake = Math.max(0, state.shake - frameDt * 1.9);
  const shAmt = state.crashed ? state.shake : 0;
  const shX = Math.sin(performance.now()*0.09) * shAmt * 0.22, shY = Math.cos(performance.now()*0.11) * shAmt * 0.16;
  if (state.crashed && state.crashT < 2.6 && !state.spectating) {
    camera.position.set(p.x + 13, 3.2, -p.dist - 6);
    camera.lookAt(driver.visible ? driver.position : _lookTarget.set(p.x, 1, -p.dist - 8));
  } else if (state.cam === 'cockpit' && !state.spectating) {
    camera.position.set(p.x - 0.38 + shX * 0.3, 1.50 + shY * 0.3, -p.dist + 0.55); // rigid lock
    camera.lookAt(p.x - 0.38 + (raw.steer || 0) * 1.6, 1.02, -p.dist - 30);
  } else if (state.cam === 'top') {
    camera.position.set(focusX * 0.55, 36, -focusDist + 22);
    camera.lookAt(focusX * 0.7, 0, -focusDist - 27);
  } else { // chase: rigid offset, NO speed pullback
    camera.position.set(focusX * 0.86 + shX, 3.6 + shY, -focusDist + 12.5);
    camera.lookAt(focusX + (raw.steer || 0) * 1.0, 1.0, -focusDist - 30);
  }
}
const _hudCache = {};
function setText(id, txt) { if (_hudCache[id] !== txt) { _hudCache[id] = txt; $(id).textContent = txt; } }
function updateHud() {
  const p = state.player; if (!p) return;
  setText('hud-dist', `${(Math.max(0, p.dist) / 1000).toFixed(2)} km`);
  setText('hud-time', formatTime(state.time) + (state.timeLimit !== Infinity ? ` / ${formatTime(state.timeLimit)}` : ''));
  const pingEl = $('hud-ping');
  const showPing = state.mode === 'online';
  pingEl.classList.toggle('hidden', !showPing);
  if (showPing) setText('hud-ping', online.ping === null ? '● -- ms' : `● ${online.ping} ms`);
  const sl = $('speedlines');
  const target = settings.postfx && state.screen === 'race' ? clamp((p.speed / MAX_SPEED - 0.45) * 1.5, 0, 0.75) : 0;
  if (Math.abs(target - (sl._op || 0)) > 0.04) { sl._op = target; sl.style.opacity = target.toFixed(2); sl.style.display = target > 0.02 ? 'block' : 'none'; }
  setText('hud-speed', `${Math.round(p.speed * 3.6)} km/h`);
  const pos = racePosition(p.dist, state.rivals);
  setText('hud-meta', `P${pos}/${state.rivals.length + 1} · near misses ${state.nearMisses} · score ${state.score}`);
  $('progress-fill').style.transform = `scaleX(${clamp(p.dist / state.raceLength, 0, 1).toFixed(3)})`;
  let ahead = null, behind = null;
  if (settings.hudExtra || state.spectating) for (const r of state.rivals) {
    if (r.dist > p.dist) { if (!ahead || r.dist < ahead.dist) ahead = r; }
    else if (!behind || r.dist > behind.dist) behind = r;
  }
  if (settings.hudExtra) { // side leaderboard (reel) — extra HUD only, throttled with HUD
    const rows = [{ name: p.name || 'YOU', dist: p.dist, out: state.crashed, me: true },
      ...state.rivals.map((r) => ({ name: r.name, dist: r.dist, out: r.crashed }))].sort((a, b) => b.dist - a.dist);
    const sig = rows.map((r) => `${r.name}${r.out ? '!' : ''}`).join('|');
    if (sig !== updateHud._boardSig) {
      updateHud._boardSig = sig;
      $('hud-board').innerHTML = rows.map((r, i) =>
        `<div class="board-row${r.me ? ' me' : ''}${r.out ? ' out' : ''}"><span>${i + 1}</span>${r.name}${r.out ? '<em>OUT</em>' : ''}</div>`).join('');
    }
  }
  setText('hud-gap', state.spectating ? `Spectating ${leader()?.name || ''}` :
    [ahead ? `▲ ${ahead.name} +${Math.round(ahead.dist - p.dist)}m` : '', behind ? `▼ ${behind.name} -${Math.round(p.dist - behind.dist)}m` : ''].filter(Boolean).join('  '));
}

// ---------- Auto quality: FPS monitor drops pixel ratio/shadows to hold 60 ----------
let fpsEma = 60, fpsCooldown = 0, qualityStep = 0;
function fpsMonitor(now) {
  if (settings.quality !== 'auto' || state.screen !== 'race' || state.time < 4) return;
  const dtMs = now - (fpsMonitor._last || now); fpsMonitor._last = now;
  if (dtMs > 0 && dtMs < 5000) fpsEma = fpsEma * 0.92 + (1000 / dtMs) * 0.08;
  if (now < fpsCooldown) return;
  if (fpsEma < 48 && qualityStep < 3) { // drop effects/scenery first, resolution LOCKED
    qualityStep++; fpsCooldown = now + 8000;
    if (qualityStep >= 1) document.body.classList.add('no-postfx');
    if (qualityStep >= 3 && fpsEma < 32 && renderScale > 0.85) {
      renderScale = Math.max(0.85, renderScale - 0.25); // emergency once, never oscillates up in race
      renderer.setPixelRatio(renderScale); resize();
    }
  } else if (fpsEma > 57 && qualityStep > 0 && state.screen !== 'race') qualityStep = 0;
}

// ---------- Main loop ----------
let lastT = performance.now(), menuAngle = 0, accumulator = 0, mirrorTick = 0;
let _lastRender = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const cap = settings.fpsCap === 0 ? 999 : (settings.fpsCap || 120);
  if (cap < 120 && now - _lastRender < 1000 / cap - 0.5) return;
  _lastRender = now;
  if (state.screen === 'pause') pollGamepad();
  fpsMonitor(now); window.__fdRecordFrame?.((now - (loop._pt || now))); loop._pt = now;
  const rawDt = Math.min(CONFIG.physics.maxFrame, Math.max(0.0001, (now - lastT) / 1000)); lastT = now;
  frameDt = rawDt;
  // Impact slow-motion eases back to full speed
  let timeScale = 1;
  if (state.slowmo > 0) { state.slowmo -= rawDt; timeScale = 0.32 + 0.68 * clamp(1 - state.slowmo / 0.85, 0, 1); }
  const dt = rawDt * timeScale;
  if ((state.screen === 'race' || state.screen === 'result' || state.screen === 'pause') && state.player) {
    if (state.screen === 'race') {
      // Fixed-timestep physics (120 Hz) + render interpolation between steps
      accumulator += dt;
      const step = CONFIG.physics.step;
      let guard = 0;
            while (accumulator >= step && guard++ < 6) { updateRace(step); accumulator -= step; }
      if (guard >= 6) accumulator = Math.min(accumulator, step); // drop debt: no spiral, no leap
      renderAlpha = clamp(accumulator / step, 0, 1);
      
    } else renderAlpha = 1;
    syncMeshes();
    if (state._audioDirty && state.player) { state._audioDirty = false;
      audio.update(Math.min(1, state.player.speed / MAX_SPEED), !state.crashed && !state.finished, state._gas ? 1 : 0); }
  } else {
    // Animated menu backdrop: slow orbit over the highway
    menuAngle += dt * 0.12;
    if (!playerCar) {
      playerCar = makeVehicle('car', parseInt(settings.color), settings.model, true);
      cockpit = buildCockpit(parseInt(settings.color)); playerCar.add(cockpit); scene.add(playerCar);
      state.player = { x: 0, dist: 0, speed: 0, steer: 0, name: settings.name };
      state.traffic = generateTraffic('menu-demo', 3000, 0.5);
      state.rivals = makeBots(5, 'normal', 'menu');
      setTheme(settings.env);
    }
    const inGarage = state.screen === 'garage';
    applyStudio(inGarage);
    garageStage.visible = inGarage;
    garageStage.position.set(0, 0.02, -6); garageStage.scale.setScalar(1);
    if (inGarage) {
      // Hero framing: car large, fully left of the panel, slow turntable
      // oscillation through flattering 3/4 angles (never rear-on or hidden).
      playerCar.position.set(0, 0.10, -6);
      playerCar.scale.setScalar(1.14);
      playerCar.rotation.set(0, 0.62 + (state.heroYaw || 0) + (state.inspect ? 0 : Math.sin(menuAngle * 1.15) * 0.30), 0);
    } else {
      playerCar.position.set(0.4, 0, -10.5);
      playerCar.scale.setScalar(1.06);
      playerCar.rotation.set(0, 0.55 + (state.heroYaw || 0) * 0.4 + Math.sin(menuAngle * 0.7) * 0.22, 0); // slow showcase sway, no spin
    }
    spinWheels(playerCar, 0, dt); // stationary showcase: wheels must NOT spin (V1.5 shake)
    for (const [, m] of rivalMeshes) m.visible = false;
    ground.position.z = -200; shoulder.position.z = -200; road.position.z = -200;
    edgeL.position.z = -200; edgeR.position.z = -200;
    syncRoadFurniture(0);
    skyDome.position.set(0, 0, 0);
    for (const prop of scenery) { prop.group.visible = state.screen !== 'garage' && prop.dist > 26; prop.group.position.z = -prop.dist; prop.group.position.x = prop.x; }
    const showRoad = state.screen !== 'garage';
    for (const m of [road, shoulder, edgeL, edgeR, dashMesh, rumbleMesh, railMesh, postMesh]) m.visible = showRoad;
    ground.visible = showRoad;
    if (inGarage) {
      // Look right of the car so it sits in the left ~58% of frame, clear of panel.
      camera.position.set(Math.sin(menuAngle * 0.5) * 0.55, 1.72, 1.15);
      camera.lookAt(2.05, 0.62, -6);
    } else {
      camera.position.set(Math.sin(menuAngle * 0.45) * 1.6, 2.35 + Math.sin(menuAngle * 0.3) * 0.18, 3.6 + Math.cos(menuAngle * 0.45) * 0.7);
      camera.lookAt(0.4, 0.65, -10);
    }
    camera.fov += ((inGarage ? 50 : 62) - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
    cockpit.visible = false; playerCar.userData.body.visible = true;
    if (state.screen === 'garage') { for (const [, m] of trafficPool) m.visible = false; } else syncMenuBackdrop(dt);
  }
  // Live rear-view mirror (cockpit only, every 2nd frame, off on low quality)
  if (state.screen === 'race' && state.cam === 'cockpit' && !state.crashed && settings.quality !== 'low' && (settings.quality === 'high' || fpsEma > 34) && state.player && (mirrorTick++ % 3 === 0)) {
    const p = state.player;
    mirrorCam.position.set(camera.position.x, 1.5, camera.position.z + 0.05);
    mirrorCam.lookAt(camera.position.x, 1.1, camera.position.z + 60);
    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(mirrorRT);
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(prevRT);
  }
  renderer.render(scene, camera);
}
function syncMenuBackdrop(dt) {
  // gentle traffic drift behind menu
  for (const v of state.traffic) { v.dist -= v.speed * dt * 0.4; if (v.dist < -60) v.dist += 900; }
  const keep = state.player; state.player = { x: 0, dist: 0, speed: 0, steer: 0 };
  // reuse traffic pooling only
  const seen = new Set();
  for (const v of state.traffic) {
    if (v.dist < -45 || v.dist > 300) continue;
    seen.add(v.id);
    let mesh = trafficPool.get(v.id);
    if (!mesh && trafficPool.size < 26) { mesh = makeVehicle(v.type, CAR_COLORS[v.color % CAR_COLORS.length], ['sedan','hatch','suv','essenza','koenigsegg','peugeot'][Math.abs(v.id) % 6]); trafficPool.set(v.id, mesh); scene.add(mesh); }
    if (mesh) mesh.position.set(v.x, 0, -v.dist);
  }
  for (const [id, mesh] of trafficPool) if (!seen.has(id)) { scene.remove(mesh); trafficPool.delete(id); }
  state.player = keep;
}

// ---------- UI wiring ----------
function readMenu() {
  settings.name = sanitizeName($('inp-name').value);
  settings.env = $('sel-env').value; settings.diff = $('sel-diff').value;
  settings.color = $('sel-color').value; settings.model = $('sel-model').value;
  saveSettings();
}
const urlSeed = new URLSearchParams(location.search).get('seed'); // shareable/reproducible traffic seed
$('btn-bots').onclick = () => { readMenu(); startRace({ mode: 'bots', env: settings.env, seed: urlSeed || undefined }); };
$('btn-timetrial').onclick = () => { readMenu(); startRace({ mode: 'timetrial', env: settings.env, seed: urlSeed || undefined }); };
$('btn-practice').onclick = () => { readMenu(); startRace({ mode: 'practice', env: settings.env, seed: urlSeed || undefined }); };
$('btn-online').onclick = () => { readMenu(); $('inp-server').value = settings.server || wsUrl(); showScreen('online'); };
$('btn-modes').onclick = () => { readMenu(); showScreen('modes'); };
$('btn-garage').onclick = () => { readMenu(); showScreen('garage'); };
$('btn-mode-bots').onclick = () => { readMenu(); startRace({ mode: 'bots', env: settings.env, seed: urlSeed || undefined }); };
$('btn-mode-online').onclick = () => { readMenu(); $('inp-server').value = settings.server || wsUrl(); showScreen('online'); };
$('btn-settings').onclick = () => showScreen('settings');
$('btn-fullscreen').onclick = () => { userGestured = true; goFullscreen(); };
document.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { audio.init(); audio.click(); }));
document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => showScreen(b.dataset.back); });
$('btn-create').onclick = () => { settings.server = $('inp-server').value.trim(); saveSettings(); connectOnline({ type: 'create' }); };
$('btn-join').onclick = () => { settings.server = $('inp-server').value.trim(); saveSettings(); connectOnline({ type: 'join', code: $('inp-code').value.trim().toUpperCase() }); };
$('btn-match').onclick = () => { settings.server = $('inp-server').value.trim(); saveSettings(); connectOnline({ type: 'matchmake' }); };
$('btn-start-online').onclick = () => online.ws?.send(JSON.stringify({ type: 'start' }));
$('btn-pause').onclick = () => togglePause(true);
$('btn-cam').onclick = cycleCam;
$('btn-pause-sound') && ($('btn-pause-sound').onclick = () => { settings.sound = !settings.sound; saveSettings(); toast(settings.sound ? 'Sound on' : 'Sound off', 1000); });
$('btn-pause-light') && ($('btn-pause-light').onclick = () => { state.headlights = !state.headlights; setTheme(state.env); toast(state.headlights ? 'Headlights on' : 'Headlights off', 1000); });
$('btn-pause-horn') && ($('btn-pause-horn').onclick = () => { audio.init(); audio.horn(); });
$('btn-resume').onclick = () => togglePause(false);
$('btn-restart-pause').onclick = () => { state.paused = false; $('pause').classList.add('hidden'); startRace({ mode: state.mode === 'online' ? 'bots' : state.mode, env: state.env }); };
$('btn-quit-pause').onclick = () => { state.paused = false; $('pause').classList.add('hidden'); showScreen('menu'); };
$('btn-again').onclick = () => startRace({ mode: state.mode === 'online' ? 'bots' : state.mode, env: state.env });
$('btn-quit-result').onclick = () => showScreen('menu');
$('btn-spectate').onclick = () => {
  state.spectating = true; $('result').classList.add('hidden'); state.screen = 'race';
  toast(leader()?.name || '', 1800);
};
$('sel-env').onchange = () => { settings.env = $('sel-env').value; saveSettings(); setTheme(settings.env); };
for (const id of ['sel-color', 'sel-model']) $(id).onchange = () => {
  readMenu();
  if (playerCar) { scene.remove(playerCar); playerCar = null; } // menu loop rebuilds in new colour/model
};
// Settings binding
function bindSettings() {
  $('inp-name').value = settings.name; $('sel-env').value = settings.env;
  $('sel-diff').value = settings.diff; $('sel-color').value = settings.color; $('sel-model').value = settings.model;
  $('set-sound').checked = settings.sound; $('set-music').checked = settings.music;
  $('set-hud').checked = settings.hudExtra; $('set-tilt').checked = settings.tilt; $('set-sens').value = settings.sens;
  $('set-invert').checked = settings.invert; $('set-quality').value = settings.quality; $('set-cam').value = settings.cam;
  $('set-handling').value = settings.handling; $('set-touch-size').value = settings.touchSize;
  $('set-touch-pos').value = settings.touchPos; $('set-postfx').checked = settings.postfx; $('set-tags').value = settings.nameTags || 'minimal'; $('set-ghost').checked = settings.ghostNearby !== false; if ($('set-ghost-strength')) $('set-ghost-strength').value = settings.ghostStrength ?? 0.55; $('set-hide-cockpit').checked = !!settings.hideCockpit;
  if ($('set-fps')) $('set-fps').value = String(settings.fpsCap || 60);
  if ($('set-fov')) $('set-fov').value = settings.fov || 78;
  const upd = () => {
    if ($('set-fps')) settings.fpsCap = +$('set-fps').value;
    if ($('set-fov')) { settings.fov = +$('set-fov').value; if ($('set-fov-val')) $('set-fov-val').textContent = settings.fov + '°'; }
    settings.sound = $('set-sound').checked; settings.music = $('set-music').checked;
    settings.hudExtra = $('set-hud').checked; settings.tilt = $('set-tilt').checked;
    if (settings.tilt) enableTilt(); settings.sens = +$('set-sens').value;
    settings.invert = $('set-invert').checked; settings.quality = $('set-quality').value; settings.cam = $('set-cam').value;
    settings.handling = $('set-handling').value; settings.touchSize = +$('set-touch-size').value;
    settings.touchPos = $('set-touch-pos').value; settings.postfx = $('set-postfx').checked; settings.nameTags = $('set-tags').value; settings.ghostNearby = $('set-ghost').checked; if ($('set-ghost-strength')) settings.ghostStrength = +$('set-ghost-strength').value; settings.hideCockpit = $('set-hide-cockpit').checked;
    saveSettings(); applyQuality(); applyTouchSettings();
  };
  for (const id of ['set-sound', 'set-music', 'set-hud', 'set-tilt', 'set-sens', 'set-invert', 'set-quality', 'set-cam', 'set-handling', 'set-touch-size', 'set-touch-pos', 'set-postfx', 'set-tags', 'set-ghost', 'set-ghost-strength', 'set-hide-cockpit', 'set-fps', 'set-fov'].filter((id) => $(id)))
    $(id).addEventListener('change', upd);
}
function applyTouchSettings() {
  document.documentElement.style.setProperty('--touch-scale', settings.touchSize);
  document.documentElement.style.setProperty('--touch-lift', settings.touchPos === 'high' ? '34px' : '0px');
  document.body.classList.toggle('no-postfx', !settings.postfx || settings.quality === 'low');
}
// V1.4 custom selectors (no native dropdowns on home)
const TRACK_GRAD = { mountain:'linear-gradient(160deg,#7db8e8,#2c5c30)', city:'linear-gradient(160deg,#131e3d,#35d0ff)', hills:'linear-gradient(160deg,#8fd8ff,#44853a)', forest:'linear-gradient(160deg,#a9c9b4,#1e4626)', desert:'linear-gradient(160deg,#f2e3ba,#c97c34)', sunset:'linear-gradient(160deg,#5a4a8c,#ff9a52)', snow:'linear-gradient(160deg,#d6ecff,#8fb8d8)' };
function renderHomeSelectors() {
  $('track-carousel').innerHTML = Object.entries(CONFIG.environments).map(([k, e]) =>
    `<button class="track-card${settings.env === k ? ' sel' : ''}" data-env="${k}" aria-pressed="${settings.env === k}" style="background:${TRACK_GRAD[k]}"><span>${e.label}</span></button>`).join('');
  $('track-carousel').querySelectorAll('button').forEach((b) => b.onclick = () => {
    settings.env = b.dataset.env; $('sel-env').value = settings.env; saveSettings(); setTheme(settings.env); renderHomeSelectors();
{ // drag/swipe to rotate hero car (menu + garage)
  let dragX = null;
  addEventListener('pointerdown', (e) => { if (state.screen === 'garage' || state.screen === 'menu') dragX = e.clientX; });
  addEventListener('pointermove', (e) => {
    if (dragX === null || !playerCar) return;
    if (state.screen !== 'garage' && state.screen !== 'menu') return;
    state.heroYaw = (state.heroYaw || 0) + (e.clientX - dragX) * 0.008; dragX = e.clientX;
  });
  addEventListener('pointerup', () => { dragX = null; });
} buzz(10);
  });
  $('diff-chips').querySelectorAll('button').forEach((b) => {
    b.classList.toggle('sel', settings.diff === b.dataset.diff);
    b.setAttribute('aria-pressed', settings.diff === b.dataset.diff);
    b.onclick = () => { settings.diff = b.dataset.diff; $('sel-diff').value = settings.diff; saveSettings(); renderHomeSelectors(); buzz(10); };
  });
  updateTrackArrow();
}
// Carousel affordance: arrow + edge fade disappear once scrolled to the end.
function updateTrackArrow() {
  const c = $('track-carousel'), btn = $('track-next');
  if (!c || !btn) return;
  const atEnd = c.scrollLeft + c.clientWidth >= c.scrollWidth - 6;
  btn.classList.toggle('at-end', atEnd);
  c.parentElement?.classList.toggle('at-end', atEnd);
}
$('track-next').onclick = () => {
  const c = $('track-carousel');
  c.scrollBy({ left: c.clientWidth * 0.75, behavior: 'smooth' });
};
$('track-carousel').addEventListener('scroll', updateTrackArrow, { passive: true });
addEventListener('resize', updateTrackArrow);
renderHomeSelectors();
$('btn-tutorial-done').onclick = () => { settings.seenTutorial = true; saveSettings(); showScreen('menu'); };
bindSettings();
if (!settings.seenTutorial && !new URLSearchParams(location.search).has('seed')) showScreen('tutorial');
applyQuality();
applyTouchSettings();
resize();
setTheme(settings.env);
renderLobby(null);
showScreen('menu');
requestAnimationFrame(loop);
// ---- Developer Smoothness recorder (Settings > Developer) ----
{
  const rec = { on: false, rows: [], t0: performance.now() }; // V1.6 always-on ring buffer in race (empty-export bug fix)
  window.__fdRec = rec;
  const overlay = document.createElement('div');
  overlay.id = 'smooth-overlay';
  overlay.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;background:rgba(0,0,0,.72);color:#7CFC9A;font:12px monospace;padding:8px;border-radius:10px;display:none;white-space:pre;pointer-events:none';
  document.body.appendChild(overlay);
  const panel = document.createElement('div');
  panel.innerHTML = `<h3>Developer</h3>
    <label><input type="checkbox" id="dev-smooth"> Smoothness overlay + recorder</label>
    <button id="dev-export" type="button">Export recording JSON</button>
    <canvas id="dev-graph" width="260" height="48" style="display:block;background:#111;border-radius:8px"></canvas>`;
  ($('settings')?.querySelector('.sheet') || $('settings'))?.appendChild(panel);
  $('dev-smooth')?.addEventListener('change', (e) => {
    rec.on = e.target.checked; // overlay only; recording is always on in race, never cleared here
    overlay.style.display = rec.on ? 'block' : 'none';
  });
  $('dev-export')?.addEventListener('click', () => {
    if (!rec.rows.length) { toast('No recording yet — drive a race first, then export', 3200); return; }
    const dts = rec.rows.map(r => r.dt).filter(d => d > 0 && d < 100).sort((a,b)=>a-b);
    const med = dts.length ? dts[Math.floor(dts.length/2)] : 0;
    const device = { ua: navigator.userAgent, screen: [screen.width, screen.height],
      viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
      refreshEstimateHz: med ? Math.round(1000/med) : null,
      version: CONFIG.version, quality: settings.quality, fpsCap: settings.fpsCap, handling: settings.handling };
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), device, rowCount: rec.rows.length, rows: rec.rows }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'fastdrive-smoothness.json'; a.click(); URL.revokeObjectURL(a.href);
  });
  window.__fdRecordFrame = (dtMs) => {
    if (!['race','pause','result'].includes(state.screen)) return; // always record in race
    const p = state.player || {};
    const row = { t: +(performance.now() - rec.t0).toFixed(1), dt: +dtMs.toFixed(2),
      fps: +(1000 / Math.max(1, dtMs)).toFixed(1), gas: gasGate.held(performance.now()),
      throttle: +gasGate.value.toFixed(3), speed: +(p.speed || 0).toFixed(2),
      dist: +(p.dist || 0).toFixed(2), x: +(p.x || 0).toFixed(2),
      camZ: +camera.position.z.toFixed(2), fov: +camera.fov.toFixed(1),
      pixelRatio: renderer.getPixelRatio(), quality: qualityStep, alpha: +renderAlpha.toFixed(3) };
    rec.rows.push(row);
    if (rec.rows.length > 7200) rec.rows.splice(0, 600); // ~60s ring, amortised // ~30-60s ring
    if (rec.on && rec.rows.length % 6 === 0) {
      overlay.textContent = `FPS ${row.fps} dt ${row.dt}ms lat ${state._inputT ? Math.max(0, Math.round(performance.now()-state._inputT)) : '-'}ms\nspeed ${(row.speed * 3.6).toFixed(0)} km/h gas ${row.gas} lane ${(laneChangeTime(p.speed||0, settings.handling)*1000).toFixed(0)}ms\nFOV ${row.fov} scale ${row.pixelRatio} Q${row.quality} a ${row.alpha}`;
      const c = $('dev-graph'); if (c) { const x = c.getContext('2d'); x.clearRect(0, 0, 260, 48);
        x.strokeStyle = '#ffd400'; x.beginPath();
        rec.rows.slice(-130).forEach((r, i) => { const y = 46 - Math.min(44, r.dt); i ? x.lineTo(i * 2, y) : x.moveTo(0, y); });
        x.stroke(); }
    }
  };
}
// Loading screen: warm up shaders/scene behind progress bar, then reveal menu
{
  const fill = $('load-fill'), txt = $('load-text');
  const steps = [[38, ''], [68, ''], [92, ''], [100, '']];
  steps.forEach(([pct, label], i) => setTimeout(() => {
    fill.style.width = `${pct}%`; txt.textContent = label;
    if (pct === 100) setTimeout(() => $('loading').classList.add('done'), 180);
  }, 140 + i * 190));
  renderer.compile(scene, camera);
}
