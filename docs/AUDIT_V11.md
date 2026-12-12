# V1.1 Step-1 Honest Self-Audit (V1, landscape phone 844×390, DSF 2)

Screenshots: `docs/before-v11/` (menu, settings, garage/modes absent, lobby,
cockpit/chase/top, all 6 environments, crash, results).

## Brutal list — what looked amateur
1. **Menu overflowed a phone screen.** At 844×390 the V1 menu was a scrolling
   form: title, name field, 4 dropdowns, then buttons cut off below the fold.
   It read as a web form, not a racing game. No live scene visible — opaque
   yellow covered the 3D backdrop entirely.
2. **No garage / mode-select screens existed.** Car model/colour were two
   dropdowns; modes were a button stack. Nothing to browse, nothing rotating.
3. **Lobby was a text list**, not a 12-slot grid. Empty/bot-fill state invisible.
4. **Emoji as icons** (camera, horn, light, flags) — inconsistent rendering,
   toy-like next to bold italic brand type.
5. **Flat lighting, flat sky.** Solid background colour, one hemisphere +
   directional light, no gradient, no clouds, sun/moon as plain balls.
   Environments differed mainly by ground colour.
6. **Bland road.** Untextured dark plane, box dashes (112 separate meshes),
   no guardrails, no rumble strips, no tyre tracks, scenery cones floating
   on a featureless green plane. Huge empty sky/ground areas.
7. **Weak cars.** Stacked boxes: slab cabin, no glass reflection, no mirrors,
   wheels without hubcaps, brake lights that never lit, no body roll/pitch,
   no shadows — cars floated visually.
8. **Cockpit mirror was a fake pale rectangle**, not a live rear view.
9. **Touch controls oversized and opaque** — big yellow/red/green blocks
   covering the road edges; no size/position adjustment.
10. **HUD text** was fine in content (reel-accurate) but plain system font,
    weak hierarchy, toast/countdown without animation or sound.
11. **Feel:** variable-timestep physics, snap steering (single smoothing rate),
    no handling presets, near-miss = beep only, crash = instant cut, no
    slow-motion, online rivals lerped to last packet (rubber-banding),
    no ping indicator, bots drove alone (no pack behaviour/mistakes).
12. **Results** were a text paragraph, no stat tiles, no reveal animation.
13. **Settings** was one undifferentiated column of checkboxes.

## Performance baseline (headless Chromium, SwiftShader software rendering)
Measured in-race (mountain, cockpit→chase→top) via rAF frame times,
844×390 @ DSF 2. **This is CPU software rendering — not a phone GPU.**
Absolute numbers are meaningless for device FPS; they are a regression
baseline for before/after comparison on identical conditions.

| Metric | V1 before |
|---|---|
| Avg FPS | 5.4 |
| Avg frame | 185.3 ms |
| 1% low FPS (p99 frame) | 1.7 (600 ms) |
| Worst frame | 600 ms |
| Spikes > 50 ms | 88 / 95 frames |
| Load (CDP start → menu shot) | 8,148 ms |
| Console errors/warnings | 0 |

Caveats: input-to-screen lag and GC pauses are not separately measurable
headlessly; frame-time spikes include screenshot capture and countdown.
Real-device 60 FPS remains unverified (no Android device/SDK in sandbox).

## Fix plan (all implemented in V1.1 — see CHANGELOG_V11.md)
Design-system UI with live 3D menu/garage, mode cards, 12-slot lobby,
SVG icons, gradient skies + clouds + per-env lighting, textured road with
instanced dashes/rumble/guardrails, detailed procedural vehicles with
glass/lights/blob shadows, live mirror render target, fixed-timestep
physics with interpolation, handling presets, crash slow-mo, online
interpolation buffer + ping, pack-racing bots, pooled particles,
shared geometry/material caches, instancing (draw-call reduction).
