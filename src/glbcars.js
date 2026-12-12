// Blender GLB cars (V1.5): loaded async, procedural fallback until ready.
// Node contract from tools/blender/build_cars.py:
// steer_FL.. > wheel_FL.. (spin), materials paint/glass/tyre/rim/chrome/
// carbon/light_head/light_tail/plate/interior, nose -Z, ground y=0.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { prepareGhost } from './vehicles.js';

export const GLB_MODELS = ['essenza','koenigsegg','peugeot','sports','sedan','hatch','suv','traffic_sedan','traffic_van','traffic_bus','traffic_truck'];
const cache = new Map(); // id -> Promise<scene|null>
const loader = new GLTFLoader();

export function loadGlbCar(id) {
  if (!cache.has(id)) {
    cache.set(id, loader.loadAsync(`assets/cars/${id}.glb`)
      .then((g) => g.scene)
      .catch((e) => { console.warn(`GLB ${id} unavailable, procedural fallback`, e?.message || e); return null; }));
  }
  return cache.get(id);
}
export function preloadGlbCars(ids = GLB_MODELS) { return Promise.all(ids.map(loadGlbCar)); }

// Clone a loaded GLB into a game vehicle group, or return null.
export function instantiateGlbCar(scene, color) {
  if (!scene) return null;
  const g = new THREE.Group();
  const body = scene.clone(true);
  g.add(body);
  g.userData.body = body;
  g.userData.wheels = []; g.userData.frontPivots = []; g.userData.wheelBlur = [];
  g.userData.paintMats = [];
  const paint = new THREE.Color(color).multiplyScalar(0.9); paint.offsetHSL(0, 0.12, -0.05);
  body.traverse((o) => {
    if (o.name?.startsWith('wheel_')) { o.userData.radius = 0.38; g.userData.wheels.push(o); }
    if (o.name?.startsWith('steer_F')) g.userData.frontPivots.push(o);
    if (o.isMesh) {
      o.castShadow = false; o.receiveShadow = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      o.material = Array.isArray(o.material) ? mats.map((m) => m.clone()) : mats[0].clone();
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (m.name === 'paint') { m.color.copy(paint); g.userData.paintMats.push(m); }
        if (m.name === 'light_tail') g.userData.brakeMat = m;
        if (m.name === 'light_head') g.userData.headMat = m;
        if (m.name === 'glass') { m.transparent = true; m.opacity = 0.92; }
      }
    }
  });
  // grounded blob shadow
  const bb = new THREE.Box3().setFromObject(body);
  const w = bb.max.x - bb.min.x, l = bb.max.z - bb.min.z;
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.8, l + 0.8),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.025; sh.renderOrder = 1;
  g.add(sh);
  g.userData.glb = true;
  g.userData.dims = { w, l, h: bb.max.y - bb.min.y };
  return prepareGhost(g);
}
