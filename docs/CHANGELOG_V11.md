# Quick Drive V1.1.0 — Visual / UI / Game-Feel Overhaul

Audit first: see `docs/AUDIT_V11.md` + `docs/before-v11/` screenshots.
After: `docs/after-v11/` (same screens/environments, 844×390 landscape).

## UI (design system in `src/style.css`)
- Tokens: yellow/black palette, display+UI type pair (offline system stack),
  spacing/radius/shadow scale, safe-area insets, 44px+ targets, focus rings,
  `prefers-reduced-motion` respected.
- Loading screen with progress bar; animated main menu over a **live 3D
  highway scene** (rotating hero car, drifting traffic), best-score chip.
- **Garage screen**: rotating car in 3D, model segment control, colour
  swatches, stat bars (config-driven).
- **Mode select**: 4 descriptive cards (Bots / Time Trial / Practice / Online).
- **Lobby**: all 12 grid slots visible (human / bot-fill / open).
- Settings grouped (Driving / Touch / Sound & graphics): handling presets,
  sensitivity, touch button size + height, post-FX toggle.
- Results reveal animation with stat tiles; 3-2-1-GO count-in with pop
  animation, beeps and haptics; screen transitions; button press feedback.
- HUD stays reel-accurate by default (km + timer + name tags), sharper type
  and shadows; online ping indicator. SVG icons replace emoji.
- Touch controls translucent, ergonomic, pressed states, adjustable.

## Graphics
- Gradient sky dome, clouds, per-environment sun/moon position, hemisphere
  sky/ground colours, fog ranges — 6 distinct moods (+ snow bonus).
- Textured asphalt (procedural canvas, tyre tracks), instanced lane dashes,
  red/white rumble strips, guardrails + posts (4 draw calls total).
- Vehicles rebuilt: shoulder line, glasshouse, roof, mirrors, splitter/
  diffuser, spoiler, emissive head/brake lights (brake glow reacts),
  hubcap wheels that spin, body roll/pitch, blob shadows. Trucks/buses
  get panel seams, livery, window bands. All original procedural geometry.
- Layered scenery (near + far), seeded scale/rotation variation, city
  streetlights + emissive windows, ACES tone mapping.
- **Live rear-view mirror** (320×96 render target, every 2nd frame,
  auto-off on low quality / low FPS).
- Post tier: vignette + speed-line overlay, auto-disabled on weak devices
  (FPS monitor) or in Settings.

## Game feel / smoothness
- **Fixed-timestep physics (60 Hz accumulator) + render interpolation**,
  frame-rate-independent camera damping, speed FOV, steering lean.
- Steering curves + Smooth/Arcade/Sharp presets + sensitivity slider.
- Near-miss whoosh, shake, haptic tick; engine pitch/filter sweep;
  countdown beeps; crash **slow-motion** → ragdoll ejection → side camera;
  instant restart.
- Online: 130 ms interpolation buffer with eased corrections (no
  teleporting), ping indicator (server ping/pong already supported).
- Bots: pack rubber-banding, believable mistakes (lifts, late lines),
  overtakes; difficulty still config-driven.
- Perf engineering: shared geometry/material caches, static-geometry
  merging by material, instancing, pooled particles, cached HUD/label
  text, no per-frame allocations in hot paths.
  **Draw calls in-race: 940 → 316** (headless, same scene).

## Performance numbers (headless SwiftShader, software rendering)
Not device FPS — identical-conditions regression baseline only.
Capture-harness sample (844×390, DSF 2, incl. camera switches/screenshots):

| Metric | V1 before | V1.1 after |
|---|---|---|
| Avg FPS | 5.4 | 2.4 (DSF2 + screenshots + live mirror; fragment-bound SwiftShader) |
| Load | 8,148 ms | 4,726 ms |

Clean perf gate (`npm run perf`, 844×390 DSF 1, 10 s driving, no shots):
V1.1 measured **avg 5.4 FPS / 184.6 ms, p99 317 ms, 316 draw calls,
26,060 tris** under SwiftShader. Gate thresholds: avg ≥ 4 FPS,
p99 ≤ 420 ms (~30% under measured, catches regressions not CI noise).
On a real phone GPU this scene (316 calls, 26k tris, pooled/instanced)
is designed for 60 FPS with auto quality fallback — **not yet proven
on a physical device** (no Android device/SDK in sandbox).

## Kept from V1
All modes, online up to 12 + bot-fill, seeded identical traffic,
config-driven content (`src/config.js`), Capacitor Android project,
GitHub Actions APK workflow, Supabase-optional leaderboard, 18/18 tests.
