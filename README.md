# FAST DRIVE — Android landscape racing game (V1.6.0)

Highway traffic-dodging racer. **Original procedural assets only — no brand
badges, logos or copied car geometry.** 12 racers. One crash and you're out.

## What's new in V1.6
- Surge fixed at root: camera/cockpit/traffic/road all render from same interpolated state, rigid camera, no accel pitch/pullback. Recorder always-on in race with device info export.
- Fast steering (Arcade lane change ~0.41s @300km/h), 4-lane road, near-car fade, near-native DPR sharpness, clean UI (sound/light in pause), buttons never cut off.
- See docs/CHANGELOG_V16.md, screenshots docs/after-v16/.

## What's new in V1.5
Surge fix (GAS touch flicker), wheel-shake fix, 11 Blender-built GLB cars,
haze removed, menu clipping fixed at all resolutions, FPS/FOV settings,
Developer smoothness recorder. Details: docs/CHANGELOG_V15.md,
screenshots docs/after-v15/.
## What's new in V1.2
Renamed **Fast Drive**. Realistic original GT coupe (extruded profile,
clearcoat paint, detailed wheels/lights, live mirror, detailed dashboard),
layered mountains/trees/city/desert atmosphere, decluttered UI, richer
procedural engine/music, minimal name tags that never block the road
(Settings: Minimal/On/Off), genuinely easy Easy mode, fullscreen button +
compact layout for short landscape phone browsers.
Details: `docs/CHANGELOG_V12.md`, screenshots `docs/after-v12/`.

## What's new in V1.1
Full visual/UI/game-feel overhaul: live-3D animated menu, garage with rotating
car, mode cards, 12-slot lobby, gradient skies/clouds, textured road with
guardrails, detailed cars, live rear-view mirror, fixed-timestep physics,
handling presets, crash slow-motion, online interpolation + ping.
Details: `docs/CHANGELOG_V11.md`, audit `docs/AUDIT_V11.md`,
before/after screenshots `docs/before-v11/` + `docs/after-v11/`.
Verify: `npm test && npm run lint && npm run build && npm run smoke && npm run perf`.

## ▶ Play in browser (fastest)
```bash
npm install
npm run build
npm run serve        # http://localhost:4173  (same as npm run preview)
```
Open on your phone browser in **landscape** (same Wi-Fi: use your laptop's LAN
IP, e.g. `http://192.168.1.5:4173`). **Tap the ⛶ Fullscreen button** on the
menu (or just start a race) to hide the browser bars; for true fullscreen
every time, use the browser menu → **Add to Home screen** and launch from
there (PWA manifest is fullscreen + landscape). Not deployed publicly — local only until
you choose a host/account. Shareable traffic seed: `?seed=shot-115`.

Online server (second terminal): `npm run server` → `ws://localhost:8787`,
health check `GET /health`. Deploy config for Render: `render.yaml`.

## 📱 Get the Android APK — beginner steps (GitHub Actions, no Android Studio)
1. Create a GitHub repo and push this folder to it (branch `main`).
2. On GitHub open the **Actions** tab → **Build Android APK** → **Run workflow**
   (it also runs automatically on every push to `main`).
3. Wait ~3–5 minutes for the green tick, open that run, scroll to
   **Artifacts** → download the **debug APK artifact** (a zip containing
   `app-debug.apk`).
4. Copy the APK to your Android phone (USB, Drive, WhatsApp to yourself…).
5. Tap the APK. Android will warn about unknown apps: tap **Settings** →
   allow **Install unknown apps** for your Files/browser app → back → **Install**.
   (This is normal for debug APKs not from the Play Store.)
6. Open **Fast Drive**, rotate to landscape, race.

