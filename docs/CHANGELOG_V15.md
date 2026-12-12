# Fast Drive V1.5.0
## URGENT surge fix (Android GAS back/forward)
Root cause (harness-reproduced, src/surge.js): touch GAS released on
pointerleave/pointercancel; held-finger drift on Android fires these ->
gas flicker -> coast decel sawtooth. Old logic: speed dropped 212-226x in
20s at 60/90/120Hz with jitter+spikes+flicker. New: pointer capture +
pointerId, cancel/leave ignored while down, 60ms release debounce,
throttle ramp, monotonic soft-limit speed, monotonic render guard,
quality hysteresis (6s cooldown). New logic: 0 drops, 0 backward, all Hz.
Settings > Developer: smoothness overlay, frame graph, 30s+ recorder,
Export JSON (t,dt,fps,gas,throttle,speed,dist,x,camZ,fov,pixelRatio,
quality,alpha).
## Wheel shake
Caliper was inside spin group (orbited hub); spin uncapped 295rad/s
aliasing; unbounded angle; menu wheels spun stationary. Fix src/wheel.js:
capped soft spin + blur disc crossfade, wrapped angle, caliper on pivot,
stationary showcase wheels still. Tests tests/wheel.test.js.
## Maps/haze
Fog pushed out + saturated (depth without grey wash), sun glow shrunk/
dimmed, CSS vignette/shades removed, scenery seeded from room seed,
per-map tests tests/maps.test.js (7 maps incl Snow).
## Blender cars (headless bpy, NO MCP)
11 original cars tools/blender/build_cars.py -> public/assets/cars/*.glb,
renders docs/after-v15/blender/, tri counts in CARS.md (heroes ~21.5k,
traffic 6.4-9.1k). Node contract steer_*>wheel_*>tyre/rim/brake, paint
material recolourable, nose -Z. Procedural fallback if GLB fails.
Garage roster +sports/sedan/hatch/suv, stats speed/handling/braking/grip,
wheel options, 360 inspect drag, cockpit preview, lock pill.
## UI/resolutions
Right-edge clip root cause: min-content grid columns; fixed minmax(0,1fr)
+ centred safe region max 1840px, fluid clamp/vmin, >=48px targets.
FPS cap setting (30/60/90/120/unlimited, default 120), FOV 70-100.
## Tools/skills
Blender 4.0.2 headless bpy (no MCP server exists here), vehicle-artist,
frontend-design, ui-ux-pro-max, unslop, animate, Three.js, Vite,
Capacitor, headless Chromium CDP, Kenney Nature CC0.
