# Fast Drive V1.6.0

## Surge — real root cause (why V1.5 fix failed)
V1.5 fixed GAS pointer flicker, but Kabir still surged in cockpit. Code inspection:
cockpit camera, traffic meshes, mirror and name tags used RAW 60 Hz physics
distance, while player mesh + road used render-interpolated distance. On
90/120 Hz phones half the frames have no physics step: camera froze, road slid
forward, then camera jumped — world surging back/forward several times/sec.
A monotonic render guard added stick-slip (freeze then leap). Accel-driven body
pitch (quantised per render frame) and chase speed pullback added oscillation.
Fix: everything renders from the SAME interpolated state; camera/cockpit rigidly
locked; FOV rate-limited speed-only; no accel pitch/pullback; guard removed;
accumulator debt dropped (max 6 steps). Sim: old camera-world offset σ≈0.50 m,
351–1783 direction reversals/20 s; new σ=0, 0 reversals, 0 backward, 0 speed
drops at 30/60/90/120 Hz with ±50% jitter + 100 ms spikes + 6x CPU sim.

## Recorder empty-export fix
Kabir's export had rows:[]. Recorder only ran when overlay checkbox was on and
toggling cleared rows. Now: always-on ring buffer during race/pause/result
(~60 s), overlay toggle never clears, export includes device info (UA, screen,
viewport, DPR, refresh estimate, version/settings) + rowCount, and warns
"No recording yet — drive a race first" instead of exporting empty.

## Steering
Old ramp 312 ms + lateral ~6 m/s = >0.7 s lane change. New presets
Smooth/Arcade(default)/Sharp, ramp ~83–111 ms, critically damped omega 13/18/22,
lateral speed scales UP with road speed. Arcade lane change: 0.462 s @60 km/h,
0.450 @120, 0.429 @200, 0.408 @300, 0.404 @400.

## Blur / lag
Auto quality was DPR capped 1.35 dropping to 0.75 + resize mid-race + backdrop
blur. Now near-native DPR up to 2, resolution locked in race (effects/scenery
drop first; emergency single step ≥0.85 only), 512px asphalt, max anisotropy,
mirror 384x108, no backdrop-filter on controls, audio once per frame, name tags
transform-only, HUD throttled.

## 4-lane road
config road.laneCount=4, lanes [-5.4,-1.8,1.8,5.4], 3 dashed dividers, wider
shoulders/barriers/gantry/scenery offsets, traffic never blocks all 4, bots
spread 4 lanes, seeded identical online.

## Near-car fade
Rivals AND traffic within 4–14 m blocking view fade smoothly transparent
(depthWrite off, transparent-pass renderOrder, ~0.35–0.5 opacity near,
~0.25 when very close <6 m; alpha-hash dither removed — it looked grainy),
strength slider + toggle default ON, name tags stay visible,
collisions solid. Far traffic stays solid.

## UI
Sound/light/horn moved to pause; touch buttons fully visible (visualViewport
height + safe-area padding); larger crisp reel HUD; yellow/black controls.

## Blender
Blender 4.0.2 headless bpy (NO MCP). GTAO + 64 samples in build_cars.py;
essenza/traffic_sedan re-exported, validator 11/11 GLBs OK.