### Or build locally (one command)
Needs Node 20+, JDK 17, Android SDK (Android Studio installs all):
```bash
./build-android.sh        # Windows: build-android.bat
# APK lands in android/app/build/outputs/apk/debug/app-debug.apk
```
The complete Capacitor Android project is in `android/` (landscape lock +
immersive full-screen already set in the manifest/MainActivity). For a Play
Store AAB: Android Studio → Build → Generate Signed App Bundle, with your own
keystore (never commit it — `.gitignore` excludes `*.keystore`).
Note: no APK was compiled in the build sandbox (no Java/Android SDK there);
the project was generated with `npx cap add android` + `cap sync` and the
workflow above compiles it in the cloud.

For online play on a real phone, set the server URL in the Online screen to
your deployed `wss://…` address (`localhost` only works on the same machine;
emulator: `ws://10.0.2.2:8787`).

## 🎮 Controls
| Action | Touch | Keyboard | Gamepad |
|---|---|---|---|
| Steer | ◀ ▶ (multi-touch) or **tilt** (Settings toggle) | ←→ / A D | Left stick |
| Gas / Brake | GAS / BRAKE pedals | ↑↓ / W S / Space | RT / LT |
| Camera | 🎥 | C | X / Y |
| Horn / Headlights | 📯 / 💡 | H / — | A / — |
| Pause / back | ❚❚ / Android back | Esc / P | Start |

Cameras: cockpit → chase → high-angled; crash auto-switches to side-on
ragdoll ejection cam. HUD is reel-only by default (distance km, timer, rival
name tags); speedometer/position/score are behind Settings → Extra HUD (off).

## Modes & tracks
- **Race vs Bots** — you + 11 bots = 12 racers, Easy/Normal/Hard.
- **Time Trial** — solo vs the clock, same seeded traffic.
- **Practice** — light traffic, no clock pressure.
- **Online** — private room code or public matchmaking, up to 12 humans;
  **bots fill empty slots so the field is always 12 cars** (every client
  simulates the same fill bots from the shared seed — seeded RNG, no extra
  net traffic; tiny drift between clients is possible and harmless).
  Server validates/clamps/rate-limits state, anti-teleport, 30 s reconnect
  grace. Clients predict locally and interpolate rivals.
- After a crash: **instant restart** or **spectate / ride along**.
- Tracks (all 6 from the reel + snow bonus): Mountain, Night City, Green
  Hills, Forest (250 M signs), Desert, Desert Sunset, Snow.
- Garage: car model (Sport/Hatch/Coupe) + colour, persisted.
- No power-ups — none were observed in the reel.

## 🛠 Develop
```bash
npm run dev     # Vite dev server :5173
npm test        # 18 unit tests (physics, traffic, bots, netcode, bad network)
npm run lint    # syntax-check all JS
npm run smoke   # headless full-race smoke + screenshots (needs Chrome)
npm run build   # production build -> dist/ (~513 kB JS / 135 kB gzip)
```
**All tuning/content lives in `src/config.js`** — speeds, scoring, traffic,
bots, environments, car models/colours, modes. Add content there, not in code.

Layout: `src/config.js` (tuning) · `src/logic.js` (traffic/physics/bots,
shared with server+tests) · `src/main.js` (Three.js render/UI/network glue) ·
`src/audio.js` (procedural WebAudio) · `src/save.js` (settings) ·
`src/leaderboard.js` (optional Supabase, local fallback) ·
`server/` (Express+ws rooms) · `android/` (Capacitor) · `docs/` (spec/QA).

Performance: pooled traffic/rival meshes (≤42 traffic meshes, nearby only),
recycled scenery, auto quality fallback (FPS monitor drops pixel ratio /
shadows to hold 60 FPS), quality setting in Settings. Draw calls stay low
(one box = one call; typical race frame is a few hundred small calls on
mid-range GPUs — designed for 60 FPS, real-device measurement still pending).

## Docs
`docs/GAME_SPEC.md` (observed vs assumed) · `docs/QA_REPORT.md` (replica
checklist + test evidence) · `docs/PREREQUISITES_AND_PLAN.md` · `CREDITS.md`.

## V1.4
No shake while driving (crash-only), no cockpit pillars/hands, new home menu, bundled fonts. Play: npm install && npm run build && npm run serve. APK: GitHub Actions Build Android APK or ./build-android.sh.
