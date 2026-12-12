# Prerequisites, stack decision & 24-hour plan

## Skills / tools available and how each maps
| Tool / skill | Used for |
|---|---|
| Instagram connector + browser inspection | Step 0 reel study (lazyfoxplays spec) |
| Node 24 / npm 10 (sandbox) | client build, server, tests |
| Three.js (npm) | low-poly 3D, cockpit/chase/top cameras |
| Vite | dev server + production bundle |
| Express + ws | authoritative-ish room server |
| Capacitor (config included) | Android landscape packaging (compile on laptop) |
| Playwright Chromium (cached) | headless screenshots + console-error check |
| Winter Jam / Pixi game experience | game loop, pooling, juice patterns |
| Reddit free-asset list (user link) | CREDITS shortlist; procedural assets shipped |
| Supabase (optional) | leaderboard schema + guarded client stub |
| No Java / Android SDK in sandbox | APK/AAB compile is a laptop step (documented) |

## Stack decision
| Option | Verdict |
|---|---|
| **Three.js + Vite + Capacitor (chosen)** | One codebase → web test + Android; low-poly style needs no engine; fast build; 60 FPS feasible with pooling |
| Unity / Godot | Better native physics/editor, but no editor/SDK in sandbox, heavier, slower iteration here |
| Phaser / Pixi 2D | Wrong dimension — reel is 3D cockpit/chase |
| Colyseus / Socket.IO | Fine, but `ws` + hand-rolled rooms = fewer deps, full validation control |
| Supabase realtime for racing | Not built for 10 Hz state; used only for leaderboard |

Backend: Node/Express + ws (Render-ready `render.yaml`). Auth/profiles:
optional Supabase (schema included), game playable with zero keys.

## Accounts / installs / env
- Required to play/build web: Node ≥20 only. `npm install`, `npm run dev`.
- Android: Android Studio + JDK 17 on Kabir's laptop; Capacitor packages (README).
- Online deploy: Render account (free tier) or any Node host.
- Optional: Supabase project for leaderboard (`VITE_SUPABASE_URL`,
  `VITE_SUPABASE_ANON_KEY`); server env `PORT`, `ALLOWED_ORIGIN`. No secrets in repo.
- Risks: free-tier server cold starts; WebView GPU variance (quality fallback
  included); trademark — do not publish commercially under the original game's
  name/branding without rights; rename before any store release.

## 24-hour master plan (deliverable + done-when per block)
| Hours | Block | Done when |
|---|---|---|
| 0–2 | Reel analysis, spec (OBSERVED/ASSUMED), stack, scaffold | GAME_SPEC.md written, project installs |
| 2–4 | Landscape shell, menu, build pipeline, core loop skeleton | Menu renders landscape, `npm run build` green |
| 4–9 | Driving physics, 3-lane seeded traffic, cameras, collision/ejection, HUD | Drive 0→400 km/h, one touch crashes, km+timer HUD live |
| 9–13 | 11 bots (3 difficulties), modes, settings, environments | 12-racer bot race finishes; 5 tracks selectable |
| 13–18 | Online rooms/matchmaking/seed sync/reconnect, leaderboard stub | 2 simulated clients join, start, relay state |
| 18–21 | Polish: particles, FOV speed, audio, haptics, quality fallback | Crash burst + ejection + engine/wind audio |
| 21–23 | Tests, bug-fix, headless screenshots, Android packaging docs | 12/12 tests, zero console errors in headless run |
| 23–24 | Replica checklist vs reel, README, QA report | QA_REPORT.md with mismatches listed honestly |

Adjustment vs brief: online rooms capped at 2–8 in UI per user requirement
(server supports 12, matching reel); APK compile moved to laptop (no SDK here).
