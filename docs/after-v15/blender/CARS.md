# Fast Drive V1.5 — Blender cars

Original procedural cars (no brands, logos or copied geometry; hero ids kept for
save compatibility). Built headless with Blender 4.0.2 `bpy` — no MCP.

## Rebuild

```bash
# Eevee needs a GL context on this box (no EGL/GPU), hence xvfb-run:
xvfb-run -a blender -b --python tools/blender/build_cars.py            # all 11 + renders
xvfb-run -a blender -b --python tools/blender/build_cars.py -- essenza # one car
blender -b --python tools/blender/build_cars.py -- --no-render sedan   # GLB only
python3 tools/blender/validate_glbs.py                                 # parse + contract check
```

Outputs: `public/assets/cars/<id>.glb`, studio renders `docs/after-v15/blender/<id>.png`
(1000×650, Eevee, 3/4 front). Method: Catmull-Rom-interpolated cross-section loft
for body/glasshouse, boolean wheel arches with dark liners + swept fender flares,
bevel modifiers, smooth shading + weighted normals, lathed tyres with spoked rims,
panel lines/handles/mirrors/grille/exhausts/plates/emissive lights as geometry.

## Orientation & node contract (verified by `validate_glbs.py`)

- Blender build space: X = width, **+Y = nose**, +Z = up. glTF exporter
  (`export_yup`) maps `(x, y, z) → (x, z, -y)`, so in Three.js **nose = −Z**,
  up = +Y, **ground y = 0**, centred on x/z, real scale in metres.
  Proof per GLB: `steer_FL.z < 0 < steer_RL.z`, `y_min = 0.000`.
- Nodes: root `<id>` → `body`, `glass`, `lights_head`, `lights_tail`, `interior`
  (empties grouping meshes; interior fitted on heroes + player cars + traffic
  sedan/bus), and per corner **`steer_FL/FR/RL/RR` → `wheel_FL/FR/RL/RR`** →
  `tyre_*`, `rim_*`, `brake_*` meshes. Steer/wheel origins are exactly the wheel
  centres: steer about Three **+Y**, spin about **X**.
- Materials (exact names in every GLB): `paint` (clearcoat, recolour in Three by
  material name), `glass` (alpha-blend tint), `tyre`, `rim`, `chrome`, `carbon`,
  `light_head` / `light_tail` (emissive), `plate`, `interior`, plus `caliper`.

## Catalogue (triangles after modifiers, as exported)

| id | role | tris | GLB | W×H×L (m, incl. mirrors/wing) |
|---|---|---:|---:|---|
| essenza | hero — long-hood track coupe, big wing, centre exhaust | 21,780 | 888 KB | 2.21×1.36×5.04 |
| koenigsegg | hero — teardrop canopy, canards, lip spoiler | 21,156 | 860 KB | 2.19×1.17×4.90 |
| peugeot | hero — ultra-low monolith, claw lights, huge wheels | 21,510 | 896 KB | 2.31×1.21×4.97 |
| sedan | player | 21,596 | 880 KB | 2.05×1.49×4.95 |
| sports | player | 21,856 | 891 KB | 2.12×1.27×4.72 |
| hatch | player | 21,244 | 855 KB | 1.99×1.51×4.42 |
| suv | player | 21,610 | 882 KB | 2.18×1.78×4.89 |
| traffic_sedan | traffic (LOD build) | 9,128 | 455 KB | 2.02×1.47×4.82 |
| traffic_van | traffic (LOD build) | 6,806 | 368 KB | 2.30×2.25×5.18 |
| traffic_bus | traffic (LOD build) | 7,526 | 415 KB | 2.84×3.06×10.76 |
| traffic_truck | traffic (LOD build) | 6,432 | 361 KB | 2.94×3.10×7.60 |

Budgets met: heroes ≤ 35k tris, traffic ≤ 10k tris. Player cars ~21–22k.
Traffic uses the builder's LOD mode (coarser loft/wheels, 1-seg bevels, trimmed
detail/interior). All 11 GLBs parse and pass the node/material/orientation/
ground/centring checks in `tools/blender/validate_glbs.py`.

## Limits / notes for integration

- `src/` and `index.html` untouched — loading, paint recolour, steer/spin wiring
  is the integrator's job. Wheel radius/positions: read from `steer_*` node
  positions; tyre outer radius = steer node height above ground.
- Glass is a tinted alpha material (no transmission) for mobile perf; interior is
  simple (dash, console, seats, steering wheel) and visible through it.
- No UV-based textures (flat PBR colours only); loft meshes carry dummy UVs.
- Stylised-realistic, not CAD: panel lines are thin dark geometry, not shut-line
  gaps; no door opening, no suspension travel modelled.
- Blender was missing from PATH mid-task and was restored from the local apt
  cache (`dpkg -i /var/cache/apt/archives/*.deb`); if it vanishes again, that
  restores 4.0.2. Eevee renders need `xvfb-run` on this machine.
