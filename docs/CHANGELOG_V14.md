# Fast Drive V1.4.0
## P0 Shake root cause (measured in code + smoothness harness)
- Cockpit dash sine shake at ~21Hz (sin(now/47)*0.004*speed) — constant vibration.
- Random camera shake triggered by near-misses (0.32) and shoulder driving (0.25), decaying slowly — felt as constant shake in traffic.
- Raw on/off steering into a fast exponential (rate 10-16) — lane-change jerk.
- Frame-dependent body roll, FOV chasing speed quickly, mirror 320x96.
Fix: dash rigid (0), shake crash-only, ramped steering command + critically damped spring (src/smooth.js, shared with tests), critically damped roll/pitch, slower FOV, mirror 256x72 every 3rd frame, anisotropy/mipmaps, AA already on.
Smoothness test: 10s straight jerk=0; full-lock press/release steer-rate and jerk under thresholds (tests/smoothness.test.js, 23/23 total).
## P0 Cockpit
A-pillars and oval hands removed completely; mirror kept; hide-cockpit setting.
## P1 Home/UI
Dark cinematic menu over visible 3D, PLAY primary, track carousel cards, difficulty chips, profile chip, badge, kinetic logo, streaks, stagger, bundled OFL fonts (Racing Sans One + Barlow Condensed woff2 + licenses in public/fonts), dark glass sheets, tutorial, brand touch controls.
## Skills/tools used
frontend-design, ui-ux-pro-max, unslop, animate, vehicle-artist (proportion blockout/object split/LOD checklist applied to procedural cars; Blender/MCP unavailable), Three.js, Vite, Capacitor, headless Chromium CDP capture/smoke, Kenney CC0 surroundings (V1.3).
## Proof
docs/after-v14 screenshots (home frames 0/0.5/1/2/4s, menu 844x390/915x412/1280x720/1920x1080, all screens/envs), console issues 0 in capture+smoke.
Headless SwiftShader perf is software rendering only (capture avg 1.3fps at DSF2) — not device FPS.
