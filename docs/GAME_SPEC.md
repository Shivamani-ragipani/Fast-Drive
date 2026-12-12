# Game Spec — Quick Drive (from reel inspection)

Source: Instagram reel DgvYgQ0C8Oc, account **lazyfoxplays**, game presented as
PC/Steam **"Quickdrive"**; end card "QUICK DRIVE" black italic on yellow with a
dashed road. This build is an **inspired recreation for Android landscape**,
not an exact replica, and uses only original procedural assets.

## OBSERVED (seen/heard in the reel or its caption)
- Core: one mistake / one crash = race over. Dodge vehicles, find the perfect
  racing line, race the clock or up to **12 players**, traffic patterns are
  predictable (same layout for everyone), finish without crashing.
- On-screen text: *"12 players. Heavy traffic. One crash and you're OUT"*.
- Cameras: first-person cockpit (dash, hands on wheel, rear-view mirror),
  low third-person chase, high/top-down angled, side-on crash-ejection camera.
- Tracks: ~3-lane straight highways — mountain (rock wall, green hills),
  night city (moon, skyline, pines), daylight green hills, forest pines with a
  **"250 M"** sign, desert with orange shoulders, desert sunset with large sun,
  cacti / windmill / water tower / poles.
- Vehicles: saturated low-poly sedans (white, pink, red, light blue, yellow,
  green, purple), vans, buses, trucks.
- HUD: top-left distance in km + race timer (~0:15–0:38 range seen); floating
  name tags above rivals (e.g. "KAI" in yellow).
- No power-ups, menus, controls, results screen, speedometer, minimap,
  position or score were readable/shown. Audio unverified.

## Implemented to match OBSERVED
3-lane seeded traffic (identical for all racers, never blocks all 3 lanes),
one-touch crash + driver ejection through the windshield + side crash camera,
instant restart, 11 bots filling the field to 12, cockpit (dash/wheel/hands/
mirror) + chase + top-down camera cycle, top-left km + timer HUD, yellow rival
name tags with metre gaps, 5 observed environments + 250 M signs, saturated
low-poly cars/vans/buses/trucks, yellow/black italic menu + end card with
dashed road, no power-ups.

## ASSUMED (not in reel — added for a complete Android game, kept minimal)
- Extra HUD: speed km/h, position, near-miss/score, progress bar, gap readouts
  (toggleable in Settings, off = reel-pure HUD).
- Touch pedals/steer buttons, keyboard controls, horn, headlights.
- Race length 3.00 km, clock 2:30, top speed ~460 km/h ceiling (~400+ in play),
  near-miss scoring, countdown, pause, settings, practice mode.
- Online rooms 2–8 (user brief) with private codes + public matchmaking —
  reel says up to 12, server cap is 12 (see QA mismatch list).
- Procedural WebAudio engine/wind/horn/crash/music (reel audio unverified).
- Snow track (bonus, from earlier cross-check reels, not this reel).
- Spectate/ride-along after crashing; local/Supabase leaderboard.
